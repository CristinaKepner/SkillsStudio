import { createGroundContactSampler } from "./terrain-shoreline";
import { terrainObjectKind, type TerrainEditResult, type TerrainStroke } from "./terrain-edit";
import { createLandformBrush } from "./terrain-landforms";
import { terrainScatterSource, waterSampler } from "./terrain-scatter";
import { createWaterFootprint } from "./terrain-water-profile";
import { getTerrainPrefab, terrainPrefabObject, TERRAIN_PREFAB_BUILD } from "./terrain-prefabs";
import { pickPlantMixPrefab, plantMixPrefabIds } from "./terrain-plant-mixes";
import type { StageMeshData } from "./mesh-assets";
import type { SceneDocument, StageObject, TerrainReplaceOperation, Vec3 } from "./types";

import captured from "./terrain-companion-recipes.json";

const shoreRocks = "plant-kit-shore_rock_segment", reeds = "plant-kit-reeds";
const spruce = "terrain-kit-spruce_tree", lavaFlow = "terrain-kit-lava_flow_block", bomb = "terrain-kit-proc-vt_bomb";

type Recipe = { density: number; variation: number; _kits: string[]; scatter: { kit: string; layer: string }[] };
interface Group { ids: readonly string[]; gap: number; width: number; bank?: boolean; density: number; variation: number; layers?: Map<string,string> }
type Layout = { gap: number; width: number; bank?: boolean; shoreModels?: string[] };
// Width/spacing in metres are DirectorX tuning. The source recipe supplies kit IDs, layers,
// density and variation. Water recipes with an empty _kits list describe their custom shoreline.
const layout: Record<string, Layout> = {
  drumlins: { gap: 10, width: 3 }, esker: { gap: 7, width: 3 }, cuesta: { gap: 6, width: 2.3 },
  graben: { gap: 8, width: 2 }, caldera: { gap: 5, width: 1.8 }, cinder_cones: { gap: 5, width: 1.9 },
  shield_volcano: { gap: 8, width: 2.4 }, buttes: { gap: 6, width: 2.5 },
  snow: { gap: 6, width: 1.7 }, gobi: { gap: 4, width: 1.1 }, tundra: { gap: 4, width: .9 },
  black_sand: { gap: 4, width: 1.6, bank: true }, beach: { gap: 5, width: .9, bank: true }, salt_crust: { gap: 3, width: .9 },
  river: { gap: 5, width: 2.8, bank: true }, stream: { gap: 1.8, width: .8, bank: true }, oasis: { gap: 3, width: 2.5, bank: true },
  lake: { gap: 7, width: 3, bank: true, shoreModels: [reeds, shoreRocks, "tree-bf2b2624418b"] },
  pond: { gap: 2.5, width: 1.3, bank: true, shoreModels: [reeds, shoreRocks] },
  spring: { gap: 1, width: .8, bank: true, shoreModels: ["plant-kit-mossy_spring_rocks", "plant-kit-grass_tuft"] },
};
function modelForKit(kit: string): string {
  const plant = "plant-kit-" + kit;
  return getTerrainPrefab(plant) ? plant : "terrain-kit-" + kit.replace(":", "-");
}
const groups = new Map<string, Group>(Object.entries(captured.recipes).flatMap(([key, raw]) => {
  const entry = layout[key], recipe: Recipe = raw;
  if (!entry) return [];
  const ids = recipe._kits.length ? recipe._kits.map(modelForKit) : entry.shoreModels;
  if (!ids?.length) return [];
  const layers = new Map(recipe.scatter.map(s => [modelForKit(s.kit), s.layer]));
  return [[key, { ...entry, ids, density: recipe.density, variation: recipe.variation, layers }]];
}));

type Brush = Pick<TerrainStroke, "mode" | "landform" | "material" | "waterProfile" | "plantMix">;
function brushGroup(stroke: Brush): Group | undefined {
  if (stroke.mode === "plant-mix") {
    const ids = plantMixPrefabIds(stroke.plantMix!);
    return ids.length ? { ids, gap: 4, width: 6, density: 1, variation: .35 } : undefined;
  }
  const key = stroke.mode === "landform" ? stroke.landform : stroke.mode === "water" ? stroke.waterProfile :
    stroke.mode === "paint" && stroke.material?.name.startsWith("directorx-brush-") ? stroke.material.name.slice("directorx-brush-".length) : undefined;
  return key ? groups.get(key) : undefined;
}
export function hasTerrainCompanions(stroke: Brush) { return !!brushGroup(stroke); }

function random(seed: number) {
  let n = seed >>> 0;
  return () => { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 0x1_0000_0000; };
}

function centers(stroke: TerrainStroke, step: number): Vec3[] {
  const pts = stroke.waterArea ? [...stroke.points, stroke.points[0]!] : stroke.points;
  const result = [pts[0]!];
  let remaining = step;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!, length = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (!length) continue;
    while (remaining <= length && result.length < 256) {
      const t = remaining / length;
      result.push([a[0] + t * (b[0] - a[0]), 0, a[2] + t * (b[2] - a[2])]);
      remaining += step;
    }
    if (result.length === 256) break;
    remaining -= length;
  }
  return result;
}

