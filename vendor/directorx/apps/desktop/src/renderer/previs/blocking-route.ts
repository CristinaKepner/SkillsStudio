import * as THREE from "three";
import { terrainObjectKind, type SceneDocument, type Vec3 } from "@dx/previs";
import { assertStaticContact, assertSurfaceRouteClear, pickPathSurface, surfaceRoot, type SurfacePoint, type SurfaceRoute } from "./surface-path";

const UP: Vec3 = [0, 1, 0];
const noRoute = () => new Error("此处没有可通行路线，请缩短路线或选择另一落点 / No walkable route; try a nearer mark or another destination");
const vec = (v: Vec3) => new THREE.Vector3(...v);
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Rasterize actual triangle footprints, including thin walls inside a single imported room mesh. */
function detourGrid(from: Vec3, to: Vec3, body: THREE.Box3, meshes: THREE.Mesh[], water: Set<string>): Vec3[] {
  const radius = Math.max(-body.min.x, body.max.x, -body.min.z, body.max.z, .12);
  const margin = Math.min(18, Math.max(radius * 5, dist(from, to) * .6, 3));
  const minX = Math.min(from[0], to[0]) - margin, minZ = Math.min(from[2], to[2]) - margin;
  const w = Math.abs(to[0] - from[0]) + 2 * margin, d = Math.abs(to[2] - from[2]) + 2 * margin;
  const cell = Math.max(.18, Math.min(radius * .55, .4), w / 115, d / 115);
  const cols = Math.ceil(w / cell) + 1, rows = Math.ceil(d / cell) + 1;
  const blocked = new Uint8Array(cols * rows), pad = radius + cell * .72;
  const limits = new THREE.Box3(new THREE.Vector3(minX - pad, Math.min(from[1], to[1]) + .09, minZ - pad),
    new THREE.Vector3(minX + w + pad, Math.max(from[1], to[1]) + body.max.y - body.min.y, minZ + d + pad));
  const tri = new THREE.Triangle(), box = new THREE.Box3(), point = new THREE.Vector3(), near = new THREE.Vector3(), normal = new THREE.Vector3();
  for (const mesh of meshes) {
    const wet = water.has(String(mesh.userData.objectId ?? ""));
    const meshLimits = wet ? limits.clone() : limits;
    if (wet) meshLimits.min.y = Math.min(from[1], to[1]) - .12;
    const geometry = mesh.geometry, positions = geometry.getAttribute("position"), indices = geometry.getIndex();
    if (!positions) continue;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (!geometry.boundingBox || !meshLimits.intersectsBox(box.copy(geometry.boundingBox).applyMatrix4(mesh.matrixWorld))) continue;
    const vertex = (v: THREE.Vector3, i: number) => v.fromBufferAttribute(positions, indices ? indices.getX(i) : i).applyMatrix4(mesh.matrixWorld);
    for (let i = 0, n = indices?.count ?? positions.count; i + 2 < n; i += 3) {
      vertex(tri.a, i); vertex(tri.b, i + 1); vertex(tri.c, i + 2);
      box.setFromPoints([tri.a, tri.b, tri.c]);
      if (!meshLimits.intersectsBox(box)) continue;
      // A ramp whose surface follows the line between the endpoint elevations is a support.
      const floorY = (p: THREE.Vector3) => from[1] + (to[1] - from[1]) * THREE.MathUtils.clamp(
        ((p.x - from[0]) * (to[0] - from[0]) + (p.z - from[2]) * (to[2] - from[2])) / (dist(from, to) ** 2 || 1), 0, 1);
      if (!wet && Math.abs(tri.getNormal(normal).y) >= .72 && [tri.a, tri.b, tri.c].every(p => p.y <= floorY(p) + .09)) continue;
      tri.a.y = tri.b.y = tri.c.y = 0;
      const x0 = Math.max(0, Math.ceil((box.min.x - pad - minX) / cell)), x1 = Math.min(cols - 1, Math.floor((box.max.x + pad - minX) / cell));
      const z0 = Math.max(0, Math.ceil((box.min.z - pad - minZ) / cell)), z1 = Math.min(rows - 1, Math.floor((box.max.z + pad - minZ) / cell));
      // Vertical faces project to line segments, which need explicit distance tests.
      const flat = tri.getArea() < 1e-9;
      const edges = flat ? [new THREE.Line3(tri.a, tri.b), new THREE.Line3(tri.b, tri.c), new THREE.Line3(tri.c, tri.a)]
        .filter(edge => edge.distanceSq() > 1e-12) : [];
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const index = z * cols + x;
        if (blocked[index]) continue;
        point.set(minX + cell * x, 0, minZ + cell * z);
        if (flat ? edges.some(edge => edge.closestPointToPoint(point, true, near).distanceToSquared(point) <= pad * pad)
          : tri.closestPointToPoint(point, near).distanceToSquared(point) <= pad * pad) blocked[index] = 1;
      }
    }
  }
  const indexOf = (p: Vec3) => Math.round((p[2] - minZ) / cell) * cols + Math.round((p[0] - minX) / cell);
  const start = indexOf(from), end = indexOf(to);
  const previous = new Int32Array(cols * rows).fill(-1), cost = new Float64Array(cols * rows).fill(Infinity);
  if (blocked[end]) throw noRoute();
  const steps = [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
  const score = (i: number) => cost[i]! + Math.hypot(i % cols - end % cols, Math.floor(i / cols) - Math.floor(end / cols));
  const frontier = new Set([start]); cost[start] = 0;
  while (frontier.size) {
    let i = -1, best = Infinity;
    for (const j of frontier) { const s = score(j); if (s < best) { best = s; i = j; } }
    if (i === end) break;
    frontier.delete(i);
    const ix = i % cols, iz = Math.floor(i / cols);
    for (const [dx, dz] of steps) {
      const x = ix + dx, z = iz + dz, j = z * cols + x;
      if (x < 0 || x >= cols || z < 0 || z >= rows || blocked[j]) continue;
      if (dx && dz && (blocked[i + dx] || blocked[i + dz * cols])) continue;
      const next = cost[i]! + Math.hypot(dx, dz);
      if (next >= cost[j]!) continue;
      cost[j] = next; previous[j] = i; frontier.add(j);
    }
  }
  if (start !== end && previous[end] === -1) throw noRoute();
  const cells = [end];
  while (cells[0] !== start) cells.unshift(previous[cells[0]!]!);
  const clear = (i: number, j: number) => {
    const x = i % cols, z = Math.floor(i / cols), dx = j % cols - x, dz = Math.floor(j / cols) - z;
    const n = Math.max(Math.abs(dx), Math.abs(dz)) * 3;
    for (let k = 1; k <= n; k++) if (blocked[Math.round(z + dz * k / n) * cols + Math.round(x + dx * k / n)]) return false;
    return true;
  };
  const points: Vec3[] = [from];
  for (let i = 0; i < cells.length - 1;) {
    let j = i + 1;
    while (j + 1 < cells.length && clear(cells[i]!, cells[j + 1]!)) j++;
    const c = cells[j]!;
    points.push(j === cells.length - 1 ? to : [minX + c % cols * cell, from[1], minZ + Math.floor(c / cols) * cell]); i = j;
  }
  return points;
}

