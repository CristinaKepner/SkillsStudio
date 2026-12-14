import { withLightShape } from "./lights";
import type {
  CameraKeyframe,
  CameraFocus,
  EvaluatedCamera,
  EvaluatedJoint,
  EvaluatedObject,
  EvaluatedScene,
  PoseKeyframe,
  PreviewSample,
  ProgramFrame,
  SceneDocument,
  Shot,
  StageCamera,
  StageObject,
  Transform,
  TransformKeyframe,
  Vec3,
} from "./types";
import {
  add,
  clamp,
  compose,
  identityTransform,
  maximumScale,
  localPoint,
  mix,
  mixAngles,
  mul,
  sub,
  transformMatrix,
  distance,
} from "./math";
import { createCamera } from "./defaults";
import { ensure } from "./validate";
import { effectiveCharacterSkeleton, sampleCharacterMotion } from "./motion-library";
import { blockingPerformance, blockingWalk, applyBlockingMood } from "./blocking-performance";
import { seatedSkeleton } from "./seated-pose";
import { ikConstraintWeight, solveIKConstraint } from "./persistent-ik";
import { applyAdditiveJointCurves, applyBaseJointCurves, jointCurveEndUs } from "./joint-curves";

type ShotScope = Pick<PreviewSample, "shotId" | "cameraId">;
import { characterColors } from "./character-colors";

const easing = (t: number, e?: string) =>
  e === "hold" ? 0 : e === "smooth" ? t * t * (3 - 2 * t) : t;
