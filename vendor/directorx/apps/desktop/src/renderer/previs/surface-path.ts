import * as THREE from "three";
import { evaluateScene, getMotionAsset, MAX_POSITION_PATH_POINTS, type SceneDocument, type StageMeshData, type Vec3 } from "@dx/previs";
import { ProgramProjection } from "./projection";

export interface SurfacePoint { point: Vec3; normal: Vec3; objectId?: string; mesh?: THREE.Object3D }
export interface SurfaceRoute { positions: Vec3[]; contacts: Vec3[] }
const MARGIN = 0.008;
const vector = (p: Vec3) => new THREE.Vector3().fromArray(p);
const tuple = (p: THREE.Vector3) => p.toArray() as Vec3;

/** Bound props and independently projected group children move with the selected root. */
export function movingSurfaceIds(scene: SceneDocument, objectId: string): Set<string> {
  const ids = new Set([objectId]);
  for (let changed = true; changed;) {
    changed = false;
    for (const object of scene.objects) if (!ids.has(object.id) &&
      ((object.parentId && ids.has(object.parentId)) || (object.binding && ids.has(object.binding.characterId)))) {
      ids.add(object.id); changed = true;
    }
  }
  return ids;
}

function animated(scene: SceneDocument, objectId: string, includePose = false): boolean {
  const seen = new Set<string>();
  for (let object = scene.objects.find(item => item.id === objectId); object && !seen.has(object.id);) {
    seen.add(object.id);
    if (object.binding || object.keyframes.some(key => key.position || key.rotation || key.scale) ||
      (includePose && (object.poseKeyframes?.length || object.jointCurves?.length || object.actionEvents?.some(event => event.motion)))) return true;
    object = scene.objects.find(item => item.id === object!.parentId);
  }
  return false;
}
export function assertStaticSurfaceParent(scene: SceneDocument, objectId: string): void {
  const parentId = scene.objects.find(object => object.id === objectId)?.parentId;
  if (parentId && animated(scene, parentId, true))
    throw new Error("请先固定或解除动画父级，再规划贴面动线 / Freeze or detach the animated parent before surface planning");
}
export function assertStaticContact(scene: SceneDocument, point: SurfacePoint): void {
  if (point.objectId && animated(scene, point.objectId, true))
    throw new Error("请在静止表面上规划动线 / Plan on a stationary surface");
}

/** An AABB relative to the moving root includes the actual rendered meshes, children and
 * the segment's animation envelope. Full repeated clip cycles need sampling only once. */
export function surfaceBodyBounds(scene: SceneDocument, objectId: string, fromUs: number, toUs: number,
  meshes?: ReadonlyMap<string, StageMeshData>): THREE.Box3 {
  assertStaticSurfaceParent(scene, objectId);
  const ids = movingSurfaceIds(scene, objectId), times = new Set([fromUs, toUs]);
  for (const object of scene.objects.filter(object => ids.has(object.id))) {
    // Root translation cancels when computing relative volume; thousands of route
    // keys must not cause thousands of redundant geometry/pose evaluations.
    const shapeKeys = object.keyframes.filter(key => key.rotation || key.scale || (object.id !== objectId && key.position));
    const changes = new Set([fromUs, toUs, ...shapeKeys.map(key => key.timeUs), ...(object.poseKeyframes ?? []).map(key => key.timeUs)]);
    for (const curve of object.jointCurves ?? []) for (const key of curve.keys) changes.add(key.timeUs);
    const boundaries = [...changes].filter(time => time >= fromUs && time <= toUs).sort((a, b) => a - b);
    for (let i = 1; i < boundaries.length; i++) for (let step = 0; step <= 24; step++)
      times.add(Math.round(boundaries[i - 1]! + (boundaries[i]! - boundaries[i - 1]!) * step / 24));
    for (const event of object.actionEvents ?? []) {
      if (!event.motion || event.startUs >= toUs || event.endUs <= fromUs) continue;
      const asset = getMotionAsset(event.motion.assetId); if (!asset) continue;
      const start = Math.max(fromUs, event.startUs), end = Math.min(toUs, event.endUs - 1);
      const cycle = event.motion.playback === "stretch" ? event.endUs - event.startUs : asset.durationUs / event.motion.speed;
      const span = Math.min(end - start, cycle);
      const count = Math.max(1, Math.ceil(asset.durationUs / 1e6 * 120));
      for (let i = 0; i <= count; i++) times.add(Math.round(start + span * i / count));
      times.add(end);
    }
  }
  const projection = new ProgramProjection(), bounds = new THREE.Box3();
  projection.setMeshes(meshes);
  try {
    for (const time of times) {
      const frame = evaluateScene(scene, time), root = frame.objects.find(object => object.id === objectId);
      if (!root) throw new Error("对象已不存在 / Object no longer exists");
      // Hide unrelated content, but evaluate hierarchy before filtering.
      projection.update({ ...frame, objects: frame.objects.filter(object => ids.has(object.id)), lights: [],
        environment: { ...frame.environment, groundVisible: false } });
      const origin = vector(root.world.position);
      for (const instance of projection.instances.values()) if (instance.visible) {
        const box = new THREE.Box3().setFromObject(instance, true);
        if (!box.isEmpty()) { box.translate(origin.clone().negate()); bounds.union(box); }
      }
    }
  } finally { projection.dispose(); }
  if (bounds.isEmpty()) throw new Error("该对象没有可规划的模型 / Object has no visible geometry");
  // Small allowance for continuous skeletal interpolation between 120 Hz samples.
  return bounds.expandByScalar(0.012);
}

