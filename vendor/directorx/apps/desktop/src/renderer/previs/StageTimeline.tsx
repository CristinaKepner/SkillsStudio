import { useTimelineControl } from "./agent-view";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AudioLines, ChevronDown, ChevronLeft, ChevronRight, Maximize2, PanelBottom, Pause, Play, Plus } from "lucide-react";
import { characterColors, dialogueSegments, newPrevisId, type DialogueSegment, type PrevisOperation, type SceneDocument } from "@dx/previs";
import type { SelectedWord } from "./DialogueWords";
import { WordTimelineClips } from "./WordTimelineClips";
import "./word-alignment.css";
import { DialogueTimelineClips, dialogueLanes } from "./DialogueTimelineClips";
import type { DialogueWaveforms } from "./dialogue-waveform";
import { DialogueTextPopover, type DialogueTextDraft } from "./DialogueTextPopover";
import "./dialogue.css";
import { useDetachedTimeline } from "./DetachedTimeline";
import { CharacterActionTimeline } from "./CharacterActionTimeline";
import { FrameRateControl } from "./FrameRateControl";
import { TimelineActionClip } from "./TimelineActionClip";
import { CameraShotClip } from "./CameraShotClip";
import { MovementTrack } from "./MovementTrack";
import { HoldDialogueRecording } from "./hold-dialogue-recording";
import { useTimelineMotionDrop } from "./useTimelineMotionDrop";
import { movementClips } from "./movement-clips";
import {
  programFrameForSource, snapTimelineTime, timelineDisplayDurationUs, timelineLastFrame, timelineTracks, timelineRows, timelineTicks,
  type TimelineClock, type TimelineKeyMove, type TimelineMarker, type TimelineRow, type TimelineObjectGroup, type TimelineMotionClip,
} from "./timeline-model";
import "./timeline.css";

export interface StageTimelineProps {
  wordTimingBusy?: boolean;
  waveforms?: DialogueWaveforms;
  selectedWord?: SelectedWord | null;
  onSelectWord?(word: SelectedWord): void;
  onHoldRecordStart?(clipId: string): void;
  onHoldRecordStop?(): void;
  selectedDialogueId?: string | null;
  onEditDialogue?: (clipId: string | null, objectId?: string | null) => void;
  recording?: boolean;
  scene: SceneDocument;
  frame: number;
  timeUs: number;
  playing: boolean;
  clock: TimelineClock;
  playbackClock?: TimelineClock;
  selectedId: string | null;
  selectedShotId: string | null;
  selectedCameraId?: string | null;
  onSelectCamera?: (cameraId: string) => void;
  language: string;
  disabled?: boolean;
  editingLocked?: boolean;
  choreography?: boolean;
  programPreview?: boolean;
  frameRateBusy?: boolean;
  onFrameRateChange?: (fps: number) => void;
  onApplyOperations?: (operations: PrevisOperation[]) => Promise<boolean>;
  proposedPathTimeUs?: number;
  sourceSeekRequest?: { id: number; timeUs: number; objectId: string };
  actionSelectionRequest?: { id: number; objectId: string; eventId: string };
  onEditCharacterAction?: (objectId: string, eventId: string, startUs: number) => void;
  onClockChange: (clock: TimelineClock) => void;
  onTogglePlayback: (clock: TimelineClock) => void;
  onSeekFrame: (frame: number) => void;
  onSeekSourceTime: (timeUs: number) => void;
  onSelectObject: (objectId: string) => void;
  onSelectShot: (shotId: string) => void;
  onMoveKey: (move: TimelineKeyMove) => Promise<boolean> | boolean;
  onAddShot?: () => void;
  onMotionDropped?: () => void;
  onDetachedChange?: (detached: boolean) => void;
  children?: ReactNode;
}
type KeyDrag = {
  marker: TimelineMarker; x: number; timeUs: number; moved: boolean; revision: number;
  target: HTMLButtonElement; pointerId: number;
};
const seconds = (us: number) => (us / 1e6).toFixed(2);
const channelNames = {
  shots: ["机位 / 镜头", "Camera / shots"], position: ["位置 XYZ", "Position XYZ"],
  rotation: ["旋转 XYZ°", "Rotation XYZ°"], scale: ["缩放 XYZ", "Scale XYZ"],
  visibility: ["可见性", "Visibility"], pose: ["人物关节姿态", "Joint pose"], actions: ["动作事件", "Action events"],
};

