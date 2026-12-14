import * as THREE from "three";
import { buildStagePath, type StagePathPreset } from "@dx/previs";

/** A real cross-section in metres, anchored at the first ground contact. */
export function pathStyleSample(preset: StagePathPreset, width: number | undefined, height: number | undefined, cursor = false) {
  const length = cursor ? Math.max(3, preset.width * 1.25) : preset.kind === "road" ? 26 : 6;
  const built = buildStagePath(preset.id, [[0, 0, 0], [length, 0, 0]], width, height);
  if (!built) return;
  const { mesh, size, transform } = built;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(mesh.positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(mesh.normals!, 3));
  geometry.setIndex(mesh.indices);
  for (const group of mesh.groups) geometry.addGroup(group.start, group.count, group.materialIndex);
  geometry.scale(...size);
  geometry.translate(...transform.position);
  // The editor draws cursor helpers in an unlit overlay. Bake soft directional shading
  // into this sample so walls keep readable sides even against dark ground.
  if (cursor) {
    const light = new THREE.Vector3(3, 6, 4).normalize();
    const normal = new THREE.Vector3();
    const normals = geometry.getAttribute("normal");
    const colors = new Float32Array(normals.count * 3);
    for (let i = 0; i < normals.count; i++) {
      const shade = .48 + .52 * Math.max(0, normal.fromBufferAttribute(normals, i).dot(light));
      colors.fill(shade, i * 3, i * 3 + 3);
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  }
  const materials = mesh.materials.map(material => {
    const color = new THREE.Color().fromArray(material.color);
    return cursor
      ? new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, vertexColors: true, transparent: true,
          opacity: .76, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
      : new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  });
  const sample = new THREE.Mesh(geometry, materials);
  sample.name = preset.id;
  return sample;
}
