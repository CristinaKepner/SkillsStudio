import { terrainEditableObject, terrainObjectKind } from "./terrain-edit";
import {
  inTerrainBounds,
  normalized,
  objectTerrainBounds,
  readTerrainGrid,
  sampleTerrainGrid,
  type TerrainBounds,
  type TerrainGrid,
} from "./terrain-grid";
import type { StageMeshData } from "./mesh-assets";
import type { SceneDocument, StageObject, Vec3 } from "./types";

type Tile = { object: StageObject; mesh: StageMeshData; bounds: TerrainBounds; key: string };
type Edge = [number, number, number, number];
const gridCache = new WeakMap<StageMeshData, { key: string; grid: TerrainGrid | undefined }>();
const edgeCache = new WeakMap<StageMeshData, Edge[]>();
const surfaceCache = new WeakMap<StageMeshData, { key: string; mesh: StageMeshData }>();
const identities = new WeakMap<StageMeshData, number>();
let serial = 0;
// Display weights belong to the derived surface only; they are never serialized in project meshes.
const colorsByMesh = new WeakMap<StageMeshData, Float32Array>();
export function shorelineVertexColors(mesh: StageMeshData) {
  return colorsByMesh.get(mesh);
}

function tile(object: StageObject, mesh: StageMeshData): Tile {
  if (!identities.has(mesh)) identities.set(mesh, ++serial);
  return {
    object,
    mesh,
    bounds: objectTerrainBounds(object),
    key: [identities.get(mesh), ...object.transform.position, ...object.size, ...object.transform.scale].join("/"),
  };
}
function grid(t: Tile): TerrainGrid | undefined {
  const cached = gridCache.get(t.mesh);
  if (cached?.key === t.key) return cached.grid;
  let g: TerrainGrid | undefined;
  try {
    g = readTerrainGrid(t.object, t.mesh);
  } catch (error) {
    // A resized, cropped or otherwise unsupported archive mesh remains renderable as authored.
    if (!(error instanceof Error) || !error.message.startsWith("terrain-edit:")) throw error;
  }
  gridCache.set(t.mesh, { key: t.key, grid: g });
  return g;
}
function near(a: TerrainBounds, b: TerrainBounds, radius: number): boolean {
  return (
    a.minX <= b.maxX + radius && a.maxX >= b.minX - radius && a.minZ <= b.maxZ + radius && a.maxZ >= b.minZ - radius
  );
}

// Clipped legacy water can duplicate vertices between triangles. Weld matching XZ endpoints
// for the edge count; only the outline of the retained surface should influence the bank.
function waterEdges(mesh: StageMeshData): Edge[] {
  const cached = edgeCache.get(mesh);
  if (cached) return cached;
  const points = mesh.positions,
    vertices = new Map<string, number>(),
    ids: number[] = [];
  for (let i = 0; i < points.length; i += 3) {
    const key = points[i]!.toFixed(8) + "/" + points[i + 2]!.toFixed(8);
    if (!vertices.has(key)) vertices.set(key, i / 3);
    ids.push(vertices.get(key)!);
  }
  const n = ids.length,
    open = new Set<number>();
  for (let f = 0; f < mesh.indices.length; f += 3)
    for (let j = 0; j < 3; j++) {
      const a = ids[mesh.indices[f + j]!]!,
        b = ids[mesh.indices[f + ((j + 1) % 3)]!]!,
        key = Math.min(a, b) * n + Math.max(a, b);
      if (a !== b && !open.delete(key)) open.add(key);
    }
  const edges: Edge[] = [];
  for (const key of open) {
    const a = Math.floor(key / n) * 3,
      b = (key % n) * 3;
    edges.push([points[a]!, points[a + 2]!, points[b]!, points[b + 2]!]);
  }
  edgeCache.set(mesh, edges);
  return edges;
}

function worldEdges(tiles: Tile[]): Edge[] {
  const open = new Map<string, Edge>();
  for (const t of tiles) {
    const o = t.object,
      [x, , z] = o.transform.position,
      sx = o.size[0] * o.transform.scale[0],
      sz = o.size[2] * o.transform.scale[2];
    for (const [a, b, c, d] of waterEdges(t.mesh)) {
      const edge: Edge = [x + a * sx, z + b * sz, x + c * sx, z + d * sz];
      const keyA = Math.round(edge[0] * 1e5) + "/" + Math.round(edge[1] * 1e5),
        keyB = Math.round(edge[2] * 1e5) + "/" + Math.round(edge[3] * 1e5);
      if (keyA === keyB) continue;
      const key = keyA < keyB ? keyA + ":" + keyB : keyB + ":" + keyA;
      if (!open.delete(key)) open.set(key, edge);
    }
  }
  return [...open.values()];
}

