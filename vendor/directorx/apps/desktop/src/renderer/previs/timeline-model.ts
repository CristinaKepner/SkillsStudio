import { jointCurveEndUs, sceneDurationUs, type CharacterActionEvent, type SceneDocument, type Shot, type Vec3 } from "@dx/previs";
import { actionEventDragRange, actionEventLanes, type EventDragPart } from "./action-event-layout";

export type TimelineClock = "source" | "program";
export type TimelineKeyKind = "transform" | "pose";
export { timelineKeyOperations, type TimelineKeyMove } from "@dx/previs";
export interface TimelineMarker {
  id: string; objectId: string; kind: TimelineKeyKind; sourceUs: number; timeUs: number;
  detail: string; shotId?: string;
}
export interface TimelineClip { shotId: string; timeUs: number; durationUs: number; name: string; camera: string }
export interface TimelineActionWindow { shotId: string; inUs: number; outUs: number; startUs: number; speed: number }
export interface TimelineMotionClip {
  id: string; eventId: string; sourceUs: number; timeUs: number; durationUs: number; name: string; lane: number;
  /** A program occurrence edits the same source event; trims only affect its visible bounds. */
  window?: TimelineActionWindow;
}
export interface TimelineRow {
  id: string; name: string; channel: "shots" | "position" | "rotation" | "scale" | "visibility" | "pose" | "actions";
  objectId?: string; markers: TimelineMarker[]; clips: TimelineClip[];
  motionClips?: TimelineMotionClip[];
}
export interface TimelineSummaryKey {
  id: string; timeUs: number; sourceUs: number; markers: TimelineMarker[];
}
export interface TimelineObjectGroup {
  id: string; objectId: string; name: string; rows: TimelineRow[]; keys: TimelineSummaryKey[];
}

/** Group by stable IDs; selection changes display order, never scene or channel order. */
export function timelineObjectGroups(rows: TimelineRow[], selectedObject?: { id: string; name: string } | null): TimelineObjectGroup[] {
  const groups = new Map<string, TimelineObjectGroup>();
  for (const row of rows) {
    if (!row.objectId) continue;
    let group = groups.get(row.objectId);
    if (!group) {
      group = { id: `object:${row.objectId}`, objectId: row.objectId, name: row.name, rows: [], keys: [] };
      groups.set(row.objectId, group);
    }
    group.rows.push(row);
  }
  for (const group of groups.values()) {
    const keys = new Map<string, TimelineSummaryKey>();
    for (const row of group.rows) for (const marker of row.markers) {
      const id = `${marker.shotId ?? "source"}:${marker.sourceUs}:${marker.timeUs}`;
      let key = keys.get(id);
      if (!key) {
        key = { id, timeUs: marker.timeUs, sourceUs: marker.sourceUs, markers: [] };
        keys.set(id, key);
      }
      // Keep transform and pose distinct when both occur at the same time.
      if (!key.markers.some(item => item.kind === marker.kind)) key.markers.push(marker);
    }
    group.keys = [...keys.values()].sort((a, b) => a.timeUs - b.timeUs || a.sourceUs - b.sourceUs);
  }
  const ordered = [...groups.values()];
  if (!selectedObject) return ordered;
  const selected = groups.get(selectedObject.id) ?? {
    id: `object:${selectedObject.id}`, objectId: selectedObject.id, name: selectedObject.name, rows: [], keys: [],
  };
  return [selected, ...ordered.filter(group => group.objectId !== selectedObject.id)];
}
/** The selected object's complete group precedes shots; the rest keeps its authored ordering. */
export function timelineTracks(rows: TimelineRow[], selectedObject?: { id: string; name: string } | null): Array<TimelineRow | TimelineObjectGroup> {
  const groups = timelineObjectGroups(rows, selectedObject);
  const selected = selectedObject ? groups.find(group => group.objectId === selectedObject.id) : undefined;
  return [
    ...(selected ? [selected] : []),
    ...rows.filter(row => !row.objectId),
    ...groups.filter(group => group !== selected),
  ];
}

