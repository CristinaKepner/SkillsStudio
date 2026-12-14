import { createGroundContactSampler } from "./terrain-shoreline";
import { getPropAsset, getPropMesh } from "./prop-library";
import type { StageMeshData } from "./mesh-assets";
import { objectTerrainBounds } from "./terrain-grid";
import { terrainEditableObject, terrainObjectKind, validateTerrainStroke, type TerrainStroke } from "./terrain-edit";
import type { SceneDocument, StageObject, Vec3 } from "./types";

export interface TerrainScatterResult { objects: StageObject[]; removals: string[]; warnings: string[] }
/** Only real static assets are eligible; camera, character, ground and animated objects are excluded. */
export function terrainScatterSource(scene: SceneDocument, object: StageObject): boolean {
  return !!object.assetId && object.kind !== "character" && object.kind !== "group" && object.kind !== "ground" &&
    !terrainObjectKind(scene, object) && !object.parentId && !object.binding && !object.action && !object.actionEvents?.length &&
    !object.keyframes.length && !object.poseKeyframes?.length && !object.motionTransitions?.length && object.visible &&
    Math.abs(object.transform.rotation[0]) < 1e-8 && Math.abs(object.transform.rotation[2]) < 1e-8 &&
    (!object.transform.shear || object.transform.shear.every(v => Math.abs(v) < 1e-8)) && object.transform.scale.every(v => v > 0) &&
    (!!getPropAsset(object.assetId) || !!scene.meshAssets?.some(asset => asset.id === object.assetId));
}
const MAX_PER_STROKE = 256;
function distanceToStroke(x: number, z: number, points: Vec3[]): number {
  let distance = Math.hypot(x - points[0]![0], z - points[0]![2]);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!, dx = b[0] - a[0], dz = b[2] - a[2], length = dx * dx + dz * dz;
    const t = length ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / length)) : 0;
    distance = Math.min(distance, Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t));
  }
  return distance;
}
function randomGenerator(seed: number) {
  let value = seed >>> 0;
  return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 0x1_0000_0000; };
}
/** Water meshes have clipped outlines; sample their retained triangles rather than treating a tile as all wet. */
export function waterSampler(scene: SceneDocument, meshes: ReadonlyMap<string, StageMeshData>) {
  const tiles = scene.objects.filter(o => o.visible && terrainObjectKind(scene, o) === "water" && terrainEditableObject(o))
    .flatMap(object => { const mesh = meshes.get(object.assetId!); return mesh ? [{ object, mesh, bounds: objectTerrainBounds(object) }] : []; });
  return (x: number, z: number) => {
    let level: number | null = null;
    for (const { object: o, mesh, bounds } of tiles) {
      if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) continue;
      const sx = o.size[0] * o.transform.scale[0], sy = o.size[1] * o.transform.scale[1], sz = o.size[2] * o.transform.scale[2];
      const p = o.transform.position, localX = (x - p[0]) / sx, localZ = (z - p[2]) / sz;
      for (let i = 0; i < mesh.indices.length; i += 3) {
        const a = mesh.indices[i]! * 3, b = mesh.indices[i + 1]! * 3, c = mesh.indices[i + 2]! * 3, v = mesh.positions;
        const denominator = (v[b + 2]! - v[c + 2]!) * (v[a]! - v[c]!) + (v[c]! - v[b]!) * (v[a + 2]! - v[c + 2]!);
        if (Math.abs(denominator) < 1e-12) continue;
        const u = ((v[b + 2]! - v[c + 2]!) * (localX - v[c]!) + (v[c]! - v[b]!) * (localZ - v[c + 2]!)) / denominator;
        const w = ((v[c + 2]! - v[a + 2]!) * (localX - v[c]!) + (v[a]! - v[c]!) * (localZ - v[c + 2]!)) / denominator;
        if (u < -1e-8 || w < -1e-8 || u + w > 1 + 1e-8) continue;
        const y = (u * v[a + 1]! + w * v[b + 1]! + (1 - u - w) * v[c + 1]!) * sy + p[1];
        level = Math.max(level ?? -Infinity, y);
      }
    }
    return level;
  };
}