function supportedRoute(scene: SceneDocument, anchor: Vec3, contact: Vec3, marks: Vec3[], dest: SurfacePoint, body: THREE.Box3, meshes: THREE.Mesh[], water: Set<string>, needsGround: boolean): SurfaceRoute {
  const route: SurfaceRoute = { positions: [anchor], contacts: [contact] };
  const down = new THREE.Vector3(0, -1, 0);
  for (let i = 1; i < marks.length; i++) {
    const a = marks[i - 1]!, b = marks[i]!;
    const n = Math.max(1, Math.ceil(dist(a, b) / .65));
    if (route.contacts.length + n > 1025) throw noRoute();
    for (let j = 1; j <= n; j++) {
      const last = route.contacts.at(-1)!, t = j / n;
      const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
      const hit = i === marks.length - 1 && j === n ? dest
        : pickPathSurface(new THREE.Raycaster(new THREE.Vector3(x, last[1] + .55, z), down, 0, 1.1), meshes);
      if (!hit || (needsGround && !hit.mesh) || water.has(hit.objectId ?? "") || hit.normal[1] < .72 || Math.abs(hit.point[1] - last[1]) > Math.max(.22, dist(last, hit.point) * .8)) throw noRoute();
      assertStaticContact(scene, hit);
      route.contacts.push(hit.point); route.positions.push(surfaceRoot(hit, body));
    }
  }
  // Keep genuine terrain changes and corners. Perfectly collinear generated samples carry no information.
  for (let i = route.positions.length - 2; i > 0; i--) {
    const a = vec(route.positions[i - 1]!), b = vec(route.positions[i]!), c = vec(route.positions[i + 1]!);
    const line = new THREE.Line3(a, c);
    if (line.distanceSq() > 1e-12 && line.closestPointToPoint(b, true, new THREE.Vector3()).distanceTo(b) < .002) {
      route.contacts.splice(i, 1); route.positions.splice(i, 1);
    }
  }
  assertSurfaceRouteClear(route.positions, body, meshes);
  return route;
}