export function shotLayout(scene: SceneDocument) {
  if (scene.timelineMode === "scene") return scene.shots.map(shot => ({ shot, startUs: shot.inUs, durationUs: shot.outUs - shot.inUs }));
  let startUs = 0;
  return scene.shots.map(shot => {
    const durationUs = (shot.outUs - shot.inUs) / shot.speed;
    const result = { shot, startUs, durationUs };
    startUs += durationUs;
    return result;
  });
}
export function timelineDurationUs(scene: SceneDocument, clock: TimelineClock): number {
  if (scene.timelineMode === "scene") return sceneDurationUs(scene);
  if (clock === "program" && scene.shots.length)
    return Math.max(1, scene.shots.reduce((sum, shot) => sum + (shot.outUs - shot.inUs) / shot.speed, 0));
  return Math.max(2_000_000, ...scene.shots.map(shot => shot.outUs),
    ...(scene.dialogue ?? []).filter(clip => clip.clock === clock || !scene.shots.length).map(clip => clip.startUs + clip.durationUs),
    ...scene.cameras.map(camera => camera.motion.endUs),
    ...scene.objects.flatMap(object => [...object.keyframes.map(key => key.timeUs), ...(object.poseKeyframes ?? []).map(key => key.timeUs),
      jointCurveEndUs(object), ...(object.ikConstraints ?? []).map(c => c.endUs), ...(object.actionEvents ?? []).map(event => event.endUs)]));
}
/** The source ruler can grow for a proposed path point; the authored cut never changes with it. */
export function timelineDisplayDurationUs(scene: SceneDocument, clock: TimelineClock, proposedTimeUs?: number): number {
  const duration = timelineDurationUs(scene, clock);
  if (clock === "program" || proposedTimeUs === undefined || !Number.isFinite(proposedTimeUs) || proposedTimeUs <= duration)
    return duration;
  // Whole-second buckets prevent the scale changing on every one-frame wheel step.
  return Math.min(86_400_000_000, Math.ceil(proposedTimeUs / 1e6) * 1e6 + 1e6);
}
export function sourceKeyOccurrences(scene: SceneDocument, sourceUs: number) {
  return shotLayout(scene).filter(({ shot }) => sourceUs >= shot.inUs && sourceUs < shot.outUs)
    .map(({ shot, startUs }) => ({ shotId: shot.id, timeUs: startUs + (sourceUs - shot.inUs) / shot.speed }));
}
export function programFrameForSource(scene: SceneDocument, sourceUs: number, preferredShotId?: string | null): number | null {
  if (scene.timelineMode === "scene") return Math.max(0, Math.round(sourceUs * scene.exportSettings.fps / 1e6));
  if (!scene.shots.length) return Math.max(0, Math.round(sourceUs * scene.exportSettings.fps / 1e6));
  const occurrences = shotLayout(scene).filter(({ shot }) => sourceUs >= shot.inUs && sourceUs < shot.outUs);
  const at = occurrences.find(item => item.shot.id === preferredShotId) ?? occurrences[0];
  if (!at) return null;
  const fps = scene.exportSettings.fps;
  const firstFrame = Math.ceil(at.startUs * fps / 1e6 - 1e-9);
  const lastFrame = Math.ceil((at.startUs + at.durationUs) * fps / 1e6 - 1e-9) - 1;
  if (lastFrame < firstFrame) return null;
  const mappedFrame = Math.round((at.startUs + (sourceUs - at.shot.inUs) / at.shot.speed) * fps / 1e6);
  return Math.max(firstFrame, Math.min(lastFrame, mappedFrame));
}
export function snapTimelineTime(timeUs: number, fps: number): number {
  return Math.max(0, Math.min(86_400_000_000, Math.round(Math.round(timeUs * fps / 1e6) * 1e6 / fps)));
}
export function timelineLastFrame(durationUs: number, fps: number, clock: TimelineClock): number {
  const frames = durationUs * fps / 1e6;
  return clock === "source" ? Math.round(frames) : Math.max(0, Math.ceil(frames - 1e-9) - 1);
}
export function timelineActionRange(event: { startUs: number; endUs: number }, window?: TimelineActionWindow) {
  const start = window ? Math.max(event.startUs, window.inUs) : event.startUs;
  const end = window ? Math.min(event.endUs, window.outUs) : event.endUs;
  if (end <= start) return null;
  return {
    timeUs: window ? window.startUs + (start - window.inUs) / window.speed : start,
    durationUs: (end - start) / (window?.speed ?? 1),
    canResizeStart: start === event.startUs, canResizeEnd: end === event.endUs,
  };
}
/** Pointer distances and snapping tolerance use display time; the persisted event uses source time. */
export function timelineActionDragRange(
  event: Pick<CharacterActionEvent, "startUs" | "endUs">, window: TimelineActionWindow | undefined,
  part: EventDragPart, displayDeltaUs: number, fps: number, targets: readonly number[] = [], displayToleranceUs = 0,
) {
  const range = timelineActionRange(event, window);
  if (!range || (part === "start" && !range.canResizeStart) || (part === "end" && !range.canResizeEnd))
    return { startUs: event.startUs, endUs: event.endUs };
  const speed = window?.speed ?? 1;
  return actionEventDragRange(event, part, displayDeltaUs * speed, fps, targets, displayToleranceUs * speed);
}
const vec = (value: Vec3, degrees = false) => value.map(n => (degrees ? n * 180 / Math.PI : n).toFixed(2)).join(", ");

