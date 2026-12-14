import type { BlockingNode, StageObject, CameraKeyframe, DialogueClip, PoseKeyframe, TransformKeyframe, PrevisOperation, SceneDocument } from "./types";
import { movementClip, retimeMovementClip } from "./movement-clips";
import { emptyWordAlignment, wordAlignmentCurrent, wordTimingLocked } from "./word-alignment";
import { evaluateCamera, keyedCameraOptics } from "./evaluate";
import { ensure } from "./validate";

export interface TimelineKeyMove { objectId: string; kind: "transform" | "pose"; fromUs: number; toUs: number }
export type DialogueDragPart = "move" | "start" | "end";
export type DialogueTiming = Pick<DialogueClip, "startUs" | "durationUs" | "audio">;
const LIMIT = 86_400_000_000;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Edges trim audio; moving keeps its source offset. All persisted times are source microseconds. */
export function dialogueDragTiming(clip: DialogueClip, part: DialogueDragPart, displayDeltaUs: number, rate = 1, fps = 30): DialogueTiming {
  const delta = Math.round(displayDeltaUs * rate), end = clip.startUs + clip.durationUs;
  const minDuration = Math.min(clip.durationUs, Math.max(1, Math.round(1e6 / fps * rate)));
  if (part === "move") return { startUs: clamp(clip.startUs + delta, 0, LIMIT - clip.durationUs), durationUs: clip.durationUs, audio: clip.audio };
  if (part === "end") return { startUs: clip.startUs,
    durationUs: clamp(clip.durationUs + delta, minDuration, Math.min(LIMIT - clip.startUs, clip.audio ? clip.audio.durationUs - clip.audio.offsetUs : LIMIT)), audio: clip.audio };
  const change = clamp(delta, Math.max(-clip.startUs, clip.audio ? -clip.audio.offsetUs : -LIMIT), clip.durationUs - minDuration);
  return { startUs: clip.startUs + change, durationUs: end - clip.startUs - change,
    audio: clip.audio ? { ...clip.audio, offsetUs: clip.audio.offsetUs + change } : undefined };
}

/** A transform key carries its channels together; retiming never overwrites another key. */
export function timelineKeyOperations(scene: SceneDocument, move: TimelineKeyMove): PrevisOperation[] {
  if (!Number.isSafeInteger(move.toUs) || move.toUs < 0 || move.toUs > 86_400_000_000) throw new Error("Invalid keyframe time");
  const object = scene.objects.find(object => object.id === move.objectId);
  if (!object) throw new Error("Object no longer exists");
  const keys = move.kind === "pose" ? object.poseKeyframes ?? [] : object.keyframes;
  if (!keys.some(key => key.timeUs === move.fromUs)) throw new Error("Keyframe no longer exists");
  if (move.toUs === move.fromUs) return [];
  if (keys.some(key => key.timeUs === move.toUs)) throw new Error("该时间已有关键帧 / A keyframe already exists at this time");
  // Drawn geometry belongs to the interval ending at this position key. Crossing
  // either end would attach it to a different segment instead of retiming it.
  if (move.kind === "transform") {
    const positions = object.keyframes.filter(key => key.position);
    const index = positions.findIndex(key => key.timeUs === move.fromUs);
    const key = positions[index], previous = positions[index - 1], following = positions[index + 1];
    if (key && (key.positionPath?.length || following?.positionPath?.length) &&
      ((previous && move.toUs <= previous.timeUs) || (following && move.toUs >= following.timeUs)))
      throw new Error("手绘轨迹端点不能越过相邻位置关键帧 / Drawn path endpoints cannot cross adjacent position keys");
    if (key && object.keyframes.some(other => other.positionPath?.length && other.timeUs !== key.timeUs &&
      ((key.timeUs < other.timeUs && move.toUs > other.timeUs) || (key.timeUs > other.timeUs && move.toUs < other.timeUs))))
      throw new Error("不能跨过手绘轨迹端点 / Cannot cross a drawn path endpoint");
  }
  const next = keys.map(key => key.timeUs === move.fromUs ? { ...key, timeUs: move.toUs } : key).sort((a, b) => a.timeUs - b.timeUs);
  return [{ op: "object.update", objectId: object.id,
    patch: move.kind === "pose" ? { poseKeyframes: next as typeof object.poseKeyframes } : { keyframes: next as typeof object.keyframes },
  }];
}

