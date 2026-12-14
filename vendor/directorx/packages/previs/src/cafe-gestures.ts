import neutralRig from "./assets/walking-rig.json";
import { add, mul, quaternion, type Quat } from "./math";
import { rotationOf } from "./motion-rig";
import type { Vec3 } from "./types";

// Authored joint offsets, in local XYZ radians from the standing whitebox pose.
// The peak is at 0.60 s; each clip then returns to the same standing pose.
const offerCoffee: Record<string, Vec3> = {
  spine1: [0.045, 0, 0], head: [0.07, 0.045, 0],
  rightUpperArm: [0.957941, -0.408825, -1.448008],
  rightLowerArm: [0.901767, 0.125499, 0.258117], rightHand: [0.131585, -0.031543, 0.079552],
};
const handToHeart: Record<string, Vec3> = {
  spine1: [0.035, 0, 0], head: [0.115, -0.03, 0],
  rightUpperArm: [0.849414, -0.297354, -1.409468],
  rightLowerArm: [1.145422, 0.917107, 1.306802], rightHand: [0.881776, 0.002930, 0.557078],
};
const indicateTable: Record<string, Vec3> = {
  torso: [0.035, 0.15, 0], head: [0.12, 0.24, 0],
  leftUpperArm: [0.838712, 0.354452, 1.524268],
  leftLowerArm: [0.057409, 0.019637, 0.659000], leftHand: [-0.235076, 0.031303, -0.512724],
};

function gesture(id: string, pose: Record<string, Vec3>) {
  const durationUs = 1_200_000;
  const timesUs = Array.from({ length: 25 }, (_, i) => 50_000 * i);
  const bones = neutralRig.bones.map(bone => ({ ...bone, quaternion: bone.neutralQuaternion }));
  const tracks = bones.filter(bone => bone.id in pose).map(bone => {
    const rest = rotationOf(bone.quaternion as Quat);
    const values = timesUs.flatMap(time => {
      const phase = Math.min(time, durationUs - time) / (durationUs / 2);
      const weight = phase * phase * (3 - 2 * phase);
      return quaternion(add(rest, mul(pose[bone.id]!, weight)));
    });
    return { id: bone.id, channel: "quaternion", timesUs, values };
  });
  return { schemaVersion: 1, id, skeletonType: neutralRig.skeletonType,
    skeletonVersion: neutralRig.skeletonVersion, durationUs, bones, tracks };
}

export const cafeGestures = [
  { id: "builtin.offer-coffee.v1", name: "Offer Coffee", nameZh: "递咖啡", rig: gesture("offer-coffee", offerCoffee) },
  { id: "builtin.hand-to-heart.v1", name: "Hand to Heart", nameZh: "手放心口", rig: gesture("hand-to-heart", handToHeart) },
  { id: "builtin.indicate-table.v1", name: "Indicate the Table", nameZh: "示意桌位", rig: gesture("indicate-table", indicateTable) },
];
