import { DxError, type NativeTerrainBrush, type NativeConstructionPath, type TerrainCatalogRequest, type TerrainInspectRequest } from "@dx/contracts";
import { createTerrainHeightSampler, drawableWaterArea, getPropMesh, getStagePathPreset, stagePathWorldPoints, STAGE_PATH_PRESETS, TERRAIN_STARTERS,
  terrainBrushStroke, terrainEditableObject, terrainObjectKind, terrainPresetChoices, terrainPresetMode, terrainScatterSource,
  type NativeBrushSettings, type SceneDocument, type TerrainStroke } from "@dx/previs";
import type { z } from "zod";
import type { StageMeshStore } from "./stage-meshes";

const invalid = (reason: string): never => { throw new DxError("input.invalid", { reason }); };
export function listBrushPresets(query: z.infer<typeof TerrainCatalogRequest>) {
  const all = [
    ...TERRAIN_STARTERS.map(({ id, en, zh }) => ({ id, en, zh, category: "starter", action: "create" })),
    ...STAGE_PATH_PRESETS.map(p => ({ id: p.id, en: p.nameEn, zh: p.name, category: "construction", action: p.kind, width: p.width, height: p.wallHeight })),
    ...terrainPresetChoices.filter(p => !p.unavailable).map(({ id, zh, en, category, diameter, prefabId }) =>
      ({ id, zh, en, category, action: "preset", diameter, supportsModelPlacement: !!prefabId })),
  ];
  const term = query.search?.trim().toLowerCase() ?? "";
  const matches = all.filter(p => (!query.category || query.category === p.category) && [p.id, p.en, p.zh].some(s => s.toLowerCase().includes(term)));
  const offset = query.offset ?? 0, limit = query.limit ?? 50;
  return { units: "metres", total: matches.length, offset, presets: matches.slice(offset, offset + limit) };
}

function materials(scene: SceneDocument, meshes: StageMeshStore, id: string) {
  const object = scene.objects.find(o => o.id === id);
  const asset = object && scene.meshAssets?.find(a => a.id === object.assetId);
  return asset ? meshes.read(asset.hash).materials : getPropMesh(object?.assetId)?.materials ?? [];
}

export function inspectTerrain(scene: SceneDocument, store: StageMeshStore, query: z.infer<typeof TerrainInspectRequest>) {
  const selected = query.objectId && scene.objects.find(o => o.id === query.objectId);
  if (query.objectId && !selected) invalid("missing-terrain-inspection-object");
  const samples = query.samples ?? [];
  const tiles = scene.objects.filter(o => o.visible && terrainEditableObject(o) && terrainObjectKind(scene,o) === "terrain");
  const sampled = samples.map(([x,z]) => ({x,z,height:null as number|null}));
  // Decode one requested tile at a time, using scene order at shared tile boundaries.
  for (const tile of tiles) {
    const hits = sampled.filter(({x,z,height}) => height === null &&
      Math.abs(x-tile.transform.position[0]) <= tile.size[0]*tile.transform.scale[0]/2 + 1e-7 &&
      Math.abs(z-tile.transform.position[2]) <= tile.size[2]*tile.transform.scale[2]/2 + 1e-7);
    if (!hits.length) continue;
    const asset = scene.meshAssets!.find(a => a.id === tile.assetId)!;
    const sample = createTerrainHeightSampler({ ...scene, objects:[tile] }, new Map([[asset.id,store.read(asset.hash)]]));
    for (const hit of hits) hit.height = sample(hit.x,hit.z);
  }
  const item = (o: SceneDocument["objects"][number]) => ({ id: o.id, name: o.name });
  return { sceneId: scene.sceneId, sceneRevision: scene.revision, tileCount: tiles.length,
    paths: scene.objects.filter(o => o.stagePath).map(o => ({ ...item(o), presetId: o.stagePath!.presetId, controls: o.stagePath!.points.length })),
    scatterSources: scene.objects.filter(o => terrainScatterSource(scene,o)).map(item),
    ...(selected && { object: { ...item(selected), points: stagePathWorldPoints(scene, selected),
      width: selected.stagePath?.width, widths: selected.stagePath?.widths, materials: materials(scene, store, selected.id).map((m,index) => ({index, name:m.name})) } }),
    samples: sampled };
}

