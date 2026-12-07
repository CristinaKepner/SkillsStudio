import * as THREE from "three";
import type { StageObject, Vec3, ViewPose } from "@dx/previs";

/** Projection instances are flat world-space roots, even when the document has parent groups. */
export function selectionBounds(
  objects: ReadonlyArray<Pick<StageObject, "id" | "parentId">>,
  instances: ReadonlyMap<string, THREE.Object3D>,
  selectedId: string | null,
): THREE.Box3 | null {
  if (!selectedId || !objects.some((object) => object.id === selectedId)) return null;
  const selected = instances.get(selectedId);
  if (!selected?.visible) return null;
  const children = new Map<string, string[]>();
  for (const object of objects) {
    if (!object.parentId) continue;
    const list = children.get(object.parentId) ?? [];
    list.push(object.id);
    children.set(object.parentId, list);
  }
  const bounds = new THREE.Box3(), point = new THREE.Vector3();
  const pending = [selectedId], visited = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const instance = instances.get(id);
    if (!instance?.visible) continue;
    pending.push(...(children.get(id) ?? []));
    instance.updateWorldMatrix(true, true);
    instance.traverseVisible((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (!materials.some((material) => material.visible)) return;
      const positions = object.geometry.getAttribute("position");
      if (!positions) return;
      for (let i = 0; i < positions.count; i++) {
        object.getVertexPosition(i, point).applyMatrix4(object.matrixWorld);
        bounds.expandByPoint(point);
      }
    });
  }
  return bounds.isEmpty() || ![...bounds.min.toArray(), ...bounds.max.toArray()].every(Number.isFinite)
    ? null : bounds;
}

/** Fit every world-bound corner using horizontal and vertical FOV, including its depth. */
export function frameBounds(bounds: THREE.Box3, prior: ViewPose, margin = 1.15): ViewPose | null {
  if (bounds.isEmpty() || ![...bounds.min.toArray(), ...bounds.max.toArray(), ...prior.position,
    ...prior.target, prior.fov, prior.aspect, prior.near, margin].every(Number.isFinite)
    || prior.fov <= 0 || prior.fov >= 180 || prior.aspect <= 0 || prior.near <= 0 || margin < 1)
    return null;
  const center = bounds.getCenter(new THREE.Vector3());
  const forward = new THREE.Vector3().fromArray(prior.target).sub(new THREE.Vector3().fromArray(prior.position));
  if (forward.lengthSq() < 1e-12) forward.set(-7, -5, -9);
  forward.normalize();
  // A world-Y-up lookAt has no unique roll straight above/below its target. Tilt slightly
  // toward the existing horizontal bearing, or -Z for an exact vertical view.
  if (Math.abs(forward.y) > 0.995) {
    const horizontal = new THREE.Vector3(forward.x, 0, forward.z);
    if (horizontal.lengthSq() < 1e-8) horizontal.set(0, 0, -1);
    horizontal.normalize().multiplyScalar(0.15);
    forward.set(horizontal.x, Math.sign(forward.y), horizontal.z).normalize();
  }
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();
  const tanVertical = Math.tan(THREE.MathUtils.degToRad(prior.fov) / 2);
  const tanHorizontal = tanVertical * prior.aspect;
  let distance = Math.max(0.1, prior.near * 2);
  const offset = new THREE.Vector3();
  for (const x of [bounds.min.x, bounds.max.x])
    for (const y of [bounds.min.y, bounds.max.y])
      for (const z of [bounds.min.z, bounds.max.z]) {
        offset.set(x, y, z).sub(center);
        const depth = offset.dot(forward);
        distance = Math.max(distance,
          Math.abs(offset.dot(right)) * margin / tanHorizontal - depth,
          Math.abs(offset.dot(up)) * margin / tanVertical - depth,
          prior.near * 1.1 - depth);
      }
  return {
    ...prior,
    position: center.clone().addScaledVector(forward, -distance).toArray() as Vec3,
    target: center.toArray() as Vec3,
  };
}
