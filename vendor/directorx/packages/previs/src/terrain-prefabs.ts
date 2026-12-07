import catalog from "./terrain-prefabs.json";
import companionModels from "./terrain-companion-models.json";
import plants from "./terrain-plant-models.json";
import { createObject } from "./defaults";
import type { StageObject, Transform, Vec3 } from "./types";

export type TerrainPrefabCategory = "terrain" | "landform" | "surface" | "paving" | "water" | "vegetation";

export interface TerrainPrefab {
  id: string;
  name: string;
  nameEn: string;
  category: TerrainPrefabCategory;
  kind: string;
  size: Vec3;
  hash: string;
  params: Record<string, unknown>;
  cardId?: string;
  source?: string;
}

export const TERRAIN_PREFAB_BUILD = catalog.build;
export const TERRAIN_PREFABS = [...catalog.entries, ...plants.entries] as unknown as readonly TerrainPrefab[];
// These are recipe components, not additional cards in the vegetation picker.
const companionPrefabs = companionModels.entries as unknown as readonly TerrainPrefab[];
const byId = new Map([...TERRAIN_PREFABS, ...companionPrefabs].map(prefab => [prefab.id, prefab]));

export function getTerrainPrefab(id: string): TerrainPrefab | undefined {
  return byId.get(id);
}

/** These are freestanding models with centred unit meshes. Keep their original metre dimensions. */
export function terrainPrefabTransform(prefab: TerrainPrefab, point: Vec3): Transform {
  // Thin water sheets and paving need a small clearance against the underlying surface.
  const clearance = prefab.category === "water" || prefab.category === "paving" || prefab.category === "surface" ? .015 : 0;
  return { position: [point[0], point[1] + prefab.size[1] / 2 + clearance, point[2]], rotation: [0, 0, 0], scale: [1, 1, 1] };
}

export function terrainPrefabObject(prefab: TerrainPrefab, point: Vec3, objectId: string, assetId: string): StageObject {
  return { ...createObject("box", prefab.name, objectId), assetId, size: [...prefab.size],
    transform: terrainPrefabTransform(prefab, point), collision: prefab.category !== "water" };
}
