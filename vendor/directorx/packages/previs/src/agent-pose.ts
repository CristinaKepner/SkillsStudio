import { inverseRotation } from "./bone-rotation";
import { applyBlockingMood, blockingPerformance, blockingWalk } from "./blocking-performance";
import { evaluateScene } from "./evaluate";
import {
  add, cameraAxes, distance, dot, euler, localPoint, qmul, quaternion,
  rotate, sub, transformFromMatrix, worldPoint, type Quat,
} from "./math";
import { effectiveCharacterSkeleton, sampleCharacterMotion } from "./motion-library";
import { sampleJointCorrections } from "./joint-curves";
import {
  armSelfPenetrationSide, defaultArmSelfPenetrationMinDepthM, inspectArmSelfPenetrations, supportsArmSelfPenetration,
  type ArmSide,
} from "./self-penetration";
import type { Ease, EvaluatedCamera, EvaluatedObject, Joint, PoseKeyframe, SceneDocument, Transform, Vec3 } from "./types";
import { ensure, validateVec } from "./validate";
import { solveTwoBone } from "./two-bone-ik";

interface PoseCommand {
  objectId: string;
  timeUs: number;
  ease?: Ease;
}
export type AgentPoseOperation =
  | (PoseCommand & { op: "pose.rotate"; jointId: string; space: "LOCAL" | "POSE" | "WORLD"; rotation: Vec3 })
  | (PoseCommand & {
    op: "pose.ik"; endJointId: string; space: "POSE" | "WORLD"; target: Vec3; pole: Vec3; clamp?: boolean;
    selfCollision?: "report" | "reject";
  });

type IKOperation = Extract<AgentPoseOperation, { op: "pose.ik" }>;

function armSelfCollision(actor: EvaluatedObject | undefined, side: ArmSide) {
  const checked = !!actor && supportsArmSelfPenetration(actor, side);
  const minDepthM = defaultArmSelfPenetrationMinDepthM;
  return { side, checked, minDepthM, findings: checked ? inspectArmSelfPenetrations(actor!, { side, minDepthM }) : [] };
}

function checkIKSelfCollision(scene: SceneDocument, op: IKOperation) {
  const side = armSelfPenetrationSide(op.endJointId);
  const actor = side && evaluateScene(scene, op.timeUs).objects.find(object => object.id === op.objectId);
  const selfCollision = side ? armSelfCollision(actor || undefined, side) : undefined;
  if (op.selfCollision === "reject") {
    const details = { objectId: op.objectId, endJointId: op.endJointId, timeUs: op.timeUs, selfCollision };
    ensure(selfCollision?.checked, "ik-self-collision-unsupported", details);
    ensure(!selfCollision.findings.length, "ik-self-collision", details);
  }
  return selfCollision;
}

/** Later keys in the same batch can change the palm or torso at an IK key's time. */
export function validateIKSelfCollision(scene: SceneDocument, op: IKOperation) {
  if (op.selfCollision === "reject") checkIKSelfCollision(scene, op);
}

const zero: Vec3 = [0, 0, 0];
const identity: Quat = [0, 0, 0, 1];
function rigAt(scene: SceneDocument, objectId: string, timeUs: number, editBase = false) {
  ensure(Number.isSafeInteger(timeUs) && timeUs >= 0 && timeUs <= 86_400_000_000, "invalid-pose-time");
  const source = scene.objects.find(o => o.id === objectId);
  ensure(source?.kind === "character" && source.skeleton, "pose-needs-character", { objectId });
  const frame = evaluateScene(editBase && source.ikConstraints?.length
    ? { ...scene, objects: scene.objects.map(object => object === source ? { ...object, ikConstraints: undefined } : object) }
    : scene, timeUs);
  const actor = frame.objects.find(o => o.id === objectId)!;
  const rest = effectiveCharacterSkeleton(source)!;
  const joints = new Map(rest.joints.map(j => [j.id, j]));
  const evaluated = new Map(actor.joints.map(j => [j.id, j]));
  const sourceIds = new Set(source.skeleton.joints.map(j => j.id));
  const performance = blockingPerformance(source, timeUs);
  const clip = sampleCharacterMotion(source, timeUs);
  const gait = !clip && performance?.moving ? blockingWalk(source, performance.node?.gait, performance.elapsed) : undefined;
  const seatBones = new Set<string>();
  if (!clip && performance?.seat && performance.seatWeight) {
    for (const side of ["left", "right"]) {
      const hip = joints.get(side + "Thigh"), knee = joints.get(side + "Shin"), ankle = joints.get(side + "Foot");
      if (hip?.parentId !== "pelvis" || knee?.parentId !== hip.id || ankle?.parentId !== knee.id) continue;
      seatBones.add(hip.id);
      seatBones.add(knee.id);
      const toe = joints.get(side + "Toe");
      if (toe?.parentId === ankle.id) {
        seatBones.add(ankle.id);
        if (joints.get(side + "ToeEnd")?.parentId === toe.id) seatBones.add(toe.id);
      }
    }
  }
  function driver(id: string) {
    if (!sourceIds.has(id)) return "evaluated-only";
    if (clip && Object.hasOwn(clip, id)) return "motion-clip";
    if (gait && Object.hasOwn(gait, id)) return "blocking-gait";
    if (seatBones.has(id)) return "blocking-seat";
    if (source?.jointCurves?.some(curve => curve.layer === "base" && curve.jointId === id)) return "base-curve";
    return "pose";
  }
  const rotations = new Map<string, Quat>();
  function poseRotation(j: Joint): Quat {
    let q = rotations.get(j.id);
    if (!q) {
      const local = quaternion(add(j.rotation, actor.pose?.[j.id] ?? zero));
      q = j.parentId ? qmul(poseRotation(joints.get(j.parentId)!), local) : local;
      rotations.set(j.id, q);
    }
    return q;
  }
  function joint(id: string) {
    const bone = joints.get(id);
    ensure(bone, "unknown-joint", { objectId, jointId: id });
    return bone;
  }
  function position(id: string): Vec3 { return localPoint(evaluated.get(id)!.position, actor.world); }
  const mood: Record<string, Vec3> = { neck: zero, head: zero, spine1: zero };
  if (!clip) applyBlockingMood(mood, performance?.node?.mood);
  return { source, frame, actor, rest, joints, evaluated, driver, poseRotation, joint, position, mood };
}

