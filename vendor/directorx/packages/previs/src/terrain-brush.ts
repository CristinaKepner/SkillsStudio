import { roadStroke } from "./stage-path-stroke";
import { getStagePathPreset } from "./stage-path";
import { hasTerrainCompanions } from "./terrain-companions";
import { lakeSettingsFor } from "./terrain-landforms";
import type { TerrainStroke } from "./terrain-edit";
import type { Vec3 } from "./types";

/** The panel and external tools both submit final world-space contacts with these brush settings. */
export interface NativeBrushSettings extends Omit<TerrainStroke, "points" | "strength" | "seed"> {
  density?: number;
  inputMode: "brush" | "line" | "stamp" | "area" | "pen" | "radius";
  waterlineOffset?: number;
  waterColor: string;
}

function linearRgb(hex: string): number[] {
  return [1, 3, 5].map(start => {
    const srgb = parseInt(hex.slice(start, start + 2), 16) / 255;
    // Use the same sRGB transfer coefficients as the viewport so existing water colours round-trip.
    return srgb < .04045 ? srgb * .0773993808 : (srgb * .9478672986 + .0521327014) ** 2.4;
  });
}

export function terrainBrushStroke(settings: NativeBrushSettings, points: Vec3[], seed: number): TerrainStroke {
  const stroke: TerrainStroke = { mode: settings.mode, points, diameter: settings.diameter, strength: (settings.mode === "scatter" || settings.mode === "plant-mix") ? settings.density ?? .35 : 1, falloff: settings.falloff, seed };
  if (settings.mode === "draw-path") {
    if (settings.prefabId && getStagePathPreset(settings.prefabId)?.kind === "road")
      return { ...stroke, ...roadStroke({ presetId: settings.prefabId, points, width: settings.pathWidth,
        fitRoadbed: settings.fitRoadbed, openWalls: settings.openWalls, roadOffset: settings.roadOffset }),
        pathObjectId: settings.pathObjectId };
    return { ...stroke, prefabId: settings.prefabId, pathWidth: settings.pathWidth, wallHeight: settings.wallHeight,
      roadOffset:settings.roadOffset,fitRoadbed:getStagePathPreset(settings.prefabId??"")?.kind==="road" && settings.fitRoadbed,openWalls:settings.openWalls,pathObjectId: settings.pathObjectId };
  }
  if (settings.mode === "erase-path") return stroke;
  if (settings.mode === "landform") stroke.landform = settings.landform;
  if (settings.mode === "plant-mix") {
    stroke.plantMix = settings.plantMix; stroke.spacing = settings.spacing; stroke.variation = settings.variation;
  }
  if (settings.mode === "place-preset") stroke.prefabId = settings.prefabId;
  // Shared inspector defaults must not override modes that derive height from the contact.
  if (settings.mode === "level" || settings.mode === "water") stroke.targetHeight = settings.targetHeight ?? 0;
  if (settings.mode === "water" && settings.waterProfile) {
    stroke.waterProfile = settings.waterProfile;
    stroke.targetHeight = points[0]![1] + (settings.waterlineOffset ?? -Math.min(.15, settings.diameter * .01));
  }
  if (settings.inputMode === "area" && (settings.mode === "water" || settings.mode === "erase-water")) stroke.waterArea = true;
  if (settings.mode === "terrace") stroke.stepHeight = settings.stepHeight;
  if (settings.mode === "paint") stroke.material = settings.material;
  const waterPreset = settings.mode === "landform" && settings.landform !== "caldera" && lakeSettingsFor(settings.landform);
  if (waterPreset) {
    const offset = settings.waterlineOffset ?? Math.round(waterPreset.waterline * settings.diameter * 50) / 100;
    stroke.targetHeight = points[0]![1] + offset;
  }
  if (settings.mode === "water" || waterPreset) stroke.material = { name: "terrain-water", color: linearRgb(settings.waterColor),
    roughness: .25, metalness: 0, opacity: .82, clearcoat: 0, clearcoatRoughness: 0 };
  if (settings.mode === "scatter" || settings.mode === "erase-scatter") {
    stroke.sourceObjectId = settings.sourceObjectId; stroke.spacing = settings.spacing; stroke.variation = settings.variation;
  }
  if (settings.mode !== "plant-mix" && hasTerrainCompanions(stroke)) stroke.companions = settings.companions !== false;
  return stroke;
}