export function autoBlockingRoute(scene: SceneDocument, anchor: Vec3, contact: Vec3, dest: SurfacePoint, body: THREE.Box3, meshes: THREE.Mesh[]): SurfaceRoute {
  const water = new Set(scene.objects.filter(o => terrainObjectKind(scene, o) === "water").map(o => o.id));
  if (dest.normal[1] < .72 || water.has(dest.objectId ?? "")) throw noRoute();
  const below = pickPathSurface(new THREE.Raycaster(vec(contact).add(new THREE.Vector3(0, .12, 0)), new THREE.Vector3(0, -1, 0), 0, .24), meshes);
  const needsGround = !!below?.mesh && !!dest.mesh;
  try { return supportedRoute(scene, anchor, contact, [contact, dest.point], dest, body, meshes, water, needsGround); }
  catch { return supportedRoute(scene, anchor, contact, detourGrid(contact, dest.point, body, meshes, water), dest, body, meshes, water, needsGround); }
}

/** A seat allows contact with its own low cushion and supports. Keep armrests, backs and adjacent walls solid,
 * including walls embedded in the same imported triangle mesh. */
function seatContact(seat: SurfacePoint) {
  const location = vec(seat.point), nearest = new THREE.Vector3();
  return (mesh: THREE.Mesh, triangle: THREE.Triangle) => {
    if (mesh !== seat.mesh && (!seat.objectId || mesh.userData.objectId !== seat.objectId)) return false;
    if (Math.max(triangle.a.y, triangle.b.y, triangle.c.y) > location.y + .075) return false;
    triangle.closestPointToPoint(location, nearest);
    return Math.hypot(nearest.x - location.x, nearest.z - location.z) <= .68;
  };
}

export interface SeatMark { height: number; heading: number }
export function seatBlockingRoute(scene: SceneDocument, anchor: Vec3, contact: Vec3, seat: SurfacePoint, body: THREE.Box3, meshes: THREE.Mesh[]) {
  if (!(seat.mesh instanceof THREE.Mesh) || seat.normal[1] < .8) throw new Error("请点击水平座面 / Click the seat cushion");
  const floor = pickPathSurface(new THREE.Raycaster(vec(seat.point).add(new THREE.Vector3(0, -.19, 0)), new THREE.Vector3(0, -1, 0)), meshes);
  const height = floor && seat.point[1] - floor.point[1];
  if (!floor || !height || height < .2 || height > 1 || floor.normal[1] < .72)
    throw new Error("座面需位于地面上方 0.2–1 米 / Choose a seat surface 0.2–1 m above the floor");
  const initial = Math.atan2(contact[0] - seat.point[0], contact[2] - seat.point[2]);
  for (const turn of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
    const heading = initial + turn, gap = Math.max(.75, body.getSize(new THREE.Vector3()).length() * .65);
    const x = seat.point[0] + Math.sin(heading) * gap, z = seat.point[2] + Math.cos(heading) * gap;
    const approach = pickPathSurface(new THREE.Raycaster(new THREE.Vector3(x, floor.point[1] + .2, z), new THREE.Vector3(0, -1, 0)), meshes);
    if (!approach || Math.abs(approach.point[1] - floor.point[1]) > .16 || approach.normal[1] < .8) continue;
    try {
      const route = autoBlockingRoute(scene, anchor, contact, approach, body, meshes);
      const arrival = { ...floor, normal: UP }, root = surfaceRoot(arrival, body);
      assertSurfaceRouteClear([route.positions.at(-1)!, root], body, meshes, seatContact(seat));
      route.positions.push(root); route.contacts.push(floor.point);
      return { route, seat: { height, heading }, floor: arrival };
    } catch { /* Try another side of the chair. */ }
  }
  throw new Error("座位前没有可达空间 / No clear approach to this seat");
}

/** Retrace the previously saved clear approach before beginning a new automatic route from a seat. */
export function leaveBlockingSeat(scene: SceneDocument, anchor: Vec3, contact: Vec3, approach: Vec3, seat: SeatMark, body: THREE.Box3, meshes: THREE.Mesh[]): SurfaceRoute {
  const down = new THREE.Vector3(0, -1, 0);
  const cushion = pickPathSurface(new THREE.Raycaster(vec(contact).add(new THREE.Vector3(0, seat.height + .06, 0)), down, 0, .13), meshes);
  const floor = pickPathSurface(new THREE.Raycaster(vec(approach).add(new THREE.Vector3(0, .12, 0)), down, 0, .24), meshes);
  if (!floor || floor.normal[1] < .72 || Math.abs(floor.point[1] - approach[1]) > .15) throw noRoute();
  assertStaticContact(scene, floor);
  const end = surfaceRoot(floor, body);
  assertSurfaceRouteClear([anchor, end], body, meshes, cushion ? seatContact(cushion) : undefined);
  return { positions: [anchor, end], contacts: [contact, floor.point] };
}