// Project with the same Y-up, look-at perspective convention as the desktop renderer.
function projector(camera: EvaluatedCamera, aspect: number) {
  const { forward, right, up } = cameraAxes(camera.position, camera.target);
  const tangent = Math.tan(camera.fov * Math.PI / 360);
  return (world: Vec3) => {
    const v = sub(world, camera.position), depth = dot(v, forward);
    if (depth <= 0) return { x: null, y: null, depth, behind: true, inFrame: false };
    const x = .5 + dot(v, right) / (2 * depth * tangent * aspect);
    const y = .5 - dot(v, up) / (2 * depth * tangent);
    return { x, y, depth, behind: false, inFrame: depth >= camera.near && depth <= camera.far && x >= 0 && x <= 1 && y >= 0 && y <= 1 };
  };
}

export function inspectAgentRig(
  scene: SceneDocument, objectId: string, timeUs: number,
  options: { jointIds?: string[]; cameraId?: string; selfCollisionSides?: readonly ArmSide[] } = {},
) {
  ensure(options.jointIds === undefined || (Array.isArray(options.jointIds) && options.jointIds.length <= 128
    && options.jointIds.every(id => typeof id === "string") && new Set(options.jointIds).size === options.jointIds.length), "invalid-pose-selection");
  const rig = rigAt(scene, objectId, timeUs);
  const camera = options.cameraId !== undefined ? rig.frame.cameras.find(c => c.id === options.cameraId) : undefined;
  ensure(options.cameraId === undefined || camera, "unknown-camera", { cameraId: options.cameraId });
  const screen = camera && projector(camera, scene.exportSettings.width / scene.exportSettings.height);
  const bones = options.jointIds ? options.jointIds.map(id => rig.joint(id)) : rig.rest.joints;
  return {
    objectId, timeUs, rigType: rig.rest.type, rigVersion: rig.rest.version, objectWorld: rig.actor.world,
    ...(camera ? { cameraId: camera.id } : {}),
    ...(rig.source.ikConstraints?.length ? { ikConstraintSamples: rig.actor.ikConstraintSamples ?? [] } : {}),
    ...(options.selfCollisionSides?.length
      ? { selfCollisions: options.selfCollisionSides.map(side => armSelfCollision(rig.actor, side)) } : {}),
    joints: bones.map(bone => {
      const j = rig.evaluated.get(bone.id)!;
      const relative = qmul(inverseRotation(quaternion(bone.rotation)), quaternion(add(bone.rotation, rig.actor.pose?.[bone.id] ?? zero)));
      return { id: j.id, parentId: j.parentId, restPosition: bone.position, restRotation: bone.rotation, axis: bone.axis,
        driver: rig.driver(j.id), localRotation: euler(relative), posePosition: rig.position(j.id), poseRotation: euler(rig.poseRotation(bone)),
        worldPosition: j.position, worldRotation: j.rotation, ...(screen ? { screen: screen(j.position) } : {}) };
    }),
  };
}

/** The engine decomposes affine transforms by QR; removing object stretch before factoring an absolute
 * world rotation also handles nonuniform scale and shear inherited from an object's parents. */
function rotationInArmature(rotation: Vec3, actor: Transform): Quat {
  const q = quaternion(rotation);
  const columns = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]).flatMap(axis =>
    [...localPoint(add(actor.position, rotate(axis, q)), actor), 0]);
  return quaternion(transformFromMatrix([...columns, 0, 0, 0, 1]).rotation);
}

function requireWritable(rig: ReturnType<typeof rigAt>, bone: Joint) {
  const driver = rig.driver(bone.id);
  ensure(driver === "pose", "pose-channel-driven", { objectId: rig.actor.id, jointId: bone.id, driver });
}

