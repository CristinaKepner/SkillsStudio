import * as THREE from "three";

const up = new THREE.Vector3(0, 1, 0);
const down = new THREE.Vector3(0, -1, 0);
const floor = new THREE.Plane(up, 0);
const epsilon = 0.0001;
const minSupportNormalY = 0.15;
const denseTriangleThreshold = 4_096;
const trianglesPerPart = 128;

interface Target { mesh: THREE.Mesh; bounds: THREE.Box3; inverse?: THREE.Matrix4; probe?: THREE.Mesh }
const denseParts = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry[]>();

// Terrain tiles contain tens of thousands of triangles in spatially ordered runs.
// Build small bounds only when such a geometry is queried. Parts share all vertex
// and index buffers, and never enter the rendered scene.
function queryParts(source: THREE.BufferGeometry): THREE.BufferGeometry[] | undefined {
  const positions = source.getAttribute("position"), index = source.index;
  const count = index?.count ?? positions.count;
  if (count < denseTriangleThreshold * 3 || source.drawRange.start !== 0 || source.drawRange.count < count) return;
  const cached = denseParts.get(source);
  if (cached) return cached;
  const parts: THREE.BufferGeometry[] = [];
  const vertex = new THREE.Vector3();
  for (let start = 0; start < count; start += trianglesPerPart * 3) {
    const end = Math.min(start + trianglesPerPart * 3, count), bounds = new THREE.Box3();
    for (let i = start; i < end; i++) bounds.expandByPoint(vertex.fromBufferAttribute(positions, index ? index.getX(i) : i));
    const part = new THREE.BufferGeometry();
    part.attributes = source.attributes; part.index = index; part.groups = source.groups;
    part.boundingBox = bounds; part.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
    part.setDrawRange(start, end - start);
    parts.push(part);
  }
  denseParts.set(source, parts);
  return parts;
}

// The projection already contains the evaluated meshes, including imported terrain and props.
export function placementTargets(roots: Iterable<THREE.Object3D>): Target[] {
  const targets: Target[] = [];
  for (const root of roots) root.traverseVisible(child => {
    if (!(child instanceof THREE.Mesh)) return;
    const geometry = child.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (geometry.boundingBox) targets.push({ mesh: child, bounds: geometry.boundingBox.clone().applyMatrix4(child.matrixWorld) });
  });
  return targets;
}

function worldNormal(hit: THREE.Intersection): THREE.Vector3 {
  return hit.face!.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld));
}

function rayHits(ray: THREE.Raycaster, targets: Target[]) {
  const hits: THREE.Intersection[] = [];
  for (const target of targets) {
    if (!ray.ray.intersectsBox(target.bounds)) continue;
    const { mesh } = target, parts = queryParts(mesh.geometry);
    if (!parts) { mesh.raycast(ray, hits); continue; }
    const local = ray.ray.clone().applyMatrix4(target.inverse ??= mesh.matrixWorld.clone().invert());
    const probe = target.probe ??= new THREE.Mesh(mesh.geometry, mesh.material);
    probe.matrixWorld.copy(mesh.matrixWorld);
    // Return the authored mesh identity and transform even when its triangles were batched.
    const first = hits.length;
    for (const part of parts) if (local.intersectsBox(part.boundingBox!)) {
      probe.geometry = part;
      probe.raycast(ray, hits);
    }
    for (let i = first; i < hits.length; i++) hits[i]!.object = mesh;
  }
  return hits.sort((a, b) => a.distance - b.distance);
}

/** Trace a construction stroke over ground meshes, or over the stage floor in an empty scene. */
export function pathGroundContact(ray: THREE.Raycaster, targets: Target[], allowFloor: boolean): THREE.Vector3 | null {
  const hit = rayHits(ray, targets).find(hit => hit.face && Math.abs(worldNormal(hit).y) >= minSupportNormalY);
  return hit?.point ?? (allowFloor ? ray.ray.intersectPlane(floor, new THREE.Vector3()) : null);
}

// Cast from above this mesh so a shelf over the pointer can be distinguished
// from the next surface below it. Imported double-sided meshes may wind in reverse.
function upperFaces(target: Target, x: number, z: number, minY: number, maxY: number) {
  const { min, max } = target.bounds;
  if (x < min.x || x > max.x || z < min.z || z > max.z || max.y < minY || min.y > maxY) return [];
  const top = max.y + epsilon;
  const column = new THREE.Raycaster(new THREE.Vector3(x, top, z), down, 0, top - minY);
  const hits = rayHits(column, [target])
    .map(hit => ({ point: hit.point, normal: worldNormal(hit) }))
    .filter(hit => Math.abs(hit.normal.y) >= minSupportNormalY);
  const reversed = hits.length > 0 && hits[0]!.normal.y < 0;
  if (reversed) for (const hit of hits) hit.normal.negate();
  return hits.filter(hit => hit.normal.y > 0 && hit.point.y <= maxY);
}