/** Arc-length sampling preserves hand-drawn corners and is independent of pointer sampling density. */
export function samplePositionPath(start: Vec3, end: Vec3, points: readonly Vec3[], t: number): Vec3 {
  if (t <= 0) return [...start];
  if (t >= 1) return [...end];
  const path = [start, ...points, end];
  const lengths = path.slice(1).map((point, index) => Math.hypot(...sub(point, path[index]!)));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  if (total < 1e-10) return [...start];
  let distance = total * t;
  for (let i = 0; i < lengths.length; i++) {
    const length = lengths[i]!;
    if (length > 0 && distance <= length) return mix(path[i]!, path[i + 1]!, distance / length);
    distance -= length;
  }
  return [...end];
}
function sample<T extends { timeUs: number; ease?: string }>(
  keys: T[],
  timeUs: number,
): { a: T; b: T; t: number } | null {
  if (!keys.length) return null;
  let a = keys[0]!;
  if (timeUs <= a.timeUs) return { a, b: a, t: 0 };
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i]!;
    if (timeUs < b.timeUs)
      return {
        a,
        b,
        t: easing((timeUs - a.timeUs) / (b.timeUs - a.timeUs), b.ease),
      };
    a = b;
  }
  return { a, b: a, t: 0 };
}
export function transformAt(o: StageObject, timeUs: number): Transform {
  const result = structuredClone(o.transform);
  for (const channel of ["position", "rotation", "scale"] as const) {
    const keys = o.keyframes.filter((k) => k[channel] !== undefined);
    const initial: TransformKeyframe = {
      timeUs: 0,
      [channel]: o.transform[channel],
    };
    if (keys[0]?.timeUs !== 0) keys.unshift(initial);
    const s = sample(keys, timeUs);
    if (s) {
      const a = s.a[channel]!,
        b = s.b[channel]!;
      if (channel === "position" && s.a !== s.b && s.a.blocking?.holdUs) {
        const depart = s.a.timeUs + s.a.blocking.holdUs;
        s.t = easing(clamp((timeUs - depart) / Math.max(1, s.b.timeUs - depart)), s.b.ease);
      }
      result[channel] =
        channel === "rotation" ? mixAngles(a, b, s.t)
          : channel === "position" && s.a !== s.b && s.b.positionPath?.length
            ? samplePositionPath(a, b, s.b.positionPath, s.t) : mix(a, b, s.t);
    }
  }
  return result;
}
function poseAt(o: StageObject, timeUs: number): Record<string, Vec3> {
  const result = structuredClone(o.pose ?? {});
  for (const j of o.skeleton?.joints ?? []) {
    const keys = (o.poseKeyframes ?? []).filter(
      (k) => k.pose[j.id] !== undefined,
    );
    const initial: PoseKeyframe = {
      timeUs: 0,
      pose: { [j.id]: o.pose?.[j.id] ?? [0, 0, 0] },
    };
    if (keys[0]?.timeUs !== 0) keys.unshift(initial);
    const s = sample(keys, timeUs);
    if (s) result[j.id] = mixAngles(s.a.pose[j.id]!, s.b.pose[j.id]!, s.t);
  }
  applyBaseJointCurves(o, result, timeUs);
  return result;
}
function jointsAt(
  o: StageObject,
  world: Transform,
  pose: Record<string, Vec3>,
): EvaluatedJoint[] {
  const result = new Map<string, EvaluatedJoint>();
  const js = new Map(o.skeleton?.joints.map((j) => [j.id, j]) ?? []);
  const visit = (id: string): EvaluatedJoint => {
    const cached = result.get(id);
    if (cached) return cached;
    const j = js.get(id)!;
    const parent = j.parentId ? visit(j.parentId).world : world;
    const local = {
      position: j.position,
      rotation: add(j.rotation, pose[id] ?? [0, 0, 0]),
      scale: [1, 1, 1] as Vec3,
    };
    const t = compose(parent, local);
    const r = {
      id: j.id,
      parentId: j.parentId,
      position: t.position,
      rotation: t.rotation,
      world: t,
      radius: j.radius * maximumScale(t),
    };
    result.set(id, r);
    return r;
  };
  return [...js.keys()].map(visit);
}
export function evaluateScene(
  scene: SceneDocument,
  timeUs: number,
  scope?: ShotScope,
): EvaluatedScene {
  timeUs = Math.max(0, Math.round(timeUs));
  const shotId = scene.whiteModelShots?.length ? whiteModelShotAt(scene, timeUs, scope)?.id : undefined;
  const tiers = new Map(scene.whiteModelShots?.find(shot => shot.shotId === shotId)?.actors.map(actor => [actor.objectId, actor.tier]));
  // Identity colors are part of the evaluated image, including clean previews and final output.
  const colors = characterColors(scene.objects);
  const source = new Map(scene.objects.map((o) => [o.id, o]));
  const found = new Map<string, EvaluatedObject>();
  const visiting = new Set<string>();
  // Sample authored marks independently of look direction so two actors may look at each other.
  const marks = new Map<string, Transform>();
  const mark = (id: string): Transform => {
    const cached = marks.get(id);
    if (cached) return cached;
    const actor = source.get(id)!, local = transformAt(actor, timeUs);
    let result = actor.parentId ? compose(mark(actor.parentId), local) : local;
    if (actor.binding) {
      const owner = source.get(actor.binding.characterId)!;
      const rig = { ...owner, skeleton: effectiveCharacterSkeleton(owner) };
      const pose = poseAt(rig, timeUs), motion = sampleCharacterMotion(owner, timeUs);
      if (motion && rig.skeleton) rig.skeleton = { ...rig.skeleton, joints: rig.skeleton.joints.map(joint => {
        const sample = motion[joint.id];
        if (!sample) return joint;
        pose[joint.id] = sub(sample.rotation, joint.rotation);
        return { ...joint, position: sample.position };
      }) };
      applyAdditiveJointCurves(rig, pose, timeUs);
      const joint = jointsAt(rig, mark(owner.id), pose).find(j => j.id === actor.binding!.jointId);
      if (joint) result = compose(joint.world, actor.binding.offset);
    }
    marks.set(id, result);
    return result;
  };
  const partners = new Map<string, string>();
  for (const clip of (scene.dialogue ?? []).filter(c => c.partnerId && c.objectId && c.clock === "source"
    && c.startUs <= timeUs && timeUs < c.startUs + c.durationUs).sort((a, b) => b.startUs - a.startUs || a.id.localeCompare(b.id))) {
    if (!partners.has(clip.objectId!) && !partners.has(clip.partnerId!)) {
      partners.set(clip.objectId!, clip.partnerId!); partners.set(clip.partnerId!, clip.objectId!);
    }
  }
  const visit = (id: string): EvaluatedObject => {
    const cached = found.get(id);
    if (cached) return cached;
    ensure(!visiting.has(id), "ik-object-cycle", { objectId: id });
    visiting.add(id);
    const o = source.get(id)!;
    const local = transformAt(o, timeUs);
    const performance = o.kind === "character" ? blockingPerformance(o, timeUs) : undefined;
    const look = partners.get(id) ?? performance?.node?.lookAt;
    const parent = o.parentId ? visit(o.parentId) : undefined;
    const cameraMark = !look && performance?.node?.lookCamera ? scene.cameras.find(c => c.id === performance!.node!.lookCamera) : undefined;
    const target = look && source.has(look) ? mark(look).position : cameraMark ? evaluateCamera(cameraMark, timeUs, found).position : undefined;
    if (target) {
      const direction = sub(parent ? localPoint(target, parent.world) : target, local.position);
      if (Math.hypot(direction[0], direction[2]) > .0001) local.rotation[1] = Math.atan2(direction[0], direction[2]);
    } else if (performance?.seat && performance.seatWeight > 0) {
      const heading = performance.seat.heading;
      const start = parent ? compose(parent.world, local).position : local.position;
      const target = add(start, [Math.sin(heading), 0, Math.cos(heading)]);
      const d = sub(parent ? localPoint(target, parent.world) : target, local.position);
      local.rotation[1] = mixAngles(local.rotation, [local.rotation[0], Math.atan2(d[0], d[2]), local.rotation[2]], performance.seatWeight)[1];
    } else if (performance?.moving && performance.node?.gait) {
      const direction = sub(transformAt(o, timeUs + 1000).position, local.position);
      if (Math.hypot(direction[0], direction[2]) > .000001) local.rotation[1] = Math.atan2(direction[0], direction[2]);
    } else if (performance?.lastHeading !== undefined) local.rotation[1] = performance.lastHeading;
    let world = local;
    let parentVisible = true;
    if (o.binding) {
      const c = visit(o.binding.characterId);
      world = compose(
        c.joints.find((j) => j.id === o.binding!.jointId)!.world,
        o.binding.offset,
      );
      parentVisible = c.visible;
    } else if (o.parentId) {
      const p = parent!;
      world = compose(p.world, local);
      parentVisible = p.visible;
    }
    let visible = o.visible;
    for (const k of o.keyframes) {
      if (k.timeUs > timeUs) break;
      if (k.visible !== undefined) visible = k.visible;
    }
    let evaluated = o.kind === "character" ? { ...o, color: colors[o.id], skeleton: effectiveCharacterSkeleton(o) } : o;
    const pose = poseAt(evaluated, timeUs);
    const authoredMotion = o.kind === "character" ? sampleCharacterMotion(o, timeUs) : undefined;
    const motion = authoredMotion ?? (performance?.moving ? blockingWalk(o, performance.node?.gait, performance.elapsed) : undefined);
    if (motion && evaluated.skeleton) {
      // Keep the evaluated skeleton's local positions, so inheritance can bake pelvis bob as well as rotation.
      evaluated = { ...evaluated, skeleton: { ...evaluated.skeleton, joints: evaluated.skeleton.joints.map(joint => {
        const local = motion[joint.id];
        if (!local) return joint;
        pose[joint.id] = sub(local.rotation, joint.rotation);
        if (!authoredMotion && performance?.node?.gait === "sneak") {
          if (joint.id === "pelvis") return { ...joint, position: add(local.position, [0, -.11, 0]) };
          if (joint.id.endsWith("Thigh")) pose[joint.id] = add(pose[joint.id]!, [-.24, 0, 0]);
          if (joint.id.endsWith("Shin")) pose[joint.id] = add(pose[joint.id]!, [.45, 0, 0]);
        }
        return { ...joint, position: local.position };
      }) } };
    }
    if (!authoredMotion && performance?.seat && performance.seatWeight && evaluated.skeleton) {
      const height = performance.seat.height / Math.max(.001, world.scale[1]);
      evaluated = { ...evaluated, skeleton: seatedSkeleton(evaluated.skeleton, pose, height, performance.seatWeight) };
    }
    if (!authoredMotion) applyBlockingMood(pose, performance?.node?.mood);
    applyAdditiveJointCurves(evaluated, pose, timeUs);
    const activeIK = (o.ikConstraints ?? []).map(constraint => ({ constraint, weight: ikConstraintWeight(constraint, timeUs) }))
      .filter(entry => entry.weight > 0);
    const ik = activeIK.length ? (() => {
      const joints = new Map(evaluated.skeleton?.joints.map(j => [j.id, j]));
      const armature = new Map(jointsAt(evaluated, identityTransform(), pose).map(j => [j.id, j]));
      return activeIK.flatMap(({ constraint, weight }) => {
        const result = solveIKConstraint(constraint, timeUs, weight, world, joints, armature, targetId => {
          const target = source.get(targetId);
          if (target?.binding?.characterId === o.id) {
            const joint = armature.get(target.binding.jointId);
            return joint && compose(compose(world, joint.world), target.binding.offset);
          }
          return target ? visit(targetId).world : undefined;
        }, pose);
        return result ? [result] : [];
      });
    })() : [];
    const joints = jointsAt(evaluated, world, pose);
    const ikConstraintSamples = ik.map(entry => {
      const achievedWorld = joints.find(j => j.id === entry.endJointId)!.position;
      return { ...entry, achievedWorld, residualMeters: distance(achievedWorld, entry.requestedWorld) };
    });
    const whiteModelTier = tiers.get(o.id);
    const result = {
      ...evaluated,
      ...(whiteModelTier && { whiteModelTier }),
      transform: local,
      world,
      worldMatrix: transformMatrix(world),
      visible: visible && parentVisible,
      pose,
      joints,
      ...(ikConstraintSamples.length ? { ikConstraintSamples } : {}),
    };
    found.set(id, result);
    visiting.delete(id);
    return result;
  };
  const objects = scene.objects.map((o) => visit(o.id));
  return {
    sceneId: scene.sceneId,
    revision: scene.revision,
    timeUs,
    objects,
    ...(scene.meshAssets ? { meshAssets: scene.meshAssets } : {}),
    cameras: scene.cameras.map((c) => evaluateCamera(c, timeUs, found)),
    lights: structuredClone(scene.lights).map(withLightShape),
    environment: { ...scene.environment },
  };
}
/** Interpolate bank on the shortest arc, leaving ordinary unbanked shots unchanged. */
export function sampleCameraRoll(a: number | undefined, b: number | undefined, t: number): number | undefined {
  if (!a && !b) return undefined;
  const from = a ?? 0, to = b ?? 0;
  if (t <= 0) return a;
  if (t >= 1) return b;
  const degrees = from + (((to - from + 540) % 360) - 180) * t;
  return ((degrees + 540) % 360) - 180;
}
/** A focus pull interpolates distance and aperture. Changing focus modes takes effect on its key. */
export function sampleCameraFocus(a: CameraFocus | undefined, b: CameraFocus | undefined, t: number): CameraFocus | undefined {
  if (t >= 1) return b;
  if (!a || !b || a.mode !== b.mode || a.subjectId !== b.subjectId || t <= 0) return a;
  return { ...a, distanceM: a.distanceM + (b.distanceM - a.distanceM) * t, fStop: a.fStop + (b.fStop - a.fStop) * t };
}
export function evaluateCamera(
  c: StageCamera,
  timeUs: number,
  objects?: ReadonlyMap<string, EvaluatedObject>,
): EvaluatedCamera {
  let position = [...c.position] as Vec3,
    target = [...c.target] as Vec3,
    fov = c.fov, focus = c.focus;
  let rollDeg: number | undefined;
  const m = c.motion,
    t = clamp((timeUs - m.startUs) / Math.max(1, m.endUs - m.startUs));
  if (m.type === "dolly" || m.type === "truck") {
    const from = m.from ?? c.position;
    const to =
      m.to ??
      (m.type === "dolly"
        ? add(c.position, mul(sub(c.target, c.position), 0.3))
        : add(c.position, [2, 0, 0]));
    position = mix(from, to, t);
    if (m.type === "truck") target = add(c.target, sub(position, from));
  } else if (m.type === "orbit") {
    const center = m.center ?? c.target,
      angle =
        (m.startAngle ??
          Math.atan2(c.position[0] - center[0], c.position[2] - center[2])) +
        ((m.endAngle ?? Math.PI) -
          (m.startAngle ??
            Math.atan2(c.position[0] - center[0], c.position[2] - center[2]))) *
          t,
      r =
        m.radius ??
        Math.hypot(c.position[0] - center[0], c.position[2] - center[2]);
    position = [
      center[0] + Math.sin(angle) * r,
      c.position[1],
      center[2] + Math.cos(angle) * r,
    ];
    target = [...center];
  } else if (m.type === "keyframes") {
    const k = sample<CameraKeyframe>(m.keyframes ?? [], timeUs);
    if (k) {
      rollDeg = sampleCameraRoll(k.a.rollDeg, k.b.rollDeg, k.t);
      focus = sampleCameraFocus(k.a.focus ?? c.focus, k.b.focus ?? c.focus, k.t);
      position = mix(k.a.position, k.b.position, k.t);
      target = mix(k.a.target, k.b.target, k.t);
      fov =
        (k.a.fov ?? c.fov) + ((k.b.fov ?? c.fov) - (k.a.fov ?? c.fov)) * k.t;
    }
  }
  if (c.followObjectId) {
    const o = objects?.get(c.followObjectId);
    if (o)
      target = add(
        o.world.position,
        o.kind === "character" ? [0, 1, 0] : [0, 0, 0],
      );
  }
  let focusDistanceM: number | undefined;
  if (focus?.mode === "distance") focusDistanceM = focus.distanceM;
  if (focus?.mode === "subject") {
    const subject = objects?.get(focus.subjectId!);
    if (subject) {
      const axis = target.map((n, i) => n - position[i]!);
      const point = add(subject.world.position, subject.kind === "character" ? [0, 1, 0] : [0, 0, 0]);
      const distance = axis.reduce((n, value, i) => n + value * (point[i]! - position[i]!), 0) / (Math.hypot(...axis) || 1);
      focusDistanceM = Math.max(.05,Math.min(100000,distance));
    }
  }
  return { ...c, position, target, fov, ...(rollDeg && { rollDeg }), ...(focus && { focus }), ...(focusDistanceM === undefined ? {} : { focusDistanceM }) };
}
/** Carry the sampled optical tracks into a newly inserted movement key. Static focus stays on the camera. */
export function keyedCameraOptics(pose: EvaluatedCamera): Pick<CameraKeyframe, "focus" | "rollDeg"> {
  return { ...(pose.rollDeg && { rollDeg: pose.rollDeg }),
    ...(pose.focus && pose.motion.keyframes?.some(key => key.focus) && { focus: pose.focus }) };
}
export function programDurationUs(scene: SceneDocument): number {
  if (scene.timelineMode === "scene") return sceneDurationUs(scene);
  return scene.shots.reduce((n, s) => n + (s.outUs - s.inUs) / s.speed, 0);
}
/** All authored events and preview frames share the same scene clock. */
export function sceneDurationUs(scene: SceneDocument): number {
  return Math.max(2_000_000, ...scene.shots.map(s => s.outUs), ...(scene.dialogue ?? []).map(c => c.startUs + c.durationUs),
    ...scene.cameras.map(c => c.motion.endUs),
    ...scene.objects.flatMap(o => [...o.keyframes.map(k => k.timeUs + (k.blocking?.holdUs ?? 0)), ...(o.poseKeyframes ?? []).map(k => k.timeUs),
      jointCurveEndUs(o), ...(o.ikConstraints ?? []).map(c => c.endUs), ...(o.actionEvents ?? []).map(e => e.endUs)]));
}
/** Latest-starting active event wins; between events, hold the preceding camera. */
export function sceneShotAt(scene: SceneDocument, timeUs: number) {
  const ordered = scene.shots.map((shot, index) => ({ shot, index })).sort((a, b) => a.shot.inUs - b.shot.inUs || a.index - b.index);
  return ordered.findLast(({ shot }) => shot.inUs <= timeUs && timeUs < shot.outUs)?.shot
    ?? ordered.findLast(({ shot }) => shot.inUs <= timeUs)?.shot ?? ordered[0]?.shot;
}
/** Explicit shot previews take precedence; a chosen camera can show its own overlapping shot. */
export function whiteModelShotAt(scene: SceneDocument, timeUs: number, scope?: ShotScope): Shot | undefined {
  if (scope?.shotId !== undefined) return scene.shots.find(shot => shot.id === scope.shotId);
  if (scope?.cameraId !== undefined) {
    const active = scene.shots.reduce<Shot | undefined>((best, shot) => shot.cameraId === scope.cameraId
      && shot.inUs <= timeUs && timeUs < shot.outUs && (!best || best.inUs <= shot.inUs) ? shot : best, undefined);
    if (active) return active;
  }
  return sceneShotAt(scene, timeUs);
}
export function frameCount(
  scene: SceneDocument,
  fps = scene.exportSettings.fps,
): number {
  return Math.max(0, Math.ceil((programDurationUs(scene) * fps) / 1e6 - 1e-9));
}
/** The same integer frame sampling is used by viewport, export, thumbnails and inheritance. */
export function programFrameTiming(
  scene: SceneDocument,
  frame: number,
  fps = scene.exportSettings.fps,
  totalFrames = frameCount(scene, fps),
) {
  const sampleFrame = clamp(Math.floor(frame), 0, Math.max(0, totalFrames - 1)),
    outputUs = (sampleFrame * 1e6) / fps;
  let remaining = outputUs;
  let shot = scene.shots.at(-1);
  let timeUs = 0;
  if (scene.timelineMode === "scene") {
    const timeUs = Math.round(outputUs);
    return { frame: sampleFrame, totalFrames, timeUs, shot: sceneShotAt(scene, timeUs) };
  }
  for (const s of scene.shots) {
    const d = (s.outUs - s.inUs) / s.speed;
    if (remaining < d - 1e-7) {
      shot = s;
      break;
    }
    remaining -= d;
  }
  if (shot)
    timeUs = Math.min(
      shot.outUs - 1,
      shot.inUs + Math.max(0, Math.round(remaining * shot.speed)),
    );
  return { frame: sampleFrame, totalFrames, timeUs, shot };
}