/** Shared React tree, including the detached window: there is only one editor and one playhead. */
export function StageTimeline(props: StageTimelineProps) {
  const { scene, frame, timeUs, playing, onClockChange: setClock, selectedId, selectedShotId, language, disabled = false, choreography = false } = props;
  const clock = choreography ? "source" : props.clock;
  const tr = (zh: string, en: string) => language === "zh" ? zh : en;
  const [zoom, setZoom] = useState(1);
  const [viewportWidth, setViewportWidth] = useState(760);
  const [keyPreview, setKeyPreview] = useState<KeyDrag | null>(null);
  const [keyDetail, setKeyDetail] = useState<TimelineMarker | null>(null);
  const [actionEditorRequest, setActionEditorRequest] = useState<StageTimelineProps["actionSelectionRequest"]>();
  const [actionEditorWindow, setActionEditorWindow] = useState<TimelineMotionClip["window"]>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [expandedObjects, setExpandedObjects] = useState<Set<string>>(() => new Set());
  const [focused, setFocused] = useState(false);
  const [expandedCameraMotion, setExpandedCameraMotion] = useState<string | null>(null);
  const [textDraft, setTextDraft] = useState<DialogueTextDraft | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const drag = useRef<KeyDrag | null>(null);
  const dragListeners = useRef<(() => void) | null>(null);
  const suppressClick = useRef(false);
  const completedSourceSeek = useRef<string | null>(null);
  const detached = useDetachedTimeline(scene.sceneId, props.onDetachedChange);
  useTimelineControl(control => {
    if (control.action === "status") return {zoom, onlySelected:focused, expandedObjects:[...expandedObjects]};
    if (control.action !== "timeline") throw new Error("unknown-timeline-control");
    if (control.expandedObjects?.some(id => !scene.objects.some(object => object.id === id))) throw new Error("timeline-object-not-found");
    if (control.onlySelected && !selectedId) throw new Error("select-an-object-first");
    if (control.expandedObjects) setExpandedObjects(new Set(control.expandedObjects));
    if (control.onlySelected !== undefined) setFocused(control.onlySelected);
    if (control.zoom !== undefined) { setZoom(control.zoom); if (control.zoom === 1 && scroll.current) scroll.current.scrollLeft = 0; }
    return {accepted:true};
  });
  const fps = scene.exportSettings.fps;
  const rows = useMemo(() => timelineRows(scene, clock), [scene, clock]);
  const colors = useMemo(() => characterColors(scene.objects), [scene.objects]);
  const dialogue = useMemo(() => dialogueSegments(scene, clock), [scene, clock]);
  const tracks = useMemo(() => timelineTracks(rows, scene.objects.find(object => object.id === selectedId)), [rows, scene.objects, selectedId]);
  const duration = timelineDisplayDurationUs(scene, clock, props.proposedPathTimeUs);
  const sourceDuration = timelineDisplayDurationUs(scene, "source", props.proposedPathTimeUs);
  const laneWidth = Math.max(280, viewportWidth - 174) * zoom;
  const ticks = timelineTicks(duration, laneWidth);
  const current = Math.max(0, Math.min(duration, clock === "source" ? timeUs : frame * 1e6 / fps));
  const currentFrame = clock === "source" ? Math.round(timeUs * fps / 1e6) : frame;
  const maxFrame = timelineLastFrame(duration, fps, clock);
  const locked = disabled || busy || !!props.editingLocked;
  const holdCallbacks = useRef(props); holdCallbacks.current = props;
  useEffect(() => {
    if (!props.programPreview || !props.selectedDialogueId) return;
    const owner = detached.mount?.ownerDocument ?? scroll.current?.ownerDocument;
    if (!owner) return;
    const hold = new HoldDialogueRecording(() => holdCallbacks.current.onHoldRecordStart?.(props.selectedDialogueId!),
      () => holdCallbacks.current.onHoldRecordStop?.());
    const down = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.metaKey || event.ctrlKey || event.altKey) return;
      if ((event.target as HTMLElement)?.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      event.preventDefault(); event.stopImmediatePropagation(); hold.press(event.repeat);
    };
    const up = (event: KeyboardEvent) => { if (event.code === "Space") { event.preventDefault(); event.stopImmediatePropagation(); hold.release(); } };
    const stop = () => hold.release();
    const hidden = () => { if (owner.hidden) stop(); };
    owner.addEventListener("keydown", down, true); owner.addEventListener("keyup", up, true);
    owner.defaultView?.addEventListener("blur", stop); owner.addEventListener("visibilitychange", hidden);
    return () => { stop(); owner.removeEventListener("keydown", down, true); owner.removeEventListener("keyup", up, true);
      owner.defaultView?.removeEventListener("blur", stop); owner.removeEventListener("visibilitychange", hidden); };
  }, [props.programPreview, props.selectedDialogueId, scene.sceneId, detached.mount]);
  useEffect(() => { if (!selectedId) setFocused(false); }, [selectedId]);
  useEffect(() => { setTextDraft(null); }, [scene.sceneId, clock, detached.mount, playing]);
  useEffect(() => {
    if (textDraft && !textDraft.creating && !scene.dialogue?.some(clip => clip.id === textDraft.clip.id)) setTextDraft(null);
  }, [scene.revision, textDraft?.clip.id, textDraft?.creating]);
  const createDialogue = (objectId: string | undefined, atUs: number, anchor: HTMLElement) => {
    if (locked || playing || props.recording || !props.onApplyOperations) return;
    const lane = anchor.closest(".stage-track-row")?.querySelector<HTMLElement>(".stage-track-lane") ?? anchor;
    const rect = lane.getBoundingClientRect();
    const startUs = Math.max(0, Math.min(duration - 1e6 / fps, snapTimelineTime(atUs, fps)));
    setTextDraft({ sessionId: newPrevisId(), creating: true, anchor: lane, x: rect.left + startUs / duration * rect.width, y: rect.top,
      clip: { id: newPrevisId(), ...(objectId ? { objectId } : {}), text: "", clock,
        startUs: Math.round(startUs), durationUs: Math.max(1, Math.round(Math.min(3_000_000, duration - startUs))),
        gain: 1, muted: false, spatial: !!objectId, refDistance: 2, rolloff: .5 } });
  };
  const editDialogueText = (segment: DialogueSegment, anchor: HTMLElement) => {
    if (locked || playing || props.recording) return;
    const rect = anchor.getBoundingClientRect();
    setTextDraft({ sessionId: newPrevisId(), creating: false, clip: segment.clip, anchor, x: rect.left + rect.width / 2, y: rect.top });
  };
  const draftClip = (objectId?: string) => textDraft?.creating && textDraft.clip.objectId === objectId
    ? <span className="stage-dialogue-draft" style={{ left: `${textDraft.clip.startUs / duration * 100}%`, width: `${textDraft.clip.durationUs / duration * 100}%` }}>{tr("新建对白", "New dialogue")}</span> : null;
  const motionDrop = useTimelineMotionDrop({ scene, clock, duration, disabled: locked || playing, language,
    selectedId, timeUs, frame, scrollRef: scroll, ownerKey: detached.mount, choreography,
    onApply: props.onApplyOperations,
    onAdded: (objectId, sourceUs, displayUs) => {
      props.onMotionDropped?.();
      props.onSelectObject(objectId);
      if (clock === "source") props.onSeekSourceTime(sourceUs);
      else props.onSeekFrame(Math.round(displayUs * fps / 1e6));
    },
  });
  useEffect(() => {
    if (props.actionSelectionRequest) { setActionEditorWindow(undefined); setActionEditorRequest(props.actionSelectionRequest); }
  }, [props.actionSelectionRequest]);
  // Opening is a one-shot command: mode changes and detached-window remounts must not reselect an old actor.
  const consumeActionRequest = (request: NonNullable<StageTimelineProps["actionSelectionRequest"]>) =>
    setActionEditorRequest(current => current === request ? undefined : current);

  useEffect(() => {
    const target = scroll.current;
    if (!target) return;
    const resize = () => setViewportWidth(target.clientWidth);
    resize();
    const observer = new ResizeObserver(resize); observer.observe(target);
    return () => observer.disconnect();
  }, [detached.mount, choreography]);
  // Reordering should reveal the selected group even after browsing lower tracks.
  // Do not repeat on playback or revisions, and leave the horizontal time range intact.
  useLayoutEffect(() => {
    const host = scroll.current;
    if (!host || (!selectedId && !props.selectedCameraId)) return;
    const target = [...host.querySelectorAll<HTMLElement>("[data-object-group], [data-camera-group]")]
      .find(element => selectedId ? element.dataset.objectGroup === selectedId : element.dataset.cameraGroup === props.selectedCameraId);
    if (!target) return;
    const rulerHeight = host.querySelector<HTMLElement>(".stage-track-ruler")?.getBoundingClientRect().height ?? 0;
    host.scrollTop = Math.max(0, host.scrollTop + target.getBoundingClientRect().top - host.getBoundingClientRect().top - rulerHeight);
  }, [scene.sceneId, selectedId, props.selectedCameraId, detached.mount, choreography]);

  const releaseDrag = () => {
    const active = drag.current; drag.current = null;
    dragListeners.current?.(); dragListeners.current = null;
    if (active?.target.hasPointerCapture(active.pointerId)) active.target.releasePointerCapture(active.pointerId);
    return active;
  };
  const cancelDrag = () => {
    if (releaseDrag()) suppressClick.current = true;
    setKeyPreview(null);
  };
  useEffect(() => { cancelDrag(); }, [scene.sceneId, scene.revision, clock]);
  useEffect(() => () => { releaseDrag(); }, []);
  useEffect(() => {
    if (props.programPreview) setClock("source");
    else if (choreography) setClock("source");
    else if (playing && props.playbackClock) setClock(props.playbackClock);
  }, [props.programPreview, choreography, playing, props.playbackClock]);
  useEffect(() => { if (props.proposedPathTimeUs !== undefined) setClock("source"); }, [props.proposedPathTimeUs !== undefined]);
  useEffect(() => {
    const request = props.sourceSeekRequest;
    if (!request) return;
    setClock("source");
    setExpandedObjects(old => new Set(old).add(request.objectId));
    const sourceRows = timelineRows(scene, "source");
    const row = sourceRows.find(row => row.objectId === request.objectId && row.channel === "position");
    setKeyDetail(row?.markers.find(marker => marker.sourceUs === request.timeUs) ?? null);
  }, [props.sourceSeekRequest?.id, scene.sceneId]);
  useEffect(() => {
    const request = props.sourceSeekRequest, host = scroll.current;
    if (!request || !host || clock !== "source" || !expandedObjects.has(request.objectId)) return;
    const requestStamp = `${scene.sceneId}:${request.id}`;
    if (completedSourceSeek.current === requestStamp) return;
    const ownerWindow = host.ownerDocument.defaultView;
    const frame = ownerWindow?.requestAnimationFrame(() => {
      const target = [...host.querySelectorAll<HTMLButtonElement>("[data-source-key-time]")]
        .find(element => element.dataset.objectId === request.objectId && Number(element.dataset.sourceKeyTime) === request.timeUs);
      if (!target) return;
      const bounds = host.getBoundingClientRect(), keyBounds = target.getBoundingClientRect();
      host.scrollLeft += keyBounds.left - bounds.left - (host.clientWidth + 164) / 2;
      host.scrollTop += keyBounds.top - bounds.top - Math.max(50, host.clientHeight / 2);
      completedSourceSeek.current = requestStamp;
    });
    return () => { if (frame !== undefined) ownerWindow?.cancelAnimationFrame(frame); };
  }, [props.sourceSeekRequest?.id, scene.sceneId, clock, expandedObjects, detached.mount]);

  const toggleObject = (objectId: string) => {
    cancelDrag();
    setExpandedObjects(old => {
      const next = new Set(old);
      if (next.has(objectId)) next.delete(objectId); else { next.clear(); next.add(objectId); }
      return next;
    });
  };

  const seek = (valueUs: number) => {
    if (disabled) return;
    const value = Math.max(0, Math.min(duration, valueUs));
    if (clock === "source") props.onSeekSourceTime(Math.min(sourceDuration, snapTimelineTime(value, fps)));
    else props.onSeekFrame(Math.min(maxFrame, Math.max(0, Math.round(value * fps / 1e6))));
  };
  const selectKey = (marker: TimelineMarker) => {
    if (disabled) return;
    setKeyDetail(marker); props.onSelectObject(marker.objectId);
    if (clock === "source") props.onSeekSourceTime(marker.sourceUs);
    else {
      const outputFrame = programFrameForSource(scene, marker.sourceUs, marker.shotId);
      if (outputFrame !== null) props.onSeekFrame(outputFrame);
      else setMessage(tr("此镜头短于一帧，成片中没有可显示的采样帧。", "This shot has no sampled output frame at the current frame rate."));
    }
  };
  const commitKey = async (marker: TimelineMarker, nextTimeUs: number) => {
    if (locked || nextTimeUs === marker.sourceUs) return;
    setBusy(true); setMessage("");
    try {
      const moved = await props.onMoveKey({ objectId: marker.objectId, kind: marker.kind, fromUs: marker.sourceUs, toUs: nextTimeUs });
      if (moved) { setKeyDetail({ ...marker, sourceUs: nextTimeUs, timeUs: nextTimeUs }); props.onSeekSourceTime(nextTimeUs); }
      else setMessage(tr("未移动关键帧，请检查当前编辑状态。", "The keyframe was not moved. Check the current editing state."));
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  };
  const startKeyDrag = (event: PointerEvent<HTMLButtonElement>, marker: TimelineMarker) => {
    event.stopPropagation();
    suppressClick.current = false;
    if (clock !== "source" || locked || playing || event.button !== 0) return;
    releaseDrag();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { marker, x: event.clientX, timeUs: marker.sourceUs, moved: false, revision: scene.revision,
      target: event.currentTarget, pointerId: event.pointerId };
    const ownerDocument = event.currentTarget.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    const hidden = () => { if (ownerDocument.visibilityState === "hidden") cancelDrag(); };
    ownerWindow?.addEventListener("blur", cancelDrag);
    ownerDocument.addEventListener("visibilitychange", hidden);
    dragListeners.current = () => {
      ownerWindow?.removeEventListener("blur", cancelDrag);
      ownerDocument.removeEventListener("visibilitychange", hidden);
    };
    setKeyPreview(drag.current);
  };
  const moveKeyDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const active = drag.current;
    if (!active) return;
    const offset = event.clientX - active.x;
    active.moved ||= Math.abs(offset) > 3;
    active.timeUs = Math.min(sourceDuration, snapTimelineTime(active.marker.sourceUs + offset / laneWidth * duration, fps));
    setKeyPreview({ ...active });
  };
  const endKeyDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const active = releaseDrag(); setKeyPreview(null);
    if (!active || !active.moved || active.revision !== scene.revision) return;
    suppressClick.current = true;
    props.onSelectObject(active.marker.objectId);
    void commitKey(active.marker, active.timeUs);
  };
  const scrub = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    seek((event.clientX - bounds.left) / bounds.width * duration);
  };
  const switchClock = (next: TimelineClock) => {
    if (next === clock || (props.programPreview && next !== "program")) return;
    if (playing) props.onTogglePlayback(props.playbackClock ?? clock);
    setClock(next); setKeyDetail(null); setMessage("");
  };
  const gridLines = ticks.map(tick => <i className="stage-track-gridline" key={tick} style={{ left: `${tick / duration * 100}%` }} />);
  const playhead = <span className="stage-track-playhead" style={{ left: `${current / duration * 100}%` }} aria-hidden="true" />;
  const pathMarker = clock === "source" && props.proposedPathTimeUs !== undefined ?
    <span className="stage-track-path-time" style={{ left: `${Math.min(1, props.proposedPathTimeUs / duration) * 100}%` }}
      title={`${tr("下一定位点", "Next path point")}: ${seconds(props.proposedPathTimeUs)}s`} /> : null;
  const motionBar = (objectId: string, clip: TimelineMotionClip, summary = false) => {
    const event = scene.objects.find(object => object.id === objectId)?.actionEvents?.find(event => event.id === clip.eventId);
    if (!event) return null;
    return <TimelineActionClip key={clip.id} scene={scene} objectId={objectId} event={event} clip={clip}
      duration={duration} color={colors[objectId]} language={language} disabled={locked || motionDrop.busy} playing={playing}
      summary={summary} onApply={props.onApplyOperations} onError={setMessage}
      onSelect={() => props.onSelectObject(objectId)} onEdit={() => {
        setActionEditorWindow(clip.window);
        setActionEditorRequest(old => ({ id: (old?.id ?? 0) + 1, objectId, eventId: clip.eventId }));
      }} />;
  };
  const actionLaneHeight = (clips: TimelineMotionClip[] = []) => Math.max(1, ...clips.map(clip => clip.lane + 1)) * 26;
  const dialogueClips = (objectId: string | undefined, expanded: boolean) => <DialogueTimelineClips
    scene={scene} clock={clock} waveforms={props.waveforms} onEditText={editDialogueText}
    segments={dialogue.filter(segment => segment.clip.objectId === objectId)} duration={duration} color={objectId ? colors[objectId] : undefined}
    expanded={expanded} disabled={locked || playing || props.recording} selectedId={props.selectedDialogueId}
    language={language} onApply={props.onApplyOperations} onError={setMessage}
    onSelect={id => { if (objectId) { props.onSelectObject(objectId); setExpandedObjects(new Set([objectId])); } props.onEditDialogue?.(id, objectId ?? null); }} />;
  const dialogueRow = (objectId?: string) => {
    const segments = dialogue.filter(segment => segment.clip.objectId === objectId);
    const lanes = dialogueLanes(segments);
    return <div className="stage-track-row stage-track-channel" key={`dialogue:${objectId ?? "narration"}`}>
      <div className="stage-track-label"><button type="button" disabled={locked || playing || props.recording} onClick={event => createDialogue(objectId, current, event.currentTarget)}>
        {objectId ? tr("对白", "Dialogue") : tr("旁白 / 声音", "Narration / sound")} ＋</button></div>
      <div className="stage-track-lane" style={{ minHeight: Math.max(1, ...lanes.map(item => item.lane + 1)) * 44 + 6 }}
        onDoubleClick={event => { if ((event.target as HTMLElement).closest("button")) return; const bounds = event.currentTarget.getBoundingClientRect(); createDialogue(objectId, (event.clientX - bounds.left) / bounds.width * duration, event.currentTarget); }}
        onPointerDown={event => { if (event.button === 0) scrub(event); }}>
        {gridLines}{dialogueClips(objectId, true)}{draftClip(objectId)}{!segments.length && !textDraft?.creating && <span className="stage-dialogue-empty">{tr("双击添加对白", "Double-click to add dialogue")}</span>}{playhead}
      </div>
    </div>;
  };
  const renderRow = (row: TimelineRow, child = false) => <div className={`stage-track-row${child ? " stage-track-channel" : ""}${row.objectId === selectedId ? " selected" : ""}`} key={row.id}
    data-camera-group={row.channel === "shots" ? scene.shots.find(s => s.id === row.clips[0]?.shotId)?.cameraId : undefined}>
          <div className="stage-track-label" title={`${row.name} · ${channelNames[row.channel][language === "zh" ? 0 : 1]}`}>
            {child ? <strong>{channelNames[row.channel][language === "zh" ? 0 : 1]}</strong> : <strong>{row.channel === "shots" && clock === "program" ? tr("成片镜头", "Program shots") : row.name}</strong>}
          </div>
          <div className="stage-track-lane" style={{ minHeight: actionLaneHeight(row.motionClips) }} {...motionDrop.handlers(row.objectId, row.id)} onPointerDown={event => { if (event.button === 0) scrub(event); }}>
            {gridLines}
            {row.clips.map(clip => <CameraShotClip key={clip.shotId} scene={scene} shot={scene.shots.find(s => s.id === clip.shotId)!}
              duration={duration} language={language} disabled={locked || playing || !!props.recording} selected={clip.shotId === selectedShotId}
              scrollRef={scroll} onSelect={() => props.onSelectShot(clip.shotId)} onApply={props.onApplyOperations} />)}
            {row.objectId && row.motionClips?.map(clip => motionBar(row.objectId!, clip))}
            {row.markers.map(marker => {
              const preview = keyPreview?.marker.objectId === marker.objectId && keyPreview.marker.kind === marker.kind && keyPreview.marker.sourceUs === marker.sourceUs;
              const markerTime = preview ? keyPreview.timeUs : marker.timeUs;
              const title = `${row.name} · ${channelNames[row.channel][language === "zh" ? 0 : 1]} · ${seconds(markerTime)}s / ${Math.round(markerTime * fps / 1e6)}f\n${marker.detail}${clock === "program" ? `\n${tr("场次时间", "Source time")}: ${seconds(marker.sourceUs)}s` : ""}`;
              return <button type="button" key={marker.id} className={`stage-track-key${preview ? " dragging" : ""}${keyDetail?.objectId === marker.objectId && keyDetail.kind === marker.kind && keyDetail.sourceUs === marker.sourceUs ? " selected" : ""}`} disabled={locked}
                data-object-id={marker.objectId} data-source-key-time={marker.sourceUs}
                style={{ left: `${markerTime / duration * 100}%` }} title={title} aria-label={title}
                onPointerDown={event => startKeyDrag(event, marker)} onPointerMove={moveKeyDrag} onPointerUp={endKeyDrag}
                onPointerCancel={cancelDrag}
                onLostPointerCapture={cancelDrag}
                onClick={event => {
                  event.stopPropagation();
                  const cancelledPointerClick = suppressClick.current && event.detail > 0;
                  suppressClick.current = false;
                  if (!cancelledPointerClick) selectKey(marker);
                }}
                onKeyDown={event => {
                  if (clock === "source" && !locked && !playing && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
                    event.preventDefault(); event.stopPropagation();
                    void commitKey(marker, snapTimelineTime(marker.sourceUs + (event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 10 : 1) * 1e6 / fps, fps));
                  }
                }}><span aria-hidden="true">◆</span></button>;
            })}
            {playhead}{pathMarker}{row.objectId && motionDrop.preview(row.objectId, row.id)}
          </div>
        </div>;
  const renderObjectGroup = (group: TimelineObjectGroup) => {
    if (focused && selectedId && group.objectId !== selectedId) return null;
    const hasDialogue = dialogue.some(segment => segment.clip.objectId === group.objectId) || !!(textDraft?.creating && textDraft.clip.objectId === group.objectId);
    const expanded = expandedObjects.has(group.objectId);
    const clips = group.rows.flatMap(row => row.motionClips ?? []);
    const separateKeys = clips.length > 0 && group.keys.length > 0;
    const actionHeight = actionLaneHeight(clips);
    return <Fragment key={group.id}>
          <div className={`stage-track-row stage-track-object${group.objectId === selectedId ? " selected" : ""}`} data-object-group={group.objectId}>
            <div className="stage-track-label">
              <div className="stage-track-object-heading">
                <button type="button" className="stage-track-expand" aria-expanded={expanded}
                  aria-label={`${expandedObjects.has(group.objectId) ? tr("收起", "Collapse") : tr("展开", "Expand")} ${group.name}`}
                  onClick={() => toggleObject(group.objectId)}>
                  {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </button>
                {colors[group.objectId] && <i className="stage-character-dot" style={{ background: colors[group.objectId] }} aria-hidden="true" />}
                <button type="button" className="stage-track-object-name" title={`${group.name} · ${group.keys.length} ${tr("个时间点", "key times")}`} disabled={disabled}
                  data-stage-selection-id={group.objectId} onClick={() => props.onSelectObject(group.objectId)}>{group.name}</button>
                {props.onEditDialogue && <button type="button" aria-label={`${group.name} ${tr("添加对白", "Add dialogue")}`} disabled={locked || props.recording}
                  onClick={event => createDialogue(group.objectId, current, event.currentTarget)}><AudioLines size={13} /></button>}
              </div>
            </div>
            <div className="stage-track-lane" style={{ minHeight: expanded ? 26 : hasDialogue ? 54 : actionHeight + (separateKeys ? 12 : 0) }} {...motionDrop.handlers(group.objectId)} onPointerDown={event => { if (event.button === 0) scrub(event); }}>
              {gridLines}
              {!expanded && hasDialogue && dialogueClips(group.objectId, false)}
              {!expanded && draftClip(group.objectId)}
              {!expanded && (hasDialogue ? clips.map(clip => <span key={clip.id} className="stage-dialogue-summary-action"
                data-timeline-id={`action:${group.objectId}:${clip.eventId}`} data-timeline-start={clip.timeUs} data-timeline-end={clip.timeUs + clip.durationUs}
                style={{ left: `${clip.timeUs / duration * 100}%`, width: `${clip.durationUs / duration * 100}%`, background: colors[group.objectId] }} title={clip.name} />)
                : clips.map(clip => motionBar(group.objectId, clip, true)))}
              {!expanded && group.keys.map(key => <button type="button" key={key.id} className={`stage-track-key stage-track-summary-key${separateKeys ? " with-actions" : ""}`} disabled={locked}
                style={{ left: `${key.timeUs / duration * 100}%`, top: hasDialogue ? 48 : separateKeys ? actionHeight + 6 : 13 }}
                title={`${group.name} · ${seconds(key.timeUs)}s · ${key.markers.map(marker => marker.kind === "pose" ? tr("关节姿态", "Joint pose") : tr("位姿参数", "Transform")).join(" / ")} · ${tr("展开查看", "Expand to inspect")}`}
                aria-label={`${group.name} ${seconds(key.timeUs)}s ${tr("展开关键帧", "Expand keyframes")}`}
                onPointerDown={event => event.stopPropagation()}
                onClick={event => {
                  event.stopPropagation();
                  setExpandedObjects(old => new Set(old).add(group.objectId));
                  selectKey(key.markers[0]!);
                }}><span aria-hidden="true">{key.markers.length > 1 ? "◈" : "◆"}</span></button>)}
              {playhead}{pathMarker}{motionDrop.preview(group.objectId)}
            </div>
          </div>
          {expanded && dialogueRow(group.objectId)}
          {expanded && group.rows.map(row => renderRow(row, true))}
        </Fragment>;
  };
  const ruler = <div className="stage-track-row stage-track-ruler">
          <div className="stage-track-label">{choreography ? tr("运动编排", "Motion choreography") : tr("轨道", "Tracks")} <span>{choreography
            ? new Set([...scene.objects.filter(object => object.kind === "character").map(object => `object:${object.id}`), ...movementClips(scene).map(clip => `${clip.kind}:${clip.id}`)]).size
            : new Set(rows.flatMap(row => row.objectId ? [row.objectId] : [])).size} {tr("个动画对象", "animated objects")}</span></div>
          <div className="stage-track-lane" role="slider" tabIndex={0} aria-label={tr("时间标尺", "Time ruler")} aria-valuemin={0} aria-valuemax={maxFrame} aria-valuenow={currentFrame}
            aria-valuetext={`${seconds(current)} s, ${currentFrame} frames`} aria-disabled={disabled}
            onPointerDown={event => { if (event.button !== 0 || disabled) return; event.currentTarget.setPointerCapture(event.pointerId); scrub(event); }}
            onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) scrub(event); }}
            onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
            onKeyDown={event => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); event.stopPropagation(); seek((currentFrame + (event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? fps : 1)) * 1e6 / fps); } }}>
            {ticks.map(tick => <span key={tick} className="stage-track-tick" style={{ left: `${tick / duration * 100}%` }}>{seconds(tick)}s<small>{Math.round(tick * fps / 1e6)}f</small></span>)}
            {playhead}{pathMarker}
          </div>
        </div>;
  const wordClip = scene.dialogue?.find(c => c.id === props.selectedDialogueId && c.wordAlignmentEnabled);
  const wordTrack = wordClip && <div className="stage-track-row stage-word-track">
    <div className="stage-track-label"><strong>{tr("词语", "Words")}</strong></div>
    <div className="stage-track-lane">
      <WordTimelineClips scene={scene} clip={wordClip} duration={duration} timeUs={timeUs} playing={playing}
        disabled={locked || !!props.recording || !!props.wordTimingBusy} language={language} selectedWord={props.selectedWord}
        onSelectWord={props.onSelectWord} onSeek={props.onSeekSourceTime} onApply={props.onApplyOperations} onError={setMessage} />
    </div>
  </div>;
  const content = <div className={`stage-track-timeline${choreography ? " stage-choreography-timeline" : ""}`} data-testid="stage-track-timeline"
    data-clock={clock} data-fps={fps} onKeyDown={event => {
    if (event.key === "Escape" && drag.current) { cancelDrag(); event.stopPropagation(); }
  }}>
    <div className="stage-track-toolbar">
      <button type="button" data-testid="stage-play" disabled={disabled} onClick={() => props.onTogglePlayback(playing ? props.playbackClock ?? clock : clock)} title={playing ? tr("暂停", "Pause") : tr("播放当前时间线", "Play this timeline")}
        aria-label={playing ? tr("暂停", "Pause") : tr("播放当前时间线", "Play this timeline")}>{playing ? <Pause size={14} /> : <Play size={14} />}</button>
      <button type="button" data-testid="stage-previous-frame" disabled={disabled || currentFrame <= 0} onClick={event => seek((currentFrame - (event.shiftKey ? 12 : 1)) * 1e6 / fps)} title={tr("上一帧 · Shift 退 12 帧", "Previous frame · Shift steps 12 frames")} aria-label={tr("上一帧", "Previous frame")}><ChevronLeft size={14} /></button>
      <button type="button" data-testid="stage-next-frame" disabled={disabled || currentFrame >= maxFrame} onClick={event => seek((currentFrame + (event.shiftKey ? 12 : 1)) * 1e6 / fps)} title={tr("下一帧 · Shift 进 12 帧", "Next frame · Shift steps 12 frames")} aria-label={tr("下一帧", "Next frame")}><ChevronRight size={14} /></button>
      <span className="stage-track-time">{seconds(current)} / {seconds(duration)} s</span>
      <label className="stage-track-frame"><input aria-label={tr("当前帧", "Current frame")} type="number" min={0} max={maxFrame} step={1} disabled={disabled}
        value={currentFrame} onChange={event => { if (event.target.value !== "") seek(Number(event.target.value) * 1e6 / fps); }} />f</label>
      {props.onFrameRateChange && <FrameRateControl value={fps} language={language} disabled={locked || props.frameRateBusy}
        testId="stage-timeline-fps" onChange={props.onFrameRateChange} />}
      <div className="stage-track-tools">
        {props.onEditDialogue && <button type="button" disabled={locked || props.recording} onClick={() => props.onEditDialogue?.(null, selectedId)}>
          <AudioLines size={13} />{props.recording ? tr("录音中", "Recording") : tr("对白 / 录音", "Dialogue / record")}</button>}
        <label className="stage-track-focus"><input type="checkbox" checked={focused} disabled={!selectedId && !focused}
          onChange={event => setFocused(event.target.checked)} />{tr("只显示选中角色", "Only show selected actor")}</label>
        {!choreography && expandedObjects.size > 0 && <button type="button" onClick={() => setExpandedObjects(new Set())}>{tr("收起", "Collapse")}</button>}
        <label className="stage-track-zoom" title={tr("双击恢复全览；聚焦滑块后按 Home 也可恢复", "Double-click to show the full timeline; focus the slider and press Home to reset")}
          onDoubleClick={() => { setZoom(1); if (scroll.current) scroll.current.scrollLeft = 0; }}>{tr("缩放", "Zoom")}<input aria-label={tr("时间线缩放", "Timeline zoom")} type="range" min={1} max={8} step={0.25} value={zoom}
          onChange={event => { const next = Number(event.target.value); setZoom(next); if (next === 1 && scroll.current) scroll.current.scrollLeft = 0; }}
          onKeyDown={event => { if (event.key === "Home") { event.preventDefault(); event.stopPropagation(); setZoom(1); if (scroll.current) scroll.current.scrollLeft = 0; } }} /></label>
        {!choreography && props.onAddShot && <button type="button" disabled={locked} onClick={props.onAddShot}><Plus size={13} />{tr("添加镜头", "Add shot")}</button>}
        <button type="button" onClick={detached.mount ? detached.attach : detached.detach} title={tr("在独立窗口与导演台之间切换时间线", "Move timeline between a separate window and the stage")}>
          {detached.mount ? <PanelBottom size={14} /> : <Maximize2 size={14} />}{detached.mount ? tr("放回导演台", "Dock timeline") : tr("独立窗口", "Separate window")}
        </button>
      </div>
    </div>
    <details className="stage-track-caption">
      <summary>{tr("操作提示", "Controls")}</summary>
      <p>{tr("对白：拖动中间移动，两端调整时长；右键编辑文字。双击对白轨道空白处创建。拖动时与可见片段首尾对齐会显示竖线，Alt 暂停吸附。", "Dialogue: drag the body to move, drag edges to trim, right-click to edit text. Double-click an empty dialogue lane to create. A guide appears when aligning with visible clip edges; Alt bypasses snapping.")}</p>
      <p>{tr("镜头、角色、对白与音频共用同一时间标尺，预演与导出保持相同时间位置。镜头事件支持拖动、调整两端和单击编辑。", "Cameras, actors, dialogue and audio share one ruler in editing, preview and export. Drag camera events, resize their edges or click to edit.")}</p>
      {choreography ? tr("拖动片段调整时间，两端调整时长；自动吸附其他片段端点，Alt 暂停吸附。角色动作、物体动线和机位运镜统一编排；运动片段调整整段关键帧时间并保留路径形状。单击片段可精确编辑。", "Drag clips to move or resize them; Alt bypasses endpoint snapping. Arrange character actions, object movement and camera motion together. Movement clips retime the complete curve while preserving its shape. Select a clip for exact timing.") : tr("拖动动作片段调整时间，两端调整时长，Alt 暂停吸附；单击编辑动作与事件描述。拖动菱形调整整组位姿关键帧，方向键逐帧微调。", "Drag action clips to move or resize them; Alt bypasses snapping. Click to edit animation and description. Drag diamonds to retime transform/pose keys; arrow keys move one frame.")}
    </details>
    {(message || detached.error) && <div className="stage-track-error" role="status">{message || detached.error}</div>}
    {motionDrop.message && <div className="stage-track-error stage-motion-drop-error" role="status">{motionDrop.message}</div>}
    {props.programPreview && props.selectedDialogueId && <p className="stage-dialogue-clock-note">{props.recording ? tr("正在录音，松开空格保存…", "Recording; release Space to save…") : tr("按住空格：预演并录制选中对白；松开或到结尾停止。", "Hold Space to preview and record the selected dialogue; release or reach its end to stop.")}</p>}
    {choreography ? <CharacterActionTimeline scene={scene} timeUs={timeUs} duration={duration} laneWidth={laneWidth} ticks={ticks}
      waveforms={props.waveforms}
      focused={focused} onCreateDialogue={createDialogue} onEditDialogueText={editDialogueText}
      dialogueDraft={textDraft?.creating ? textDraft.clip : undefined}
      onEditDialogue={props.onEditDialogue} selectedDialogueId={props.selectedDialogueId}
      playing={playing} disabled={locked || motionDrop.busy} selectedId={selectedId} language={language} scrollRef={scroll} ruler={<>{ruler}{wordTrack}</>} motionDrop={motionDrop} selectedWord={props.selectedWord}
      selectionRequest={actionEditorRequest} onSelectionRequestHandled={consumeActionRequest}
      selectedCameraId={props.selectedCameraId} onSelectCamera={props.onSelectCamera}
      onSelectObject={props.onSelectObject} onSeek={props.onSeekSourceTime} onApply={props.onApplyOperations} /> : (
    <div className="stage-track-scroll" ref={scroll}>
      <div className="stage-track-grid" style={{ width: laneWidth + 174 }}>
        {ruler}
        {wordTrack}
        {tracks.map(track => "rows" in track ? renderObjectGroup(track) : renderRow(track))}
        {movementClips(scene).filter(clip => clip.kind === "camera").map(clip => <MovementTrack key={clip.clipId}
          scene={scene} clip={clip} duration={duration} timeUs={timeUs} ticks={ticks} selected={props.selectedCameraId === clip.id}
          expanded={expandedCameraMotion === clip.id} disabled={locked || playing || !!props.recording} language={language} scrollRef={scroll}
          onSelect={() => props.onSelectCamera?.(clip.id)} onExpand={open => setExpandedCameraMotion(open ? clip.id : null)}
          onSeek={props.onSeekSourceTime} onApply={props.onApplyOperations} />)}
        {dialogue.some(segment => !segment.clip.objectId) && dialogueRow()}
        {!tracks.length && <p className="stage-track-empty">{tr("添加角色、镜头或对象关键帧后，轨道将显示在这里。", "Add characters, shots or object keyframes to display their tracks here.")}</p>}
      </div>
    </div>
    )}
    {!choreography && <CharacterActionTimeline editorOnly scene={scene} timeUs={timeUs} duration={duration} laneWidth={laneWidth} ticks={ticks}
      playing={playing} disabled={locked || motionDrop.busy} selectedId={selectedId} language={language} scrollRef={scroll} ruler={null} selectedWord={props.selectedWord}
      selectionRequest={actionEditorRequest} onSelectionRequestHandled={consumeActionRequest}
      onSelectObject={props.onSelectObject} onSeek={sourceUs => {
        if (clock !== "program" || !actionEditorWindow) { props.onSeekSourceTime(sourceUs); return; }
        const visibleSourceUs = Math.max(actionEditorWindow.inUs, Math.min(actionEditorWindow.outUs - 1, sourceUs));
        const outputFrame = programFrameForSource(scene, visibleSourceUs, actionEditorWindow.shotId);
        if (outputFrame !== null) props.onSeekFrame(outputFrame);
      }} onApply={props.onApplyOperations} />}
    {!choreography && keyDetail && <div className="stage-track-detail">{scene.objects.find(object => object.id === keyDetail.objectId)?.name} · {seconds(keyDetail.sourceUs)}s · {keyDetail.detail}</div>}
    {!choreography && props.children && <details className="stage-track-properties"><summary>{tr("镜头事件属性", "Camera event properties")}</summary>{props.children}</details>}
    {textDraft && <DialogueTextPopover key={textDraft.sessionId} draft={textDraft} currentClip={scene.dialogue?.find(clip => clip.id === textDraft.clip.id)} language={language}
      onClose={() => setTextDraft(current => current?.sessionId === textDraft.sessionId ? null : current)}
      onSave={async text => {
        if (!props.onApplyOperations || locked || playing || props.recording) return false;
        const exists = scene.dialogue?.some(clip => clip.id === textDraft.clip.id);
        if (!exists && !textDraft.creating) return false;
        const saved = await props.onApplyOperations(!exists
          ? [{ op: "dialogue.add", clip: { ...textDraft.clip, text } }]
          : [{ op: "dialogue.update", clipId: textDraft.clip.id, patch: { text } }]);
        if (saved) setTextDraft(current => current?.sessionId === textDraft.sessionId
          ? { ...current, creating: false, clip: { ...current.clip, text } } : current);
        return saved;
      }} />}
  </div>;
  // Keep this React tree mounted while its content lives solely in the child window.
  // Closing that window returns the same timeline state to the stage.
  return detached.mount ? createPortal(content, detached.mount) : content;
}