const SMOOTH_RADIUS = 1.5;
const BAND = 4.5;
const HALO = BAND + SMOOTH_RADIUS * 2 + 1;
const edgeBounds = ([a, b, c, d]: Edge): TerrainBounds => ({
  minX: Math.min(a, c),
  maxX: Math.max(a, c),
  minZ: Math.min(b, d),
  maxZ: Math.max(b, d),
});

// Expand the high side, then convolve with the same compact kernel. This rounds the
// slope towards the water: the dry crest stays anchored and the water still meets land.
function filterRows(src: Float64Array, count: number, width: number, axis: number, r: number, blur: boolean) {
  const out = src.slice(),
    stride = axis === 0 ? 1 : width,
    length = axis === 0 ? width : count / width;
  const weights = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-0.5 * ((i - r) / (r * 0.56)) ** 2));
  const weight = weights.reduce((sum, n) => sum + n, 0);
  for (let i = 0; i < count; i++) {
    const at = axis === 0 ? i % width : Math.floor(i / width);
    if (at < r || at + r >= length) continue;
    let next = blur ? 0 : -Infinity;
    for (let j = -r; j <= r; j++)
      next = blur ? next + src[i + j * stride]! * weights[j + r]! : Math.max(next, src[i + j * stride]!);
    out[i] = blur ? next / weight : next;
  }
  return out;
}

