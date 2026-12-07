import { add, euler, qmul, quaternion, sub } from "./math";
import type { StageObject, Vec3 } from "./types";
import { ensure } from "./validate";

export const JOINT_CURVE_AXES = ["x", "y", "z"] as const;
export const JOINT_CURVE_LAYERS = ["base", "additive"] as const;
export const JOINT_CURVE_MODES = ["linear", "hold", "cubic"] as const;

export interface JointCurveKey {
  timeUs: number;
  /** Local rotation channel in radians. Values are unwrapped across full turns. */
  value: number;
  /** Interpolation toward the next key. */
  interpolation: (typeof JOINT_CURVE_MODES)[number];
  /** Incoming and outgoing derivatives in radians per second. */
  inSlope?: number;
  outSlope?: number;
}

export interface JointCurveChannel {
  jointId: string;
  axis: (typeof JOINT_CURVE_AXES)[number];
  layer: (typeof JOINT_CURVE_LAYERS)[number];
}

export interface JointCurve extends JointCurveChannel {
  keys: JointCurveKey[];
}

export type JointCurveEdit =
  | (JointCurveChannel & { kind: "setKey"; key: JointCurveKey; previousTimeUs?: number })
  | (JointCurveChannel & { kind: "setCurve"; keys: JointCurveKey[] })
  | (JointCurveChannel & { kind: "deleteKey"; timeUs: number })
  | (JointCurveChannel & { kind: "deleteCurve" });

export type JointCurveOperation = { op: "pose.curve.edit"; objectId: string; edit: JointCurveEdit };

export function sameJointCurve(a: JointCurveChannel, b: JointCurveChannel): boolean {
  return a.jointId === b.jointId && a.axis === b.axis && a.layer === b.layer;
}

/** Curve endpoints hold. For a local correction, put a neutral key at either edge. */
export function sampleJointCurve(keys: readonly JointCurveKey[], timeUs: number): number | undefined {
  if (!keys.length) return undefined;
  if (timeUs <= keys[0]!.timeUs) return keys[0]!.value;
  if (timeUs >= keys.at(-1)!.timeUs) return keys.at(-1)!.value;
  let lo = 0, hi = keys.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (keys[mid]!.timeUs <= timeUs) lo = mid;
    else hi = mid;
  }
  const a = keys[lo]!, b = keys[hi]!;
  if (a.interpolation === "hold") return a.value;
  const elapsedUs = b.timeUs - a.timeUs;
  const t = (timeUs - a.timeUs) / elapsedUs;
  const delta = b.value - a.value;
  if (a.interpolation === "linear") return a.value + t * delta;
  const dt = elapsedUs / 1e6, t2 = t * t, t3 = t2 * t;
  const outgoing = a.outSlope === undefined ? delta : a.outSlope * dt;
  const incoming = b.inSlope === undefined ? delta : b.inSlope * dt;
  return a.value + (3 * t2 - 2 * t3) * delta + (t3 - 2 * t2 + t) * outgoing + (t3 - t2) * incoming;
}

export function jointCurveEndUs(object: StageObject): number {
  return (object.jointCurves ?? []).reduce((end, curve) => Math.max(end, curve.keys.at(-1)?.timeUs ?? 0), 0);
}

/** Authored base channels replace only the specified axis of the legacy pose. */
export function applyBaseJointCurves(object: StageObject, pose: Record<string, Vec3>, timeUs: number): void {
  for (const curve of object.jointCurves ?? []) {
    if (curve.layer !== "base") continue;
    const value = sampleJointCurve(curve.keys, timeUs);
    if (value === undefined) continue;
    const rotation = pose[curve.jointId] ??= [0, 0, 0];
    rotation[JOINT_CURVE_AXES.indexOf(curve.axis)] = value;
  }
}

export function sampleJointCorrections(object: StageObject, timeUs: number): Map<string, Vec3> {
  const correction = new Map<string, Vec3>();
  for (const curve of object.jointCurves ?? []) {
    if (curve.layer !== "additive") continue;
    const value = sampleJointCurve(curve.keys, timeUs);
    if (!value) continue;
    const local = correction.get(curve.jointId) ?? [0, 0, 0];
    local[JOINT_CURVE_AXES.indexOf(curve.axis)] = value;
    correction.set(curve.jointId, local);
  }
  return correction;
}

/** Compose a local correction after all base motion, before evaluating live IK. */
export function applyAdditiveJointCurves(object: StageObject, pose: Record<string, Vec3>, timeUs: number): void {
  if (!object.jointCurves?.length) return;
  const correction = sampleJointCorrections(object, timeUs);
  for (const joint of object.skeleton?.joints ?? []) {
    const delta = correction.get(joint.id);
    if (!delta) continue;
    const local = add(joint.rotation, pose[joint.id] ?? [0, 0, 0]);
    pose[joint.id] = sub(euler(qmul(quaternion(local), quaternion(delta))), joint.rotation);
  }
}

export function editJointCurve(object: StageObject, edit: JointCurveEdit): void {
  ensure(edit && typeof edit === "object", "invalid-joint-curve-edit");
  ensure(object.kind === "character" && object.skeleton?.joints.some(joint => joint.id === edit.jointId),
    "unknown-joint-curve-joint", { objectId: object.id, jointId: edit.jointId });
  const curves = object.jointCurves ?? [];
  const index = curves.findIndex(item => sameJointCurve(item, edit));
  const curve = curves[index];
  if (edit.kind === "setKey" || edit.kind === "setCurve") {
    let keys: JointCurveKey[];
    if (edit.kind === "setCurve") keys = structuredClone(edit.keys);
    else {
      const { key, previousTimeUs } = edit;
      ensure(key && typeof key === "object", "invalid-joint-curve-key");
      keys = [...(curve?.keys ?? [])];
      if (previousTimeUs !== undefined && previousTimeUs !== key.timeUs) {
        const previous = keys.findIndex(item => item.timeUs === previousTimeUs);
        ensure(previous >= 0, "unknown-joint-curve-key", { timeUs: previousTimeUs });
        ensure(!keys.some(item => item.timeUs === key.timeUs), "joint-curve-key-time-occupied", { timeUs: key.timeUs });
        keys.splice(previous, 1);
      }
      const keyIndex = keys.findIndex(item => item.timeUs === key.timeUs);
      if (keyIndex >= 0) keys[keyIndex] = structuredClone(key);
      else keys.push(structuredClone(key));
      keys.sort((a, b) => a.timeUs - b.timeUs);
    }
    const next = { jointId: edit.jointId, axis: edit.axis, layer: edit.layer, keys };
    if (index >= 0) curves[index] = next;
    else curves.push(next);
    object.jointCurves = curves;
    return;
  }
  ensure(curve, "unknown-joint-curve", { jointId: edit.jointId, axis: edit.axis, layer: edit.layer });
  if (edit.kind === "deleteCurve") curves.splice(index, 1);
  else {
    ensure(edit.kind === "deleteKey", "invalid-joint-curve-edit");
    const keys = curve.keys.filter(key => key.timeUs !== edit.timeUs);
    ensure(keys.length !== curve.keys.length, "unknown-joint-curve-key", { timeUs: edit.timeUs });
    if (keys.length) curves[index] = { ...curve, keys };
    else curves.splice(index, 1);
  }
  if (!curves.length) delete object.jointCurves;
}
