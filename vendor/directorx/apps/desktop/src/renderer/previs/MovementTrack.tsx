import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from "react";
import { Camera, Route, X } from "lucide-react";
import type { PrevisOperation, SceneDocument } from "@dx/previs";
import { actionEventDragRange, type EventDragPart } from "./action-event-layout";
import { ActionEventPopover } from "./ActionEventPopover";
import { retimeMovementClip, type MovementClip } from "./movement-clips";
import { TimelineAlignment, snapTimelineEdges } from "./timeline-alignment";
import { snapTimelineTime } from "./timeline-model";

type Range = { startUs: number; endUs: number };
type Props = {
  scene: SceneDocument; clip: MovementClip; duration: number; timeUs: number; ticks: number[];
  color?: string; selected: boolean; expanded: boolean; disabled: boolean; language: string;
  scrollRef: RefObject<HTMLDivElement | null>;
  onSelect(): void; onExpand(open: boolean): void; onSeek(timeUs: number): void;
  onApply?: (operations: PrevisOperation[]) => Promise<boolean>;
};
type Drag = {
  pointerId: number; element: HTMLButtonElement; x: number; width: number; duration: number;
  original: MovementClip; preview: Range; part: EventDragPart; moved: boolean;
  scene: SceneDocument; cleanup(): void; alignment: TimelineAlignment;
};

