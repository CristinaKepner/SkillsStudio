import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { validateStageMesh, type PropMaterial, type StageMeshData, type Vec3 } from "@dx/previs";

export interface CompiledCinemapMesh { mesh: StageMeshData; center: Vec3; size: Vec3 }
const round = (n: number): number => {
  if (!Number.isFinite(n)) throw new Error("cinemap-nonfinite-geometry");
  return Math.round(n * 1e7) / 1e7;
};

/** Bake original hierarchy/instances while retaining pivots, normals and flat PBR materials. */
export function compileCinemapMesh(model: THREE.Object3D): CompiledCinemapMesh {
  model.updateMatrixWorld(true);
  const stores = new Map<string, { material: PropMaterial; geometries: THREE.BufferGeometry[] }>();
  let triangleVertices = 0;
  model.traverseVisible(node => {
    if (!(node instanceof THREE.Mesh)) return;
    const emit = (matrix: THREE.Matrix4) => {
      const input = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone();
      if (!input.attributes.position) throw new Error("cinemap-missing-positions");
      if (input.attributes.color) throw new Error("cinemap-vertex-colors-not-supported");
      if (!input.attributes.normal) input.computeVertexNormals();
      const groups = Array.isArray(node.material) && input.groups.length ? input.groups :
        [{ start: 0, count: input.attributes.position.count, materialIndex: 0 }];
      for (const group of groups) {
        const m = (Array.isArray(node.material) ? node.material[group.materialIndex ?? 0] : node.material) as THREE.MeshStandardMaterial | undefined;
        if (m?.visible === false) continue;
        if (m?.map) throw new Error("cinemap-textured-material-not-supported");
        const physical = m as THREE.MeshPhysicalMaterial | undefined;
        const material: PropMaterial = { name: (m?.name || "Cinemap").slice(0, 256),
          color: (m?.color ?? new THREE.Color("#e9e7e3")).toArray().map(round),
          roughness: round(m?.roughness ?? .94), metalness: round(m?.metalness ?? 0),
          opacity: round(m?.opacity ?? 1), clearcoat: round(physical?.clearcoat ?? 0),
          clearcoatRoughness: round(physical?.clearcoatRoughness ?? 1) };
        const key = JSON.stringify(material);
        if (!stores.has(key)) stores.set(key, { material, geometries: [] });
        if (stores.size > 128) throw new Error("cinemap-too-many-materials");
        triangleVertices += group.count;
        if (triangleVertices > 1_800_000) throw new Error("cinemap-object-geometry-too-large");
        const g = new THREE.BufferGeometry();
        for (const a of ["position", "normal"]) {
          const attr = input.attributes[a]!;
          const values: number[] = [];
          for (let i = group.start; i < group.start + group.count; i++) values.push(attr.getX(i), attr.getY(i), attr.getZ(i));
          g.setAttribute(a, new THREE.Float32BufferAttribute(values, 3));
        }
        g.applyMatrix4(matrix);
        if (matrix.determinant() < 0) for (const a of Object.values(g.attributes)) {
          const data = a.array;
          for (let i = 0; i < a.count; i += 3) for (let k = 0; k < 3; k++) {
            const p = (i + 1) * 3 + k, q = (i + 2) * 3 + k;
            const value = data[p]!; data[p] = data[q]!; data[q] = value;
          }
        }
        stores.get(key)!.geometries.push(g);
      }
      input.dispose();
    };
    if (node instanceof THREE.InstancedMesh) {
      if (node.count > 10_000) throw new Error("cinemap-too-many-mesh-instances");
      const instance = new THREE.Matrix4();
      for (let i = 0; i < node.count; i++) { node.getMatrixAt(i, instance); emit(new THREE.Matrix4().multiplyMatrices(node.matrixWorld, instance)); }
    } else emit(node.matrixWorld);
  });
  if (!stores.size) throw new Error("cinemap-builder-emitted-no-mesh");
  const geometries: THREE.BufferGeometry[] = [];
  const bounds = new THREE.Box3();
  for (const { geometries: input } of stores.values()) {
    const merged = mergeGeometries(input, false);
    if (!merged) throw new Error("cinemap-geometry-merge-failed");
    const geometry = mergeVertices(merged, 1e-6);
    merged.dispose(); input.forEach(g => g.dispose());
    geometry.computeBoundingBox(); bounds.union(geometry.boundingBox!); geometries.push(geometry);
  }
  const center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
  // A thin authored sheet still needs a nonzero instance scale to retain its plane.
  size.set(Math.max(size.x, .0001), Math.max(size.y, .0001), Math.max(size.z, .0001));
  const mesh: StageMeshData = { format: "moss.stage-mesh/1", positions: [], normals: [], indices: [],
    materials: [...stores.values()].map(x => x.material), groups: [] };
  let materialIndex = 0;
  for (const g of geometries) {
    const offset = mesh.positions.length / 3, start = mesh.indices.length;
    const p = g.attributes.position!, n = g.attributes.normal!;
    for (let i = 0; i < p.count; i++) {
      mesh.positions.push(round((p.getX(i) - center.x) / size.x), round((p.getY(i) - center.y) / size.y), round((p.getZ(i) - center.z) / size.z));
      const normal = new THREE.Vector3(n.getX(i) * size.x, n.getY(i) * size.y, n.getZ(i) * size.z).normalize();
      mesh.normals!.push(...normal.toArray().map(round));
    }
    for (const index of g.index!.array) mesh.indices.push(index + offset);
    mesh.groups.push({ start, count: mesh.indices.length - start, materialIndex: materialIndex++ });
    g.dispose();
  }
  validateStageMesh(mesh);
  return { mesh, center: center.toArray(), size: size.toArray() };
}