function visible(object: THREE.Object3D): boolean {
  for (let item: THREE.Object3D | null = object; item; item = item.parent) if (!item.visible) return false;
  return true;
}
export function surfaceMeshes(root: THREE.Object3D, excluded: ReadonlySet<string>): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  root.traverse(object => {
    if (object instanceof THREE.Mesh && visible(object) && !excluded.has(String(object.userData.objectId ?? ""))) meshes.push(object);
  });
  return meshes;
}
/** Pick the first real triangle, never helpers or the moving object's own geometry. */
export function pickPathSurface(ray: THREE.Raycaster, meshes: THREE.Mesh[]): SurfacePoint | null {
  // CPU picking must include the back of thin or inside-facing meshes. Restore the
  // material flags synchronously before the renderer can draw another frame.
  const sides = new Map<THREE.Material, THREE.Side>();
  for (const mesh of meshes) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
    if (!sides.has(material)) sides.set(material, material.side);
    material.side = THREE.DoubleSide;
  }
  let hit: THREE.Intersection | undefined;
  try { hit = ray.intersectObjects(meshes, false)[0]; }
  finally { for (const [material, side] of sides) material.side = side; }
  if (hit?.face) {
    const normal = hit.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
    if (normal.dot(ray.ray.direction) > 0) normal.negate();
    return { point: tuple(hit.point), normal: tuple(normal), mesh: hit.object,
      ...(hit.object.userData.objectId ? { objectId: String(hit.object.userData.objectId) } : {}) };
  }
  const floor = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
  return floor ? { point: tuple(floor), normal: [0, 1, 0] } : null;
}

export function surfaceClearance(bounds: THREE.Box3, normal: Vec3): number {
  const n = vector(normal).normalize();
  const support = n.x * (n.x < 0 ? bounds.max.x : bounds.min.x)
    + n.y * (n.y < 0 ? bounds.max.y : bounds.min.y) + n.z * (n.z < 0 ? bounds.max.z : bounds.min.z);
  return -support + MARGIN;
}
export function surfaceRoot(point: SurfacePoint, bounds: THREE.Box3): Vec3 {
  return tuple(vector(point.point).addScaledVector(vector(point.normal), surfaceClearance(bounds, point.normal)));
}

/** Closest point on the two offset planes. The bridge retains both half-spaces instead
 * of connecting two face-offset points through the solid side of a convex corner. */
function planeBridge(a: SurfacePoint, b: SurfacePoint, bounds: THREE.Box3, offset: boolean): Vec3 {
  const n = vector(a.normal), m = vector(b.normal), dot = n.dot(m), denominator = 1 - dot * dot;
  if (denominator < 1e-5) throw new Error("表面转折过大，请分段补绘动线 / Split this sharp surface transition into smaller segments");
  const point = vector(a.point).add(vector(b.point)).multiplyScalar(0.5);
  const da = n.dot(vector(a.point)) + (offset ? surfaceClearance(bounds, a.normal) : 0) - n.dot(point);
  const db = m.dot(vector(b.point)) + (offset ? surfaceClearance(bounds, b.normal) : 0) - m.dot(point);
  point.addScaledVector(n, (da - dot * db) / denominator).addScaledVector(m, (db - dot * da) / denominator);
  if (!point.toArray().every(Number.isFinite) || point.distanceTo(vector(a.point)) > 10 + vector(a.point).distanceTo(vector(b.point)) * 4)
    throw new Error("无法安全连接这两个表面，请补绘中间路径 / Add intermediate points to connect these surfaces safely");
  return tuple(point);
}
export function surfaceRoute(anchor: Vec3, anchorContact: Vec3, samples: readonly SurfacePoint[], bounds: THREE.Box3): SurfaceRoute {
  const positions: Vec3[] = [[...anchor]], contacts: Vec3[] = [[...anchorContact]];
  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i]!, previous = samples[i - 1];
    if (previous && vector(previous.normal).dot(vector(sample.normal)) < 0.995) {
      positions.push(planeBridge(previous, sample, bounds, true)); contacts.push(planeBridge(previous, sample, bounds, false));
    }
    positions.push(surfaceRoot(sample, bounds)); contacts.push([...sample.point]);
  }
  if (positions.length > MAX_POSITION_PATH_POINTS + 2)
    throw new Error("轨迹过长，请分成多段绘制 / Split this long stroke into several segments");
  return { positions, contacts };
}