function shoreSurface(t: Tile, neighbors: Tile[], edges: Edge[]): StageMeshData {
  const g = grid(t);
  if (!g) return t.mesh;
  const rx = Math.max(1, Math.min(6, Math.round(SMOOTH_RADIUS / g.dx))),
    rz = Math.max(1, Math.min(6, Math.round(SMOOTH_RADIUS / g.dz)));
  const padX = 2 * rx + 1,
    padZ = 2 * rz + 1,
    w = g.nx + 1 + 2 * padX,
    h = g.nz + 1 + 2 * padZ;
  const minX = g.minX - padX * g.dx,
    minZ = g.minZ - padZ * g.dz,
    src = new Float64Array(w * h);
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) {
      const xx = minX + x * g.dx,
        zz = minZ + z * g.dz;
      if (x >= padX && x <= padX + g.nx && z >= padZ && z <= padZ + g.nz)
        src[z * w + x] = g.heights[(z - padZ) * (g.nx + 1) + x - padX]!;
      else {
        const other = neighbors.find((n) => inTerrainBounds(n.bounds, xx, zz));
        src[z * w + x] = sampleTerrainGrid((other && grid(other)) ?? g, xx, zz);
      }
    }
  const mask = new Float32Array(w * h);
  for (const [x0, z0, x1, z1] of edges) {
    const dx = x1 - x0,
      dz = z1 - z0,
      len = dx * dx + dz * dz;
    const left = Math.max(0, Math.ceil((Math.min(x0, x1) - BAND - minX) / g.dx)),
      right = Math.min(w - 1, Math.floor((Math.max(x0, x1) + BAND - minX) / g.dx));
    const top = Math.max(0, Math.ceil((Math.min(z0, z1) - BAND - minZ) / g.dz)),
      bottom = Math.min(h - 1, Math.floor((Math.max(z0, z1) + BAND - minZ) / g.dz));
    for (let z = top; z <= bottom; z++)
      for (let x = left; x <= right; x++) {
        const xx = minX + x * g.dx - x0,
          zz = minZ + z * g.dz - z0,
          along = len ? Math.max(0, Math.min(1, (xx * dx + zz * dz) / len)) : 0;
        const dist = Math.hypot(xx - along * dx, zz - along * dz);
        const v = Math.min(1, Math.max(0, (BAND - dist) / 1.5));
        const i = z * w + x;
        mask[i] = Math.max(mask[i]!, v * v * (3 - 2 * v));
      }
  }
  let smooth = filterRows(src, src.length, w, 0, rx, false);
  smooth = filterRows(smooth, src.length, w, 1, rz, false);
  smooth = filterRows(smooth, src.length, w, 0, rx, true);
  smooth = filterRows(smooth, src.length, w, 1, rz, true);
  for (let i = 0; i < src.length; i++) smooth[i] = src[i]! + Math.max(0, smooth[i]! - src[i]!) * mask[i]!;

  // Original biome IDs are discrete on the capture grid. Sample cell-centred albedo, then
  // interpolate a narrow band across each material boundary at the shore. Hard boundaries
  // inland and user-painted texture layers retain their existing rendering.
  const weights = [1, 5, 10, 10, 5, 1];
  const base = new Float32Array(w * h * 3),
    blended = new Float32Array(w * h * 4);
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) {
      const xx = minX + (x + 0.5) * g.dx,
        zz = minZ + (z + 0.5) * g.dz;
      const sampleTile = inTerrainBounds(t.bounds, xx, zz)
        ? t
        : (neighbors.find((n) => inTerrainBounds(n.bounds, xx, zz)) ?? t);
      const field = (sampleTile === t ? g : grid(sampleTile)) ?? g;
      const ix = Math.max(0, Math.min(field.nx - 1, Math.floor((xx - field.minX) / field.dx)));
      const iz = Math.max(0, Math.min(field.nz - 1, Math.floor((zz - field.minZ) / field.dz)));
      const cell = (iz * field.nx + ix) * 2;
      const a = field.source.materials[field.materials[cell]!]!.color;
      const b = field.source.materials[field.materials[cell + 1]!]!.color;
      for (let c = 0; c < 3; c++) base[(z * w + x) * 3 + c] = (a[c]! + b[c]!) * 0.5;
    }
  for (let z = padZ; z <= h - padZ - 1; z++)
    for (let x = padX; x <= w - padX - 1; x++) {
      const i = z * w + x,
        alpha = mask[i]!;
      if (!alpha) continue;
      const color: Vec3 = [0, 0, 0];
      let varies = false;
      for (let row = 0; row < weights.length; row++)
        for (let col = 0; col < weights.length; col++) {
          const index = ((z + row - 3) * w + x + col - 3) * 3,
            weight = (weights[row]! * weights[col]!) / 1024;
          for (let c = 0; c < 3; c++) {
            color[c]! += base[index + c]! * weight;
            varies ||= Math.abs(base[index + c]! - base[i * 3 + c]!) > 1e-6;
          }
        }
      if (varies) {
        blended.set([color[0] * alpha, color[1] * alpha, color[2] * alpha, alpha], i * 4);
      }
    }
  const vertexColors: number[] = [];
  const source = t.mesh,
    positions: number[] = [],
    normals: number[] = [],
    groups: number[][] = source.materials.map(() => []),
    ids = new Int32Array((g.nx + 1) * (g.nz + 1)).fill(-1);
  const scale = t.object.size.map((v, i) => v * t.object.transform.scale[i]!) as Vec3;
  const matAt = (x: number, z: number) => g.materials[(z * g.nx + x) * 2]!;
  const vertex = (x: number, z: number) => {
    const index = z * (g.nx + 1) + x;
    if (ids[index]! >= 0) return ids[index]!;
    const i = (z + padZ) * w + x + padX,
      y = smooth[i]!,
      id = positions.length / 3;
    vertexColors.push(blended[i * 4]!, blended[i * 4 + 1]!, blended[i * 4 + 2]!, blended[i * 4 + 3]!);
    positions.push(x / g.nx - 0.5, (y - t.object.transform.position[1]) / scale[1], z / g.nz - 0.5);
    normals.push(
      ...normalized(
        (-(smooth[i + 1]! - smooth[i - 1]!) / (2 * g.dx)) * scale[0],
        scale[1],
        (-(smooth[i + w]! - smooth[i - w]!) / (2 * g.dz)) * scale[2],
      ),
    );
    ids[index] = id;
    return id;
  };
  // Flat biomes may cover a whole tile. Merge only horizontal cells with vertical
  // normals at every corner; interpolating a bank normal across such a quad caused the stripes.
  const flat = new Uint8Array(g.nx * g.nz);
  const horizontal = (i: number) =>
    Math.abs(smooth[i + 1]! - smooth[i - 1]!) < 1e-8 && Math.abs(smooth[i + w]! - smooth[i - w]!) < 1e-8;
  for (let z = 0; z < g.nz; z++)
    for (let x = 0; x < g.nx; x++) {
      const c = z * g.nx + x,
        i = (z + padZ) * w + x + padX;
      if (
        g.materials[2 * c] === g.materials[2 * c + 1] &&
        [i, i + 1, i + w, i + w + 1].every(
          (j) => Math.abs(smooth[j]! - smooth[i]!) < 1e-8 && horizontal(j) && !blended[j * 4 + 3],
        )
      )
        flat[c] = 1;
    }
  for (let z = 0; z < g.nz; z++)
    for (let x = 0; x < g.nx; x++) {
      const c = z * g.nx + x,
        mat = matAt(x, z);
      if (flat[c] === 2) continue;
      let right = x + 1,
        bottom = z + 1;
      if (flat[c]) {
        const base = smooth[(z + padZ) * w + x + padX]!;
        const same = (a: number, b: number) =>
          flat[b * g.nx + a] === 1 && matAt(a, b) === mat && Math.abs(smooth[(b + padZ) * w + a + padX]! - base) < 1e-8;
        while (right < g.nx && same(right, z)) right++;
        rows: while (bottom < g.nz) {
          for (let j = x; j < right; j++) if (!same(j, bottom)) break rows;
          bottom++;
        }
        for (let j = z; j < bottom; j++) flat.fill(2, j * g.nx + x, j * g.nx + right);
      }
      const a = vertex(x, z),
        b = vertex(right, z),
        cc = vertex(x, bottom),
        d = vertex(right, bottom);
      groups[mat]!.push(a, cc, b);
      groups[g.materials[2 * c + 1]!]!.push(b, cc, d);
    }
  const output: StageMeshData = { ...source, positions, normals, indices: [], groups: [] };
  groups.forEach((faces, materialIndex) => {
    if (faces.length) output.groups.push({ start: output.indices.length, count: faces.length, materialIndex });
    for (const i of faces) output.indices.push(i);
  });
  if (vertexColors.some((v) => v > 0)) colorsByMesh.set(output, new Float32Array(vertexColors));
  return output;
}

