import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type RefObject } from "react";
import { AudioLines, ChevronDown, ChevronRight, PersonStanding, Plus, Trash2, X } from "lucide-react";
import { characterColors, dialogueSegments, getMotionAsset, newPrevisId, type CharacterActionEvent, type DialogueClip, type DialogueSegment, type PrevisOperation, type SceneDocument } from "@dx/previs";
import { TimelineAlignment, snapTimelineEdges } from "./timeline-alignment";
import { DialogueTimelineClips, dialogueLanes } from "./DialogueTimelineClips";
import type { DialogueWaveforms } from "./dialogue-waveform";
import { ACTION_TIME_LIMIT_US, actionEventDragRange, actionEventLanes, type EventDragPart } from "./action-event-layout";
import { snapTimelineTime } from "./timeline-model";
import { characterActionLabel } from "./action-event-label";
import { actionApexMarker, actionApexTitle } from "./action-apex-marker";
import { ActionApexMarker } from "./ActionApexMarker";
import { ActionEventPopover } from "./ActionEventPopover";
import { MotionReplanEditor } from "./MotionReplanEditor";
import { ActionApexEditor } from "./ActionApexEditor";
import { useAutoSaveFields } from "./use-auto-save-fields";
import type { SelectedWord } from "./DialogueWords";
import { MovementTrack } from "./MovementTrack";
import { movementClip, movementClips, type MovementClip } from "./movement-clips";
import type { TimelineMotionDrop } from "./useTimelineMotionDrop";
import "./character-action-timeline.css";

type Selection = { objectId: string; eventId: string };
type Drag = Selection & {
  pointerId: number; target: HTMLButtonElement; x: number; width: number; duration: number;
  sceneId: string; revision: number; original: CharacterActionEvent; preview: CharacterActionEvent;
  part: EventDragPart; moved: boolean; cleanup: () => void; alignment: TimelineAlignment;
};
type Props = {
  waveforms?: DialogueWaveforms;
  selectedWord?: SelectedWord | null;
  focused?: boolean;
  dialogueDraft?: DialogueClip;
  onCreateDialogue?: (objectId: string, atUs: number, anchor: HTMLElement) => void;
  onEditDialogueText?: (segment: DialogueSegment, anchor: HTMLElement) => void;
  onEditDialogue?: (clipId: string | null, objectId?: string | null) => void;
  selectedDialogueId?: string | null;
  scene: SceneDocument; timeUs: number; duration: number; laneWidth: number; ticks: number[];
  playing: boolean; disabled: boolean; selectedId: string | null; language: string;
  scrollRef: RefObject<HTMLDivElement | null>; ruler: ReactNode;
  onSelectObject: (objectId: string) => void; onSeek: (timeUs: number) => void;
  onApply?: (operations: PrevisOperation[]) => Promise<boolean>;
  selectionRequest?: { id: number; objectId: string; eventId: string };
  onSelectionRequestHandled?: (request: NonNullable<Props["selectionRequest"]>) => void;
  motionDrop?: TimelineMotionDrop;
  selectedCameraId?: string | null;
  onSelectCamera?: (cameraId: string) => void;
  /** Reuse the same clip editor in the normal timeline, including the motion tutorial. */
  editorOnly?: boolean;
};