/** Continuous translating AABB/triangle SAT; catches thin walls between sparse points. */
export function sweptBoxTriangle(from: Vec3, to: Vec3, bounds: THREE.Box3, triangle: THREE.Triangle): { enter: number; exit: number } | null {
  const center = bounds.getCenter(new THREE.Vector3()).add(vector(from)), half = bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const delta = vector(to).sub(vector(from));
  const edges = [triangle.b.clone().sub(triangle.a), triangle.c.clone().sub(triangle.b), triangle.a.clone().sub(triangle.c)];
  const basis = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
  const axes = [...basis, edges[0]!.clone().cross(edges[1]!), ...edges.flatMap(edge => basis.map(axis => edge.clone().cross(axis)))];
  let enter = 0, exit = 1;
  for (const axis of axes) {
    if (axis.lengthSq() < 1e-14) continue;
    axis.normalize();
    const projections = [triangle.a.dot(axis), triangle.b.dot(axis), triangle.c.dot(axis)];
    const radius = Math.abs(axis.x) * half.x + Math.abs(axis.y) * half.y + Math.abs(axis.z) * half.z;
    const low = Math.min(...projections) - radius + 1e-5, high = Math.max(...projections) + radius - 1e-5;
    const at = center.dot(axis), velocity = delta.dot(axis);
    if (Math.abs(velocity) < 1e-12) { if (at < low || at > high) return null; continue; }
    const first = (low - at) / velocity, second = (high - at) / velocity;
    enter = Math.max(enter, Math.min(first, second)); exit = Math.min(exit, Math.max(first, second));
    if (enter > exit) return null;
  }
  return { enter, exit };
}
export function assertSurfaceRouteClear(route: readonly Vec3[], bounds: THREE.Box3, meshes: readonly THREE.Mesh[],
  allowContact?: (mesh: THREE.Mesh, triangle: THREE.Triangle) => boolean): void {
  const triangles = meshes.map(mesh => ({ mesh, bounds: new THREE.Box3().setFromObject(mesh, true) }));
  for (let i = 1; i < route.length; i++) {
    const from = route[i - 1]!, to = route[i]!;
    const swept = bounds.clone().translate(vector(from)).union(bounds.clone().translate(vector(to)));
    for (const obstacle of triangles) {
      if (!swept.intersectsBox(obstacle.bounds)) continue;
      const geometry = obstacle.mesh.geometry, positions = geometry.getAttribute("position"), indices = geometry.getIndex();
      if (!positions) continue;
      const count = indices?.count ?? positions.count;
      for (let index = 0; index + 2 < count; index += 3) {
        const vertex = (n: number) => new THREE.Vector3().fromBufferAttribute(positions, indices ? indices.getX(n) : n).applyMatrix4(obstacle.mesh.matrixWorld);
        const triangle = new THREE.Triangle(vertex(index), vertex(index + 1), vertex(index + 2));
        if (allowContact?.(obstacle.mesh, triangle)) continue;
        const hit = sweptBoxTriangle(from, to, bounds, triangle);
        // An already authored overlap may move out on the first leg; it must not remain in contact.
        const plane = new THREE.Plane().setFromCoplanarPoints(triangle.a, triangle.b, triangle.c);
        const center = bounds.getCenter(new THREE.Vector3());
        const before = plane.distanceToPoint(center.clone().add(vector(from))), after = plane.distanceToPoint(center.clone().add(vector(to)));
        const leavingSameSide = before * after > 0 && Math.abs(after) > Math.abs(before) + 1e-7;
        if (hit && !(i === 1 && hit.enter <= 1e-7 && hit.exit < 1 - 1e-7 && leavingSameSide))
          throw new Error("这段动线会穿入模型，请绕开障碍或补绘中间定位点 / This route crosses geometry; draw around it or add intermediate points");
      }
    }
  }
}