/** Every row uses one explicit clock; repeated source ranges generate repeated program markers. */
export function timelineRows(scene: SceneDocument, clock: TimelineClock): TimelineRow[] {
  if (scene.timelineMode === "scene") clock = "source";
  const rows: TimelineRow[] = [];
  const clip = (shot: Shot, timeUs: number, durationUs: number): TimelineClip => ({
    shotId: shot.id, timeUs, durationUs, name: shot.name,
    camera: scene.cameras.find(camera => camera.id === shot.cameraId)?.name ?? "—",
  });
  if (clock === "program") rows.push({ id: "program", name: "Program", channel: "shots", markers: [],
    clips: shotLayout(scene).map(({ shot, startUs, durationUs }) => clip(shot, startUs, durationUs)),
  });
  else scene.shots.forEach((shot, index) => rows.push({
    id: `source-shot:${shot.id}`, name: `${index + 1} · ${scene.cameras.find(camera => camera.id === shot.cameraId)?.name ?? "—"}`,
    channel: "shots", markers: [], clips: [clip(shot, shot.inUs, shot.outUs - shot.inUs)],
  }));
  const markers = (objectId: string, kind: TimelineKeyKind, sourceUs: number, detail: string): TimelineMarker[] => {
    const positions = clock === "program" && scene.shots.length ? sourceKeyOccurrences(scene, sourceUs) : [{ timeUs: sourceUs }];
    return positions.map((at, i) => ({ id: `${objectId}:${kind}:${sourceUs}:${i}`, objectId, kind, sourceUs, detail, ...at }));
  };
  for (const object of scene.objects) {
    for (const channel of ["position", "rotation", "scale", "visibility"] as const) {
      const field = channel === "visibility" ? "visible" : channel;
      const values = object.keyframes.filter(key => key[field] !== undefined);
      if (!values.length) continue;
      rows.push({ id: `${object.id}:${channel}`, objectId: object.id, name: object.name, channel, clips: [],
        markers: values.flatMap(key => markers(object.id, "transform", key.timeUs,
          channel === "visibility" ? String(key.visible) : vec(key[field] as Vec3, channel === "rotation"))),
      });
    }
    if (object.poseKeyframes?.length) rows.push({ id: `${object.id}:pose`, objectId: object.id, name: object.name, channel: "pose", clips: [],
      markers: object.poseKeyframes.flatMap(key => markers(object.id, "pose", key.timeUs,
        Object.entries(key.pose).map(([joint, angles]) => `${joint}: ${vec(angles, true)}°`).join("; "))),
    });
    const motionEvents = actionEventLanes(object.actionEvents ?? []);
    if (object.kind === "character" || motionEvents.length || scene.dialogue?.some(clip => clip.objectId === object.id)) rows.push({ id: `${object.id}:actions`, objectId: object.id, name: object.name,
      channel: "actions", markers: [], clips: [],
      motionClips: motionEvents.flatMap(({ event, lane }) => {
        if (clock !== "program" || !scene.shots.length) return [{ id: event.id, eventId: event.id, sourceUs: event.startUs,
          timeUs: event.startUs, durationUs: event.endUs - event.startUs, name: event.description, lane }];
        return shotLayout(scene).flatMap(({ shot, startUs }) => {
          const window = { shotId: shot.id, inUs: shot.inUs, outUs: shot.outUs, startUs, speed: shot.speed };
          const range = timelineActionRange(event, window);
          return !range ? [] : [{ id: `${event.id}:${shot.id}`, eventId: event.id, sourceUs: event.startUs,
            timeUs: range.timeUs, durationUs: range.durationUs, name: event.description, lane, window }];
        });
      }),
    });
  }
  return rows;
}

export function timelineTicks(durationUs: number, width: number) {
  const desired = Math.max(1, Math.floor(width / 100));
  const raw = durationUs / desired / 1e6;
  const power = 10 ** Math.floor(Math.log10(Math.max(0.01, raw)));
  const step = [1, 2, 5, 10].find(n => n * power >= raw)! * power * 1e6;
  const ticks: number[] = [];
  for (let value = 0; value <= durationUs && ticks.length < 1000; value += step) ticks.push(value);
  return ticks;
}