// Only inspect triangles of meshes whose cached world bounds reach the body.
// Works on open walls and double-sided assets, independently of triangle winding.
function penetrates(body: THREE.Box3, targets: Target[]): boolean {
  const triangle = new THREE.Triangle();
  const triangleBounds = new THREE.Box3();
  for (const target of targets) {
    if (!body.intersectsBox(target.bounds)) continue;
    const { mesh } = target;
    const geometry = mesh.geometry;
    const positions = geometry.getAttribute("position"), indices = geometry.index;
    const count = indices?.count ?? positions.count;
    const vertex = (index: number, target: THREE.Vector3) =>
      target.fromBufferAttribute(positions, indices ? indices.getX(index) : index).applyMatrix4(mesh.matrixWorld);
    const parts = queryParts(geometry);
    const local = parts && body.clone().applyMatrix4(target.inverse ??= mesh.matrixWorld.clone().invert());
    for (const part of parts ?? [geometry]) {
      if (local && !local.intersectsBox(part.boundingBox!)) continue;
      const { start, count: length } = part.drawRange;
      const end = Math.min(start + length, count);
      for (let i = start; i + 2 < end; i += 3) {
        vertex(i, triangle.a); vertex(i + 1, triangle.b); vertex(i + 2, triangle.c);
        triangleBounds.makeEmpty().expandByPoint(triangle.a).expandByPoint(triangle.b).expandByPoint(triangle.c);
        if (body.intersectsBox(triangleBounds) && body.intersectsTriangle(triangle)) return true;
      }
    }
  }
  return false;
}

/** Position the base of an upright preview on the visible support. The return value is
 * a translation of the preview at its authored ground anchor, shared with the final add. */
export function placementOnSurface(ray: THREE.Raycaster, targets: Target[], body: THREE.Box3 | null,
  groundSize: number): THREE.Vector3 | null {
  const floorPoint = ray.ray.intersectPlane(floor, new THREE.Vector3());
  const hit = rayHits(ray, targets)[0];
  const groundOccludes = floorPoint && Math.abs(floorPoint.x) <= groundSize / 2 && Math.abs(floorPoint.z) <= groundSize / 2
    && (!hit || ray.ray.origin.distanceTo(floorPoint) < hit.distance - epsilon);
  let contact = hit?.point.clone() ?? floorPoint;
  if (!contact) return null;
  let normal = up;
  if (!hit || groundOccludes) {
    contact = floorPoint!;
  } else {
    normal = worldNormal(hit);
    if (normal.dot(ray.ray.direction) > 0) normal.negate();
    if (normal.y < minSupportNormalY) {
      // Pointing at the side of a step or tabletop should reach its own upper face.
      // Don't jump from an interior wall to a roof metres above the cursor.
      const target = targets.find(candidate => candidate.mesh === hit.object)!;
      const probe = contact.clone().addScaledVector(normal, -epsilon);
      const rise = Math.max(.5, Math.min(1.8, body ? body.max.y - body.min.y : 1.8));
      const minY = normal.y < -minSupportNormalY ? contact.y + epsilon : contact.y - epsilon;
      const top = upperFaces(target, probe.x, probe.z, minY, contact.y + rise + epsilon).at(-1);
      if (!top) return null;
      contact = top.point.clone();
      normal = top.normal;
    }
  }
  if (!body || body.isEmpty()) return contact;

  // Preserve X/Z under the pointer. Lift the entire footprint above sloped surfaces.
  const dx = normal.x >= 0 ? body.min.x : body.max.x;
  const dz = normal.z >= 0 ? body.min.z : body.max.z;
  let baseY = contact.y + Math.max(0, -(normal.x * dx + normal.z * dz) / normal.y);
  const topY = baseY + body.max.y - body.min.y;
  const footprint = body.clone().translate(new THREE.Vector3(contact.x, baseY - body.min.y, contact.z));
  footprint.min.y = contact.y - epsilon;
  footprint.max.y += epsilon;
  const nearby = targets.filter(target => footprint.intersectsBox(target.bounds));
  // Search the footprint for steps or neighbouring props within the body's height.
  for (const target of nearby) {
    for (const x of [body.min.x, (body.min.x + body.max.x) / 2, body.max.x]) {
      for (const z of [body.min.z, (body.min.z + body.max.z) / 2, body.max.z]) {
        const support = upperFaces(target, contact.x + x, contact.z + z, baseY, topY + epsilon)[0];
        if (support) baseY = Math.max(baseY, support.point.y);
      }
    }
  }
  const translation = new THREE.Vector3(contact.x, baseY - body.min.y, contact.z);
  const interior = body.clone().translate(translation).expandByScalar(-epsilon);
  return !interior.isEmpty() && penetrates(interior, targets) ? null : translation;
}
