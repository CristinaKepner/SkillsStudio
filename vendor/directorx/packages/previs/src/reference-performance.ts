import { applyAgentPose } from "./agent-pose";
import { swingRotation } from "./bone-rotation";
import { createMotionEvent } from "./motion-library";
import { evaluateCamera, evaluateScene } from "./evaluate";
import { add, cameraAxes, distance, dot, euler, length, mul, qmul, quaternion, sub } from "./math";
import type {
  EvaluatedCamera, ReferenceActorMark, ReferenceJointLandmark, ReferenceImageTarget, ReferenceMotionSample, ReferenceScreenPoint,
  SceneDocument, Shot, StageCamera, StageObject, Vec3, WhiteModelTier,
} from "./types";
import { MAX_STAGE_OBJECT_KEYS } from "./types";
import { ensure, PrevisError } from "./validate";

function sightline(camera: Pick<EvaluatedCamera, "position" | "target" | "fov">, aspect: number) {
  const { forward, right, up } = cameraAxes(camera.position, camera.target);
  const tangent = Math.tan(camera.fov * Math.PI / 360);
  function ray(point: ReferenceScreenPoint) {
    return add(add(forward, mul(right, (2 * point.x - 1) * tangent * aspect)), mul(up, (1 - 2 * point.y) * tangent));
  }
  return { forward, tangent, ray };
}

/** Camera and body-height estimates constrain an editable path from a single view. */
export function referenceRootPosition(
  camera: StageCamera, timeUs: number, point: NonNullable<ReferenceMotionSample["root"]>, aspect: number, seated: boolean,
): Vec3 {
  if (point.position) return [...point.position];
  const floorY = point.floorY ?? 0;
  const evaluated = evaluateCamera(camera, timeUs);
  const { position, target } = evaluated;
  const view = sightline(evaluated, aspect);
  const ray = view.ray(point);
  const height = seated ? 1.35 : 1.8;
  const depthEstimates = [distance(position, target)];
  if (point.height && point.height > .04) depthEstimates.push(height / (2 * point.height * view.tangent));
  if (!point.airborne && Math.abs(ray[1]) > .025) {
    const centerDepth = (floorY + height / 2 - position[1]) / ray[1];
    if (centerDepth > .5 && centerDepth < 25) depthEstimates.push(centerDepth);
  }
  const depth = point.depthM ?? depthEstimates.reduce((a, b) => a + b) / depthEstimates.length;
  const root = add(position, mul(ray, depth));
  const lift = point.airborne;
  root[1] = floorY + (lift ? Math.min(2, Math.max(0, (lift.groundY - lift.footY) * 2 * depth * view.tangent)) : 0);
  return root;
}

const limbPoints = (["left", "right"] as const).flatMap(side => [
  [`${side}Hand`, `${side}LowerArm`], [`${side}Foot`, `${side}Shin`],
] as const);
const fingerPoints = (["left", "right"] as const).flatMap(side =>
  (["Thumb", "Index", "Middle", "Ring", "Pinky"] as const).map(finger => [`${side}${finger}4`, `${side}${finger}3`] as const));

export interface ReferencePerformance {
  actor: StageObject;
  mark: ReferenceActorMark;
  shot: Shot;
  camera: StageCamera;
  tier: WhiteModelTier;
  referenceStartUs: number;
  samples: ReferenceMotionSample[];
}

export function referencePostureAt(mark: ReferenceActorMark, timeUs: number) {
  let latest = -1;
  let posture = mark.posture;
  for (const key of mark.postureKeys ?? []) {
    if (!Number.isSafeInteger(key.timeUs) || key.timeUs < latest || key.timeUs > timeUs
      || (key.posture !== "seated" && key.posture !== "standing")) continue;
    latest = key.timeUs;
    posture = key.posture;
  }
  return posture;
}

function alignBodyDirection(isolated: SceneDocument, timeUs: number, jointId: "spine" | "head",
  start: readonly ReferenceJointLandmark[], end: readonly ReferenceJointLandmark[],
  landmarks: ReadonlyMap<ReferenceJointLandmark, ReferenceScreenPoint>,
  frame: ReturnType<typeof evaluateScene>,
  projectAtDepth: (observed: ReferenceImageTarget, prior: Vec3) => Vec3,
) {
  if (![...start, ...end].every(id => landmarks.has(id))) return false;
  const object = frame.objects[0]!;
  const joints = new Map(object.joints.map(joint => [joint.id, joint]));
  function average(ids: readonly ReferenceJointLandmark[], observed: boolean): Vec3 {
    const points = ids.map(id => {
      const prior = joints.get(id)!.position;
      return observed ? projectAtDepth(landmarks.get(id)!, prior) : prior;
    });
    return mul(points.reduce((sum, p) => add(sum, p)), 1 / points.length);
  }
  const current = sub(average(end, false), average(start, false));
  const target = sub(average(end, true), average(start, true));
  if (length(target) < length(current) * .2) return false;
  const swing = swingRotation(current, target);
  const rotation = euler(qmul(swing, quaternion(joints.get(jointId)!.rotation)));
  applyAgentPose(isolated, { op: "pose.rotate", objectId: object.id, jointId, timeUs, space: "WORLD", rotation });
  return true;
}

