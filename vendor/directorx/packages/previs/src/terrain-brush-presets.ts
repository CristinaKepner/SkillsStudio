import { TERRAIN_PLANT_CARDS, plantCardPrefab, type TerrainPlantGroup } from "./terrain-plant-mixes";
import { TERRAIN_PREFABS, type TerrainPrefab } from "./terrain-prefabs";
import { waterProfiles, type WaterProfile } from "./terrain-water-profile";
import type { PropMaterial } from "./prop-library";
import type { TerrainLandform } from "./terrain-landforms";

export type TerrainCategory = "shape" | "terrain" | "landform" | "surface" | "paving" | "water" | "vegetation";
export interface TerrainPresetChoice {
  id: string; zh: string; en: string; cardId?: string;
  category: Exclude<TerrainCategory, "shape">;
  landform?: TerrainLandform; prefabId?: string; material?: PropMaterial;
  diameter?: number; waterColor?: string;
  plantMix?: string; plantGroup?: TerrainPlantGroup; unavailable?: boolean; waterProfile?: WaterProfile;
}
export function terrainPresetMode(p: TerrainPresetChoice) {
  if (p.plantMix) return "plant-mix";
  if (p.waterProfile) return "water";
  if (p.landform) return "landform";
  return p.prefabId ? "place-preset" : "paint";
}

const landforms: [TerrainLandform, string, string][] = [
  ["drumlins", "鼓丘群", "Drumlins"], ["esker", "蛇形丘", "Esker"], ["cuesta", "单面山", "Cuesta"],
  ["graben", "地堑", "Graben"], ["caldera", "破火山口", "Caldera"], ["cinder_cones", "火山渣锥", "Cinder cones"],
  ["shield_volcano", "盾状火山", "Shield volcano"],
];
const surface = (id: string, category: "surface" | "paving", zh: string, en: string, color: number[]): TerrainPresetChoice =>
  ({ id, cardId: id, category, zh, en, material: { name: "directorx-brush-" + id, color, roughness: .95, metalness: 0, opacity: 1, clearcoat: 0, clearcoatRoughness: 0 } });
const basic = (id: string, category: "surface" | "paving", zh: string, en: string, color: number[]): TerrainPresetChoice => {
  const p = surface("terrain-" + id, category, zh, en, color);
  return { ...p, cardId: undefined, material: { ...p.material!, name: p.id } };
};
const materials: TerrainPresetChoice[] = [
  surface("snow", "surface", "雪地", "Snow", [.82, .85, .88]),
  surface("beach", "surface", "沙滩", "Beach", [.62, .51, .34]),
  surface("black_sand", "surface", "黑沙滩", "Black sand", [.12, .115, .115]),
  surface("salt_crust", "surface", "盐壳", "Salt crust", [.75, .78, .70]),
  surface("gobi", "surface", "戈壁", "Gobi", [.43, .32, .18]),
  surface("tundra", "surface", "苔原", "Tundra", [.25, .31, .18]),
  surface("plaza", "paving", "铺装广场", "Paved plaza", [.44, .41, .37]),
  surface("pavement", "paving", "铺装", "Pavement", [.32, .33, .34]),
  surface("asphalt", "paving", "沥青路面", "Asphalt", [.105, .11, .12]),
  surface("bluestone", "paving", "青石板路", "Bluestone path", [.30, .34, .35]),
  basic("grass", "surface", "草地", "Grass", [.25, .36, .18]),
  basic("sand", "surface", "沙地", "Sand", [.61, .49, .29]),
  basic("rock", "surface", "岩石", "Rock", [.28, .27, .25]),
  basic("earth", "surface", "泥土", "Earth", [.30, .19, .11]),
  basic("snow", "surface", "积雪", "Snow cover", [.82, .85, .88]),
  basic("paving", "paving", "纯色铺装", "Plain paving", [.32, .33, .34]),

];
const onlineWater: TerrainPresetChoice[] = (Object.keys(waterProfiles) as WaterProfile[]).map(id => {
  const p = waterProfiles[id];
  return { id, cardId: id, category: "water", waterProfile: id, zh: p.zh, en: p.en, diameter: p.width, waterColor: p.color };
});

/** The original model remains available for placement. Drawn versions use its
 * water family and width, following the user's stroke on the existing ground. */
function drawableWaterPrefab(p: TerrainPrefab): Partial<TerrainPresetChoice> {
  if (p.category !== "water") return {};
  const params = p.params;
  const profile: WaterProfile = params.shape === "channel" ? (params.rim === "stone" ? "canal" : "river")
    : params.rim === "boulders" ? "oasis" : params.rim === "stone" ? "reflecting_pool"
    : params.shape === "ellipse" ? "lake" : "pond";
  const diameter = params.shape === "channel" ? Number(params.d) : Math.min(p.size[0], p.size[2]);
  return { waterProfile: profile, waterColor: waterProfiles[profile].color, diameter };
}

const mixLabels: Record<string, string> = {
  mix: "Mixed vegetation", broad: "Broadleaf trees", conifer: "Conifers", blossom: "Cherry trees", shrub: "Shrub mix", flowers: "Flower mix",
};
const plants: TerrainPresetChoice[] = TERRAIN_PLANT_CARDS.map(card => {
  if (card.group === "mixed") {
    const plantMix = card.key.slice(4);
    return { id: card.key, zh: card.name, en: mixLabels[plantMix]!, category: "vegetation", plantMix, plantGroup: card.group };
  }
  const prefab = plantCardPrefab(card);
  return { id: prefab?.id ?? card.key, zh: card.name, en: prefab?.nameEn ?? card.name, category: "vegetation", prefabId: prefab?.id,
    plantGroup: card.group, unavailable: !prefab };
});
export const terrainPresetChoices: TerrainPresetChoice[] = [
  ...landforms.map(([id, zh, en]): TerrainPresetChoice => ({ id, zh, en, category: "terrain", cardId: id, landform: id,
    diameter: id === "drumlins" || id === "caldera" ? 72 : undefined })),
  { id: "frost_mounds", cardId: "frost_mounds", category: "landform", landform: "frost_mounds", zh: "冻胀丘群", en: "Frost mounds" },
  { id: "buttes", cardId: "buttes", category: "landform", landform: "buttes", zh: "孤峰", en: "Butte" },
  ...onlineWater,
  ...materials,
  ...plants,
  ...TERRAIN_PREFABS.filter(p => p.category !== "vegetation").map((p): TerrainPresetChoice => ({
    id: p.id, zh: p.name, en: p.nameEn, category: p.category, cardId: p.cardId, prefabId: p.id, ...drawableWaterPrefab(p),
  })),
];
