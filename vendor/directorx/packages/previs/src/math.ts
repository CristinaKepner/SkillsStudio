import type { Transform, Vec3 } from "./types";
export type Quat = [number, number, number, number];
export const add = (a: Vec3, b: Vec3): Vec3 => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
export const sub = (a: Vec3, b: Vec3): Vec3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export const mul = (a: Vec3, b: number): Vec3 => [a[0] * b, a[1] * b, a[2] * b];
export const dot = (a: Vec3, b: Vec3): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vec3): number => Math.hypot(...a);
export const normalize = (a: Vec3): Vec3 => mul(a, 1 / (length(a) || 1));
export const distance = (a: Vec3, b: Vec3): number => length(sub(a, b));
export const mix = (a: Vec3, b: Vec3, t: number): Vec3 =>
  add(a, mul(sub(b, a), t));
export const clamp = (n: number, a = 0, b = 1): number =>
  Math.min(b, Math.max(a, n));
/** Y-up view axes with the same vertical-look fallback as a Three.js perspective camera. */
export function cameraAxes(position: Vec3, target: Vec3) {
  let back = normalize(sub(position, target));
  if (!length(back)) back = [0, 0, 1];
  const worldUp: Vec3 = [0, 1, 0];
  if (!length(cross(worldUp, back))) back = normalize(add(back, [0, 0, .0001]));
  const right = normalize(cross(worldUp, back));
  return { forward: mul(back, -1), right, up: cross(back, right) };
}

