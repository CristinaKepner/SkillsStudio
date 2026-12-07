import { useEffect, useRef, useState, type PointerEvent } from "react";
import { PersonStanding } from "lucide-react";
import type { CharacterActionEvent, PrevisOperation, SceneDocument } from "@dx/previs";
import type { EventDragPart } from "./action-event-layout";
import { characterActionLabel } from "./action-event-label";
import { TimelineAlignment, snapTimelineEdges } from "./timeline-alignment";
import { timelineActionDragRange, timelineActionRange, type TimelineMotionClip } from "./timeline-model";
import { actionApexMarker, actionApexTitle } from "./action-apex-marker";
import { ActionApexMarker } from "./ActionApexMarker";

type Range = Pick<CharacterActionEvent, "startUs" | "endUs">;
type Props = {
  scene: SceneDocument; objectId: string; event: CharacterActionEvent; clip: TimelineMotionClip;
  duration: number; color?: string; language: string; disabled: boolean; playing: boolean; summary?: boolean;
  onApply?: (operations: PrevisOperation[]) => Promise<boolean>;
  onSelect: () => void;
  onEdit: () => void;
  onError: (message: string) => void;
};
type Drag = {
  pointerId: number; target: HTMLButtonElement; x: number; width: number; duration: number;
  scene: SceneDocument; original: CharacterActionEvent; preview: Range; part: EventDragPart;
  moved: boolean; cleanup: () => void; alignment: TimelineAlignment;
};

