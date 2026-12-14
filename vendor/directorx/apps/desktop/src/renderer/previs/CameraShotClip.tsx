import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import type { PrevisOperation, SceneDocument, Shot } from "@dx/previs";
import { ActionEventPopover } from "./ActionEventPopover";
import { actionEventDragRange, type EventDragPart } from "./action-event-layout";
import { TimelineAlignment } from "./timeline-alignment";

/** A regular authored camera-use event, shared by templates and user-created shots. */
export function CameraShotClip(props: {
  scene: SceneDocument; shot: Shot; duration: number; language: string; disabled: boolean;
  selected: boolean; scrollRef: RefObject<HTMLDivElement | null>;
  onSelect(): void; onApply?(operations: PrevisOperation[]): Promise<boolean>;
}) {
  const { shot } = props, tr = (zh: string, en: string) => props.language === "zh" ? zh : en;
  const [editing, setEditing] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [draft, setDraft] = useState(shot);
  const [preview, setPreview] = useState<{ startUs: number; endUs: number } | null>(null);
  const active = useRef<{ x: number; width: number; part: EventDragPart; pointerId: number; target: HTMLButtonElement;
    range: { startUs: number; endUs: number }; moved: boolean; alignment: TimelineAlignment } | null>(null);
  const suppress = useRef(false);
  const release = () => {
    const drag = active.current; active.current = null;
    drag?.alignment.clear();
    if (drag?.target.hasPointerCapture(drag.pointerId)) drag.target.releasePointerCapture(drag.pointerId);
    return drag;
  };
  const cancel = () => { release(); setPreview(null); };
  useEffect(() => { cancel(); setDraft(shot); }, [props.scene.revision, props.disabled]);
  useEffect(() => {
    const owner = props.scrollRef.current?.ownerDocument, view = owner?.defaultView;
    const hidden = () => { if (owner?.hidden) cancel(); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && active.current) { event.preventDefault(); event.stopPropagation(); cancel(); } };
    view?.addEventListener("blur", cancel); owner?.addEventListener("visibilitychange", hidden); owner?.addEventListener("keydown", escape, true);
    return () => { release(); view?.removeEventListener("blur", cancel); owner?.removeEventListener("visibilitychange", hidden); owner?.removeEventListener("keydown", escape, true); };
  }, [props.scrollRef.current?.ownerDocument]);
  const apply = async (operations: PrevisOperation[]) => {
    if (busy || props.disabled || !props.onApply) return false;
    setBusy(true); setError("");
    try { const saved = await props.onApply(operations); if (!saved) setError(tr("未能保存，请重试。", "Could not save. Please retry.")); return saved; }
    catch (cause) { setError(String(cause)); return false; }
    finally { setBusy(false); setPreview(null); }
  };
  const handles = (part: EventDragPart) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      event.stopPropagation(); suppress.current = false;
      if (event.button !== 0 || busy || props.disabled) return;
      event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
      active.current = { x: event.clientX, width: event.currentTarget.closest(".stage-track-lane")!.getBoundingClientRect().width,
        pointerId: event.pointerId, target: event.currentTarget, part, moved: false,
        range: { startUs: shot.inUs, endUs: shot.outUs }, alignment: new TimelineAlignment(event.currentTarget, "shot:" + shot.id) };
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      const drag = active.current; if (!drag || drag.pointerId !== event.pointerId) return;
      drag.moved ||= Math.abs(event.clientX - drag.x) > 3; if (!drag.moved) return;
      drag.range = actionEventDragRange({ startUs: shot.inUs, endUs: shot.outUs }, part,
        (event.clientX - drag.x) / drag.width * props.duration, props.scene.exportSettings.fps,
        event.altKey ? [] : drag.alignment.targets, 6 / drag.width * props.duration);
      const edge = [drag.range.startUs, drag.range.endUs].find(t => drag.alignment.targets.some(x => Math.abs(x - t) < 2));
      drag.alignment.show(event.altKey ? null : edge ?? null, props.duration); setPreview(drag.range);
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      event.stopPropagation(); const drag = release(); if (!drag?.moved) return;
      suppress.current = true;
      void apply([{ op: "shot.update", shotId: shot.id, patch: { inUs: drag.range.startUs, outUs: drag.range.endUs, speed: 1 } }]);
    },
    onPointerCancel: cancel, onLostPointerCapture: () => { if (active.current) cancel(); },
  });
  const start = preview?.startUs ?? shot.inUs, end = preview?.endUs ?? shot.outUs;
  const open = () => { if (busy || props.disabled) return; props.onSelect(); setDraft(shot); setEditing(true); };
  return <>
    <div className={`stage-track-motion stage-camera-shot${props.selected ? " selected" : ""}`} data-action-event-id={shot.id} data-timeline-id={"shot:" + shot.id}
      data-timeline-start={start} data-timeline-end={end}
      style={{ left: start / props.duration * 100 + "%", width: (end - start) / props.duration * 100 + "%", top: 3 }}
      title={tr("镜头事件 · 拖动移动，两端调整时长，单击编辑", "Camera event · drag to move, resize edges, click to edit")}
      onContextMenu={event => { event.preventDefault(); open(); }}>
      <button type="button" className="stage-track-motion-edge start" aria-label={tr("调整镜头开始", "Resize camera event start")} disabled={busy || props.disabled} {...handles("start")} />
      <button type="button" className="stage-track-motion-body" disabled={busy || props.disabled} {...handles("move")}
        onClick={() => { if (suppress.current) { suppress.current = false; return; } open(); }}>{shot.name}</button>
      <button type="button" className="stage-track-motion-edge end" aria-label={tr("调整镜头结束", "Resize camera event end")} disabled={busy || props.disabled} {...handles("end")} />
    </div>
    {editing && <ActionEventPopover scrollRef={props.scrollRef} objectId={shot.cameraId} eventId={shot.id}
      label={tr("镜头事件", "Camera event")} onClose={() => setEditing(false)}>
      <div className="stage-action-editor-heading"><strong>{tr("镜头事件", "Camera event")}</strong><button onClick={() => setEditing(false)}>{tr("关闭", "Close")}</button></div>
      <label>{tr("名称", "Name")}<input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
      <label>{tr("相机", "Camera")}<select value={draft.cameraId} onChange={e => setDraft({ ...draft, cameraId: e.target.value })}>
        {props.scene.cameras.map(camera => <option key={camera.id} value={camera.id}>{camera.name}</option>)}</select></label>
      <label>{tr("开始 / 秒", "Start / s")}<input type="number" min={0} step={.01} value={draft.inUs / 1e6} onChange={e => setDraft({ ...draft, inUs: Math.round(+e.target.value * 1e6) })} /></label>
      <label>{tr("结束 / 秒", "End / s")}<input type="number" min={0} step={.01} value={draft.outUs / 1e6} onChange={e => setDraft({ ...draft, outUs: Math.round(+e.target.value * 1e6) })} /></label>
      <p>{tr("指定这一段使用哪台相机；运动路径在对应的运镜轨道编辑。重叠时使用开始较晚的镜头。", "Choose the camera for this interval; edit its path on the camera motion track. Later-starting events take priority when overlapping.")}</p>
      <button disabled={busy || draft.inUs < 0 || draft.outUs <= draft.inUs} onClick={async () => {
        if (await apply([{ op: "shot.update", shotId: shot.id, patch: { name: draft.name, cameraId: draft.cameraId, inUs: draft.inUs, outUs: draft.outUs, speed: 1 } }])) setEditing(false);
      }}>{tr("保存", "Save")}</button>
      <button disabled={busy} onClick={() => void apply([{ op: "shot.delete", shotId: shot.id }])}>{tr("删除镜头事件", "Delete camera event")}</button>
      {error && <p role="alert">{error}</p>}
    </ActionEventPopover>}
  </>;
}