function solveSample(isolated: SceneDocument, entry: ReferencePerformance, sample: ReferenceMotionSample, aspect: number) {
  const { actor, mark } = entry;
  const timeUs = entry.shot.inUs + sample.timeUs - entry.referenceStartUs;
  let poseFrame = evaluateScene(isolated, timeUs);
  const camera = poseFrame.cameras[0]!;
  const view = sightline(camera, aspect);
  const landmarks = new Map(sample.joints?.map(joint => [joint.id, joint]));
  const projectAtDepth = (observed: ReferenceImageTarget, prior: Vec3) => {
    const depth = observed.depthM ?? dot(sub(prior, camera.position), view.forward);
    return add(camera.position, mul(view.ray(observed), depth));
  };
  if (alignBodyDirection(isolated, timeUs, "spine", ["leftThigh", "rightThigh"], ["leftUpperArm", "rightUpperArm"],
    landmarks, poseFrame, projectAtDepth)) poseFrame = evaluateScene(isolated, timeUs);
  if (alignBodyDirection(isolated, timeUs, "head", ["head"], ["headTop"], landmarks, poseFrame, projectAtDepth)) {
    poseFrame = evaluateScene(isolated, timeUs);
  }
  const seated = referencePostureAt(mark, sample.timeUs) === "seated";
  function solve(points: ReadonlyArray<readonly [ReferenceJointLandmark, ReferenceJointLandmark]>, frame: ReturnType<typeof evaluateScene>) {
    const prior = new Map(frame.objects[0]!.joints.map(joint => [joint.id, joint.position]));
    for (const [end, middle] of points) {
      const tip = landmarks.get(end), pole = landmarks.get(middle);
      if (!tip || (!pole && !end.endsWith("Hand")) || (seated && end.endsWith("Foot"))) continue;
      try {
        applyAgentPose(isolated, { op: "pose.ik", objectId: actor.id, timeUs, endJointId: end, clamp: true, space: "WORLD",
          target: projectAtDepth(tip, prior.get(end)!),
          // In a hand insert the elbow is often off-screen. Keep the current bend plane.
          pole: pole ? projectAtDepth(pole, prior.get(middle)!) : prior.get(middle)! });
      } catch (error) {
        // A silhouette with collinear or indistinguishable landmarks cannot determine a bend plane.
        if (!(error instanceof PrevisError) || error.reason !== "ik-pole-collinear") throw error;
      }
    }
  }
  // A matched gesture contributes arm depth only. The original frame supplies wrist/elbow
  // targets and key time, so each authored pose remains independently editable.
  let armFrame = poseFrame;
  if (entry.tier === "L2" && sample.gesture && limbPoints.some(([end, mid]) =>
    end.endsWith("Hand") && landmarks.has(end) && landmarks.has(mid))) {
    const base = createMotionEvent(sample.gesture.assetId, 0, "reference-gesture");
    const referenceActor = { ...actor, transform: poseFrame.objects[0]!.world,
      keyframes: [], pose: {}, poseKeyframes: [], actionEvents: [base] };
    const clipTime = Math.min(base.endUs - 1, Math.round(sample.gesture.phase * base.endUs));
    armFrame = evaluateScene({ ...isolated, objects: [referenceActor] }, clipTime);
  }
  for (const pair of limbPoints) solve([pair], pair[0].endsWith("Hand") ? armFrame : poseFrame);
  // Apply distal evidence in the hand position already solved from the visible arm.
  if (entry.tier === "L2" && fingerPoints.some(([end, mid]) => landmarks.has(end) && landmarks.has(mid))) {
    solve(fingerPoints, evaluateScene(isolated, timeUs));
  }
}

/** Rebuild sparse local pose keys from the original frame observations. No library clip is implied by a label. */
export function applyReferencePerformances(scene: SceneDocument, entries: ReferencePerformance[], aspect: number) {
  const hasJointEvidence = (entry: ReferencePerformance) => entry.tier !== "L0"
    && entry.samples.some(sample => sample.joints?.length);
  const refined = new Set(entries.filter(hasJointEvidence).map(entry => entry.actor.id));
  for (const entry of entries) {
    const { actor, shot, camera } = entry;
    if (!refined.has(actor.id)) continue;
    // At a cut, explicitly end interpolation from the previous shot's pose. Ordinary walking keeps the neutral legs.
    actor.poseKeyframes!.push({ timeUs: shot.inUs, ease: "hold", pose: Object.fromEntries(actor.skeleton!.joints
      .map(joint => [joint.id, [0, 0, 0] as Vec3])) });
    ensure(actor.poseKeyframes!.length <= MAX_STAGE_OBJECT_KEYS, "reference-character-pose-key-limit",
      { actor: actor.name, sourceTimeUs: entry.referenceStartUs, limit: MAX_STAGE_OBJECT_KEYS });
    if (!hasJointEvidence(entry)) continue;
    const isolated = { ...scene, objects: [actor], cameras: [camera] };
    let holdUs: number | undefined;
    for (const sample of entry.samples) {
      if (!sample.joints?.length) {
        // Stop a later gesture from interpolating back through observed root-only travel.
        if (sample.root && entry.mark.whiteModel?.locomotion) holdUs = shot.inUs + sample.timeUs - entry.referenceStartUs;
        continue;
      }
      if (holdUs !== undefined && holdUs > shot.inUs) {
        const prior = actor.poseKeyframes!.filter(key => key.timeUs >= shot.inUs).map(key => key.pose);
        actor.poseKeyframes!.push({ timeUs: holdUs, ease: "hold", pose: Object.assign({}, ...prior) });
      }
      holdUs = undefined;
      solveSample(isolated, entry, sample, aspect);
      ensure(actor.poseKeyframes!.length <= MAX_STAGE_OBJECT_KEYS, "reference-character-pose-key-limit",
        { actor: actor.name, sourceTimeUs: sample.timeUs, limit: MAX_STAGE_OBJECT_KEYS });
    }
  }
}