/** Derive a display surface from imported heightfield banks and their actual tiled water outlines.
 * The saved authoring mesh, undo history and hand-drawn water footprints stay intact. */
export function shorelineMeshes(
  scene: SceneDocument,
  meshes: ReadonlyMap<string, StageMeshData>,
  only?: ReadonlySet<string>,
): ReadonlyMap<string, StageMeshData> {
  const land: Tile[] = [],
    water: Tile[] = [];
  const imported = new Set(
    scene.meshAssets?.filter((a) => a.source?.startsWith("Cinemap archive / ")).map((a) => a.id),
  );
  for (const o of scene.objects) {
    if (!o.assetId || !imported.has(o.assetId) || !o.visible || !terrainEditableObject(o)) continue;
    const mesh = meshes.get(o.assetId),
      kind = terrainObjectKind(scene, o);
    if (mesh && kind) (kind === "water" ? water : land).push(tile(o, mesh));
  }
  if (!water.length || !land.length) return meshes;
  const result = new Map(meshes);
  let edges: Edge[] | undefined;
  for (const t of land) {
    const id = t.object.assetId!;
    if (only && !only.has(id)) continue;
    const waters = water.filter((v) => near(t.bounds, v.bounds, HALO));
    if (!waters.length) continue;
    const neighbors = land.filter((v) => v !== t && near(t.bounds, v.bounds, HALO));
    const key = [t.key, ...neighbors.map((v) => v.key), ...waters.map((v) => v.key)].join("|");
    const cached = surfaceCache.get(t.mesh);
    if (cached?.key === key) {
      result.set(id, cached.mesh);
      continue;
    }
    edges ??= worldEdges(water);
    const nearby = edges.filter((e) => near(t.bounds, edgeBounds(e), BAND + 1));
    const mesh = nearby.length ? shoreSurface(t, neighbors, nearby) : t.mesh;
    surfaceCache.set(t.mesh, { key, mesh });
    result.set(id, mesh);
  }
  return result;
}

/** Brush stamps and scattered assets touch the displayed bank. Resolve only the tiles
 * sampled by this stroke, so an inland placement does not rebuild the entire shore. */
export function createGroundContactSampler(scene: SceneDocument, meshes: ReadonlyMap<string, StageMeshData>) {
  const land = scene.objects
    .filter(o => o.visible && terrainEditableObject(o) && terrainObjectKind(scene, o) === "terrain")
    .map(o => ({ object: o, bounds: objectTerrainBounds(o) }));
  const fields = new Map<string, TerrainGrid | undefined>();
  return (x: number, z: number): number | null => {
    const ground = land.find(t => inTerrainBounds(t.bounds, x, z));
    if (!ground) return null;
    const id = ground.object.assetId!;
    if (!fields.has(id)) {
      const displayed = shorelineMeshes(scene, meshes, new Set([id])).get(id);
      if (!displayed) throw new Error("terrain-edit:mesh-not-loaded");
      fields.set(id, grid(tile(ground.object, displayed)));
    }
    const field = fields.get(id);
    return field ? sampleTerrainGrid(field, x, z) : null;
  };
}
