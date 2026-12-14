import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type KeyboardEvent } from "react";
import type { DialogueSegment, PrevisOperation, SceneDocument } from "@dx/previs";
import { dialogueDisplayRange, dialogueDragTiming, dialogueTimingSignature, dialogueWindow, type DialogueDragPart, type DialogueTiming } from "./dialogue-edit";
import { TimelineAlignment, snapTimelineEdges } from "./timeline-alignment";
import { dialogueWaveformSamples, type DialogueWaveforms } from "./dialogue-waveform";
import "./dialogue-edit.css";

export function dialogueLanes(segments: DialogueSegment[]) {
  const ends: number[] = [];
  return [...segments].sort((a, b) => a.startUs - b.startUs || a.id.localeCompare(b.id)).map(segment => {
    let lane = ends.findIndex(end => end <= segment.startUs);
    if (lane < 0) lane = ends.length;
    ends[lane] = segment.startUs + segment.durationUs;
    return { segment, lane };
  });
}
type Drag = {
  segment: DialogueSegment; x: number; width: number; duration: number; moved: boolean; part: DialogueDragPart;
  target: HTMLButtonElement; pointerId: number; preview: DialogueTiming; alignment: TimelineAlignment; cleanup(): void;
};
export function DialogueTimelineClips(props: {
  waveforms?: DialogueWaveforms;
  scene?: SceneDocument; clock?: "source" | "program";
  segments: DialogueSegment[]; duration: number; color?: string; expanded?: boolean; disabled?: boolean; selectedId?: string | null;
  onSelect(id: string): void; onEditText?(segment: DialogueSegment, anchor: HTMLElement): void;
  onApply?: (ops: PrevisOperation[]) => Promise<boolean>; onError(message: string): void; language: string;
}) {
  const [preview, setPreview] = useState<{ clipId: string; timing: DialogueTiming } | null>(null);
  const [busy, setBusy] = useState(false);
  const drag = useRef<Drag | null>(null), suppress = useRef(false), pending = useRef(false), mounted = useRef(true);
  const latest = useRef(props); latest.current = props;
  const tr = (zh: string, en: string) => props.language === "zh" ? zh : en;
  const fps = props.scene?.exportSettings.fps ?? 30;
  const signature = dialogueTimingSignature(props.segments);
  const release = () => {
    const active = drag.current; drag.current = null;
    if (active) {
      active.cleanup(); active.alignment.clear();
      if (active.target.hasPointerCapture(active.pointerId)) active.target.releasePointerCapture(active.pointerId);
    }
    return active;
  };
  const cancel = () => { if (release()) { suppress.current = true; setPreview(null); } };
  useEffect(() => { cancel(); setPreview(null); }, [signature, props.scene?.sceneId, props.clock, props.duration]);
  useEffect(() => { if (props.disabled) cancel(); }, [props.disabled]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; release(); }; }, []);
  const lanes = dialogueLanes(props.segments), hidden = lanes.filter(item => item.lane > 0);
  const commit = async (segment: DialogueSegment, timing: DialogueTiming) => {
    const current = latest.current;
    if (pending.current || current.disabled || !current.onApply) { setPreview(null); return; }
    if (timing.startUs === segment.clip.startUs && timing.durationUs === segment.clip.durationUs && timing.audio?.offsetUs === segment.clip.audio?.offsetUs) { setPreview(null); return; }
    pending.current = true; setBusy(true); current.onError("");
    // Retain the dropped position until the authored data arrives.
    setPreview({ clipId: segment.clip.id, timing });
    let saved = false;
    try {
      const patch = { startUs: timing.startUs, durationUs: timing.durationUs, ...(timing.audio ? { audio: timing.audio } : {}) };
      saved = await current.onApply([{ op: "dialogue.update", clipId: segment.clip.id, patch }]);
      if (!saved && mounted.current) current.onError(tr("对白未保存，请重试。", "Dialogue was not saved. Please retry."));
    } catch (error) { if (mounted.current) current.onError(String(error)); }
    finally {
      pending.current = false;
      if (mounted.current) {
        setBusy(false);
        const applied = latest.current.segments.find(item => item.clip.id === segment.clip.id)?.clip;
        if (!saved || !applied || (applied.startUs === timing.startUs && applied.durationUs === timing.durationUs && applied.audio?.offsetUs === timing.audio?.offsetUs)) setPreview(null);
      }
    }
  };
  const finishActive = (pointerId?: number) => {
    if (!drag.current || (pointerId !== undefined && drag.current.pointerId !== pointerId)) return;
    const active = release();
    if (!active?.moved) { setPreview(null); return; }
    suppress.current = true;
    void commit(active.segment, active.preview);
  };
  const start = (event: PointerEvent<HTMLButtonElement>, segment: DialogueSegment, part: DialogueDragPart) => {
    event.stopPropagation(); suppress.current = false;
    if (event.button !== 0 || props.disabled || pending.current || !props.onApply) return;
    const lane = event.currentTarget.closest<HTMLElement>(".stage-track-lane"); if (!lane) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    const owner = event.currentTarget.ownerDocument, view = owner.defaultView;
    const hidden = () => { if (owner.hidden) cancel(); };
    const escape = (key: globalThis.KeyboardEvent) => { if (key.key === "Escape") { key.preventDefault(); key.stopPropagation(); cancel(); } };
    // Capture the release before a render, disabled button or native drag handoff can
    // prevent React from delivering pointerup to the original handle. Mouseup also
    // covers native input tools that mix pointer movement with mouse release.
    const pointerUp = (up: globalThis.PointerEvent) => { if (up.button === 0) finishActive(up.pointerId); };
    const mouseUp = (up: MouseEvent) => { if (up.button === 0) finishActive(); };
    view?.addEventListener("blur", cancel); owner.addEventListener("visibilitychange", hidden); owner.addEventListener("keydown", escape, true);
    owner.addEventListener("pointerup", pointerUp, true); owner.addEventListener("mouseup", mouseUp, true);
    drag.current = { segment, part, x: event.clientX, width: lane.getBoundingClientRect().width, duration: props.duration,
      moved: false, target: event.currentTarget, pointerId: event.pointerId, preview: segment.clip,
      alignment: new TimelineAlignment(event.currentTarget, "dialogue:" + segment.clip.id),
      cleanup: () => {
        view?.removeEventListener("blur", cancel); owner.removeEventListener("visibilitychange", hidden); owner.removeEventListener("keydown", escape, true);
        owner.removeEventListener("pointerup", pointerUp, true); owner.removeEventListener("mouseup", mouseUp, true);
      },
    };
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const active = drag.current; if (!active || active.pointerId !== event.pointerId) return;
    event.stopPropagation();
    active.moved ||= Math.abs(event.clientX - active.x) > 3; if (!active.moved) return;
    const segment = active.segment, window = dialogueWindow(props.scene, segment);
    let delta = (event.clientX - active.x) / active.width * active.duration;
    delta = Math.round(delta * fps / 1e6) * 1e6 / fps;
    let next = dialogueDragTiming(segment.clip, active.part, delta, segment.rate, fps);
    const drawn = dialogueDisplayRange(next, window);
    const snap = snapTimelineEdges(drawn.startUs, drawn.startUs + drawn.durationUs, active.part,
      event.altKey ? [] : active.alignment.targets, 6 / active.width * active.duration);
    const consumedDelta = (active.part === "end" ? next.durationUs - segment.clip.durationUs : next.startUs - segment.clip.startUs) / segment.rate;
    next = dialogueDragTiming(segment.clip, active.part, consumedDelta + snap.deltaUs, segment.rate, fps);
    const final = dialogueDisplayRange(next, window);
    const edgeTimes = active.part === "start" ? [final.startUs] : active.part === "end" ? [final.startUs + final.durationUs] : [final.startUs, final.startUs + final.durationUs];
    active.alignment.show(snap.guideUs !== null && edgeTimes.some(time => Math.abs(time - snap.guideUs!) < 2) ? snap.guideUs : null, active.duration);
    active.preview = next; setPreview({ clipId: segment.clip.id, timing: next });
  };
  const finish = (event: PointerEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    finishActive(event.pointerId);
  };
  const handlers = (segment: DialogueSegment, part: DialogueDragPart) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => start(event, segment, part),
    onPointerMove: move, onPointerUp: finish, onPointerCancel: cancel, onLostPointerCapture: cancel,
  });
  return <>
    {lanes.filter(item => props.expanded || item.lane === 0).map(({ segment, lane }) => {
      const clip = segment.clip, timing = preview?.clipId === clip.id ? preview.timing : clip;
      const window = dialogueWindow(props.scene, segment);
      const drawn = dialogueDisplayRange(timing, window), authored = dialogueDisplayRange(clip, window);
      const offset = (timing.audio?.offsetUs ?? 0) + drawn.offsetUs, audioDuration = timing.audio?.durationUs ?? 1;
      const decoded = timing.audio ? props.waveforms?.get(timing.audio.hash) : undefined;
      const peaks = decoded ?? timing.audio?.peaks ?? [], locked = props.disabled || busy || !props.onApply;
      const samples = dialogueWaveformSamples(peaks, audioDuration, offset, drawn.durationUs * segment.rate);
      const title = (clip.text || tr("音频对白", "Audio dialogue")) + " · " + (drawn.startUs / 1e6).toFixed(2) + "s → " + ((drawn.startUs + drawn.durationUs) / 1e6).toFixed(2) + "s\n" + tr("拖动移动，两端调整时长；右键编辑文字", "Drag to move, drag edges to resize; right-click to edit text");
      const editText = (anchor: HTMLElement) => { if (!locked) props.onEditText?.(segment, anchor.closest<HTMLElement>("[data-dialogue-id]") ?? anchor); };
      const keys = (part: DialogueDragPart) => (event: KeyboardEvent<HTMLButtonElement>) => {
        if (locked || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation();
        const delta = (event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 10 : 1) * 1e6 / fps;
        void commit(segment, dialogueDragTiming(clip, part, delta, segment.rate, fps));
      };
      return <div key={segment.id} data-dialogue-id={clip.id} data-timeline-id={"dialogue:" + clip.id}
        data-selected={props.selectedId === clip.id}
        data-timeline-start={drawn.startUs} data-timeline-end={drawn.startUs + drawn.durationUs}
        className={"stage-dialogue-clip" + (clip.muted ? " is-muted" : "") + (preview?.clipId === clip.id ? " dragging" : "")}
        aria-busy={busy} title={title} onDoubleClick={event => { event.stopPropagation(); editText(event.currentTarget); }}
        onContextMenu={event => { event.preventDefault(); event.stopPropagation(); editText(event.currentTarget); }}
        style={{ left: drawn.startUs / props.duration * 100 + "%", width: drawn.durationUs / props.duration * 100 + "%",
          top: 4 + (props.expanded ? lane * 44 : 0), "--dialogue-color": props.color, opacity: drawn.durationUs > 0 ? undefined : 0 } as CSSProperties}>
        {authored.canResizeStart && <button type="button" className="stage-dialogue-edge start" disabled={locked}
          aria-label={tr("调整对白开始时间", "Resize dialogue start")} {...handlers(segment, "start")} onKeyDown={keys("start")} onClick={event => event.stopPropagation()} />}
        <button type="button" className="stage-dialogue-body" disabled={locked} aria-pressed={props.selectedId === clip.id}
          aria-label={(clip.text || tr("音频对白", "Audio dialogue")) + " · " + (drawn.startUs / 1e6).toFixed(2) + "s"}
          {...handlers(segment, "move")} onKeyDown={keys("move")}
          onClick={event => { event.stopPropagation(); if (suppress.current && event.detail) { suppress.current = false; return; } props.onSelect(clip.id); }}>
          <span>{clip.muted ? "◌ " : ""}{clip.text || tr("音频对白", "Audio dialogue")}</span>
          {!!timing.audio && (samples.length ? <svg viewBox="0 0 128 16" preserveAspectRatio="none" aria-label={tr("音频波形", "Audio waveform")} role="img">
            {samples.map((peak, i) => <line key={i} x1={i * 2 + 1} x2={i * 2 + 1} y1={8 - Math.max(.7, peak * 7)} y2={8 + Math.max(.7, peak * 7)} stroke="currentColor" strokeWidth="1" />)}
          </svg> : <span className="stage-dialogue-waveform-status">{decoded === null ? tr("波形不可用", "Waveform unavailable") : tr("正在读取波形…", "Loading waveform…")}</span>)}
        </button>
        {authored.canResizeEnd && <button type="button" className="stage-dialogue-edge end" disabled={locked}
          aria-label={tr("调整对白结束时间", "Resize dialogue end")} {...handlers(segment, "end")} onKeyDown={keys("end")} onClick={event => event.stopPropagation()} />}
      </div>;
    })}
    {!props.expanded && hidden.length > 0 && <button type="button" className="stage-dialogue-overlap" disabled={props.disabled || busy} onClick={() => props.onSelect(hidden[0]!.segment.clip.id)}>
      +{hidden.length} {tr("重叠片段", "overlapping")}</button>}
  </>;
}
