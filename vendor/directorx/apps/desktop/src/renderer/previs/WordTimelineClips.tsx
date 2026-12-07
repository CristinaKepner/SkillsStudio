import { useEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type PointerEvent } from "react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { timedWord, wordAlignmentCurrent, wordAnchorUs, wordTimingLocked, type DialogueClip, type PrevisOperation, type SceneDocument } from "@dx/previs";
import type { SelectedWord } from "./DialogueWords";
import { TimelineAlignment, snapTimelineEdges } from "./timeline-alignment";
import { wordDragTiming, wordTimingOperations, type WordDragPart, type WordTiming } from "./word-timing-edit";
import { boundActionApex } from "./action-apex-marker";

type Props = {
  scene: SceneDocument; clip: DialogueClip; duration: number; timeUs: number; playing: boolean; disabled: boolean; language: string;
  selectedWord?: SelectedWord | null; onSelectWord?(word: SelectedWord): void; onSeek(timeUs: number): void;
  onApply?(ops: PrevisOperation[]): Promise<boolean>; onError(message: string): void;
};
type Drag = {
  clip: DialogueClip; wordId: string; sceneId: string; revision: number; part: WordDragPart;
  pointerId: number; target: HTMLButtonElement; x: number; width: number; moved: boolean; timing: WordTiming;
  alignment: TimelineAlignment; cleanup(): void;
};