/** The normal timeline edits source events while displaying each trimmed program occurrence. */
export function TimelineActionClip(props: Props) {
  const { scene, objectId, event, clip, duration, language, disabled, playing } = props;
  const tr = (zh: string, en: string) => language === "zh" ? zh : en;
  const [preview, setPreview] = useState<Range | null>(null);
  const [busy, setBusy] = useState(false);
  const drag = useRef<Drag | null>(null), suppressClick = useRef(false), mounted = useRef(true), busyRef = useRef(false);
  const latest = useRef(props); latest.current = props;
  const fps = scene.exportSettings.fps;
  const locked = disabled || busy || playing || !props.onApply;
  const release = () => {
    const active = drag.current; drag.current = null;
    if (active) {
      active.cleanup(); active.alignment.clear();
      if (active.target.hasPointerCapture(active.pointerId)) active.target.releasePointerCapture(active.pointerId);
    }
    return active;
  };
  const cancel = () => { if (release()) suppressClick.current = true; setPreview(null); };
  useEffect(() => { cancel(); }, [scene.sceneId, scene.revision, disabled, playing, clip.id, clip.window?.speed, duration]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; release(); };
  }, []);
  const commit = async (range: Range, expectedScene = scene) => {
    const current = latest.current;
    if (!mounted.current || busyRef.current || current.disabled || current.playing || !current.onApply ||
      current.scene.sceneId !== expectedScene.sceneId || current.scene.revision !== expectedScene.revision) return;
    busyRef.current = true; setBusy(true); current.onError("");
    try {
      if (!await current.onApply([{ op: "actionEvent.update", objectId, eventId: event.id, patch: range }]) && mounted.current)
        current.onError(tr("未保存，请检查当前场次后重试。", "Not saved. Check the current scene and try again."));
    } catch (error) { if (mounted.current) current.onError(String(error)); }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };
  const start = (pointer: PointerEvent<HTMLButtonElement>, part: EventDragPart) => {
    pointer.stopPropagation(); suppressClick.current = false;
    if (locked || pointer.button !== 0 || !pointer.isPrimary) return;
    const lane = pointer.currentTarget.closest<HTMLElement>(".stage-track-lane");
    if (!lane) return;
    pointer.preventDefault();
    // Selection reorders tracks, so defer it until pointer capture has been released.
    pointer.currentTarget.focus({ preventScroll: true });
    pointer.currentTarget.setPointerCapture(pointer.pointerId);
    const owner = pointer.currentTarget.ownerDocument, view = owner.defaultView;
    const hidden = () => { if (owner.hidden) cancel(); };
    const escape = (key: KeyboardEvent) => { if (key.key === "Escape") { key.preventDefault(); key.stopPropagation(); cancel(); } };
    view?.addEventListener("blur", cancel); owner.addEventListener("visibilitychange", hidden); owner.addEventListener("keydown", escape, true);
    drag.current = { pointerId: pointer.pointerId, target: pointer.currentTarget, x: pointer.clientX,
      width: lane.getBoundingClientRect().width, duration, scene, original: event, preview: event, part, moved: false,
      alignment: new TimelineAlignment(pointer.currentTarget, `action:${objectId}:${event.id}`),
      cleanup: () => { view?.removeEventListener("blur", cancel); owner.removeEventListener("visibilitychange", hidden); owner.removeEventListener("keydown", escape, true); },
    };
  };
  const move = (pointer: PointerEvent<HTMLButtonElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== pointer.pointerId) return;
    const delta = pointer.clientX - active.x;
    active.moved ||= Math.abs(delta) > 3;
    if (!active.moved) return;
    const targets = active.alignment.targets.map(time => clip.window
      ? clip.window.inUs + (time - clip.window.startUs) * clip.window.speed : time);
    // One displayed program second can cover several source seconds after shot speed is applied.
    active.preview = timelineActionDragRange(active.original, clip.window, active.part, delta / active.width * active.duration,
      fps, pointer.altKey ? [] : targets, 6 / active.width * active.duration);
    const display = timelineActionRange(active.preview, clip.window);
    active.alignment.show(!pointer.altKey && display
      ? snapTimelineEdges(display.timeUs, display.timeUs + display.durationUs, active.part, active.alignment.targets, 1).guideUs : null, duration);
    setPreview(active.preview);
  };
  const finish = (pointer: PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.pointerId !== pointer.pointerId) return;
    const active = release(); setPreview(null);
    if (!active?.moved) return;
    suppressClick.current = true;
    if (active.scene.sceneId !== scene.sceneId || active.scene.revision !== scene.revision || locked) return;
    if (active.original.startUs === active.preview.startUs && active.original.endUs === active.preview.endUs) return;
    props.onSelect();
    void commit(active.preview, active.scene);
  };
  const handles = (part: EventDragPart) => ({
    onPointerDown: (pointer: PointerEvent<HTMLButtonElement>) => start(pointer, part),
    onPointerMove: move, onPointerUp: finish, onPointerCancel: cancel, onLostPointerCapture: cancel,
  });
  const authored = timelineActionRange(event, clip.window)!;
  const drawn = timelineActionRange(preview ?? event, clip.window);
  const label = characterActionLabel(event, language);
  const apex = actionApexMarker(scene, event, preview ?? event, clip.window);
  const format = (value: number) => `${(value / 1e6).toFixed(2)}s`;
  const title = `${label}\n${format((preview ?? event).startUs)} → ${format((preview ?? event).endUs)} · ${tr("拖动调整时间；两端调整时长；单击编辑", "Drag to move; drag edges to resize; click to edit")}${apex ? `\n${actionApexTitle(apex, language)}` : ""}`;
  return <div className={`stage-track-motion${props.summary ? " summary" : ""}${preview ? " dragging" : ""}`}
    data-timeline-id={`action:${objectId}:${event.id}`} data-timeline-start={drawn?.timeUs} data-timeline-end={drawn ? drawn.timeUs + drawn.durationUs : undefined}
    data-motion-event-id={event.motion ? event.id : undefined} data-action-event-id={event.id} data-motion-asset-id={event.motion?.assetId}
    title={title} onDoubleClick={pointer => pointer.stopPropagation()}
    style={{ left: `${(drawn?.timeUs ?? authored.timeUs) / duration * 100}%`, width: `${(drawn?.durationUs ?? 0) / duration * 100}%`,
      top: clip.lane * 26 + 3, background: props.color ?? "var(--raised, #555)", opacity: drawn ? undefined : 0 }}>
    {authored.canResizeStart && <button type="button" className="stage-track-motion-edge start" disabled={locked}
      aria-label={tr("调整动作开始时间", "Resize action start")} title={format((preview ?? event).startUs)}
      {...handles("start")} onClick={pointer => pointer.stopPropagation()} />}
    <button type="button" className="stage-track-motion-body" disabled={disabled || busy || !props.onApply} title={title}
      {...handles("move")} onClick={pointer => {
        pointer.stopPropagation();
        const cancelled = suppressClick.current && pointer.detail > 0;
        suppressClick.current = false;
        if (!cancelled) props.onEdit();
      }} onKeyDown={key => {
        if (locked || (key.key !== "ArrowLeft" && key.key !== "ArrowRight")) return;
        key.preventDefault(); key.stopPropagation();
        const delta = (key.key === "ArrowLeft" ? -1 : 1) * (key.shiftKey ? 10 : 1) * 1e6 / fps;
        void commit(timelineActionDragRange(event, clip.window, "move", delta, fps));
      }}>{event.motion && <PersonStanding size={12} aria-hidden="true" />}<span>{label}</span></button>
    {authored.canResizeEnd && <button type="button" className="stage-track-motion-edge end" disabled={locked}
      aria-label={tr("调整动作结束时间", "Resize action end")} title={format((preview ?? event).endUs)}
      {...handles("end")} onClick={pointer => pointer.stopPropagation()} />}
    <ActionApexMarker marker={apex} language={language} />
  </div>;
}