/** Descriptions and library animations share timed scene events and the Director's operations. */
export function CharacterActionTimeline(props: Props) {
  const { scene, timeUs, duration, laneWidth, ticks, selectedId, playing, disabled, language } = props;
  const tr = (zh: string, en: string) => language === "zh" ? zh : en;
  const [selection, setSelection] = useState<Selection | null>(null);
  const [preview, setPreview] = useState<(Selection & { event: CharacterActionEvent }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [expandedActor, setExpandedActor] = useState<string | null>(null);
  const dialogue = useMemo(() => dialogueSegments(scene, "source"), [scene]);
  const [selectedMovement, setSelectedMovement] = useState<string | null>(null);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  const drag = useRef<Drag | null>(null);
  const latest = useRef(props); latest.current = props;
  const suppressClick = useRef(false);
  const fps = scene.exportSettings.fps;
  const colors = useMemo(() => characterColors(scene.objects), [scene.objects]);
  const subjects = useMemo(() => {
    const all = [
      ...scene.objects.filter(object => object.kind === "character" || !!movementClip(scene, { kind: "object", id: object.id }))
        .map(object => ({ kind: "object" as const, id: object.id, object })),
      ...scene.cameras.filter(camera => !!movementClip(scene, { kind: "camera", id: camera.id }))
        .map(camera => ({ kind: "camera" as const, id: camera.id, object: null })),
    ];
    const selected = (item: typeof all[number]) => item.kind === "object" ? item.id === selectedId : item.id === props.selectedCameraId;
    const visible = props.focused ? all.filter(item => item.kind === "camera" || item.id === selectedId) : all;
    return [...visible.filter(selected), ...visible.filter(item => !selected(item))];
  }, [scene, selectedId, props.selectedCameraId, props.focused]);
  const selectedObject = scene.objects.find(object => object.id === selection?.objectId);
  const selectedEvent = selectedObject?.actionEvents?.find(event => event.id === selection?.eventId);
  const locked = disabled || busy || playing || !props.onApply;

  const release = () => {
    const active = drag.current; drag.current = null;
    if (active) {
      active.cleanup(); active.alignment.clear();
      if (active.target.hasPointerCapture(active.pointerId)) active.target.releasePointerCapture(active.pointerId);
    }
    return active;
  };
  const cancel = () => {
    if (release()) suppressClick.current = true;
    setPreview(null);
  };
  useEffect(() => { cancel(); }, [scene.sceneId, scene.revision, disabled, playing]);
  useEffect(() => { if (disabled) setSelection(null); }, [disabled]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; release(); };
  }, []);
  useEffect(() => {
    if (!selectedEvent) { setSelection(null); return; }
  }, [selectedEvent?.id]);
  useEffect(() => {
    if (selection && selectedId !== selection.objectId) setSelection(null);
  }, [selectedId]);
  useEffect(() => {
    if (!selectedMovement) return;
    const clip = movementClips(scene).find(item => item.clipId === selectedMovement);
    if (!clip || (clip.kind === "object" ? selectedId !== clip.id : props.selectedCameraId !== clip.id)) setSelectedMovement(null);
  }, [scene.sceneId, selectedId, props.selectedCameraId]);
  useEffect(() => {
    const request = props.selectionRequest;
    if (!request) return;
    const event = scene.objects.find(object => object.id === request.objectId)?.actionEvents?.find(item => item.id === request.eventId);
    if (event) choose(request.objectId, event);
    props.onSelectionRequestHandled?.(request);
  }, [props.selectionRequest, scene.sceneId]);

  const commit = async (operations: PrevisOperation[], expectedScene = scene) => {
    const current = latest.current;
    if (!mounted.current || busyRef.current || current.disabled || current.playing || !current.onApply ||
      current.scene.sceneId !== expectedScene.sceneId || current.scene.revision !== expectedScene.revision) return false;
    busyRef.current = true; setBusy(true); setMessage("");
    try {
      const result = await current.onApply(operations);
      if (!result && mounted.current) setMessage(tr("未保存，请检查当前场次后重试。", "Not saved. Check the current scene and try again."));
      return result;
    } catch (error) { if (mounted.current) setMessage(String(error)); return false; }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };
  const fields = useAutoSaveFields(`${scene.sceneId}:${selection?.objectId}:${selectedEvent?.id}`, {
    description: selectedEvent?.description ?? "", start: String((selectedEvent?.startUs ?? 0) / 1e6),
    end: String((selectedEvent?.endUs ?? 1_000_000) / 1e6), playback: selectedEvent?.motion?.playback ?? "loop", speed: String(selectedEvent?.motion?.speed ?? 1),
  }, locked, async value => {
    if (!selectedEvent || !selection) return false;
    const startUs = Math.round(Number(value.start) * 1e6), endUs = Math.round(Number(value.end) * 1e6);
    if (!value.start.trim() || !value.end.trim() || !Number.isFinite(startUs) || !Number.isFinite(endUs) || startUs < 0 || endUs > ACTION_TIME_LIMIT_US || startUs >= endUs || !value.description.trim()) {
      setMessage(tr("填写动作描述，并设置有效的开始、结束时间。", "Enter a description and a valid start/end range.")); return false;
    }
    const speed = value.playback === "stretch" ? 1 : Number(value.speed);
    if (selectedEvent.motion && ((value.playback === "loop" && !value.speed.trim()) || !Number.isFinite(speed) || speed < 0.1 || speed > 4)) {
      setMessage(tr("动作速度需为 0.1–4 倍。", "Animation speed must be 0.1–4×.")); return false;
    }
    const patch: Partial<Omit<CharacterActionEvent, "id">> = {};
    if (startUs !== selectedEvent.startUs) patch.startUs = startUs;
    if (endUs !== selectedEvent.endUs) patch.endUs = endUs;
    if (value.description.trim() !== selectedEvent.description) patch.description = value.description.trim();
    if (selectedEvent.motion && (selectedEvent.motion.playback !== value.playback || selectedEvent.motion.speed !== speed))
      patch.motion = { ...selectedEvent.motion, playback: value.playback, speed };
    if (!Object.keys(patch).length) return true;
    return commit([{ op: "actionEvent.update", objectId: selection.objectId, eventId: selection.eventId, patch }]);
  });
  const draft = fields.value;
  const closeEditor = () => { void fields.flush(); setSelection(null); setMessage(""); };
  const choose = (objectId: string, event: CharacterActionEvent) => {
    setExpandedActor(objectId);
    setSelectedMovement(null);
    props.onSelectObject(objectId); props.onSeek(event.startUs);
    setSelection({ objectId, eventId: event.id });
    setMessage("");
  };
  const add = async (objectId: string, at: number) => {
    if (locked) return;
    const context = { selectedId: props.selectedId, timeUs: props.timeUs };
    const startUs = Math.min(ACTION_TIME_LIMIT_US - 1_000_000, snapTimelineTime(at, fps));
    const event: CharacterActionEvent = { id: newPrevisId(), startUs, endUs: startUs + 1_000_000, description: tr("新动作事件", "New action event") };
    if (await commit([{ op: "actionEvent.add", objectId, event }])) {
      // Save the event, but do not replace a newer selection, seek or playback gesture.
      const current = latest.current;
      if (mounted.current && current.scene.sceneId === scene.sceneId && !current.playing &&
        current.selectedId === context.selectedId && current.timeUs === context.timeUs) choose(objectId, event);
    }
  };
  const start = (pointer: PointerEvent<HTMLButtonElement>, objectId: string, event: CharacterActionEvent, part: EventDragPart) => {
    pointer.stopPropagation(); suppressClick.current = false;
    if (locked || pointer.button !== 0 || !pointer.isPrimary) return;
    const lane = pointer.currentTarget.closest<HTMLElement>(".stage-track-lane");
    if (!lane) return;
    pointer.preventDefault();
    // Keep row ordering stable until pointer capture is released.
    props.onSeek(event.startUs);
    pointer.currentTarget.focus({ preventScroll: true });
    pointer.currentTarget.setPointerCapture(pointer.pointerId);
    const owner = pointer.currentTarget.ownerDocument, window = owner.defaultView;
    const hidden = () => { if (owner.hidden) cancel(); };
    const escape = (key: KeyboardEvent) => { if (key.key === "Escape") { key.preventDefault(); key.stopPropagation(); cancel(); } };
    window?.addEventListener("blur", cancel);
    owner.addEventListener("visibilitychange", hidden);
    owner.addEventListener("keydown", escape, true);
    drag.current = { objectId, eventId: event.id, pointerId: pointer.pointerId, target: pointer.currentTarget,
      x: pointer.clientX, width: lane.getBoundingClientRect().width, duration, sceneId: scene.sceneId, revision: scene.revision,
      original: event, preview: event, part, moved: false,
      alignment: new TimelineAlignment(pointer.currentTarget, `action:${objectId}:${event.id}`),
      cleanup: () => { window?.removeEventListener("blur", cancel); owner.removeEventListener("visibilitychange", hidden); owner.removeEventListener("keydown", escape, true); },
    };
  };
  const move = (pointer: PointerEvent<HTMLButtonElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== pointer.pointerId) return;
    const delta = pointer.clientX - active.x;
    active.moved ||= Math.abs(delta) > 3;
    if (!active.moved) return;
    const range = actionEventDragRange(active.original, active.part, delta / active.width * active.duration, fps,
      pointer.altKey ? [] : active.alignment.targets, 6 / active.width * active.duration);
    active.preview = { ...active.original, ...range };
    active.alignment.show(pointer.altKey ? null : snapTimelineEdges(range.startUs, range.endUs, active.part, active.alignment.targets, 1).guideUs, duration);
    setPreview({ objectId: active.objectId, eventId: active.eventId, event: active.preview });
  };
  const finish = (pointer: PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.pointerId !== pointer.pointerId) return;
    const active = release(); setPreview(null);
    if (!active || active.sceneId !== scene.sceneId || active.revision !== scene.revision) return;
    if (!active.moved) { choose(active.objectId, active.preview); return; }
    props.onSelectObject(active.objectId); props.onSeek(active.preview.startUs);
    suppressClick.current = true;
    if (active.preview.startUs === active.original.startUs && active.preview.endUs === active.original.endUs) return;
    void commit([{ op: "actionEvent.update", objectId: active.objectId, eventId: active.eventId,
      patch: { startUs: active.preview.startUs, endUs: active.preview.endUs } }]);
  };
  const format = (value: number) => `${(value / 1e6).toFixed(2)}s`;
  const handles = (objectId: string, event: CharacterActionEvent, part: EventDragPart) => ({
    onPointerDown: (pointer: PointerEvent<HTMLButtonElement>) => start(pointer, objectId, event, part),
    onPointerMove: move, onPointerUp: finish, onPointerCancel: cancel, onLostPointerCapture: cancel,
  });
  const renderMovement = (clip: MovementClip) => <MovementTrack key={clip.clipId} scene={scene} clip={clip}
    duration={duration} timeUs={timeUs} ticks={ticks} color={colors[clip.id]} language={language}
    selected={clip.kind === "object" ? selectedId === clip.id : props.selectedCameraId === clip.id}
    expanded={selectedMovement === clip.clipId} disabled={disabled || playing || busy} scrollRef={props.scrollRef}
    onApply={props.onApply} onSeek={props.onSeek}
    onSelect={() => { setSelection(null); if (clip.kind === "camera") props.onSelectCamera?.(clip.id); else props.onSelectObject(clip.id); }}
    onExpand={open => setSelectedMovement(open ? clip.clipId : null)} />;
  return <>
    {!props.editorOnly && <div className="stage-track-scroll stage-action-scroll" ref={props.scrollRef}>
      <div className="stage-track-grid" style={{ width: laneWidth + 174 }}>
        {props.ruler}
        {subjects.map(subject => {
          const movement = movementClip(scene, subject);
          if (subject.kind === "camera" || subject.object?.kind !== "character") return movement ? renderMovement(movement) : null;
          const object = subject.object;
          const events = actionEventLanes(object.actionEvents ?? []);
          const rowCount = Math.max(1, ...events.map(item => item.lane + 1));
          const spoken = dialogue.filter(segment => segment.clip.objectId === object.id);
          const draft = props.dialogueDraft?.objectId === object.id ? props.dialogueDraft : undefined;
          const draftClip = draft ? <span className="stage-dialogue-draft" style={{ left: `${draft.startUs / duration * 100}%`, width: `${draft.durationUs / duration * 100}%` }}>{tr("新建对白", "New dialogue")}</span> : null;
          const audio = (expanded: boolean) => <DialogueTimelineClips scene={scene} segments={spoken} duration={duration} clock="source"
            waveforms={props.waveforms}
            color={colors[object.id]} expanded={expanded} disabled={locked} selectedId={props.selectedDialogueId}
            language={language} onApply={props.onApply} onError={setMessage} onEditText={props.onEditDialogueText}
            onSelect={id => { setExpandedActor(object.id); props.onSelectObject(object.id); props.onEditDialogue?.(id, object.id); }} />;
          if (expandedActor !== object.id) return <div className="stage-track-row stage-track-object" key={object.id} data-object-group={object.id}>
            <div className="stage-track-label"><div className="stage-track-object-heading">
              <button type="button" className="stage-track-expand" aria-expanded={false} aria-label={`${tr("展开", "Expand")} ${object.name}`} onClick={() => setExpandedActor(object.id)}><ChevronRight size={13} /></button>
              <i className="stage-character-dot" style={{ background: colors[object.id] }} aria-hidden="true" />
              <button type="button" className="stage-track-object-name" onClick={() => props.onSelectObject(object.id)}>{object.name}</button>
              <button type="button" disabled={locked} aria-label={`${object.name} ${tr("添加对白", "Add dialogue")}`} onClick={event => props.onCreateDialogue ? props.onCreateDialogue(object.id, timeUs, event.currentTarget) : props.onEditDialogue?.(null, object.id)}><AudioLines size={13} /></button>
            </div></div>
            <div className="stage-track-lane" style={{ minHeight: spoken.length || draft ? 54 : Math.max(30, rowCount * 26) }} {...props.motionDrop?.handlers(object.id)}>
              {spoken.length || draft ? <>{audio(false)}{draftClip}{events.map(({ event }) => {
                const apex = actionApexMarker(scene, event);
                const title = `${characterActionLabel(event, language)}${apex ? `\n${actionApexTitle(apex, language)}` : ""}`;
                return <button type="button" key={event.id} className="stage-action-summary" title={title} aria-label={title}
                  data-timeline-id={`action:${object.id}:${event.id}`} data-timeline-start={event.startUs} data-timeline-end={event.endUs}
                  style={{ left: `${event.startUs / duration * 100}%`, width: `${(event.endUs - event.startUs) / duration * 100}%`, "--character-color": colors[object.id] } as CSSProperties}
                  onClick={() => choose(object.id, event)}><ActionApexMarker marker={apex} language={language} /></button>;
              })}</> : events.map(({ event, lane }) => {
                const apex = actionApexMarker(scene, event);
                const label = characterActionLabel(event, language), title = `${label}${apex ? `\n${actionApexTitle(apex, language)}` : ""}`;
                return <button type="button" key={event.id} className="stage-track-clip" title={title} aria-label={title}
                data-timeline-id={`action:${object.id}:${event.id}`} data-timeline-start={event.startUs} data-timeline-end={event.endUs}
                style={{ left: `${event.startUs / duration * 100}%`, width: `${(event.endUs - event.startUs) / duration * 100}%`, top: lane * 26 + 3, bottom: "auto", height: 22 }}
                onClick={() => choose(object.id, event)}>{label}<ActionApexMarker marker={apex} language={language} /></button>;
              })}
              {!spoken.length && !events.length && !draft && <span className="stage-dialogue-empty">{tr("展开添加对白或动作", "Expand to add dialogue or action")}</span>}
              <span className="stage-track-playhead" style={{ left: `${Math.min(1, timeUs / duration) * 100}%` }} aria-hidden="true" />
              {props.motionDrop?.preview(object.id)}
            </div>
          </div>;
          return <Fragment key={object.id}><div className={`stage-track-row stage-action-row${object.id === selectedId ? " selected" : ""}`}
            data-object-group={object.id} style={{ "--character-color": colors[object.id] } as CSSProperties}>
            <div className="stage-track-label stage-action-label">
              <button type="button" className="stage-track-expand" aria-expanded={true} aria-label={`${tr("收起", "Collapse")} ${object.name}`} onClick={() => setExpandedActor(null)}><ChevronDown size={13} /></button>
              <i className="stage-character-dot" aria-hidden="true" />
              <button type="button" className="stage-action-name" title={object.name} disabled={disabled}
                data-stage-selection-id={object.id} onClick={() => props.onSelectObject(object.id)}>{object.name}</button>
              <button type="button" className="stage-action-add" aria-label={`${object.name} ${tr("添加动作事件", "Add action event")}`} title={tr("在当前时间添加动作事件", "Add an action event at the current time")} disabled={locked} onClick={() => void add(object.id, timeUs)}><Plus size={12} /></button>
            </div>
            <div className="stage-track-lane stage-action-lane" style={{ height: rowCount * 26 }} {...props.motionDrop?.handlers(object.id)}
              onPointerDown={pointer => { if (pointer.button === 0 && !disabled) { const bounds = pointer.currentTarget.getBoundingClientRect(); props.onSeek(snapTimelineTime((pointer.clientX - bounds.left) / bounds.width * duration, fps)); } }}
              onDoubleClick={pointer => { if (locked) return; const bounds = pointer.currentTarget.getBoundingClientRect(); void add(object.id, (pointer.clientX - bounds.left) / bounds.width * duration); }}>
              {ticks.map(tick => <i className="stage-track-gridline" key={tick} style={{ left: `${tick / duration * 100}%` }} />)}
              {events.map(({ event, lane }) => {
                const drawn = preview?.objectId === object.id && preview.eventId === event.id ? preview.event : event;
                const selected = selection?.objectId === object.id && selection.eventId === event.id;
                const label = characterActionLabel(event, language);
                const apex = actionApexMarker(scene, event, drawn);
                const title = `${object.name} · ${label}\n${format(drawn.startUs)} → ${format(drawn.endUs)}${apex ? `\n${actionApexTitle(apex, language)}` : ""}`;
                return <div className={`stage-action-bar${selected ? " selected" : ""}${event.motion ? " has-motion" : ""}`} key={event.id} data-action-event-id={event.id} data-motion-asset-id={event.motion?.assetId}
                  data-timeline-id={`action:${object.id}:${event.id}`} data-timeline-start={drawn.startUs} data-timeline-end={drawn.endUs}
                  onDoubleClick={pointer => pointer.stopPropagation()} style={{ left: `${drawn.startUs / duration * 100}%`, width: `${(drawn.endUs - drawn.startUs) / duration * 100}%`, top: lane * 26 + 3 }}>
                  <button type="button" className="stage-action-edge start" disabled={locked} aria-label={`${object.name} ${tr("调整动作开始时间", "Resize action start")}`} title={format(drawn.startUs)} {...handles(object.id, event, "start")} onClick={pointer => pointer.stopPropagation()}>◆</button>
                  <button type="button" className="stage-action-body" title={title} disabled={disabled || busy} aria-pressed={selected} {...handles(object.id, event, "move")}
                    onDoubleClick={pointer => pointer.stopPropagation()}
                    onClick={pointer => { pointer.stopPropagation(); if (suppressClick.current && pointer.detail > 0) { suppressClick.current = false; return; } choose(object.id, event); }}
                    onKeyDown={key => {
                      if (locked || (key.key !== "ArrowLeft" && key.key !== "ArrowRight")) return;
                      key.preventDefault(); key.stopPropagation();
                      const range = actionEventDragRange(event, "move", (key.key === "ArrowLeft" ? -1 : 1) * (key.shiftKey ? 10 : 1) * 1e6 / fps, fps);
                      void commit([{ op: "actionEvent.update", objectId: object.id, eventId: event.id, patch: range }]);
                    }}>{event.motion && <PersonStanding size={12} aria-hidden="true" />}{label}</button>
                  <button type="button" className="stage-action-edge end" disabled={locked} aria-label={`${object.name} ${tr("调整动作结束时间", "Resize action end")}`} title={format(drawn.endUs)} {...handles(object.id, event, "end")} onClick={pointer => pointer.stopPropagation()}>◆</button>
                  <ActionApexMarker marker={apex} language={language} />
                </div>;
              })}
              {!events.length && <span className="stage-action-empty">{tr("双击添加动作事件", "Double-click to add an action event")}</span>}
              <span className="stage-track-playhead" style={{ left: `${Math.min(1, timeUs / duration) * 100}%` }} aria-hidden="true" />
              {props.motionDrop?.preview(object.id)}
            </div>
          </div><div className="stage-track-row stage-track-channel">
            <div className="stage-track-label"><button type="button" disabled={locked} onClick={event => props.onCreateDialogue ? props.onCreateDialogue(object.id, timeUs, event.currentTarget) : props.onEditDialogue?.(null, object.id)}>{tr("对白", "Dialogue")} ＋</button></div>
            <div className="stage-track-lane" style={{ minHeight: Math.max(1, ...dialogueLanes(spoken).map(item => item.lane + 1)) * 44 + 6 }}
              onDoubleClick={event => { if (locked || event.target !== event.currentTarget) return; const bounds = event.currentTarget.getBoundingClientRect();
                props.onCreateDialogue?.(object.id, snapTimelineTime((event.clientX - bounds.left) / bounds.width * duration, fps), event.currentTarget); }}>
              {audio(true)}{draftClip}<span className="stage-track-playhead" style={{ left: `${Math.min(1, timeUs / duration) * 100}%` }} aria-hidden="true" />
            </div>
          </div>{movement && renderMovement(movement)}</Fragment>;
        })}
        {!subjects.length && <p className="stage-track-empty">{tr("添加角色、规划动线或机位关键帧后，可在这里统一编排运动。", "Add characters, object paths or camera keyframes to arrange motion here.")}</p>}
      </div>
    </div>}
    {selectedEvent && selection && <ActionEventPopover scrollRef={props.scrollRef} objectId={selection.objectId} eventId={selection.eventId}
      label={tr("编辑动作事件", "Edit action event")} onClose={closeEditor}>
      <form noValidate className="stage-action-editor" onSubmit={event => { event.preventDefault(); void fields.flush(); }}>
      <header className="stage-action-editor-heading"><span>{selectedObject?.name}</span>
        <button type="button" aria-label={tr("收起动作编辑", "Close action editor")} onClick={closeEditor}><X size={15} /></button>
      </header>
      <label className="stage-action-description"><span>{tr("事件描述", "Event description")}</span><textarea rows={2} aria-label={tr("动作事件描述", "Action event description")} value={draft.description} maxLength={2000} disabled={locked}
        onBlur={() => void fields.flush()} onCompositionStart={fields.pause} onCompositionEnd={event => fields.change({ ...draft, description: event.currentTarget.value })}
        onChange={event => { fields.change({ ...draft, description: event.target.value }); if ((event.nativeEvent as InputEvent).isComposing) fields.pause(); }} /></label>
      <div className="stage-action-time-fields">
        <label>{tr("开始", "Start")}<span><input type="number" min={0} max={86400} step="any" aria-label={tr("动作开始秒数", "Action start seconds")} value={draft.start} disabled={locked} onBlur={() => void fields.flush()} onChange={event => fields.change({ ...draft, start: event.target.value })} />s</span></label>
        <label>{tr("结束", "End")}<span><input type="number" min={0} max={86400} step="any" aria-label={tr("动作结束秒数", "Action end seconds")} value={draft.end} disabled={locked} onBlur={() => void fields.flush()} onChange={event => fields.change({ ...draft, end: event.target.value })} />s</span></label>
      </div>
      {selectedEvent.motion && <>
        <div className="stage-action-asset"><span>{tr("动作", "Animation")}</span><strong>{(() => {
          const asset = getMotionAsset(selectedEvent.motion.assetId);
          return asset ? tr(asset.nameZh, asset.name) : selectedEvent.motion.assetId;
        })()}</strong></div>
        <label>{tr("播放", "Playback")}<select aria-label={tr("片段播放方式", "Clip playback")} value={draft.playback} disabled={locked}
          onChange={event => fields.change({ ...draft, playback: event.target.value as "loop" | "stretch" }, true)}>
          <option value="loop">{tr("循环", "Loop")}</option><option value="stretch">{tr("单次适配时长", "Fit one cycle")}</option>
        </select></label>
        {draft.playback === "loop" && <label>{tr("速度", "Speed")}<span><input type="number" aria-label={tr("片段播放速度", "Clip playback speed")} min={0.1} max={4} step={0.1} value={draft.speed} disabled={locked}
          onBlur={() => void fields.flush()} onChange={event => fields.change({ ...draft, speed: event.target.value })} />×</span></label>}
      </>}
      <ActionApexEditor scene={scene} objectId={selection.objectId} event={selectedEvent} timeUs={timeUs} language={language}
        disabled={locked} selectedWord={props.selectedWord} onSeek={props.onSeek} onApply={commit} />
      <MotionReplanEditor scene={scene} objectId={selection.objectId} event={selectedEvent} language={language} disabled={locked} />
      {message && <p className="stage-action-error" role="status">{message}</p>}
      <footer className="stage-action-editor-actions">
      <button type="button" disabled={locked} aria-label={tr("删除动作事件", "Delete action event")} onClick={async () => {
        if (await commit([{ op: "actionEvent.delete", objectId: selection.objectId, eventId: selection.eventId }])) setSelection(null);
      }}><Trash2 size={14} /></button>
      <span role="status">{busy || fields.busy ? tr("正在保存…", "Saving…") : tr("修改自动保存 · 可撤销", "Changes save automatically · Undo available")}</span>
      </footer>
    </form></ActionEventPopover>}
    {message && !selectedEvent && <div className="stage-track-error" role="status">{message}</div>}
  </>;
}
