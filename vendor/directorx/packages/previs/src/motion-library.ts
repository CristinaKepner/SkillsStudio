import type { CharacterActionEvent, Skeleton, StageObject, Vec3 } from "./types";
import { walkingSkeleton } from "./walking-rig";
import { sampleMotionRig, type MotionRigData } from "./motion-rig";
import { curveState, sampleTransition } from "./motion-curves";
import walking from "./assets/walking-rig.json";
import shortWalk from "./assets/walking-31f-rig.json";
import elbowPunch from "./assets/illegal-elbow-punch-rig.json";
import salute from "./assets/salute-rig.json";
import { cafeGestures } from "./cafe-gestures";

export interface MotionAsset {
  id: string;
  name: string;
  nameZh: string;
  durationUs: number;
  skeletonType: string;
  source: "local";
}

const clips: Array<{ id: string; name: string; nameZh: string; rig: MotionRigData & { skeletonType: string } }> = [
  { id: "builtin.walking.v1", name: "Walking", nameZh: "行走", rig: walking },
  { id: "builtin.walking-31f.v1", name: "Walking (short cycle)", nameZh: "行走（短周期）", rig: shortWalk },
  { id: "builtin.illegal-elbow-punch.v1", name: "Illegal Elbow Punch", nameZh: "肘击", rig: elbowPunch },
  { id: "builtin.salute.v1", name: "Salute", nameZh: "敬礼", rig: salute },
  ...cafeGestures,
];
const assets: readonly MotionAsset[] = clips.map(({ id, name, nameZh, rig }) => ({
  id, name, nameZh, durationUs: rig.durationUs, skeletonType: rig.skeletonType, source: "local",
}));

/** Consumers store IDs, never a machine-specific file path. A future provider can resolve the same contract. */
export const listMotionAssets = (): MotionAsset[] => assets.map(asset => ({ ...asset }));
/** Portable source data for deterministic exports; callers cannot mutate the shared library. */
export const getMotionRigData = (id: string): (MotionRigData & { skeletonType: string }) | undefined => {
  const rig = clips.find(clip => clip.id === id)?.rig;
  return rig ? structuredClone(rig) : undefined;
};
export const getMotionAsset = (id: string): MotionAsset | undefined => {
  const asset = assets.find(item => item.id === id);
  return asset ? { ...asset } : undefined;
};
export function createMotionEvent(assetId: string, startUs: number, id: string = globalThis.crypto.randomUUID()): CharacterActionEvent {
  const asset = getMotionAsset(assetId);
  if (!asset) throw new Error("unknown-motion-asset");
  if (!Number.isSafeInteger(startUs) || startUs < 0 || startUs + asset.durationUs > 86_400_000_000)
    throw new Error("invalid-action-event-window");
  return { id, startUs, endUs: startUs + asset.durationUs, description: `${asset.nameZh} · ${asset.name}`,
    motion: { assetId, playback: "loop", speed: 1 } };
}

const legacyJoints: Array<[string, string | null, Vec3]> = [
  ["root", null, [0, 0, 0]], ["pelvis", "root", [0, 0.95, 0]], ["torso", "pelvis", [0, 0.35, 0]], ["head", "torso", [0, 0.35, 0]],
  ["leftUpperArm", "torso", [-0.24, 0.04, 0]], ["leftLowerArm", "leftUpperArm", [-0.04, -0.27, 0]], ["leftHand", "leftLowerArm", [0, -0.25, 0]],
  ["rightUpperArm", "torso", [0.24, 0.04, 0]], ["rightLowerArm", "rightUpperArm", [0.04, -0.27, 0]], ["rightHand", "rightLowerArm", [0, -0.25, 0]],
  ["leftThigh", "pelvis", [-0.11, -0.12, 0]], ["leftShin", "leftThigh", [0, -0.39, 0]], ["leftFoot", "leftShin", [0, -0.37, 0.09]],
  ["rightThigh", "pelvis", [0.11, -0.12, 0]], ["rightShin", "rightThigh", [0, -0.39, 0]], ["rightFoot", "rightShin", [0, -0.37, 0.09]],
];
const rigHierarchy = walkingSkeleton().joints.map(({ id, parentId }) => ({ id, parentId }));
export function isLegacyHumanoid(skeleton: Skeleton | undefined): boolean {
  return skeleton?.type === "whitebox.humanoid" && skeleton.version === 1 && skeleton.joints.length === legacyJoints.length
    && legacyJoints.every(([id, parentId, position]) => skeleton.joints.some(joint => joint.id === id
      && joint.parentId === parentId && joint.rotation.every(value => Math.abs(value) < 1e-8)
      && joint.position.every((value, axis) => Math.abs(value - position[axis]!) < 1e-8)));
}
export function isMotionCompatibleCharacter(object: StageObject): boolean {
  if (object.kind !== "character") return false;
  const skeleton = object.skeleton;
  if (isLegacyHumanoid(skeleton)) return true;
  if (skeleton?.type !== "whitebox.mixamo" || skeleton.version !== 1 || skeleton.joints.length !== rigHierarchy.length) return false;
  const parents = new Map(skeleton.joints.map(joint => [joint.id, joint.parentId]));
  return rigHierarchy.every(joint => parents.get(joint.id) === joint.parentId);
}

/** Older standard mannequins gain the detailed rig without modifying saved source documents. */
export function effectiveCharacterSkeleton(object: StageObject): Skeleton | undefined {
  return isLegacyHumanoid(object.skeleton) ? walkingSkeleton() : object.skeleton;
}

export function sampleCharacterMotion(object: StageObject, timeUs: number): Record<string, { position: Vec3; rotation: Vec3 }> | undefined {
  const transition = object.motionTransitions?.find(item => item.startUs <= timeUs && timeUs < item.endUs);
  if (transition) return sampleTransition(transition, timeUs);
  const event = object.actionEvents?.find(item => item.motion && item.startUs <= timeUs && timeUs < item.endUs);
  if (!event?.motion) return undefined;
  const asset = getMotionAsset(event.motion.assetId);
  if (!asset) throw new Error("unknown-motion-asset");
  const unwrapped = motionSourceState(event, timeUs - event.startUs)[0];
  const sourceUs = event.motion.playback === "stretch" ? unwrapped : unwrapped % asset.durationUs;
  return sampleMotionRig(clips.find(clip => clip.id === asset.id)!.rig, sourceUs);
}
export function motionSourceState(event: CharacterActionEvent, elapsedUs: number): [number, number, number] {
  const curve = event.motion?.timeMap?.find(c => c.startUs <= elapsedUs && elapsedUs <= c.endUs);
  if (curve) return curveState(curve, elapsedUs);
  const asset = getMotionAsset(event.motion!.assetId)!;
  const rate = event.motion!.playback === "stretch" ? asset.durationUs / (event.endUs - event.startUs) : event.motion!.speed;
  // Preserve the legacy arithmetic order as well as the formula outside an edited time map.
  const sourceUs = event.motion!.playback === "stretch"
    ? elapsedUs / (event.endUs - event.startUs) * asset.durationUs : elapsedUs * rate;
  return [sourceUs, rate, 0];
}