/** The word row is shared by the main timeline, choreography and detached window. */
export function WordTimelineClips(props: Props) {
  const { clip, scene } = props, tr = (zh: string, en: string) => props.language === "zh" ? zh : en;
  const [preview, setPreview] = useState<{ wordId: string; timing: WordTiming } | null>(null), [busy, setBusy] = useState(false);
  const latest = useRef(props); latest.current = props;
  const active = useRef<Drag | null>(null), pending = useRef(false), mounted = useRef(true), suppress = useRef(false);
  const timingLocked = wordTimingLocked(clip), locked = props.disabled || props.playing || busy || timingLocked || !props.onApply;
  const words = wordAlignmentCurrent(clip) ? clip.wordAlignment!.words.filter(timedWord) : [];
  const signature = JSON.stringify([scene.sceneId, scene.revision, clip.id, clip.startUs, clip.durationUs, timingLocked,
    clip.wordAlignment?.words.map(w => [w.id, w.startUs, w.endUs])]);
  const release = () => {
    const drag = active.current; active.current = null;
    if (drag) { drag.cleanup(); drag.alignment.clear();
      if (drag.target.hasPointerCapture(drag.pointerId)) drag.target.releasePointerCapture(drag.pointerId); }
    return drag;
  };
  const cancel = () => { if (release()) { suppress.current = true; setPreview(null); } };
  useEffect(() => { cancel(); setPreview(null); }, [signature, props.duration, props.disabled, props.playing]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; release(); }; }, []);
  const commit = async (draft: Pick<Drag, "clip" | "wordId" | "sceneId" | "revision" | "timing">) => {
    const current = latest.current;
    if (pending.current || current.disabled || current.playing || !current.onApply || wordTimingLocked(current.clip) ||
      current.scene.sceneId !== draft.sceneId || current.scene.revision !== draft.revision || current.clip.id !== draft.clip.id) { setPreview(null); return; }
    const ops = wordTimingOperations(current.clip, draft.wordId, draft.timing);
    if (!ops.length) { setPreview(null); return; }
    pending.current = true; setBusy(true); setPreview({ wordId: draft.wordId, timing: draft.timing }); current.onError("");
    let saved = false;
    try {
      saved = await current.onApply(ops);
      if (!saved && mounted.current) current.onError(tr("词语时间未保存，请检查绑定动作或重试。", "Word timing was not saved. Check bound actions or retry."));
    } catch (error) { if (mounted.current) current.onError(String(error)); }
    finally {
      pending.current = false;
      if (mounted.current) {
        setBusy(false);
        const applied = latest.current.clip.wordAlignment?.words.find(word => word.id === draft.wordId);
        if (!saved || !applied || (applied.startUs === draft.timing.startUs && applied.endUs === draft.timing.endUs)) setPreview(null);
      }
    }
  };
  const finish = (pointerId?: number) => {
    if (!active.current || (pointerId !== undefined && active.current.pointerId !== pointerId)) return;
    const drag = release();
    if (!drag?.moved) { setPreview(null); return; }
    suppress.current = true; void commit(drag);
  };
  const start = (event: PointerEvent<HTMLButtonElement>, wordId: string, part: WordDragPart) => {
    event.stopPropagation(); suppress.current = false;
    if (locked || pending.current || event.button !== 0 || !event.isPrimary) return;
    const lane = event.currentTarget.closest<HTMLElement>(".stage-track-lane"), word = words.find(w => w.id === wordId);
    if (!lane || !word) return;
    event.preventDefault(); event.currentTarget.focus({ preventScroll: true }); event.currentTarget.setPointerCapture(event.pointerId);
    const owner = event.currentTarget.ownerDocument, view = owner.defaultView;
    const hidden = () => { if (owner.hidden) cancel(); };
    const escape = (key: globalThis.KeyboardEvent) => { if (key.key === "Escape") { key.preventDefault(); key.stopPropagation(); cancel(); } };
    const pointerUp = (up: globalThis.PointerEvent) => { if (up.button === 0) finish(up.pointerId); };
    const mouseUp = (up: MouseEvent) => { if (up.button === 0) finish(); };
    view?.addEventListener("blur", cancel); owner.addEventListener("visibilitychange", hidden); owner.addEventListener("keydown", escape, true);
    owner.addEventListener("pointerup", pointerUp, true); owner.addEventListener("mouseup", mouseUp, true);
    active.current = { clip, wordId, part, sceneId: scene.sceneId, revision: scene.revision, pointerId: event.pointerId,
      target: event.currentTarget, x: event.clientX, width: lane.getBoundingClientRect().width, moved: false, timing: word,
      alignment: new TimelineAlignment(event.currentTarget, `word:${clip.id}:${wordId}`), cleanup: () => {
        view?.removeEventListener("blur", cancel); owner.removeEventListener("visibilitychange", hidden); owner.removeEventListener("keydown", escape, true);
        owner.removeEventListener("pointerup", pointerUp, true); owner.removeEventListener("mouseup", mouseUp, true);
      } };
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = active.current; if (!drag || drag.pointerId !== event.pointerId) return;
    event.stopPropagation(); drag.moved ||= Math.abs(event.clientX - drag.x) > 3; if (!drag.moved) return;
    const fps = scene.exportSettings.fps, original = drag.clip.wordAlignment!.words.find(w => w.id === drag.wordId)!;
    const delta = Math.round((event.clientX - drag.x) / drag.width * props.duration * fps / 1e6) * 1e6 / fps;
    let next = wordDragTiming(drag.clip, drag.wordId, drag.part, delta, fps); if (!next) return;
    const snap = snapTimelineEdges(clip.startUs + next.startUs, clip.startUs + next.endUs, drag.part,
      event.altKey ? [] : drag.alignment.targets, 6 / drag.width * props.duration);
    const appliedDelta = drag.part === "end" ? next.endUs - original.endUs! : next.startUs - original.startUs!;
    next = wordDragTiming(drag.clip, drag.wordId, drag.part, appliedDelta + snap.deltaUs, fps)!;
    const edges = drag.part === "start" ? [next.startUs] : drag.part === "end" ? [next.endUs] : [next.startUs, next.endUs];
    drag.alignment.show(snap.guideUs !== null && edges.some(at => Math.abs(clip.startUs + at - snap.guideUs!) < 2) ? snap.guideUs : null, props.duration);
    drag.timing = next; setPreview({ wordId: drag.wordId, timing: next });
  };
  const handlers = (wordId: string, part: WordDragPart) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => start(event, wordId, part), onPointerMove: move,
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => { event.stopPropagation(); finish(event.pointerId); }, onPointerCancel: cancel, onLostPointerCapture: cancel,
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (locked || pending.current || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      const timing = wordDragTiming(clip, wordId, part, (event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 10 : 1) * 1e6 / scene.exportSettings.fps, scene.exportSettings.fps);
      if (timing) void commit({ clip, wordId, sceneId: scene.sceneId, revision: scene.revision, timing });
    },
  });
  return <>{words.length ? words.map(word => {
    const timing = preview?.wordId === word.id ? preview.timing : word;
    const drawnClip = preview?.wordId === word.id ? { ...clip, wordAlignment: { ...clip.wordAlignment!, words: clip.wordAlignment!.words.map(w => w.id === word.id ? { ...w, ...timing } : w) } } : clip;
    const bindings = scene.objects.flatMap(object => (object.actionEvents ?? []).flatMap(event => {
      const bound = boundActionApex(scene, event), binding = event.apex?.binding;
      if (!bound || !binding || binding.clipId !== clip.id || binding.wordId !== word.id) return [];
      const anchorUs = wordAnchorUs(drawnClip, word.id, binding.anchor);
      return anchorUs === null ? [] : [{ eventId: event.id, name: `${object.name} · ${event.description}`,
        atUs: preview?.wordId === word.id ? anchorUs + binding.offsetUs : bound.sourceUs, offsetUs: binding.offsetUs }];
    }));
    const format = (us: number) => (us / 1e6).toFixed(2) + " s";
    const title = `${word.text} · ${format(clip.startUs + timing.startUs)}–${format(clip.startUs + timing.endUs)}\n` +
      (timingLocked ? tr("与音频对齐已开启；关闭后可拖动或调整时长", "Aligned to audio; turn off to move or resize words") : tr("拖动移动，两端调整时长；Alt 暂停吸附", "Drag to move, resize edges; Alt bypasses snapping")) +
      bindings.map(b => `\n${tr("绑定峰值", "Bound apex")}: ${b.name} · ${format(b.atUs)}${b.offsetUs ? ` (${tr("偏移", "offset")} ${format(b.offsetUs)})` : ""}`).join("");
    return <div key={word.id} className={`stage-word-block${preview?.wordId === word.id ? " dragging" : ""}${props.playing && props.timeUs >= clip.startUs + timing.startUs && props.timeUs < clip.startUs + timing.endUs ? " speaking" : ""}`}
      data-selected={props.selectedWord?.clipId === clip.id && props.selectedWord.wordId === word.id} data-locked={timingLocked}
      data-timeline-id={`word:${clip.id}:${word.id}`} data-timeline-start={clip.startUs + timing.startUs} data-timeline-end={clip.startUs + timing.endUs}
      aria-busy={busy} title={title} style={{ left: (clip.startUs + timing.startUs) / props.duration * 100 + "%", width: (timing.endUs - timing.startUs) / props.duration * 100 + "%" }}>
      {!timingLocked && <button type="button" className="stage-word-edge start" disabled={locked} aria-label={tr("调整词语开始", "Resize word start") + " " + word.text} {...handlers(word.id, "start")} onClick={e => e.stopPropagation()} />}
      <WordTimelineLabel word={word.text} detail={title.slice(word.text.length + 3)} type="button" className="stage-word-body" aria-label={tr("选择词语", "Select word") + " " + word.text}
        aria-pressed={props.selectedWord?.clipId === clip.id && props.selectedWord.wordId === word.id} {...handlers(word.id, "move")}
        onClick={event => { event.stopPropagation(); if (suppress.current && event.detail) { suppress.current = false; return; }
          props.onSelectWord?.({ clipId: clip.id, wordId: word.id }); props.onSeek(clip.startUs + timing.startUs); }}>{word.text}</WordTimelineLabel>
      {!timingLocked && <button type="button" className="stage-word-edge end" disabled={locked} aria-label={tr("调整词语结束", "Resize word end") + " " + word.text} {...handlers(word.id, "end")} onClick={e => e.stopPropagation()} />}
      {bindings.map(b => <span key={b.eventId} className="stage-word-apex" role="img" aria-label={`${tr("绑定动作峰值", "Bound action apex")}: ${b.name}`} style={{ left: (b.atUs - clip.startUs - timing.startUs) / (timing.endUs - timing.startUs) * 100 + "%" }} />)}
    </div>;
  }) : <span className="stage-dialogue-empty">{tr("在对白属性中对齐或手动标记词语", "Align or mark words in dialogue properties")}</span>}</>;
}

function WordTimelineLabel({ word, detail, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { word: string; detail: string }) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  return <Tooltip.Root delayDuration={300}>
    <Tooltip.Trigger asChild><button {...props} ref={setAnchor} title="" /></Tooltip.Trigger>
    <Tooltip.Portal container={anchor?.ownerDocument.body}>
      <Tooltip.Content className="pop stage-word-tooltip" side="top" sideOffset={7} collisionPadding={12}>
        <strong>{word}</strong><span>{detail}</span>
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>;
}