/** Independent deterministic placement on retained geometry. Assets are shared, never copied or replaced with proxies. */
export function computeTerrainScatter(scene: SceneDocument, meshes: ReadonlyMap<string, StageMeshData>, stroke: TerrainStroke): TerrainScatterResult {
  validateTerrainStroke(stroke);
  const result: TerrainScatterResult = { objects: [], removals: [], warnings: [] }, radius = stroke.diameter / 2;
  if (stroke.mode === "erase-scatter") {
    const eligible = scene.objects.filter(object => object.visible && (object.terrainScatter || object.terrainCompanion) &&
      (!stroke.sourceObjectId || object.terrainScatter?.sourceObjectId === stroke.sourceObjectId) &&
      distanceToStroke(object.transform.position[0], object.transform.position[2], stroke.points) <= radius);
    result.removals = eligible.slice(0, 512).map(object => object.id);
    if (eligible.length > 512) result.warnings.push("This stroke erased 512 scattered objects. Repeat to erase the remainder.");
    return result;
  }
  if (stroke.mode !== "scatter") throw new Error("terrain-scatter:invalid-mode");
  const source = scene.objects.find(object => object.id === stroke.sourceObjectId);
  if (!source || !terrainScatterSource(scene, source)) throw new Error("terrain-scatter:invalid-source");
  if (!getPropMesh(source.assetId) && !meshes.has(source.assetId!)) throw new Error("terrain-scatter:source-mesh-unavailable");
  const capacity = Math.min(MAX_PER_STROKE, Math.max(0, 4096 - scene.objects.length));
  if (!capacity) throw new Error("terrain-scatter:scene-object-limit");
  if (!stroke.strength) return result;
  const tiles = scene.objects.filter(o => o.visible && terrainObjectKind(scene, o) === "terrain" && terrainEditableObject(o))
    .flatMap(object => { const mesh = meshes.get(object.assetId!); return mesh ? [{ object, mesh, bounds: objectTerrainBounds(object) }] : []; });
  if (!tiles.length) throw new Error("terrain-scatter:no-editable-terrain");
  const heightAt = createGroundContactSampler(scene, meshes);
  const waterAt = waterSampler(scene, meshes), random = randomGenerator(stroke.seed ?? 1), spacing = stroke.spacing ?? 3, variation = stroke.variation ?? .35;
  const occupied = new Map<string, Vec3[]>(), cellKey = (x: number, z: number) => `${Math.floor(x / spacing)}:${Math.floor(z / spacing)}`;
  const occupy = (point: Vec3) => { const key = cellKey(point[0], point[2]), bucket = occupied.get(key) ?? []; bucket.push(point); occupied.set(key, bucket); };
  scene.objects.filter(o => o.visible && (o.terrainScatter || o.assetId === source.assetId)).forEach(o => occupy(o.transform.position));
  const crowded = (x: number, z: number) => {
    const col = Math.floor(x / spacing), row = Math.floor(z / spacing);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++)
      if (occupied.get(`${col + dx}:${row + dz}`)?.some(p => Math.hypot(p[0] - x, p[2] - z) < spacing - 1e-6)) return true;
    return false;
  };
  const minX = Math.max(Math.min(...stroke.points.map(p => p[0])) - radius, Math.min(...tiles.map(t => t.bounds.minX)));
  const maxX = Math.min(Math.max(...stroke.points.map(p => p[0])) + radius, Math.max(...tiles.map(t => t.bounds.maxX)));
  const minZ = Math.max(Math.min(...stroke.points.map(p => p[2])) - radius, Math.min(...tiles.map(t => t.bounds.minZ)));
  const maxZ = Math.min(Math.max(...stroke.points.map(p => p[2])) + radius, Math.max(...tiles.map(t => t.bounds.maxZ)));
  if (minX > maxX || minZ > maxZ) return result;
  const col0 = Math.floor(minX / spacing), col1 = Math.ceil(maxX / spacing), row0 = Math.floor(minZ / spacing), row1 = Math.ceil(maxZ / spacing);
  if ((col1 - col0 + 1) * (row1 - row0 + 1) > 100_000) throw new Error("terrain-scatter:area-too-dense");
  const ids = new Set(scene.objects.map(o => o.id)), prefix = `terrain-scatter-${(stroke.seed ?? 1).toString(16)}-`;
  let ordinal = 1;
  const place = (x: number, z: number) => {
    if (distanceToStroke(x, z, stroke.points) > radius || crowded(x, z)) return;
    const height = heightAt(x, z); if (height === null) return;
    const water = waterAt(x, z); if (water !== null && water > height + .02) return;
    const scale = 1 + (random() * 2 - 1) * variation * .25, yaw = source.transform.rotation[1] + (random() * 2 - 1) * Math.PI * variation;
    while (ids.has(prefix + ordinal)) ordinal++;
    const object = structuredClone(source); object.id = prefix + ordinal; ids.add(object.id); ordinal++;
    object.name = `${source.name.slice(0, 240)} ${ordinal - 1}`; object.size = source.size.map(v => v * scale) as Vec3;
    object.transform.rotation = [0, yaw, 0]; object.transform.position = [x, height + object.size[1] * object.transform.scale[1] / 2, z];
    delete object.terrainCompanion;
    object.terrainScatter = { sourceObjectId: source.id }; object.keyframes = [];
    result.objects.push(object); occupy(object.transform.position);
  };
  // A click can place one object even when its point falls between the spacing grid's cells.
  place(stroke.points[0]![0], stroke.points[0]![2]);
  outer: for (let row = row0; row <= row1; row++) for (let col = col0; col <= col1; col++) {
    if (result.objects.length >= capacity) { result.warnings.push(`This stroke added ${capacity} objects. Continue with another stroke to add more.`); break outer; }
    if (random() > stroke.strength) continue;
    place((col + .5 + (random() * 2 - 1) * variation * .35) * spacing, (row + .5 + (random() * 2 - 1) * variation * .35) * spacing);
  }
  return result;
}