/** A compact clip retimes the actual object curve or camera rig in one undoable operation. */
export function MovementTrack(props: Props) {
  const { scene, clip, duration, timeUs, ticks, disabled, language } = props;
  const tr = (zh: string, en: string) => language === "zh" ? zh : en;
  const [preview, setPreview] = useState<Range | null>(null);
  const [draft, setDraft] = useState({ start: "0", end: "1" });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const latest = useRef(props); latest.current = props;
  const drag = useRef<Drag | null>(null), busyRef = useRef(false), mounted = useRef(true), suppressClick = useRef(false);
  const locked = disabled || busy || !props.onApply;
  const label = tr(clip.kind === "camera" ? "运镜" : "动线与变换", clip.kind === "camera" ? "Camera motion" : "Movement & transform");
  const release = () => {
    const active = drag.current; drag.current = null;
    if (active) { active.cleanup(); active.alignment.clear(); if (active.element.hasPointerCapture(active.pointerId)) active.element.releasePointerCapture(active.pointerId); }
    return active;
  };
  const cancel = () => { if (release()) suppressClick.current = true; setPreview(null); };
  useEffect(() => { cancel(); }, [scene.sceneId, scene.revision, disabled]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; release(); }; }, []);
  useEffect(() => { setDraft({ start: String(clip.startUs / 1e6), end: String(clip.endUs / 1e6) }); setMessage(""); }, [clip.startUs, clip.endUs, props.expanded]);
  const select = (open = true) => { props.onSelect(); props.onSeek(clip.startUs); props.onExpand(open); };
  const commit = async (original: MovementClip, range: Range, expected = scene) => {
    const current = latest.current;
    if (busyRef.current || !mounted.current || current.disabled || !current.onApply ||
      current.scene.sceneId !== expected.sceneId || current.scene.revision !== expected.revision) return false;
    busyRef.current = true; setBusy(true); setMessage("");
    try {
      const operations = retimeMovementClip(current.scene, original, range.startUs, range.endUs);
      const saved = !operations.length || await current.onApply(operations);
      if (!saved && mounted.current) setMessage(tr("未保存，请重试。", "Not saved. Try again."));
      return saved && mounted.current && latest.current.scene.sceneId === expected.sceneId;
    } catch (error) { if (mounted.current) setMessage(String(error)); return false; }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };
  const start = (event: PointerEvent<HTMLButtonElement>, part: EventDragPart) => {
    event.stopPropagation(); suppressClick.current = false;
    if (locked || event.button !== 0 || !event.isPrimary) return;
    const lane = event.currentTarget.closest<HTMLElement>(".stage-track-lane");
    if (!lane) return;
    event.preventDefault(); props.onSeek(clip.startUs);
    const owner = event.currentTarget.ownerDocument, view = owner.defaultView;
    const hidden = () => { if (owner.hidden) cancel(); };
    const escape = (key: KeyboardEvent) => { if (key.key === "Escape") { key.preventDefault(); key.stopPropagation(); cancel(); } };
    event.currentTarget.focus({ preventScroll: true }); event.currentTarget.setPointerCapture(event.pointerId);
    view?.addEventListener("blur", cancel); owner.addEventListener("visibilitychange", hidden); owner.addEventListener("keydown", escape, true);
    drag.current = { pointerId: event.pointerId, element: event.currentTarget, x: event.clientX,
      width: lane.getBoundingClientRect().width, duration, original: clip, preview: clip, part, moved: false, scene,
      alignment: new TimelineAlignment(event.currentTarget, `movement:${clip.clipId}`),
      cleanup: () => { view?.removeEventListener("blur", cancel); owner.removeEventListener("visibilitychange", hidden); owner.removeEventListener("keydown", escape, true); } };
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const delta = event.clientX - active.x; active.moved ||= Math.abs(delta) > 3;
    if (!active.moved) return;
    active.preview = actionEventDragRange(active.original, active.part, delta / active.width * active.duration, scene.exportSettings.fps,
      event.altKey ? [] : active.alignment.targets, 6 / active.width * active.duration);
    active.alignment.show(event.altKey ? null : snapTimelineEdges(active.preview.startUs, active.preview.endUs, active.part, active.alignment.targets, 1).guideUs, duration);
    setPreview(active.preview);
  };
  const finish = (event: PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    const active = release(); setPreview(null);
    if (!active) return;
    if (!active.moved) { select(); return; }
    suppressClick.current = true;
    props.onSelect(); props.onSeek(active.preview.startUs);
    void commit(active.original, active.preview, active.scene);
  };
  const handlers = (part: EventDragPart) => ({ onPointerDown: (event: PointerEvent<HTMLButtonElement>) => start(event, part),
    onPointerMove: move, onPointerUp: finish, onPointerCancel: cancel, onLostPointerCapture: cancel });
  const drawn = preview ?? clip, format = (us: number) => `${(us / 1e6).toFixed(2)}s`;
  const title = `${clip.name} · ${label}\n${format(drawn.startUs)} → ${format(drawn.endUs)} · ${clip.keyCount} ${tr("个关键帧", "keyframes")}`;
  return <>
    <div className={`stage-track-row stage-action-row stage-movement-row${props.selected ? " selected" : ""}`}
      data-object-group={clip.kind === "object" ? clip.id : undefined} data-camera-group={clip.kind === "camera" ? clip.id : undefined}
      style={{ "--character-color": props.color ?? "#698baa" } as CSSProperties}>
      <div className="stage-track-label stage-action-label">
        {clip.kind === "camera" ? <Camera size={12} /> : <Route size={12} />}
        <button type="button" className="stage-action-name" title={`${clip.name} · ${label}`} disabled={disabled} data-stage-selection-id={clip.id} onClick={() => props.onSelect()}>{clip.name}</button>
      </div>
      <div className="stage-track-lane stage-action-lane" onPointerDown={event => {
        if (event.button === 0 && !disabled) { const bounds = event.currentTarget.getBoundingClientRect(); props.onSeek(snapTimelineTime((event.clientX - bounds.left) / bounds.width * duration, scene.exportSettings.fps)); }
      }}>
        {ticks.map(tick => <i className="stage-track-gridline" key={tick} style={{ left: `${tick / duration * 100}%` }} />)}
        <div className={`stage-action-bar stage-movement-bar${props.expanded ? " selected" : ""}`}
          data-timeline-id={`movement:${clip.clipId}`} data-timeline-start={drawn.startUs} data-timeline-end={drawn.endUs}
          data-action-event-id={clip.clipId} data-movement-id={clip.id} data-movement-kind={clip.kind}
          style={{ left: `${drawn.startUs / duration * 100}%`, width: `${(drawn.endUs - drawn.startUs) / duration * 100}%`, top: 3 }}>
          <button type="button" className="stage-action-edge start" disabled={locked} {...handlers("start")} title={format(drawn.startUs)} aria-label={`${clip.name} ${tr("调整运动开始时间", "Resize movement start")}`} onClick={event => event.stopPropagation()}>◆</button>
          <button type="button" className="stage-action-body" disabled={locked} {...handlers("move")} title={title}
            onClick={event => { event.stopPropagation(); if (suppressClick.current && event.detail > 0) { suppressClick.current = false; return; } select(); }}
            onKeyDown={event => { if (locked || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
              event.preventDefault(); event.stopPropagation();
              const delta = (event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 10 : 1) * 1e6 / scene.exportSettings.fps;
              void commit(clip, actionEventDragRange(clip, "move", delta, scene.exportSettings.fps));
            }}>{label}</button>
          <button type="button" className="stage-action-edge end" disabled={locked} {...handlers("end")} title={format(drawn.endUs)} aria-label={`${clip.name} ${tr("调整运动结束时间", "Resize movement end")}`} onClick={event => event.stopPropagation()}>◆</button>
        </div>
        <span className="stage-track-playhead" style={{ left: `${Math.min(1, timeUs / duration) * 100}%` }} aria-hidden="true" />
      </div>
    </div>
    {props.expanded && <ActionEventPopover scrollRef={props.scrollRef} objectId={clip.id} eventId={clip.clipId}
      label={tr("编辑运动片段", "Edit movement clip")} onClose={() => props.onExpand(false)}>
      <form className="stage-action-editor" onSubmit={async event => {
        event.preventDefault();
        const startUs = Math.round(Number(draft.start) * 1e6), endUs = Math.round(Number(draft.end) * 1e6);
        if (!draft.start.trim() || !draft.end.trim()) { setMessage(tr("填写开始和结束时间。", "Enter start and end times.")); return; }
        const atTimeUs = props.timeUs;
        if (await commit(clip, { startUs, endUs })) {
          const current = latest.current;
          // A saved edit must not pull focus or the playhead back after another user gesture.
          if (current.expanded) {
            if (current.timeUs === atTimeUs) current.onSeek(startUs);
            current.onExpand(false);
          }
        }
      }}>
        <header className="stage-action-editor-heading"><span>{clip.name} · {label}</span><button type="button" aria-label={tr("关闭运动编辑", "Close movement editor")} onClick={() => props.onExpand(false)}><X size={15} /></button></header>
        <div className="stage-action-time-fields">
          <label>{tr("开始", "Start")}<span><input data-testid="stage-movement-start" aria-label={tr("运动开始秒数", "Movement start seconds")} type="number" min={0} max={86400} step="any" value={draft.start} disabled={locked} onChange={event => setDraft(old => ({ ...old, start: event.target.value }))} />s</span></label>
          <label>{tr("结束", "End")}<span><input data-testid="stage-movement-end" aria-label={tr("运动结束秒数", "Movement end seconds")} type="number" min={0} max={86400} step="any" value={draft.end} disabled={locked} onChange={event => setDraft(old => ({ ...old, end: event.target.value }))} />s</span></label>
        </div>
        <p className="stage-action-error">{tr("整体移动或拉伸这段运动，保留路径形状与机位方向。", "Move or stretch this motion while preserving its path and camera directions.")}</p>
        {message && <p className="stage-action-error" role="status">{message}</p>}
        <footer className="stage-action-editor-actions"><span>{clip.keyCount} {tr("个关键帧", "keyframes")}</span><button type="submit" disabled={locked}>{tr("保存", "Save")}</button></footer>
      </form>
    </ActionEventPopover>}
    {message && !props.expanded && <div className="stage-track-error" role="status">{message}</div>}
  </>;
}
