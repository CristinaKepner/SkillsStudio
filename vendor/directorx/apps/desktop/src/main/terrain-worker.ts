import { randomUUID } from "node:crypto";
import { parentPort, workerData } from "node:worker_threads";
import { StageMeshStore, type TerrainPreparedEdit, type TerrainWorkerInput } from "@dx/local-core";
import { planConstruction, unsupportedRoadbed, getTerrainPrefab, terrainPrefabObject, TERRAIN_PREFAB_BUILD, terrainCompanions, computeTerrainEdit, computeTerrainScatter, terrainObjectKind, validateScene, validateTerrainStroke,
  type PrevisOperation, type StageMeshData, type TerrainReplaceOperation } from "@dx/previs";

import { readTerrainPrefabMesh } from "./cinemap/terrain-prefabs";

/** The worker accepts only project-owned data and a fixed brush implementation. */
export function prepareTerrainEdit(input: TerrainWorkerInput,cached?:Map<string,StageMeshData>): TerrainPreparedEdit {
  validateScene(input.scene); validateTerrainStroke(input.stroke);
  const { scene, stroke } = input, store = new StageMeshStore(input.geometryRoot), meshes = cached ?? new Map<string, StageMeshData>();
  const assets = new Map((scene.meshAssets ?? []).map(a => [a.id,a]));
  if(!cached && stroke.mode!=="place-preset" && stroke.mode!=="erase-path" && (stroke.mode!=="draw-path" || stroke.fitRoadbed)) {
    const byHash = new Map<string, StageMeshData>();
    let bytes = 0;
    for (const object of scene.objects) {
      if ((!terrainObjectKind(scene, object) && !(stroke.mode === "scatter" && object.id === stroke.sourceObjectId)) ||
        !object.assetId || meshes.has(object.assetId)) continue;
      const asset = assets.get(object.assetId)!;
      // Built-in prop sources are resolved by the pure scatter helper, not the project store.
      if (!asset) continue;
      let mesh = byHash.get(asset.hash);
      if (!mesh) {
        mesh = store.read(asset.hash);
        bytes += (mesh.positions.length + mesh.indices.length + (mesh.normals?.length ?? 0)) * 8;
        for (const layer of mesh.terrainPaint?.layers ?? []) bytes += layer.weights.length;
        if (bytes > 512 * 1024 * 1024) throw new Error("terrain-memory-budget");
        byHash.set(asset.hash, mesh);
      }
      meshes.set(asset.id, mesh);
    }
  }
  if (stroke.mode === "draw-path" || stroke.mode === "erase-path") {
    const plan = planConstruction(scene,stroke,meshes);
    const placement: PrevisOperation[] = [];
    const assets = scene.meshAssets ?? [];
    const available = new Map(assets.filter(a=>!a.terrain).map(a=>[a.hash,a.id]));
    const touched = new Map<string,string>();
    for (const {priorId,built} of plan.paths) {
      const {hash} = store.importMesh(built.mesh);
      let assetId = available.get(hash);
      if (!assetId) {
        assetId=randomUUID(); available.set(hash,assetId);
        placement.push({op:"mesh.add",asset:{id:assetId,name:built.object.name,hash,source:"DirectorX path editor"}});
      }
      const {size, transform, stagePath}=built.object;
      if (priorId) {
        touched.set(priorId,assetId);
        placement.push({op:"object.update",objectId:priorId,patch:{assetId,size,transform,stagePath}});
      } else placement.push({op:"object.add",object:{...built.object,id:randomUUID(),assetId}});
    }
    for (const objectId of plan.hidden) placement.push({op:"object.update",objectId,patch:{visible:false}});
    const assigned = new Set(placement.flatMap(op=>op.op==="object.add" ? [op.object.assetId] : []));
    for (const asset of assets) {
      if (asset.source==="DirectorX path editor" && !assigned.has(asset.id) &&
        scene.objects.some(o=>o.assetId===asset.id && touched.has(o.id)) &&
        !scene.objects.some(o=>(touched.get(o.id)??o.assetId)===asset.id)) placement.push({op:"mesh.delete",assetId:asset.id});
    }
    let grade:TerrainPreparedEdit | undefined;
    if (plan.roadbed) {
      try { grade=prepareTerrainEdit({...input,stroke:plan.roadbed},meshes); }
      catch (error) {
        if (!unsupportedRoadbed(error)) throw error;
        grade={operation:null,warnings:["Road created. This ground has no compatible editable heightfield for grading."]};
      }
    }
    if (grade?.operation && placement.length) return {operation:null,
      placement:[{op:"construction.grade",ground:grade.operation,paths:placement}],warnings:grade.warnings};
    return {operation:grade?.operation??null,placement:placement.length ? placement : undefined,warnings:grade?.warnings??[]};
  }
  if (stroke.mode === "place-preset") {
    const prefab = getTerrainPrefab(stroke.prefabId!);
    if (!prefab || !input.bundleRoot) throw new Error("terrain-prefab-unavailable");
    const mesh = readTerrainPrefabMesh(input.bundleRoot, prefab.id);
    const { hash } = store.importMesh(mesh);
    const placement: PrevisOperation[] = [];
    const existing = scene.meshAssets?.find(a => a.hash === hash && !a.terrain);
    const assetId = existing?.id ?? randomUUID();
    if (!existing) placement.push({ op: "mesh.add", asset: { id: assetId, hash, name: prefab.name,
      source: prefab.source ?? `Cinemap ${TERRAIN_PREFAB_BUILD} / ${prefab.kind} / ${prefab.id}` } });
    // Viewport contacts are raycast against the same scene revision checked by the service.
    const object = terrainPrefabObject(prefab, stroke.points[0]!, randomUUID(), assetId);
    placement.push({ op: "object.add", object });
    return { operation: null, placement, warnings: [] };
  }
  if (stroke.mode === "scatter" || stroke.mode === "erase-scatter") {
    const result = computeTerrainScatter(scene, meshes, stroke);
    return { operation: result.objects.length || result.removals.length ? { op: "terrain.replace", changes: [],
      scatter: { additions: result.objects, removals: result.removals } } : null, warnings: result.warnings };
  }
  const result = computeTerrainEdit(scene, meshes, stroke);
  if (result.replacements.length + result.additions.length + result.removals.length > 128) throw new Error("terrain-tile-budget");
  const operation: TerrainReplaceOperation = { op: "terrain.replace", changes: result.replacements.map(change => {
    const asset = assets.get(change.assetId);
    if (!asset || asset.hash !== change.expectedHash) throw new Error("terrain-source-changed");
    const { hash } = store.importMesh(change.mesh);
    return { objectId: change.objectId, assetId: change.assetId, expectedHash: change.expectedHash,
      asset: { ...asset, hash }, size: change.size, transform: change.transform };
  }), additions: result.additions.map(addition => ({ object: addition.object, asset: { id: addition.assetId,
    hash: store.importMesh(addition.mesh).hash, name: addition.object.name, source: "DirectorX terrain editor", terrain: addition.terrain } })),
  removals: result.removals.map(objectId => {
    const object = scene.objects.find(o => o.id === objectId), asset = object?.assetId ? assets.get(object.assetId) : undefined;
    if (!object || !asset) throw new Error("terrain-source-changed");
    return { objectId, assetId: asset.id, expectedHash: asset.hash };
  }) };
  const companions = terrainCompanions(scene, meshes, stroke, result);
  if (companions.additions.length || companions.heights.length) {
    operation.companions = companions;
    const existing = new Set(scene.meshAssets?.map(a => a.hash));
    for (const { object, asset } of companions.additions) {
      if (existing.has(asset.hash)) continue;
      if (!input.bundleRoot) throw new Error("terrain-prefab-unavailable");
      const mesh = readTerrainPrefabMesh(input.bundleRoot, object.terrainCompanion!);
      if (store.importMesh(mesh).hash !== asset.hash) throw new Error("terrain-prefab-mesh-hash");
      existing.add(asset.hash);
    }
  }
  return { operation: operation.changes.length || operation.additions!.length || operation.removals!.length || operation.companions
    ? operation : null, warnings: result.warnings };
}

if (parentPort && workerData) {
  try { parentPort.postMessage({ type: "result", result: prepareTerrainEdit(workerData as TerrainWorkerInput) }); }
  catch (error) { parentPort.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) }); }
}
