import { TERRAIN_PREFABS } from "./terrain-prefabs";
import directory from "./terrain-plant-directory.json";
import mixSource from "./terrain-plant-mix-recipes.json";

export type TerrainPlantGroup = "mixed" | "trees" | "shrubs" | "flowers" | "rocks" | "other";
export interface TerrainPlantCard { key: string; name: string; group: TerrainPlantGroup }
export const TERRAIN_PLANT_CARDS = directory.cards as readonly TerrainPlantCard[];
const byKey = new Map(TERRAIN_PREFABS.map(p => [p.kind + "|" + p.name, p]));
export const plantCardPrefab = (card: TerrainPlantCard) => byKey.get(card.key);

interface MixEntry { kind: string; weight: number; species?: string[]; form?: string[] }
export const TERRAIN_PLANT_MIX_RECIPES: Readonly<Record<string, readonly MixEntry[]>> = mixSource.recipes;

// Each source species/form has equal probability within its weighted group.
// Choose one corresponding recorded geometry per variant so kit counts cannot bias those weights.
const choicesByMix = new Map(Object.entries(TERRAIN_PLANT_MIX_RECIPES).map(([key, groups]) => {
  let end = 0;
  const choices = groups.flatMap(group => {
    const field = group.species ? "species" : group.form ? "form" : undefined;
    const variants = (field && group[field]) || [undefined];
    return variants.map(variant => {
      const prefab = TERRAIN_PREFABS.find(p => p.kind === group.kind && (!field || p.params[field] === variant));
      if (!prefab) throw new Error(`terrain-plant-mix-missing:${group.kind}/${variant ?? ""}`);
      end += group.weight / variants.length;
      return { id: prefab.id, end };
    });
  });
  return [key, { choices, ids: choices.map(choice => choice.id) }];
}));

export function plantMixPrefabIds(id: string): readonly string[] { return choicesByMix.get(id)?.ids ?? []; }
export function pickPlantMixPrefab(id: string, sample: number): string | undefined {
  const choices = choicesByMix.get(id)?.choices;
  return choices?.find(choice => sample < choice.end)?.id ?? choices?.at(-1)?.id;
}