/** Inserting a position inside a drawn segment would silently re-anchor its geometry. */
export function assertPositionKeyInsertion(object: StageObject, timeUs: number): void {
  const positions = object.keyframes.filter(key => key.position).sort((a, b) => a.timeUs - b.timeUs);
  const nextPosition = positions.find(key => key.timeUs > timeUs);
  const previousTime = positions.filter(key => key.timeUs < timeUs).at(-1)?.timeUs ?? 0;
  if (nextPosition?.positionPath?.length && timeUs > previousTime && !positions.some(key => key.timeUs === timeUs))
    throw new Error("Adjust the drawn segment's endpoint instead of inserting an internal position key / 请调整手绘段的终点，不能在段内插入位置关键帧");
}

export type TimelineEditOperation =
  | { op: "timeline.fps"; fps: number }
  | { op: "dialogue.drag"; clipId: string; part: DialogueDragPart; deltaUs: number }
  | { op: "dialogue.wordTime"; clipId: string; wordId: string; startUs: number; endUs: number }
  | { op: "object.keySet"; objectId: string; key: Omit<TransformKeyframe, "blocking"> & { blocking?: BlockingNode | null } }
  | { op: "pose.keySet"; objectId: string; key: PoseKeyframe }
  | ({ op: "object.keyMove" } & TimelineKeyMove)
  | { op: "object.keyDelete"; objectId: string; kind: "transform" | "pose"; timeUs: number }
  | { op: "object.movementRange"; objectId: string; startUs: number; endUs: number }
  | { op: "camera.movementRange"; cameraId: string; startUs: number; endUs: number }
  | { op: "camera.keySet"; cameraId: string; key: CameraKeyframe }
  | { op: "camera.keyMove"; cameraId: string; fromUs: number; toUs: number }
  | { op: "camera.keyDelete"; cameraId: string; timeUs: number };