export function makeTerrainStroke(input: NativeTerrainBrush, scene: SceneDocument, store: StageMeshStore): TerrainStroke {
  if (input.action === "create") {
    const starter = TERRAIN_STARTERS.find(p => p.id === (input.starter ?? "flat"));
    if (!starter) return invalid("unknown-terrain-starter");
    return { mode:"create", starter:starter.id, strength:1, diameter:input.size, points:[[0,0,0]], seed:input.seed ?? 1, targetHeight:0, relief:input.relief };
  }
  let settings: NativeBrushSettings = { mode:"raise", diameter:input.diameter ?? 72, falloff:input.falloff ?? .65, inputMode:"brush", waterColor:"#77a3b0" };
  switch (input.action) {
    case "sculpt":
      settings = { ...settings, mode:input.mode, stepHeight:input.stepHeight, targetHeight:input.height };
      if (input.mode === "level" && input.height === undefined) return invalid("target-height-required");
      break;
    case "preset": {
      const p = terrainPresetChoices.find(p => p.id === input.presetId && !p.unavailable);
      if (!p) return invalid("unknown-terrain-preset");
      if (input.asModel && !p.prefabId) return invalid("preset-has-no-standalone-model");
      const mode = input.asModel ? "place-preset" : terrainPresetMode(p);
      if (input.area && mode !== "water") return invalid("area-needs-water-preset");
      settings = { ...settings, mode, diameter:input.diameter ?? p.diameter ?? 72, inputMode:input.area ? "area" : "brush",
        waterProfile:p.waterProfile, waterColor:input.color ?? p.waterColor ?? settings.waterColor, waterlineOffset:input.waterlineOffset,
        prefabId:p.prefabId, plantMix:p.plantMix, landform:p.landform, material:p.material, companions:input.companions,
        density:input.density, spacing:input.spacing ?? 3, variation:input.variation ?? .35 };
      break;
    }
    case "water":
      settings = {...settings, mode:"water", inputMode:input.area ? "area" : "brush", targetHeight:input.height, waterColor:input.color ?? settings.waterColor, companions:input.companions};
      break;
    case "eraseWater":
      settings = {...settings, mode:"erase-water", inputMode:input.area ? "area" : "brush"};
      break;
    case "paintMaterial": {
      const material = materials(scene, store, input.objectId)[input.materialIndex];
      if (!material) return invalid("missing-scene-material");
      settings = {...settings, mode:"paint", material, companions:input.companions};
      break;
    }
    case "scatter":
      settings = {...settings, mode:"scatter", sourceObjectId:input.sourceObjectId, density:input.density, spacing:input.spacing ?? 3, variation:input.variation ?? .35};
      break;
    case "eraseScatter":
      settings = {...settings, mode:"erase-scatter", sourceObjectId:input.sourceObjectId};
      break;
  }
  const stroke = terrainBrushStroke(settings, input.points, input.seed ?? 1);
  if (input.action === "sculpt" && input.area) {
    if (input.mode !== "plateau" && input.mode !== "lower") return invalid("area-requires-basin-or-plateau");
    if (!drawableWaterArea(input.points)) return invalid("sculpt-area-needs-outline");
    stroke.sculptArea = true;
  }
  return stroke;
}

export function makeConstructionStroke(input: NativeConstructionPath, scene: SceneDocument): TerrainStroke {
  if (input.action === "erase") return { mode:"erase-path", points:input.points, diameter:input.diameter, strength:1 };
  if (input.action === "wall") {
    const preset = getStagePathPreset(input.presetId);
    if (preset?.kind !== "wall") return invalid("unknown-wall-preset");
    const width = input.width ?? preset.width;
    return { mode:"draw-path", prefabId:preset.id, points:input.points, diameter:width, pathWidth:width,
      wallHeight:input.height ?? preset.wallHeight, openWalls:input.openWalls ?? true, strength:1 };
  }
  const object = scene.objects.find(o => o.id === input.objectId), path = object?.stagePath;
  const original = object && stagePathWorldPoints(scene, object);
  if (!path || !original) return invalid("expected-editable-path");
  const road = getStagePathPreset(path.presetId)?.kind === "road";
  const stroke: TerrainStroke = { mode:"draw-path", prefabId:path.presetId, pathObjectId:input.objectId, points:original, strength:1,
    diameter:path.width, pathWidth:path.width, wallHeight:path.wallHeight, openWalls:input.openWalls ?? true, fitRoadbed:road && (input.fitRoadbed ?? true) };
  if (input.action === "extend") {
    if (input.roadOffset && !stroke.fitRoadbed) return invalid("road-offset-requires-grading");
    stroke.points = input.end === "end" ? [...original,...input.points] : [...input.points.slice().reverse(),...original];
    if (road) stroke.roadOffset = input.roadOffset;
  } else {
    if (!road || input.index >= original.length) return invalid("expected-road-control-index");
    stroke.moveControl = input.index;
    if (input.action === "segmentWidth") stroke.segmentWidth = input.width;
    else stroke.points[input.index] = input.position;
  }
  return stroke;
}