export const identityTransform = (): Transform => ({
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
});
export function quaternion(e: Vec3): Quat {
  const [x, y, z] = e.map((v) => v / 2);
  const c1 = Math.cos(x!),
    c2 = Math.cos(y!),
    c3 = Math.cos(z!),
    s1 = Math.sin(x!),
    s2 = Math.sin(y!),
    s3 = Math.sin(z!);
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ];
}
export function qmul(a: Quat, b: Quat): Quat {
  const [x, y, z, w] = a,
    [X, Y, Z, W] = b;
  return [
    w * X + x * W + y * Z - z * Y,
    w * Y - x * Z + y * W + z * X,
    w * Z + x * Y - y * X + z * W,
    w * W - x * X - y * Y - z * Z,
  ];
}
export function rotate(v: Vec3, q: Quat): Vec3 {
  const u: Vec3 = [q[0], q[1], q[2]];
  return add(v, add(mul(cross(u, v), 2 * q[3]), mul(cross(u, cross(u, v)), 2)));
}
export function euler(q: Quat): Vec3 {
  const [x, y, z, w] = q;
  const m11 = 1 - 2 * (y * y + z * z),
    m12 = 2 * (x * y - z * w),
    m13 = 2 * (x * z + y * w),
    m22 = 1 - 2 * (x * x + z * z),
    m23 = 2 * (y * z - x * w),
    m32 = 2 * (y * z + x * w),
    m33 = 1 - 2 * (x * x + y * y);
  const ry = Math.asin(clamp(m13, -1, 1));
  return Math.abs(m13) < 0.9999999
    ? [Math.atan2(-m23, m33), ry, Math.atan2(-m12, m11)]
    : [Math.atan2(m32, m22), ry, 0];
}
export function compose(a: Transform, b: Transform): Transform {
  return transformFromMatrix(
    multiplyMatrices(transformMatrix(a), transformMatrix(b)),
  );
}
export function localPoint(world: Vec3, t: Transform): Vec3 {
  const q = quaternion(t.rotation);
  const p = rotate(sub(world, t.position), [-q[0], -q[1], -q[2], q[3]]),
    h = t.shear ?? [0, 0, 0];
  const z = p[2] / t.scale[2],
    y = (p[1] - h[2] * t.scale[2] * z) / t.scale[1],
    x = (p[0] - h[0] * t.scale[1] * y - h[1] * t.scale[2] * z) / t.scale[0];
  return [x, y, z];
}
export function worldPoint(local: Vec3, t: Transform): Vec3 {
  const m = transformMatrix(t);
  return [
    m[0]! * local[0] + m[4]! * local[1] + m[8]! * local[2] + m[12]!,
    m[1]! * local[0] + m[5]! * local[1] + m[9]! * local[2] + m[13]!,
    m[2]! * local[0] + m[6]! * local[1] + m[10]! * local[2] + m[14]!,
  ];
}
/** Column-major affine matrices, interoperable with THREE.Matrix4 without a rendering dependency. */
export function transformMatrix(t: Transform): number[] {
  const q = quaternion(t.rotation),
    s = t.scale,
    h = t.shear ?? [0, 0, 0],
    x = rotate([s[0], 0, 0], q),
    y = rotate([h[0] * s[1], s[1], 0], q),
    z = rotate([h[1] * s[2], h[2] * s[2], s[2]], q);
  return [...x, 0, ...y, 0, ...z, 0, ...t.position, 1];
}
export function multiplyMatrices(a: number[], b: number[]): number[] {
  const r = Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let row = 0; row < 4; row++)
      for (let k = 0; k < 4; k++)
        r[c * 4 + row]! += a[k * 4 + row]! * b[c * 4 + k]!;
  return r;
}
export function transformFromMatrix(m: number[]): Transform {
  const a: Vec3 = [m[0]!, m[1]!, m[2]!],
    b: Vec3 = [m[4]!, m[5]!, m[6]!],
    c: Vec3 = [m[8]!, m[9]!, m[10]!];
  const sx = length(a),
    x = mul(a, 1 / sx),
    xy = dot(x, b),
    bb = sub(b, mul(x, xy)),
    sy = length(bb),
    y = mul(bb, 1 / sy),
    xz = dot(x, c),
    cc = sub(c, mul(x, xz)),
    yz = dot(y, cc),
    ccc = sub(cc, mul(y, yz)),
    sz = length(ccc),
    z = mul(ccc, 1 / sz);
  const ry = Math.asin(clamp(z[0], -1, 1));
  const rotation: Vec3 =
    Math.abs(z[0]) < 0.9999999
      ? [Math.atan2(-z[1], z[2]), ry, Math.atan2(-y[0], x[0])]
      : [Math.atan2(y[2], y[1]), ry, 0];
  const shear: Vec3 = [xy / sy, xz / sz, yz / sz];
  return {
    position: [m[12]!, m[13]!, m[14]!],
    rotation,
    scale: [sx, sy, sz],
    ...(shear.some((v) => Math.abs(v) > 1e-10) ? { shear } : {}),
  };
}
export function maximumScale(t: Transform): number {
  const m = transformMatrix(t),
    cols: Vec3[] = [
      [m[0]!, m[1]!, m[2]!],
      [m[4]!, m[5]!, m[6]!],
      [m[8]!, m[9]!, m[10]!],
    ],
    b = cols.map((a) => cols.map((c) => dot(a, c)));
  // Jacobi eigenvalues of MᵀM avoid an unlucky power-iteration seed orthogonal to its dominant axis.
  for (let n = 0; n < 18; n++) {
    let p = 0,
      q = 1;
    for (const [i, j] of [
      [0, 2],
      [1, 2],
    ])
      if (Math.abs(b[i!]![j!]!) > Math.abs(b[p]![q]!)) {
        p = i!;
        q = j!;
      }
    const off = b[p]![q]!;
    if (Math.abs(off) < 1e-12) break;
    const angle = 0.5 * Math.atan2(2 * off, b[q]![q]! - b[p]![p]!),
      c = Math.cos(angle),
      s = Math.sin(angle),
      pp = b[p]![p]!,
      qq = b[q]![q]!;
    b[p]![p] = c * c * pp - 2 * s * c * off + s * s * qq;
    b[q]![q] = s * s * pp + 2 * s * c * off + c * c * qq;
    b[p]![q] = b[q]![p] = 0;
    for (let k = 0; k < 3; k++)
      if (k !== p && k !== q) {
        const kp = b[k]![p]!,
          kq = b[k]![q]!;
        b[k]![p] = b[p]![k] = c * kp - s * kq;
        b[k]![q] = b[q]![k] = s * kp + c * kq;
      }
  }
  return Math.sqrt(Math.max(b[0]![0]!, b[1]![1]!, b[2]![2]!)) * (1 + 1e-9);
}
/** Angular shortest-arc interpolation prevents the +pi/-pi discontinuity. */
export const mixAngles = (a: Vec3, b: Vec3, t: number): Vec3 =>
  a.map(
    (v, i) => v + Math.atan2(Math.sin(b[i]! - v), Math.cos(b[i]! - v)) * t,
  ) as Vec3;
export function pointSegmentDistance(p: Vec3, a: Vec3, b: Vec3): number {
  const d = sub(b, a);
  return distance(
    p,
    add(a, mul(d, clamp(dot(sub(p, a), d) / (dot(d, d) || 1)))),
  );
}
export function closestSegmentPoints(a: Vec3, b: Vec3, c: Vec3, d: Vec3): [Vec3, Vec3] {
  const u = sub(b, a),
    v = sub(d, c),
    w = sub(a, c),
    aa = dot(u, u),
    bb = dot(u, v),
    cc = dot(v, v),
    dd = dot(u, w),
    ee = dot(v, w),
    den = aa * cc - bb * bb;
  let s = den > 1e-12 ? clamp((bb * ee - cc * dd) / den) : 0;
  let t = clamp((bb * s + ee) / (cc || 1));
  s = clamp((bb * t - dd) / (aa || 1));
  t = clamp((bb * s + ee) / (cc || 1));
  return [add(a, mul(u, s)), add(c, mul(v, t))];
}
export function segmentDistance(a: Vec3, b: Vec3, c: Vec3, d: Vec3): number {
  const [p, q] = closestSegmentPoints(a, b, c, d);
  return distance(p, q);
}
