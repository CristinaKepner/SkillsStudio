import { isDeepStrictEqual } from "node:util";
import type { StageMeshStore } from "./stage-meshes";
import { DxError } from "@dx/contracts";
import { createObject, isDirectorModelingProp, terrainAssetKind, type SceneDocument, type StageObject, type Vec3 } from "@dx/previs";

export interface DirectorStageFocus {
  projectId: string;
  branchId: string;
  nodeId: string;
  sceneId: string;
  allowPropModeling?: boolean;
}

/** Check the committed scene, before a compound operation can change an object's identity or ancestry. */
export function checkDirectorStageAccess(scene: SceneDocument, operations: Record<string, unknown>[], meshes: StageMeshStore, allowPropModeling = false, authorizedCharacters?: ReadonlySet<string>): void {
  const denied = (op: unknown, reason: string, objectId?: string): never => {
    throw new DxError("permission.denied", { actor: "director", operation: op, reason, ...(objectId && { objectId }) });
  };
  const byId = new Map(scene.objects.map(o => [o.id, o]));
  const assets = new Map(scene.meshAssets?.map(asset => [asset.id, asset]));
  const protectedHashes = new Set(scene.meshAssets?.filter(a => terrainAssetKind(a) || meshes.isTerrainPainted(a.hash)).map(a => a.hash));
  for (const object of scene.objects) {
    const asset = object.assetId && assets.get(object.assetId);
    if (asset && object.stagePath) protectedHashes.add(asset.hash);
  }
  const protectedIds = new Set<string>(), propAssetIds = new Set<string>();
  for (const object of scene.objects) {
    const asset = object.assetId && assets.get(object.assetId);
    if (object.kind !== "ground" && !object.stagePath && !object.terrainCompanion && !object.terrainScatter && !(asset && protectedHashes.has(asset.hash))) {
      if (object.assetId && ["box", "sphere", "cylinder"].includes(object.kind)) propAssetIds.add(object.assetId);
      continue;
    }
    let item: typeof object | undefined = object;
    while (item && !protectedIds.has(item.id)) {
      protectedIds.add(item.id);
      item = byId.get(item.parentId ?? item.binding?.characterId ?? "");
    }
  }
  for (const operation of operations) {
    const { op, objectId, objectIds } = operation;
    if (["terrain.replace", "construction.grade", "mesh.add", "mesh.delete", "scene.import", "scene.delete", "template.apply"].includes(String(op)))
      denied(op, "stage-service-required");
    if (op === "object.duplicate" && typeof operation.newId === "string" && authorizedCharacters?.has(operation.newId))
      denied(op, "authorized-character-identity");
    if (op === "mesh.edit") {
      const object = byId.get(String(objectId));
      if (object?.kind === "character") denied(op, "use-character-reshape", object.id);
      if (!object || !isDirectorModelingProp(scene, object) || !allowPropModeling)
        denied(op, "prop-modeling-grant-required", String(objectId));
    }
    const targets = op === "object.transform" && Array.isArray(objectIds) ? objectIds : [objectId];
    if (op === "motion.replan") targets.push((operation.request as { objectId?: string } | undefined)?.objectId);
    for (const id of targets) if (typeof id === "string" && protectedIds.has(id)) denied(op, "surface-owned-by-stage", id);
    if (op === "object.add" || op === "object.update") {
      const data = (op === "object.add" ? operation.object : operation.patch) as Record<string, unknown> | undefined;
      if (!data || typeof data !== "object") continue;
      if (data.kind === "ground" || "stagePath" in data || "terrainCompanion" in data || "terrainScatter" in data ||
          assets.has(String(data.assetId)) && !propAssetIds.has(String(data.assetId)) ||
          op === "object.update" && ("assetId" in data || "kind" in data))
        denied(op, "stage-geometry-source");
      if (op === "object.add" && typeof data.id === "string" && authorizedCharacters?.has(data.id)) denied(op, "authorized-character-identity");
    }
  }
}

const defaultCharacter = createObject("character", "", "default");

function equalVector(a: Vec3, b: Vec3): boolean {
  return a.every((value, axis) => Math.abs(value - b[axis]!) < 1e-8);
}

// Empty scale tracks and neutral scale keys are equivalent. Translation, rotations, pose
// and performance keys are independent of the character's rest proportions.
function scaleTrack(object: StageObject) {
  const keys = object.keyframes.filter(key => key.scale);
  if (keys.every(key => equalVector(key.scale!, object.transform.scale))) return [];
  return keys.map(key => ({ timeUs: key.timeUs, scale: key.scale, ease: key.ease }));
}

function sameCharacterShape(before: StageObject, after: StageObject): boolean {
  return equalVector(before.size, after.size) &&
    equalVector(before.transform.scale, after.transform.scale) &&
    equalVector(before.transform.shear ?? [0, 0, 0], after.transform.shear ?? [0, 0, 0]) &&
    isDeepStrictEqual(before.skeleton, after.skeleton) &&
    isDeepStrictEqual(scaleTrack(before), scaleTrack(after));
}

/** Compare the complete, validated transaction. This also covers transforms, timeline keys
 * and batched adds/duplicates followed immediately by another native operation. */
export function checkDirectorCharacterShapes(before: SceneDocument, after: SceneDocument,
  operations: Record<string, unknown>[], authorized?: ReadonlySet<string>): void {
  const originals = new Map(before.objects.map(object => [object.id, object]));
  // New explicit instances may use the standard rig, or inherit their source's shape on duplicate.
  const newInstances = new Map<string, StageObject>();
  for (const operation of operations) {
    if (operation.op === "object.add") {
      const object = operation.object as StageObject;
      if (object.kind === "character") newInstances.set(object.id, defaultCharacter);
    } else if (operation.op === "object.duplicate" && typeof operation.newId === "string") {
      const sourceId = String(operation.objectId);
      newInstances.set(operation.newId, newInstances.get(sourceId) ?? originals.get(sourceId) ?? defaultCharacter);
    }
  }
  for (const object of after.objects) {
    if (object.kind !== "character") continue;
    const original = newInstances.get(object.id) ?? originals.get(object.id);
    // Implicit descendants of duplicate have freshly generated IDs and inherit their shape.
    if (!original || sameCharacterShape(original, object)) continue;
    if (newInstances.has(object.id))
      throw new DxError("permission.denied", { reason: "create-character-before-reshaping", objectId: object.id });
    if (!authorized?.has(object.id))
      throw new DxError("permission.denied", { reason: "character-shape-grant-required", objectId: object.id });
  }
}