/** Mutates only the caller's scene draft after all validation and solving has succeeded. */
export function applyAgentPose(scene: SceneDocument, op: AgentPoseOperation) {
  const rig = rigAt(scene, op.objectId, op.timeUs, true);
  const changed: Record<string, Vec3> = Object.create(null);
  const parentOrientation = (j: Joint) => j.parentId ? rig.poseRotation(rig.joint(j.parentId)) : identity;
  const corrections = sampleJointCorrections(rig.source, op.timeUs);
  function write(j: Joint, local: Quat) {
    // Saved keys are component offsets from the bind Euler. The evaluated result includes the blocking mood.
    const correction = corrections.get(j.id);
    const base = correction ? qmul(local, inverseRotation(quaternion(correction))) : local;
    changed[j.id] = sub(sub(euler(base), j.rotation), rig.mood[j.id] ?? zero);
  }
  let achievedWorld: Vec3 | undefined, residualMeters: number | undefined;
  if (op.op === "pose.rotate") {
    validateVec(op.rotation, "pose.rotation");
    const j = rig.joint(op.jointId);
    requireWritable(rig, j);
    ensure(["LOCAL", "POSE", "WORLD"].includes(op.space), "invalid-pose-space");
    if (op.space === "LOCAL") write(j, qmul(quaternion(j.rotation), quaternion(op.rotation)));
    else {
      const target = op.space === "WORLD" ? rotationInArmature(op.rotation, rig.actor.world) : quaternion(op.rotation);
      write(j, qmul(inverseRotation(parentOrientation(j)), target));
    }
  } else {
    ensure(op.space === "POSE" || op.space === "WORLD", "invalid-pose-space");
    validateVec(op.target, "pose.target");
    validateVec(op.pole, "pose.pole");
    ensure(op.clamp === undefined || typeof op.clamp === "boolean", "invalid-ik-clamp");
    ensure(op.selfCollision === undefined || op.selfCollision === "report" || op.selfCollision === "reject",
      "invalid-ik-self-collision");
    const end = rig.joint(op.endJointId), mid = end.parentId && rig.joint(end.parentId);
    const root = mid && mid.parentId && rig.joint(mid.parentId);
    ensure(mid && root, "ik-needs-two-bones", { endJointId: end.id });
    requireWritable(rig, root);
    requireWritable(rig, mid);
    const target = op.space === "WORLD" ? localPoint(op.target, rig.actor.world) : op.target;
    const pole = op.space === "WORLD" ? localPoint(op.pole, rig.actor.world) : op.pole;
    const a = rig.position(root.id), b = rig.position(mid.id), c = rig.position(end.id);
    const solved = solveTwoBone(a, b, c, rig.poseRotation(root), rig.poseRotation(mid), parentOrientation(root), target, pole);
    ensure(solved.status === "solved", solved.status === "collapsed" ? "ik-zero-length-bone" : "ik-pole-collinear");
    achievedWorld = worldPoint(solved.tip, rig.actor.world);
    const requestedWorld = worldPoint(target, rig.actor.world);
    residualMeters = distance(achievedWorld, requestedWorld);
    ensure(op.clamp || residualMeters < 1e-6, "ik-target-unreachable", { requestedWorld, achievableWorld: achievedWorld, residualMeters });

    write(root, solved.upper);
    write(mid, solved.lower);
  }
  ensure(op.ease === undefined || ["linear", "smooth", "hold"].includes(op.ease), "invalid-easing");
  const keys = rig.source.poseKeyframes ?? [];
  const index = keys.findIndex(k => k.timeUs === op.timeUs);
  const existing = keys[index];
  let nextKeys: PoseKeyframe[];
  if (existing) {
    // Easing is a property of this entire existing key, including unrelated channels on it.
    ensure(!op.ease || op.ease === (existing.ease ?? "linear") || Object.keys(existing.pose).every(id => Object.hasOwn(changed, id)),
      "pose-easing-conflict", { timeUs: op.timeUs });
    nextKeys = [...keys];
    nextKeys[index] = { ...existing, pose: { ...existing.pose, ...changed }, ...(op.ease ? { ease: op.ease } : {}) };
  } else {
    ensure(keys.length < 2048, "pose-keyframe-limit");
    nextKeys = [...keys, { timeUs: op.timeUs, pose: changed, ...(op.ease ? { ease: op.ease } : {}) }]
      .sort((a, b) => a.timeUs - b.timeUs);
  }
  const selfCollision = op.op === "pose.ik" && (armSelfPenetrationSide(op.endJointId) || op.selfCollision === "reject")
    ? checkIKSelfCollision({
      ...scene,
      objects: scene.objects.map(object => object === rig.source ? { ...object, poseKeyframes: nextKeys } : object),
    }, op) : undefined;
  if (existing) Object.assign(existing, nextKeys[index]);
  else rig.source.poseKeyframes = nextKeys;
  return { jointIds: Object.keys(changed), ...(achievedWorld ? { achievedWorld, residualMeters } : {}),
    ...(selfCollision ? { selfCollision } : {}) };
}