// Card descriptions place conifers on esker ridges, erratics between drumlins,
// volcanic rubble on caldera rims, and talus at the foot of escarpments.
function contourPosition(stroke: TerrainStroke, relief: (x: number, z: number) => number, id: string,
  center: Vec3, radius: number, dx: number, dz: number): [number, number] {
  const crest = (stroke.landform === "esker" && id === spruce) ||
    (stroke.landform === "caldera" && (id === lavaFlow || id === bomb));
  const toe = stroke.landform === "cuesta" || stroke.landform === "buttes";
  const low = stroke.landform === "drumlins" || stroke.landform === "caldera";
  let x = center[0] + dx, z = center[2] + dz;
  if (!crest && !toe && !low) return [x, z];
  const suitability = (px: number, pz: number) => {
    const height = relief(px, pz) / radius;
    if (crest) return height;
    if (!toe) return -Math.abs(height);
    const d = radius * .08;
    const slope = Math.hypot(relief(px+d, pz) - relief(px-d, pz), relief(px, pz+d) - relief(px, pz-d)) / (2*d);
    return Math.min(1, slope) - 8 * Math.abs(height - .055);
  };
  let best = suitability(x, z);
  for (const fraction of [.75, .5, .25, 0]) {
    const cx = center[0] + dx * fraction, cz = center[2] + dz * fraction;
    const next = suitability(cx, cz);
    if (next > best) { best = next; x = cx; z = cz; }
  }
  return [x, z];
}

type Companions = NonNullable<TerrainReplaceOperation["companions"]>;
const footprint = (o: StageObject) => Math.max(o.size[0] * Math.abs(o.transform.scale[0]), o.size[2] * Math.abs(o.transform.scale[2])) / 2;

