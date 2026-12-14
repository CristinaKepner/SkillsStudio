import { add, distance } from "./math";
import { isMotionCompatibleCharacter, sampleCharacterMotion } from "./motion-library";
import type { BlockingNode, StageObject, TransformKeyframe, Vec3 } from "./types";

/** A destination owns the performance on its incoming leg. At rest its mood and gaze hold. */
export function blockingPerformance(actor: StageObject, timeUs: number) {
  if (!actor.keyframes.some(k => k.blocking)) return;
  let lastHeading: number | undefined;
  let previous: TransformKeyframe = { timeUs: 0, position: actor.transform.position };
  for (const key of actor.keyframes) {
    if (!key.position) continue;
    if (timeUs < key.timeUs) {
      const depart = previous.timeUs + (previous.blocking?.holdUs ?? 0);
      if (key.ease === "hold" || timeUs < depart) return { node: previous.blocking, lastHeading, seat: previous.blocking?.seat, seatWeight: 1, moving: false, elapsed: 0 };
      const duration = key.timeUs - depart;
      const points = [previous.position!, ...(key.positionPath ?? []), key.position];
      const length = points.slice(1).reduce((sum, p, i) => sum + distance(p, points[i]!), 0);
      const blendUs = Math.min(450_000, duration / 2);
      const enter = key.blocking?.seat && timeUs >= key.timeUs - blendUs;
      const exit = previous.blocking?.seat && timeUs < depart + blendUs;
      const seat = enter ? key.blocking?.seat : exit ? previous.blocking?.seat : undefined;
      const linear = Math.min(1, Math.max(0, enter ? 1 - (key.timeUs - timeUs) / blendUs : exit ? 1 - (timeUs - depart) / blendUs : 0));
      return { node: key.blocking, seat, seatWeight: linear * linear * (3 - 2 * linear), moving: length > .005, elapsed: timeUs - depart, duration };
    }
    if (key.blocking?.gait) {
      const before = [...(key.positionPath ?? [])].reverse().find(p => distance(p, key.position!) > .0001) ?? previous.position!;
      const dx = key.position[0] - before[0], dz = key.position[2] - before[2];
      if (Math.hypot(dx, dz) > .0001) lastHeading = Math.atan2(dx, dz);
    } else lastHeading = undefined;
    previous = key;
  }
  return { node: previous.blocking, lastHeading, seat: previous.blocking?.seat, seatWeight: 1, moving: false, elapsed: 0, duration: 0 };
}

export function blockingWalk(actor: StageObject, gait: BlockingNode["gait"], elapsed: number) {
  if (!gait || !isMotionCompatibleCharacter(actor)) return;
  const speed = { sneak: .62, stroll: .79, walk: 1, brisk: 1.3, run: 1.75 }[gait];
  return sampleCharacterMotion({ ...actor, motionTransitions: undefined, actionEvents: [{
    id: "blocking-walk", description: "Blocking gait", startUs: 0, endUs: 86_400_000_000,
    motion: { assetId: "builtin.walking.v1", playback: "loop", speed },
  }] }, elapsed);
}

export function applyBlockingMood(pose: Record<string, Vec3>, mood: BlockingNode["mood"]) {
  if (!mood) return;
  const pitch = { alert: -.12, relaxed: .07, dejected: .25 }[mood];
  for (const [id, amount] of [["spine1", pitch * .55], ["neck", pitch], ["head", pitch * .4]] as const) {
    if (pose[id]) pose[id] = add(pose[id]!, [amount, 0, 0]);
  }
}
