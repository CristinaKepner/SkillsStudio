import type { MotionCurve, MotionTransition } from "./types";
import { euler, type Quat } from "./math";
import type { RigJointTransform } from "./motion-rig";

/** de Casteljau also supports derivatives and exact subdivision of a previous local edit. */
export function bezier(values: readonly number[], u: number): number {
  const work = [...values];
  for (let n = work.length - 1; n > 0; n--)
    for (let i = 0; i < n; i++) work[i] = work[i]! * (1 - u) + work[i + 1]! * u;
  return work[0]!;
}
export function curveState(curve: MotionCurve, timeUs: number): [number, number, number] {
  const [start, end] = curve.domain ?? [curve.startUs, curve.endUs];
  const span = end - start, u = Math.max(0, Math.min(1, (timeUs - start) / span));
  const d = curve.controls.slice(1).map((v, i) => 5 * (v - curve.controls[i]!) / span);
  const dd = d.slice(1).map((v, i) => 4 * (v - d[i]!) / span);
  return [bezier(curve.controls, u), bezier(d, u), bezier(dd, u)];
}
export function hermiteControls(a: number, av: number, aa: number, b: number, bv: number, ba: number, duration: number): number[] {
  return [a, a + av * duration / 5, a + 2 * av * duration / 5 + aa * duration ** 2 / 20,
    b - 2 * bv * duration / 5 + ba * duration ** 2 / 20, b - bv * duration / 5, b];
}
export function clipCurve(curve: MotionCurve, startUs: number, endUs: number): MotionCurve {
  // Keep the original polynomial/domain bit-for-bit outside the new edit; re-fitting changes rounding.
  return { ...curve, startUs, endUs, domain: curve.domain ?? [curve.startUs, curve.endUs] };
}
export function sampleTransition(transition: MotionTransition, timeUs: number): Record<string, RigJointTransform> {
  const u = (timeUs - transition.startUs) / (transition.endUs - transition.startUs);
  return Object.fromEntries(Object.entries(transition.joints).map(([id, joint]) => {
    const q = joint.quaternion.map(c => bezier(c, u)), norm = Math.hypot(...q);
    return [id, { position: joint.position.map(c => bezier(c, u)) as RigJointTransform["position"],
      rotation: euler(q.map(v => v / norm) as Quat) }];
  }));
}
