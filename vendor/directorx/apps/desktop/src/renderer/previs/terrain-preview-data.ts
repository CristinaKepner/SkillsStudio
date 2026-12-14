import {
  planConstruction, unsupportedRoadbed,
  computeTerrainEdit,
  computeTerrainScatter,
  terrainCompanions,
  type SceneDocument,
  type StageMeshData,
  type StageObject,
  type TerrainStroke,
} from "@dx/previs";

/** Meshes are keyed by asset ID. Existing scatter sources stay in the viewport's mesh map. */
export interface TerrainPreviewPatch {
  objects: StageObject[];
  meshes: Map<string, StageMeshData>;
  hidden: string[];
}

export interface TerrainPreviewRequest {
  id: number;
  stroke: TerrainStroke;
  /** Sent together on the first request so later samples only transport the stroke. */
  scene?: SceneDocument;
  meshes?: ReadonlyMap<string, StageMeshData>;
}

export type TerrainPreviewReply =
  | { id: number; patch: TerrainPreviewPatch }
  | { id: number; error: string };

/** Without terrain meshes, give immediate feedback while the worker computes grading and supports. */
export function constructionPreview(scene: SceneDocument, stroke: TerrainStroke, meshes?: ReadonlyMap<string, StageMeshData>): TerrainPreviewPatch {
  const plan = planConstruction(scene, stroke, meshes);
  let patch: TerrainPreviewPatch = { objects: [], meshes: new Map(), hidden: [] };
  if (meshes && plan.roadbed) {
    try { patch = computeTerrainPreview(scene, meshes, plan.roadbed); }
    catch (error) { if (!unsupportedRoadbed(error)) throw error; }
  }
  patch.hidden.push(...plan.hidden);
  for (const { priorId, built } of plan.paths) {
    const { parentId: _parent, ...object } = built.object;
    const assetId = priorId ? "path-preview-mesh-" + priorId : object.assetId!;
    patch.objects.push({ ...object, assetId, transform: built.world });
    patch.meshes.set(assetId, built.mesh);
    if (priorId) patch.hidden.push(priorId);
  }
  return patch;
}

export function computeTerrainPreview(
  scene: SceneDocument,
  meshes: ReadonlyMap<string, StageMeshData>,
  stroke: TerrainStroke,
): TerrainPreviewPatch {
  if (stroke.mode === "draw-path" || stroke.mode === "erase-path") return constructionPreview(scene, stroke, meshes);
  if (stroke.mode === "scatter" || stroke.mode === "erase-scatter") {
    const { objects, removals } = computeTerrainScatter(scene, meshes, stroke);
    return { objects, meshes: new Map(), hidden: removals };
  }

  const edit = computeTerrainEdit(scene, meshes, stroke);
  const { replacements, additions, removals } = edit;
  if (replacements.length + additions.length + removals.length > 128) throw new Error("terrain-tile-budget");

  const sources = new Map(scene.objects.map(object => [object.id, object]));
  const patch: TerrainPreviewPatch = { objects: [], meshes: new Map(), hidden: [...removals] };
  for (const replacement of replacements) {
    const source = sources.get(replacement.objectId);
    if (!source) throw new Error("terrain-source-changed");
    patch.hidden.push(source.id);
    patch.objects.push({ ...source, size: replacement.size, transform: replacement.transform });
    patch.meshes.set(replacement.assetId, replacement.mesh);
  }
  for (const addition of additions) {
    patch.objects.push(addition.object);
    patch.meshes.set(addition.assetId, addition.mesh);
  }
  const companions = terrainCompanions(scene, meshes, stroke, edit);
  for (const placement of companions.additions) patch.objects.push(placement.object);
  for (const { objectId, y } of companions.heights) {
    const object = sources.get(objectId)!;
    patch.hidden.push(objectId);
    patch.objects.push({ ...object, transform: { ...object.transform, position: [object.transform.position[0], y, object.transform.position[2]] } });
  }
  return patch;
}
