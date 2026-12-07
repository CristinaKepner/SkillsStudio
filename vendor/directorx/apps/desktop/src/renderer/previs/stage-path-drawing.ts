import { MAX_STAGE_PATH_POINTS, stagePathWorldPoints, type SceneDocument, type Vec3 } from "@dx/previs";

export interface PathEndpoint {
  objectId: string; atStart: boolean; points: Vec3[]; point: Vec3; width: number; wallHeight?: number;
}

export function pathEndpoints(scene: SceneDocument, presetId: string): PathEndpoint[] {
  const endpoints: PathEndpoint[] = [];
  for (const object of scene.objects) {
    const path = object.stagePath;
    if (!object.visible || !path || path.presetId !== presetId) continue;
    const points = stagePathWorldPoints(scene, object);
    if (!points || points.length < 2) continue;
    for (const atStart of [true, false]) {
      endpoints.push({ objectId: object.id, atStart, points, point: atStart ? points[0]! : points.at(-1)!,
        width: path.width, wallHeight: path.wallHeight });
    }
  }
  return endpoints;
}

export function nearestPathEndpoint(point: Vec3, ends: PathEndpoint[], width: number, ignoreId?: string) {
  let best: PathEndpoint | undefined;
  let distance = Math.max(.3, Math.min(1.4, width * .16));
  for (const end of ends) {
    if (end.objectId === ignoreId) continue;
    const d = Math.hypot(point[0] - end.point[0], point[1] - end.point[1], point[2] - end.point[2]);
    if (d <= distance) { best = end; distance = d; }
  }
  return best;
}

// Keep turns and slopes when a long drag reaches the scene format's point budget.
function leastSignificantPoint(points: Vec3[]) {
  let best = 1, lowest = Infinity;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1]!, b = points[i]!, c = points[i + 1]!;
    const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2];
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
    const lengthSquared = dx * dx + dy * dy + dz * dz;
    const along = lengthSquared ? (bx * dx + by * dy + bz * dz) / lengthSquared : 0;
    const t = Math.min(1, Math.max(0, along));
    const error = Math.hypot(bx - t * dx, by - t * dy, bz - t * dz);
    if (error < lowest) { best = i; lowest = error; }
  }
  return best;
}

export function samplePath(samples: Vec3[], point: Vec3, width: number, extension?: PathEndpoint) {
  // The final sample always follows the cursor. Only earlier samples are spaced out.
  const fixed = samples[Math.max(0, samples.length - 2)]!;
  const last = samples.at(-1)!;
  const spacing = Math.max(.15, Math.min(.8, width * .08));
  if (samples.length === 1 || Math.hypot(last[0] - fixed[0], last[2] - fixed[2]) >= spacing) samples.push(point);
  else samples[samples.length - 1] = point;
  const budget = MAX_STAGE_PATH_POINTS - (extension ? extension.points.length - 1 : 0);
  while (samples.length > budget && samples.length > 2) samples.splice(leastSignificantPoint(samples), 1);
}

export function extendedPath(samples: Vec3[], extension?: PathEndpoint): Vec3[] {
  if (!extension) return samples.slice();
  const extra = samples.slice(1);
  return extension.atStart ? [...extra.reverse(), ...extension.points] : [...extension.points, ...extra];
}
