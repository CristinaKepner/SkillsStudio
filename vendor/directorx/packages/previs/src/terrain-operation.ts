import type { SceneDocument, TerrainReplaceOperation } from "./types";
import { terrainEditableObject, terrainObjectKind } from "./terrain-edit";
import { terrainScatterSource } from "./terrain-scatter";
import { getTerrainPrefab } from "./terrain-prefabs";
import { ensure } from "./validate";
import { dropIKTargetReferences } from "./persistent-ik";

/** Validates all source references before replacing immutable mesh descriptors. */
export function replaceTerrain(scene: SceneDocument, operation: TerrainReplaceOperation): void {
  const { changes, additions = [], removals = [], scatter = { additions: [], removals: [] } } = operation;
  ensure(Array.isArray(changes) && Array.isArray(additions) && Array.isArray(removals), "invalid-terrain-replacements");
  const count = changes.length + additions.length + removals.length;
  ensure(Array.isArray(scatter.additions) && Array.isArray(scatter.removals) && scatter.additions.length + scatter.removals.length <= 512, "terrain-scatter-budget");
  const companions = operation.companions ?? { additions: [], heights: [] };
  ensure(Array.isArray(companions.additions) && companions.additions.length <= 128 && Array.isArray(companions.heights) &&
    companions.heights.length <= 4096, "terrain-companion-budget");
  ensure(count + scatter.additions.length + scatter.removals.length + companions.additions.length + companions.heights.length > 0 &&
    count <= 128, "terrain-tile-budget");
  const objectIds = new Set<string>(), assetIds = new Set<string>();
  const reserve = (objectId: string, assetId: string) => {
    ensure(!objectIds.has(objectId) && !assetIds.has(assetId), "duplicate-terrain-replacement");
    objectIds.add(objectId); assetIds.add(assetId);
  };
  const source = (entry: { objectId: string; assetId: string; expectedHash: string }) => {
    const object = scene.objects.find(o => o.id === entry.objectId), asset = scene.meshAssets?.find(a => a.id === entry.assetId);
    ensure(object && asset && object.assetId === asset.id, "unknown-terrain-tile");
    ensure(asset.hash === entry.expectedHash, "terrain-source-changed");
    ensure(terrainObjectKind(scene, object) && terrainEditableObject(object), "terrain-not-editable");
    // Renormalizing a mesh changes its base transform; dependent objects must not move with it.
    ensure(!scene.objects.some(o => o.parentId === object.id || o.binding?.characterId === object.id), "terrain-object-in-use");
    ensure(scene.objects.filter(o => o.assetId === asset.id).length === 1, "terrain-mesh-shared");
    reserve(object.id, asset.id);
    return { object, asset };
  };
  for (const change of changes) {
    const { object, asset } = source(change);
    ensure(change.asset && change.asset.id === asset.id && change.asset.name === asset.name && change.asset.source === asset.source &&
      JSON.stringify(change.asset.terrain) === JSON.stringify(asset.terrain), "terrain-descriptor-scope");
    const candidate = { ...object, size: change.size, transform: change.transform };
    ensure(terrainEditableObject(candidate), "terrain-transform-not-editable");
  }
  for (const removal of removals) {
    const { object } = source(removal);
    ensure(terrainObjectKind(scene, object) === "water", "terrain-removal-needs-water");
    ensure(!scene.objects.some(o => o.parentId === object.id || o.binding?.characterId === object.id) &&
      !scene.dialogue?.some(c => c.objectId === object.id) && !scene.tasks.some(t => t.objectIds.includes(object.id)), "terrain-object-in-use");
  }
  for (const addition of additions) {
    ensure(addition.object && addition.asset && addition.object.assetId === addition.asset.id && addition.asset.terrain &&
      terrainEditableObject(addition.object), "invalid-terrain-addition");
    reserve(addition.object.id, addition.asset.id);
    ensure(!scene.objects.some(o => o.id === addition.object.id) && !scene.meshAssets?.some(a => a.id === addition.asset.id), "duplicate-terrain-addition");
    ensure(addition.object.collision === (addition.asset.terrain.kind === "ground"), "terrain-collision-role");
  }
  for (const object of scatter.additions) {
    const source = scene.objects.find(o => o.id === object.terrainScatter?.sourceObjectId);
    ensure(source && terrainScatterSource(scene, source), "invalid-terrain-scatter-source");
    ensure(object.kind === "box" && object.assetId === source.assetId && terrainScatterSource(scene, object) &&
      object.terrainScatter && !scene.objects.some(o => o.id === object.id) && !objectIds.has(object.id), "invalid-terrain-scatter-addition");
    objectIds.add(object.id);
  }
  for (const id of scatter.removals) {
    const object = scene.objects.find(o => o.id === id);
    ensure(object && (object.terrainScatter || object.terrainCompanion) && !objectIds.has(id) && !terrainObjectKind(scene, object), "invalid-terrain-scatter-removal");
    ensure(!scene.objects.some(o => o.parentId === id || o.binding?.characterId === id) && !scene.dialogue?.some(c => c.objectId === id) &&
      !scene.tasks.some(t => t.objectIds.includes(id)), "terrain-object-in-use");
    objectIds.add(id);
  }
  const descriptors = new Map(scene.meshAssets?.map(a => [a.id, a]));
  const newAssets = [];
  for (const { object, asset } of companions.additions) {
    const prefab = object?.terrainCompanion && getTerrainPrefab(object.terrainCompanion);
    ensure(prefab && asset && prefab.hash === asset.hash && !asset.terrain && !assetIds.has(asset.id) &&
      object.kind === "box" && object.assetId === asset.id && !objectIds.has(object.id) && !scene.objects.some(o => o.id === object.id),
      "invalid-terrain-companion-addition");
    const found = descriptors.get(asset.id);
    ensure(!found || (found.hash === asset.hash && !found.terrain), "invalid-terrain-companion-asset");
    if (!found) { descriptors.set(asset.id, asset); newAssets.push(asset); }
    objectIds.add(object.id);
  }
  for (const { objectId, y } of companions.heights) {
    const existing = scene.objects.find(o => o.id === objectId);
    ensure(existing?.terrainCompanion && !objectIds.has(objectId) && Number.isFinite(y), "invalid-terrain-companion-height");
    objectIds.add(objectId);
  }
  for (const { objectId, y } of companions.heights) scene.objects.find(o => o.id === objectId)!.transform.position[1] = y;
  if (companions.additions.length) {
    scene.meshAssets = [...scene.meshAssets ?? [], ...structuredClone(newAssets)];
    scene.objects.push(...structuredClone(companions.additions.map(a => a.object)));
  }
  for (const change of changes) {
    const object = scene.objects.find(o => o.id === change.objectId)!;
    object.size = structuredClone(change.size); object.transform = structuredClone(change.transform);
    scene.meshAssets![scene.meshAssets!.findIndex(a => a.id === change.assetId)] = structuredClone(change.asset);
  }
  if (removals.length) {
    const objects = new Set(removals.map(r => r.objectId)), assets = new Set(removals.map(r => r.assetId));
    scene.objects = scene.objects.filter(o => !objects.has(o.id));
    dropIKTargetReferences(scene.objects, objects);
    scene.meshAssets = scene.meshAssets!.filter(a => !assets.has(a.id));
  }
  if (additions.length) {
    scene.objects.push(...structuredClone(additions.map(a => a.object)));
    scene.meshAssets = [...(scene.meshAssets ?? []), ...structuredClone(additions.map(a => a.asset))];
    if (additions.some(a => a.asset.terrain?.kind === "ground")) scene.environment.groundVisible = false;
  }
  if (scatter.removals.length) {
    const ids = new Set(scatter.removals);
    scene.objects = scene.objects.filter(o => !ids.has(o.id));
    dropIKTargetReferences(scene.objects, ids);
  }
  scene.objects.push(...structuredClone(scatter.additions));
}
