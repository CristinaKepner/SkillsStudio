import type { Capsule } from "./geometry";
import { closestSegmentPoints, distance, maximumScale, mix } from "./math";
import type { EvaluatedObject, Vec3 } from "./types";

export type ArmSide = "left" | "right";
export type SelfPenetrationArmPart = `${ArmSide}${"LowerArm" | "Hand"}`;
export type SelfPenetrationTorsoPart = "pelvis" | "torso" | "chest";

export interface ArmSelfPenetration {
  side: ArmSide;
  part: SelfPenetrationArmPart;
  otherPart: SelfPenetrationTorsoPart;
  depthM: number;
  /** Centreline point of the hand or forearm capsule closest to the torso capsule. */
  worldPoint: Vec3;
}

export const defaultArmSelfPenetrationMinDepthM = 0.02;

type ArmCapsule = Capsule & { side: ArmSide; part: SelfPenetrationArmPart };
type TorsoCapsule = Capsule & { part: SelfPenetrationTorsoPart };
const armSides = ["left", "right"] as const;
const torsoSegments = [
  ["pelvis", "leftThigh", "rightThigh", 0.115, 0, 1],
  ["torso", "pelvis", "torso", 0.145, 0.18, 1],
  ["chest", "leftUpperArm", "rightUpperArm", 0.125, 0.1, 0.9],
] as const;

/** The shared anatomical envelopes in metres used by the detailed character scan. */
export function armTorsoCapsules(actor: EvaluatedObject): { arms: ArmCapsule[]; torso: TorsoCapsule[] } {
  const joints = new Map(actor.joints.map(joint => [joint.id, joint.position]));
  const scale = maximumScale(actor.world);
  function segment(from: string, to: string, radius: number, start = 0, end = 1) {
    const a = joints.get(from);
    const b = joints.get(to);
    if (!a || !b) return undefined;
    return { a: mix(a, b, start), b: mix(a, b, end), radius: radius * scale };
  }

  const arms: ArmCapsule[] = [];
  for (const side of armSides) {
    const lowerArm = segment(`${side}LowerArm`, `${side}Hand`, 0.046);
    if (lowerArm) arms.push({ ...lowerArm, side, part: `${side}LowerArm` });
    const palm = segment(`${side}Hand`, `${side}Middle2`, 0.037);
    if (palm) arms.push({ ...palm, side, part: `${side}Hand` });
  }
  const torso: TorsoCapsule[] = [];
  for (const [part, from, to, radius, start, end] of torsoSegments) {
    const capsule = segment(from, to, radius, start, end);
    if (capsule) torso.push({ ...capsule, part });
  }
  return { arms, torso };
}

function detailedCharacter(actor: EvaluatedObject) {
  return actor.kind === "character" && (actor.whiteModelTier === undefined || actor.whiteModelTier === "L2");
}

export function supportsArmSelfPenetration(actor: EvaluatedObject, side?: ArmSide): boolean {
  if (!detailedCharacter(actor)) return false;
  const { arms, torso } = armTorsoCapsules(actor);
  return torso.length === torsoSegments.length && (side ? arms.filter(arm => arm.side === side).length === 2 : arms.length === 4);
}

export function armSelfPenetrationSide(endJointId: string): ArmSide | undefined {
  const match = /^(left|right)(?:UpperArm|LowerArm|Hand|(?:Thumb|Index|Middle|Ring|Pinky)[1-4])$/.exec(endJointId);
  return match?.[1] === "left" ? "left" : match?.[1] === "right" ? "right" : undefined;
}

/** Tests the selected wrists and forearms against the same actor's hips, trunk and chest. */
export function inspectArmSelfPenetrations(
  actor: EvaluatedObject,
  { side, minDepthM = defaultArmSelfPenetrationMinDepthM }: { side?: ArmSide; minDepthM?: number } = {},
): ArmSelfPenetration[] {
  if (!detailedCharacter(actor)) return [];
  const { arms, torso } = armTorsoCapsules(actor);
  const selected = side ? arms.filter(arm => arm.side === side) : arms;
  const findings: ArmSelfPenetration[] = [];
  for (const arm of selected) {
    for (const body of torso) {
      const [worldPoint, bodyPoint] = closestSegmentPoints(arm.a, arm.b, body.a, body.b);
      const depthM = arm.radius + body.radius - distance(worldPoint, bodyPoint);
      if (depthM > Math.max(minDepthM, 1e-6))
        findings.push({ side: arm.side, part: arm.part, otherPart: body.part, depthM, worldPoint });
    }
  }
  return findings.sort((a, b) => b.depthM - a.depthM);
}
