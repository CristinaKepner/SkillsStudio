import { add, clamp, euler, length, qmul, quaternion, rotate, sub, type Quat } from "./math";
import { inverseRotation, swingRotation } from "./bone-rotation";
import { slerp } from "./motion-rig";
import type { Joint, Skeleton, Vec3 } from "./types";

const zero: Vec3 = [0, 0, 0];
const identity: Quat = [0, 0, 0, 1];
/** Aim the actual bind-space bone segments, then write local offsets for the shared FK evaluator. */
export function seatedSkeleton(skeleton: Skeleton, pose: Record<string, Vec3>, seatHeight: number, weight: number): Skeleton {
  const joints = new Map(skeleton.joints.map(j => [j.id, j]));
  const pelvis = joints.get("pelvis");
  if (!pelvis) return skeleton;
  const legs = ["left", "right"].flatMap(side => {
    const hip = joints.get(side + "Thigh"), knee = joints.get(side + "Shin"), ankle = joints.get(side + "Foot");
    if (!hip || !knee || !ankle || hip.parentId !== pelvis.id || knee.parentId !== hip.id || ankle.parentId !== knee.id
      || length(knee.position) < 1e-6 || length(ankle.position) < 1e-6) return [];
    return [{ hip, knee, ankle, toe: joints.get(side + "Toe"), tip: joints.get(side + "ToeEnd") }];
  });
  if (!legs.length) return skeleton;

  // A rig may have a rotated root above the pelvis. Solve in actor space, then move the pelvis in its parent frame.
  const ancestors: Joint[] = [];
  for (let joint = pelvis; joint.parentId;) {
    const parent = joints.get(joint.parentId);
    if (!parent) break;
    ancestors.unshift(parent);
    joint = parent;
  }
  let pelvisPosition = zero, parentRotation = identity, neutralParent = identity;
  const posedRotation = (j: Joint) => quaternion(add(j.rotation, pose[j.id] ?? zero));
  for (const joint of ancestors) {
    pelvisPosition = add(pelvisPosition, rotate(joint.position, parentRotation));
    parentRotation = qmul(parentRotation, posedRotation(joint));
    neutralParent = qmul(neutralParent, quaternion(joint.rotation));
  }
  pelvisPosition = add(pelvisPosition, rotate(pelvis.position, parentRotation));
  const pelvisRotation = qmul(parentRotation, posedRotation(pelvis));
  const neutralPelvis = qmul(neutralParent, quaternion(pelvis.rotation));
  const standingHipY = (hip: Joint) => pelvisPosition[1] + rotate(hip.position, pelvisRotation)[1];
  const lift = legs.reduce((total, { hip }) => total + seatHeight + hip.radius * .7 - standingHipY(hip), 0) / legs.length;

  let groundCorrection = 0;
  for (const { hip, knee, ankle, toe, tip } of legs) {
    let targetParent = pelvisRotation, restParent = neutralPelvis;
    let blendedParent = pelvisRotation, blendedY = standingHipY(hip) + lift * weight;
    function aim(joint: Joint, child: Joint, direction: Vec3, groundContact = false) {
      const rest = qmul(restParent, quaternion(joint.rotation));
      const target = qmul(swingRotation(rotate(child.position, rest), direction), rest);
      const local = qmul(inverseRotation(targetParent), target);
      const blended = slerp(posedRotation(joint), local, weight);
      pose[joint.id] = sub(euler(blended), joint.rotation);
      // Bending and lowering interpolate at different rates. Keep the moving sole above the floor.
      blendedParent = qmul(blendedParent, blended);
      blendedY += rotate(child.position, blendedParent)[1];
      if (groundContact) groundCorrection = Math.max(groundCorrection, child.radius * weight - blendedY);
      restParent = rest;
      targetParent = target;
    }
    const hasToe = toe && toe.parentId === ankle.id && length(toe.position) > 1e-6;
    const footPitch = .48;
    const ankleY = hasToe ? toe.radius + footPitch * length(toe.position) : ankle.radius;
    const thighLength = length(knee.position), shinLength = length(ankle.position);
    const hipY = standingHipY(hip) + lift;
    const thighDrop = clamp(hipY - ankleY - .99 * shinLength, thighLength * .025, thighLength * .24);
    const outward = Math.sign(hip.position[0]) * .045 * thighLength;
    const ahead = Math.sqrt(thighLength ** 2 - thighDrop ** 2 - outward ** 2);
    aim(hip, knee, [outward, -thighDrop, ahead]);
    // On a low chair the feet can extend forward. On a high chair let them hang within the leg's reach.
    const shinDrop = clamp(hipY - thighDrop - ankleY, 0, shinLength);
    aim(knee, ankle, [0, -shinDrop, Math.sqrt(Math.max(0, shinLength ** 2 - shinDrop ** 2))], true);
    if (hasToe) {
      aim(ankle, toe, [0, -footPitch, Math.sqrt(1 - footPitch ** 2)], true);
      if (tip && tip.parentId === toe.id && length(tip.position) > 1e-6) aim(toe, tip, [0, 0, 1], true);
    }
  }
  const position = add(pelvis.position, rotate([0, lift * weight + groundCorrection, 0], inverseRotation(parentRotation)));
  return { ...skeleton, joints: skeleton.joints.map(j => j.id === pelvis.id ? { ...j, position } : j) };
}
