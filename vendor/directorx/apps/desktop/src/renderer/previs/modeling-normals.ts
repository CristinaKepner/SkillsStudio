import * as THREE from "three";
import type { PropMaterial } from "@dx/previs";

/** Triangles on a cap share editable rim vertices with the barrel but need a separate shading normal.
 * Bake those corners in the render buffer so the viewport, video and portable glTF use identical normals. */
export function bakeFlatModelingNormals(geometry: THREE.BufferGeometry, materials: readonly PropMaterial[]) {
  if (!materials.some((material) => material.flatShading)) return geometry;
  const triangles = geometry.toNonIndexed();
  geometry.dispose();
  const positions = triangles.getAttribute("position"),
    normals = triangles.getAttribute("normal");
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    normal = new THREE.Vector3();
  for (const group of triangles.groups) {
    if (!materials[group.materialIndex ?? 0]?.flatShading) continue;
    for (let i = group.start; i < group.start + group.count; i += 3) {
      a.fromBufferAttribute(positions, i);
      b.fromBufferAttribute(positions, i + 1);
      c.fromBufferAttribute(positions, i + 2);
      THREE.Triangle.getNormal(a, b, c, normal);
      for (let j = i; j < i + 3; j++) normals.setXYZ(j, normal.x, normal.y, normal.z);
    }
  }
  return triangles;
}
