// Measure the same posed mannequin the director sees. A seated profile's
// bounding-box centre can lie between the chest and the knees, outside the
// visible torso in a portrait. Only auto cameras have the canonical -Z axis.
import { Vector3 } from 'three';
import { unitGeometries, visionParts } from '../../renderer/reconstruction-geometry.mjs';
import { clamp, round } from './geometry.mjs';

const samples = new Map();
let shapes;
function silhouette(pose) {
  if (samples.has(pose)) return samples.get(pose);
  shapes ??= unitGeometries();
  const parts = visionParts({ source: 'vision', role: 'actor', pose }, shapes);
  const points = [];
  for (const { type, matrix } of parts) {
    const vertices = shapes[type].attributes.position;
    const stride = Math.max(1, Math.floor(vertices.count / 60));
    for (let i = 0; i < vertices.count; i += stride) {
      points.push(new Vector3().fromBufferAttribute(vertices, i).applyMatrix4(matrix));
    }
  }
  samples.set(pose, points);
  return points;
}

export function centerPortrait(p, aspect) {
  const { item, pose, extent, rotation, position, size, camera } = p;
  if (item.type !== 'actor' || !['chest', 'waist', 'knees'].includes(extent.crop)) return;
  const [l, t, r, b] = item.box;
  if (b < .94 || r - l < .12 || camera.orthoHeight || camera.gateOffset) return;
  const [cx, cy, cz] = camera.position;
  if (camera.target[0] !== cx || camera.target[1] !== cy || camera.target[2] >= cz) return;
  const sin = 2 * rotation[1] * rotation[3], cos = 1 - 2 * rotation[1] ** 2;
  const span = 2 * Math.tan(camera.fov * Math.PI / 360);
  const projected = [];
  for (const v of silhouette(pose)) {
    const x = v.x * size[0], z = v.z * size[2];
    const h = span * (cz - position[2] + sin * x - cos * z);
    if (h < .04) continue;
    const y = .5 - (position[1] + v.y * size[1] - cy) / h;
    if (y >= Math.max(0, t - .05) && y <= 1) projected.push([cos * x + sin * z, h * aspect]);
  }
  if (!projected.length) return;
  const origin = position[0];
  const scale = p.depth * span * aspect;
  let dx = 0;
  for (let i = 0; i < 4; i++) {
    let min = Infinity, max = -Infinity;
    for (const [x, w] of projected) {
      const xImage = .5 + (origin + dx + x - cx) / w;
      min = Math.min(min, xImage);
      max = Math.max(max, xImage);
    }
    // A clipped edge gives only a one-sided constraint.
    const error = l < .01 ? r - max : r > .99 ? l - min : (l + r - min - max) / 2;
    dx = clamp(dx + .8 * error * scale, -.4, .4);
  }
  position[0] = round(origin + dx);
}
