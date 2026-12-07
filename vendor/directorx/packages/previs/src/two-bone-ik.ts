import { inverseRotation, swingRotation } from "./bone-rotation";
import { add, clamp, distance, dot, length, mul, normalize, qmul, rotate, sub, type Quat } from "./math";
import type { Vec3 } from "./types";

/** All positions and orientations are expressed in the same unscaled armature frame. */
export function solveTwoBone(
  a: Vec3, b: Vec3, c: Vec3, upperRotation: Quat, lowerRotation: Quat,
  parentRotation: Quat, target: Vec3, pole: Vec3,
): { status: "collapsed" | "collinear" } | { status: "solved"; tip: Vec3; upper: Quat; lower: Quat } {
  const l1 = distance(a, b), l2 = distance(b, c);
  if (l1 <= 1e-7 || l2 <= 1e-7) return { status: "collapsed" };
  const requested = distance(a, target), span = clamp(requested, Math.abs(l1 - l2), l1 + l2);
  const axis = requested > 1e-9 ? normalize(sub(target, a)) :
    normalize(distance(a, c) > 1e-8 ? sub(c, a) : sub(b, a));
  const tip = add(a, mul(axis, span));
  const along = span > 1e-9 ? (l1 * l1 + span * span - l2 * l2) / (2 * span) : 0;
  const height = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const toPole = sub(pole, a);
  const perpendicular = sub(toPole, mul(axis, dot(toPole, axis)));
  if (span < 1e-9 ? length(toPole) <= 1e-8 : height >= 1e-7 && length(perpendicular) <= 1e-8)
    return { status: "collinear" };
  const elbow = add(a, add(mul(axis, along), mul(normalize(span < 1e-9 ? toPole : perpendicular), height)));
  const firstSwing = swingRotation(sub(b, a), sub(elbow, a));
  const upper = qmul(firstSwing, upperRotation), carried = qmul(firstSwing, lowerRotation);
  const lower = qmul(swingRotation(rotate(sub(c, b), firstSwing), sub(tip, elbow)), carried);
  return { status: "solved", tip, upper: qmul(inverseRotation(parentRotation), upper), lower: qmul(inverseRotation(upper), lower) };
}