/** Calculate against the final retained triangles, including the shoreline made by this stroke. */
export function terrainCompanions(scene: SceneDocument, meshes: ReadonlyMap<string, StageMeshData>, stroke: TerrainStroke, edit: TerrainEditResult): Companions {
  const result: Companions = { additions: [], heights: [] };
  const group = (stroke.companions || stroke.mode === "plant-mix") && brushGroup(stroke);
  const isDryEdit = stroke.mode !== "paint" && stroke.mode !== "plant-mix";
  const hasOld = isDryEdit && edit.replacements.length && scene.objects.some(o => o.terrainCompanion);
  if ((!group && !hasOld) || !stroke.strength) return result;

  const changed = new Map(edit.replacements.map(c => [c.objectId, c])), removed = new Set(edit.removals);
  const updated: SceneDocument = {
    ...scene,
    objects: scene.objects.filter(o => !removed.has(o.id)).map(o => {
      const c = changed.get(o.id); return c ? { ...o, size: c.size, transform: c.transform } : o;
    }).concat(edit.additions.map(a => a.object)),
    meshAssets: [...scene.meshAssets ?? [], ...edit.additions.map(a => ({ id: a.assetId, name: a.object.name,
      hash: "", terrain: a.terrain }))],
  };
  const afterMeshes = new Map(meshes);
  for (const c of [...edit.replacements, ...edit.additions]) afterMeshes.set(c.assetId, c.mesh);
  const heightAt = createGroundContactSampler(updated, afterMeshes);
  const radius = stroke.diameter / 2;
  const boundary = createWaterFootprint(stroke);
  if (hasOld) {
    const previousHeight = createGroundContactSampler(scene, meshes);
    for (const o of scene.objects) {
      if (!o.terrainCompanion || !terrainScatterSource(scene, o)) continue;
      const [x, y, z] = o.transform.position;
      if (boundary(x, z).signedDistance > .01) continue;
      const prev = previousHeight(x, z), next = heightAt(x, z);
      // A user who lifts an object off the ground owns its elevation.
      if (prev === null || next === null || Math.abs(prev - next) < .0001 || Math.abs(y - o.size[1]*o.transform.scale[1]/2 - prev) > .025) continue;
      result.heights.push({ objectId: o.id, y: y + next - prev });
    }
  }
  if (!group) return result;
  const capacity = Math.min(128, 4096 - updated.objects.length);
  if (capacity <= 0) return result;
  const wetAt = waterSampler(updated, afterMeshes);
  const wet = (x: number, z: number, groundHeight?: number) => {
    const w = wetAt(x, z);
    return w !== null && w > (groundHeight ?? heightAt(x, z) ?? -Infinity) + .001;
  };
  const occupied = updated.objects.filter(o => o.visible && !o.parentId && o.kind !== "ground" && o.kind !== "group" && !terrainObjectKind(updated, o))
    .map(o => {
      const sx = o.size[0] * Math.abs(o.transform.scale[0]) / 2, sz = o.size[2] * Math.abs(o.transform.scale[2]) / 2;
      const cos = Math.abs(Math.cos(o.transform.rotation[1])), sin = Math.abs(Math.sin(o.transform.rotation[1]));
      return { x: o.transform.position[0], z: o.transform.position[2], hx: sx*cos + sz*sin, hz: sx*sin + sz*cos };
    });
  const seed = stroke.seed ?? 1, rand = random(seed);
  const mix = stroke.mode === "plant-mix", gap = mix ? stroke.spacing ?? 3 : Math.min(group.gap, radius * .9);
  const step = Math.max(.75, radius * .9);
  const density = mix ? stroke.strength : group.density;
  const count = Math.max(1, Math.min(32, Math.round(radius * radius * 1.6 * density / (gap * gap))));
  const assetByHash = new Map(scene.meshAssets?.filter(a => !a.terrain).map(a => [a.hash, a]));
  const objectIds = new Set(updated.objects.map(o => o.id)), assetIds = new Set(updated.meshAssets?.map(a => a.id));
  const relief = stroke.landform ? createLandformBrush(stroke.landform, stroke.points, radius) : undefined;
  const shoreAxis = random(seed)() * Math.PI * 2;
  const waterCenter = stroke.waterProfile === "pond" ? stroke.points.reduce<[number, number]>((p, next) =>
    [p[0] + next[0] / stroke.points.length, p[1] + next[2] / stroke.points.length], [0, 0]) : null;
  let candidate = 0;
  for (const center of centers(stroke, step)) {
    for (let i = 0; i < count; i++) {
      const sample = rand();
      let id = mix ? pickPlantMixPrefab(stroke.plantMix!, sample)! : group.ids[Math.floor(sample * group.ids.length)]!;
      const angle = 2*Math.PI*rand();
      const offset = (group.bank && !stroke.waterArea ? .72 + .46*rand() : .92*Math.sqrt(rand()))*radius;
      const dx = offset * Math.cos(angle), dz = offset * Math.sin(angle);
      let x = center[0] + dx, z = center[2] + dz;
      if (relief) [x, z] = contourPosition(stroke, relief, id, center, radius, dx, dz);
      if (waterCenter) {
        // The pond card puts reeds on one bank and rocks on the opposite bank.
        const side = (x-waterCenter[0]) * Math.cos(shoreAxis) + (z-waterCenter[1]) * Math.sin(shoreAxis);
        id = side > 0 ? reeds : shoreRocks;
      }
      const variation = mix ? stroke.variation ?? group.variation : group.variation;
      const scaleNoise = 1 - .33 * variation * rand(), yaw = 2 * Math.PI * rand() * variation;
      const objectId = ["terrain-brush", seed, Math.round(center[0] * 100), Math.round(center[2] * 100), candidate++].join("-");
      if (objectIds.has(objectId)) continue;
      if (group.bank && stroke.waterArea && Math.abs(boundary(x, z).signedDistance) > Math.max(1,gap*.7)) continue;
      const height = heightAt(x, z);
      if (height === null || wet(x, z, height)) continue;
      // Beach assets belong near a captured shore. Sand further inland stays clear.
      if (group.bank && stroke.mode === "paint" && ![[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dz]) => wet(x + dx!*gap, z + dz!*gap))) continue;
      const prefab = getTerrainPrefab(id);
      if (!prefab) throw new Error("terrain-companion-prefab-missing:" + id);
      const width = Math.max(prefab.size[0], prefab.size[2]);
      const layer = group.layers?.get(id);
      const widthLimit = group.width * (layer === "landmark" ? 1.5 : layer === "debris" ? .8 : 1);
      const scale = Math.min(1, Math.min(widthLimit, radius * .45) / width) * scaleNoise;
      const r = Math.max(.12, width * scale / 2);
      if (occupied.some(o => (Math.abs(x-o.x) < o.hx+r && Math.abs(z-o.z) < o.hz+r) ||
        (mix && Math.hypot(x-o.x, z-o.z) < gap))) continue;
      let asset = assetByHash.get(prefab.hash);
      if (!asset) {
        if (assetIds.size >= 2048) continue;
        let assetId = "terrain-prefab-" + prefab.id;
        while (assetIds.has(assetId)) assetId += "-1";
        asset = { id: assetId, hash: prefab.hash, name: prefab.name, source: prefab.source ?? `Cinemap ${TERRAIN_PREFAB_BUILD} / ${prefab.kind} / ${prefab.id}` };
        assetByHash.set(prefab.hash, asset); assetIds.add(assetId);
      }
      const o = terrainPrefabObject(prefab, [x, height, z], objectId, asset.id);
      o.transform.scale = [scale, scale, scale]; o.transform.rotation[1] = yaw;
      o.transform.position[1] = height + o.size[1] * scale / 2;
      o.terrainCompanion = prefab.id;
      result.additions.push({ object: o, asset }); objectIds.add(objectId);
      occupied.push({ x, z, hx: Math.max(footprint(o),gap*.32), hz: Math.max(footprint(o),gap*.32) });
      if (result.additions.length >= capacity) return result;
    }
  }
  return result;
}