/** Resolve against the in-flight transaction snapshot. Identical requests keep the same command envelope on retry. */
export function resolveTimelineEdit(scene: SceneDocument, edit: PrevisOperation): PrevisOperation | undefined {
  switch (edit.op) {
    case "timeline.fps":
      return { op: "exportSettings.set", settings: { ...scene.exportSettings, fps: edit.fps } };
    case "dialogue.drag": {
      const clip = scene.dialogue?.find(c => c.id === edit.clipId);
      ensure(clip, "unknown-dialogue");
      ensure(["move", "start", "end"].includes(edit.part) && Number.isSafeInteger(edit.deltaUs), "invalid-dialogue-drag");
      const { startUs, durationUs, audio } = dialogueDragTiming(clip, edit.part, edit.deltaUs, 1, scene.exportSettings.fps);
      return { op: "dialogue.update", clipId: clip.id, patch: { startUs, durationUs, ...(audio && { audio }) } };
    }
    case "dialogue.wordTime": {
      const clip = scene.dialogue?.find(c => c.id === edit.clipId);
      ensure(clip?.wordAlignmentEnabled, "enable-dialogue-word-alignment");
      ensure(!wordTimingLocked(clip), "word-timing-locked");
      const alignment = wordAlignmentCurrent(clip) ? structuredClone(clip.wordAlignment!) : emptyWordAlignment(clip);
      const word = alignment.words.find(w => w.id === edit.wordId);
      ensure(word, "unknown-dialogue-word");
      Object.assign(word, { startUs: edit.startUs, endUs: edit.endUs, timing: "manual" });
      delete word.score;
      return { op: "dialogue.update", clipId: clip.id, patch: { wordAlignment: alignment } };
    }
    case "object.keySet":
    case "pose.keySet": {
      const object = scene.objects.find(o => o.id === edit.objectId);
      ensure(object, "unknown-object");
      const timeUs = edit.key.timeUs;
      if (edit.op === "pose.keySet") {
        ensure(object.kind === "character", "pose-needs-character");
        const keys = object.poseKeyframes ?? [], previous = keys.find(k => k.timeUs === timeUs);
        const key = { ...previous, ...edit.key, pose: { ...previous?.pose, ...edit.key.pose } };
        return { op: "object.update", objectId: object.id, patch: { poseKeyframes:
          [...keys.filter(k => k.timeUs !== timeUs), key].sort((a, b) => a.timeUs - b.timeUs) } };
      }
      const keys = object.keyframes, previous = keys.find(k => k.timeUs === timeUs);
      const { blocking, ...channels } = edit.key;
      if (channels.position) assertPositionKeyInsertion(object, timeUs);
      const key = { ...previous, ...channels };
      if (channels.position && !channels.positionContact) delete key.positionContact;
      if (blocking === null) delete key.blocking;
      else if (blocking !== undefined) key.blocking = structuredClone(blocking);
      return { op: "object.update", objectId: object.id, patch: { keyframes:
        [...keys.filter(k => k.timeUs !== timeUs), key].sort((a, b) => a.timeUs - b.timeUs) } };
    }
    case "object.keyMove":
      ensure(edit.kind === "pose" || edit.kind === "transform", "invalid-key-track");
      return timelineKeyOperations(scene, edit)[0];
    case "object.keyDelete": {
      const object = scene.objects.find(o => o.id === edit.objectId);
      ensure(object, "unknown-object");
      ensure(edit.kind === "pose" || edit.kind === "transform", "invalid-key-track");
      const field = edit.kind === "pose" ? "poseKeyframes" : "keyframes";
      const keys = object[field] ?? [];
      ensure(keys.some(k => k.timeUs === edit.timeUs), "unknown-keyframe");
      return { op: "object.update", objectId: object.id, patch: { [field]: keys.filter(k => k.timeUs !== edit.timeUs) } };
    }
    case "object.movementRange":
    case "camera.movementRange": {
      const track = edit.op === "object.movementRange" ? { kind: "object" as const, id: edit.objectId } : { kind: "camera" as const, id: edit.cameraId };
      const clip = movementClip(scene, track);
      ensure(clip, "unknown-movement-clip");
      return retimeMovementClip(scene, clip, edit.startUs, edit.endUs)[0];
    }
    case "camera.keySet":
    case "camera.keyMove":
    case "camera.keyDelete": {
      const camera = scene.cameras.find(c => c.id === edit.cameraId);
      ensure(camera && !camera.followObjectId && ["fixed", "keyframes"].includes(camera.motion.type), "camera-needs-editable-keyframes");
      let keys = structuredClone(camera.motion.keyframes ?? []);
      if (edit.op === "camera.keySet") {
        if (camera.motion.type === "fixed" && edit.key.timeUs > 0)
          keys = [{ timeUs: 0, position: camera.position, target: camera.target, fov: camera.fov }];
        const optics = keyedCameraOptics(evaluateCamera(camera, edit.key.timeUs));
        keys = keys.filter(k => k.timeUs !== edit.key.timeUs);
        keys.push({ ...optics, ...structuredClone(edit.key) });
      } else {
        const fromUs = edit.op === "camera.keyMove" ? edit.fromUs : edit.timeUs;
        const key = keys.find(k => k.timeUs === fromUs);
        ensure(key, "unknown-keyframe");
        if (edit.op === "camera.keyDelete") keys = keys.filter(k => k !== key);
        else {
          ensure(edit.toUs === fromUs || !keys.some(k => k.timeUs === edit.toUs), "keyframe-time-occupied");
          key.timeUs = edit.toUs;
        }
      }
      keys.sort((a, b) => a.timeUs - b.timeUs);
      return { op: "camera.update", cameraId: camera.id, patch: { motion: {
        type: keys.length ? "keyframes" : "fixed", startUs: keys[0]?.timeUs ?? 0, endUs: keys.at(-1)?.timeUs ?? 0, keyframes: keys,
      } } };
    }
    default:
      return edit;
  }
}
