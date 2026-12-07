import { inverseRotation } from "./bone-rotation";
import { clamp, euler, localPoint, mix, qmul, quaternion, sub, worldPoint, type Quat } from "./math";
import { slerp } from "./motion-rig";
import { solveTwoBone } from "./two-bone-ik";
import type { EvaluatedJoint, IKAnchor, IKConstraint, Joint, StageObject, Transform, Vec3 } from "./types";

export const MAX_IK_CONSTRAINTS = 128;
export const MAX_IK_ANCHOR_KEYS = 256;

export function dropIKTargetReferences(objects: StageObject[], ids: ReadonlySet<string>) {
  for (const o of objects) if (o.ikConstraints?.length) {
    o.ikConstraints = o.ikConstraints.filter(c => [c.target, c.pole].every(a => a.space !== "OBJECT" || !ids.has(a.objectId)));
    if (!o.ikConstraints.length) delete o.ikConstraints;
  }
}

export function ikChain(joints: ReadonlyMap<string, Joint>, endJointId: string) {
  const end = joints.get(endJointId), mid = end?.parentId ? joints.get(end.parentId) : undefined;
  const upper = mid?.parentId ? joints.get(mid.parentId) : undefined;
  return end && mid && upper ? { end, mid, upper } : undefined;
}

export function ikJointDescendsFrom(joints: ReadonlyMap<string, Joint>, id: string, ancestorId: string): boolean {
  for (let joint = joints.get(id); joint; joint = joint.parentId ? joints.get(joint.parentId) : undefined) {
    if (joint.id === ancestorId) return true;
  }
  return false;
}

export function ikConstraintWeight(constraint: IKConstraint, timeUs: number): number {
  const { startUs, endUs, blendInUs, blendOutUs } = constraint;
  if (timeUs < startUs || timeUs >= endUs) return 0;
  const t = Math.min(blendInUs ? clamp((timeUs - startUs) / blendInUs) : 1,
    blendOutUs ? clamp((endUs - timeUs) / blendOutUs) : 1);
  return (constraint.weight ?? 1) * t * t * (3 - 2 * t);
}

function anchorPoint(anchor: IKAnchor, startUs: number, timeUs: number): Vec3 {
  let point = anchor.point, previous = startUs;
  for (const key of anchor.keys ?? []) {
    if (timeUs < key.timeUs) {
      const t = clamp((timeUs - previous) / (key.timeUs - previous));
      return mix(point, key.point, key.ease === "hold" ? 0 : key.ease === "smooth" ? t * t * (3 - 2 * t) : t);
    }
    point = key.point;
    previous = key.timeUs;
  }
  return point;
}

const identity: Quat = [0, 0, 0, 1];

/** Solve after motion layers; never replace authored pose keys. */
export function solveIKConstraint(
  constraint: IKConstraint, timeUs: number, weight: number, armatureWorld: Transform,
  joints: ReadonlyMap<string, Joint>, evaluated: ReadonlyMap<string, EvaluatedJoint>,
  objectWorld: (id: string) => Transform | undefined, pose: Record<string, Vec3>,
) {
  const chain = ikChain(joints, constraint.endJointId);
  if (!chain) return undefined;
  function inArmature(anchor: IKAnchor): Vec3 | undefined {
    const p = anchorPoint(anchor, constraint.startUs, timeUs);
    if (anchor.space === "WORLD") return localPoint(p, armatureWorld);
    if (anchor.space === "BONE") {
      const joint = evaluated.get(anchor.jointId);
      return joint && worldPoint(p, joint.world);
    }
    const object = objectWorld(anchor.objectId);
    return object && localPoint(worldPoint(p, object), armatureWorld);
  }
  const target = inArmature(constraint.target), pole = inArmature(constraint.pole);
  if (!target || !pole) return undefined;
  const upper = evaluated.get(chain.upper.id)!, mid = evaluated.get(chain.mid.id)!, end = evaluated.get(chain.end.id)!;
  const upperRotation = quaternion(upper.rotation), midRotation = quaternion(mid.rotation);
  const parentRotation = chain.upper.parentId ? quaternion(evaluated.get(chain.upper.parentId)!.rotation) : identity;
  const result = solveTwoBone(upper.position, mid.position, end.position, upperRotation, midRotation, parentRotation, target, pole);
  if (result.status === "solved") {
    pose[upper.id] = sub(euler(slerp(qmul(inverseRotation(parentRotation), upperRotation), result.upper, weight)), chain.upper.rotation);
    pose[mid.id] = sub(euler(slerp(qmul(inverseRotation(upperRotation), midRotation), result.lower, weight)), chain.mid.rotation);
  }
  return { id: constraint.id, endJointId: end.id, weight, status: result.status, requestedWorld: worldPoint(target, armatureWorld) };
}
