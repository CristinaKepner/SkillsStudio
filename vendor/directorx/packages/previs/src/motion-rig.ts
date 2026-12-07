import { euler, type Quat } from "./math";
import type { Vec3 } from "./types";

export type RigJointTransform = { position: Vec3; rotation: Vec3 };
export interface MotionRigData {
  durationUs: number;
  bones: Array<{ id: string; position: number[]; quaternion: number[] }>;
  tracks: Array<{ id: string; channel: string; timesUs: number[]; values: number[] }>;
}

export const rotationOf = (quaternion: Quat): Vec3 => euler(quaternion).map(value => value === 0 ? 0 : value) as Vec3;

export function slerp(a: Quat, b: Quat, t: number): Quat {
  let cosine = a.reduce((sum, value, index) => sum + value * b[index]!, 0);
  const sign = cosine < 0 ? -1 : 1;
  cosine = Math.abs(cosine);
  const angle = Math.acos(Math.min(1, cosine)), sine = Math.sin(angle);
  const start = sine < 1e-6 ? 1 - t : Math.sin((1 - t) * angle) / sine;
  const end = (sine < 1e-6 ? t : Math.sin(t * angle) / sine) * sign;
  const q = a.map((value, index) => value * start + b[index]! * end) as Quat;
  const length = Math.hypot(...q);
  return q.map(value => value / length) as Quat;
}

/** Absolute local transforms shared by every clip; scheduling owns repeat/speed/stretch. */
export function sampleMotionRig(data: MotionRigData, timeUs: number): Record<string, RigJointTransform> {
  const time = Math.min(data.durationUs, Math.max(0, Number.isFinite(timeUs) ? timeUs : 0));
  const result: Record<string, RigJointTransform> = {};
  for (const bone of data.bones) result[bone.id] = {
    position: [...bone.position] as Vec3, rotation: rotationOf(bone.quaternion as Quat),
  };
  for (const track of data.tracks) {
    const times = track.timesUs, count = track.channel === "quaternion" ? 4 : 3;
    let left = 0, right = times.length - 1;
    while (left < right) {
      const middle = Math.ceil((left + right) / 2);
      if (times[middle]! <= time) left = middle; else right = middle - 1;
    }
    const next = Math.min(left + 1, times.length - 1);
    const amount = next === left ? 0 : Math.min(1, Math.max(0, (time - times[left]!) / (times[next]! - times[left]!)));
    const a = track.values.slice(left * count, left * count + count);
    const b = track.values.slice(next * count, next * count + count);
    if (track.channel === "quaternion") result[track.id]!.rotation = rotationOf(slerp(a as Quat, b as Quat, amount));
    else result[track.id]!.position = a.map((value, index) => value + (b[index]! - value) * amount) as Vec3;
  }
  return result;
}