export function evaluateProgram(
  scene: SceneDocument,
  frame: number,
  fps = scene.exportSettings.fps,
): ProgramFrame {
  const { frame: sampleFrame, totalFrames, timeUs, shot } = programFrameTiming(scene, frame, fps);
  const state = evaluateScene(scene, timeUs, { shotId: shot?.id });
  const camera =
    state.cameras.find((c) => c.id === shot?.cameraId) ??
    state.cameras[0] ??
    createCamera("Default", "default-camera");
  return {
    ...state,
    frame: sampleFrame,
    totalFrames,
    shotId: shot?.id ?? null,
    camera,
  };
}
/** Both clean editor previews and isolated screenshots call this exact sampling path. */
export function evaluatePreview(
  scene: SceneDocument,
  request: PreviewSample,
  fps = scene.exportSettings.fps,
): ProgramFrame {
  ensure(request && typeof request === "object", "invalid-preview-request");
  ensure(
    request.frame === undefined || request.timeUs === undefined,
    "preview-clock-conflict",
  );
  ensure(Number.isInteger(fps) && fps >= 1 && fps <= 60, "invalid-preview-fps");
  if (request.cameraId !== undefined)
    ensure(
      scene.cameras.some((c) => c.id === request.cameraId),
      "unknown-preview-camera",
      { cameraId: request.cameraId },
    );
  if (request.shotId !== undefined)
    ensure(scene.shots.some(shot => shot.id === request.shotId), "unknown-preview-shot", { shotId: request.shotId });
  if (request.timeUs === undefined) {
    const frame = request.frame ?? 0;
    ensure(Number.isSafeInteger(frame) && frame >= 0, "invalid-preview-frame");
    const evaluated = evaluateProgram(scene, frame, fps);
    if (request.shotId === undefined && (request.cameraId === undefined || request.cameraId === evaluated.camera.id))
      return evaluated;
    const shotId = whiteModelShotAt(scene, evaluated.timeUs, request)?.id ?? null;
    const cameraId = request.cameraId ?? scene.shots.find(shot => shot.id === shotId)?.cameraId;
    const state = scene.whiteModelShots?.length && shotId !== evaluated.shotId
      ? evaluateScene(scene, evaluated.timeUs, { shotId: shotId ?? undefined }) : evaluated;
    return { ...evaluated, ...state, shotId,
      camera: evaluated.cameras.find(camera => camera.id === cameraId) ?? evaluated.camera };
  }
  ensure(
    Number.isSafeInteger(request.timeUs) &&
      request.timeUs >= 0 &&
      request.timeUs <= 86_400_000_000,
    "invalid-preview-time",
  );
  const shot = whiteModelShotAt(scene, request.timeUs, request);
  const evaluated = evaluateScene(scene, request.timeUs, { shotId: shot?.id });
  const cameraId = request.cameraId ?? (request.shotId && shot?.cameraId);
  const camera = evaluated.cameras.find(c => c.id === cameraId)
    ?? evaluated.cameras[0] ?? createCamera("Default", "default-camera");
  return {
    ...evaluated,
    camera,
    frame: Math.floor((request.timeUs * fps) / 1e6),
    totalFrames: frameCount(scene, fps),
    shotId: shot?.id ?? null,
  };
}
export function lastLayoutSample(scene: SceneDocument): {
  timeUs: number;
  shotId?: string;
  frame?: number;
} {
  const count = frameCount(scene);
  if (count) {
    const f = evaluateProgram(scene, count - 1);
    return {
      timeUs: f.timeUs,
      ...(f.shotId ? { shotId: f.shotId } : {}),
      frame: count - 1,
    };
  }
  return {
    timeUs: Math.max(
      0,
      ...scene.objects.flatMap((o) => [
        ...o.keyframes.map((k) => k.timeUs),
        ...(o.poseKeyframes ?? []).map((k) => k.timeUs),
        jointCurveEndUs(o),
        ...(o.actionEvents ?? []).filter(event => event.motion).map(event => event.endUs - 1),
      ]),
    ),
  };
}
export { identityTransform };
