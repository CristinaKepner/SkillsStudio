import type { PrevisOperation, SceneDocument, StageObject } from "@dx/previs";
import { snapTimelineTime, timelineKeyOperations } from "./timeline-model";

const LIMIT_US = 86_400_000_000;
const validTime = (time: number) => Number.isSafeInteger(time) && time >= 0 && time <= LIMIT_US;

export interface PositionKeyTimeBounds {
  minUs: number; maxUs: number; previousUs?: number; nextUs?: number;
}

/** Valid frame times strictly between neighboring position keys, ignoring other transform channels.
 * Compare rounded integer timestamps directly: at 30 fps, 33,333 µs is frame 1, not a fraction before it. */
export function positionKeyTimeBounds(object: StageObject, fromUs: number, fps: number): PositionKeyTimeBounds | null {
  if (!validTime(fromUs) || !Number.isInteger(fps) || fps < 1 || fps > 60) return null;
  const positions = object.keyframes.filter(key => key.position !== undefined).sort((a, b) => a.timeUs - b.timeUs);
  if (positions.some((key, index) => !validTime(key.timeUs) || (index > 0 && key.timeUs === positions[index - 1]!.timeUs))) return null;
  const index = positions.findIndex(key => key.timeUs === fromUs);
  if (index < 0) return null;
  const previousUs = positions[index - 1]?.timeUs, nextUs = positions[index + 1]?.timeUs;
  const finalFrame = Math.floor(LIMIT_US * fps / 1e6);
  const timeAt = (frame: number) => Math.round(frame * 1e6 / fps);
  const firstFrameAtOrAfter = (time: number) => {
    let low = 0, high = finalFrame + 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (timeAt(middle) < time) low = middle + 1; else high = middle;
    }
    return low;
  };
  const first = previousUs === undefined ? 0 : firstFrameAtOrAfter(previousUs + 1);
  const last = nextUs === undefined ? finalFrame : firstFrameAtOrAfter(nextUs) - 1;
  if (first > last || first > finalFrame || last < 0) return null;
  return { minUs: timeAt(first), maxUs: timeAt(last),
    ...(previousUs === undefined ? {} : { previousUs }), ...(nextUs === undefined ? {} : { nextUs }) };
}

/** Retimes the whole transform key atomically; it never crosses a neighboring route point or merges keys. */
export function positionKeyRetimeOperations(scene: SceneDocument, objectId: string, fromUs: number, toUs: number): PrevisOperation[] {
  if (!validTime(fromUs) || !validTime(toUs)) throw new Error("Invalid path point time / 无效的动线节点时间");
  const object = scene.objects.find(item => item.id === objectId);
  if (!object) throw new Error("Object no longer exists / 对象已不存在");
  if (!object.keyframes.some(key => key.timeUs === fromUs && key.position !== undefined))
    throw new Error("Position keyframe no longer exists / 该位置关键帧已不存在，请重新选择节点");
  const bounds = positionKeyTimeBounds(object, fromUs, scene.exportSettings.fps);
  if (!bounds) throw new Error("No available frame between neighboring path points / 相邻动线节点之间没有可用帧");
  const ordered = (time: number) => (bounds.previousUs === undefined || time > bounds.previousUs)
    && (bounds.nextUs === undefined || time < bounds.nextUs);
  // Check both the requested time and the snapped result; never silently clamp a crossed endpoint back into range.
  if (!ordered(toUs)) throw new Error("Path point time must remain between neighboring points / 节点时间必须在前后动线节点之间");
  const snapped = snapTimelineTime(toUs, scene.exportSettings.fps);
  if (snapped < bounds.minUs || snapped > bounds.maxUs || !ordered(snapped))
    throw new Error("Choose a frame strictly between neighboring path points / 请选择前后动线节点之间的有效帧");
  return timelineKeyOperations(scene, { objectId, kind: "transform", fromUs, toUs: snapped });
}
