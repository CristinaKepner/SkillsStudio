import data from "./assets/walking-rig.json";
import type { Quat } from "./math";
import { rotationOf, sampleMotionRig, type RigJointTransform } from "./motion-rig";
import type { Skeleton, Vec3 } from "./types";

export const WALKING_DURATION_US = data.durationUs;
export const WALKING_SKELETON_TYPE = data.skeletonType;
export type { RigJointTransform } from "./motion-rig";

/** A standing 1.8 m whitebox rig, including fingers/toes and the original attachment IDs. */
export function walkingSkeleton(): Skeleton {
  return { type: data.skeletonType, version: data.skeletonVersion, joints: data.bones.map(bone => ({
    id: bone.id, parentId: bone.parentId, position: [...bone.position] as Vec3,
    axis: [1, 0, 0], rotation: rotationOf(bone.neutralQuaternion as Quat), radius: bone.radius,
  })) };
}

/** Absolute local transforms; callers own scheduling/repeat/speed. XZ root motion is removed. */
export function sampleWalkingRig(timeUs: number): Record<string, RigJointTransform> {
  return sampleMotionRig(data, timeUs);
}
