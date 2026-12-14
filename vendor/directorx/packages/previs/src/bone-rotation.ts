import { clamp, cross, dot, normalize, type Quat } from "./math";
import type { Vec3 } from "./types";

export const inverseRotation = ([x, y, z, w]: Quat): Quat => [-x, -y, -z, w];

export function swingRotation(from: Vec3, to: Vec3): Quat {
  const a = normalize(from), b = normalize(to), cosine = clamp(dot(a, b), -1, 1);
  if (cosine < -1 + 1e-8) {
    const axis = normalize(cross(a, Math.abs(a[0]) < .9 ? [1, 0, 0] : [0, 1, 0]));
    return [...axis, 0];
  }
  const axis = cross(a, b), norm = Math.hypot(...axis, 1 + cosine);
  return [axis[0] / norm, axis[1] / norm, axis[2] / norm, (1 + cosine) / norm];
}
