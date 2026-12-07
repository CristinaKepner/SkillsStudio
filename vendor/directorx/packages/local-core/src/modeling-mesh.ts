import { createHash } from "node:crypto";
import { DxError, type ReadQuery } from "@dx/contracts";
import {
  editModelingMesh,
  getPropAsset,
  inspectModelingMesh,
  modelingMeshSource,
  terrainAssetKind,
  type ModelingMeshEdit,
  type PrevisOperation,
  type SceneDocument,
  type StageMeshAsset,
} from "@dx/previs";
import type { StageMeshStore } from "./stage-meshes";

function sourceFor(scene: SceneDocument, objectId: string, store: StageMeshStore) {
  const object = scene.objects.find((candidate) => candidate.id === objectId);
  if (!object) throw new DxError("not.found", { reason: "modeling-object", objectId });
  const asset = scene.meshAssets?.find((candidate) => candidate.id === object.assetId);
  const mesh = modelingMeshSource(object, asset ? store.read(asset.hash) : undefined);
  const generatedSurface = object.stagePath
    ? "path"
    : (terrainAssetKind(asset) ?? (mesh.terrainPaint ? "terrain" : undefined));
  return { object, asset, mesh, generatedSurface };
}

type MeshQuery = Extract<ReadQuery, { kind: "previs.modeling-mesh" }>;

export function readModelingMesh(scene: SceneDocument, store: StageMeshStore, query: MeshQuery) {
  const { object, asset, mesh, generatedSurface } = sourceFor(scene, query.objectId, store);
  return {
    objectId: object.id,
    objectKind: object.kind,
    assetId: object.assetId,
    hash: asset?.hash,
    size: object.size,
    materialSlots: mesh.materials.map((m, index) => ({ index, name: m.name })),
    space: "object-local",
    units: "metres",
    editable: !generatedSurface,
    ...(generatedSurface ? { controlledBy: generatedSurface } : {}),
    ...inspectModelingMesh(mesh, object.size, query.element, query.offset, query.limit),
  };
}

function modeledAssetId(hash: string, source: string) {
  return "model-" + createHash("sha256").update(hash).update("\0").update(source).digest("hex");
}

export function prepareMeshEdit(
  scene: SceneDocument,
  store: StageMeshStore,
  request: Record<string, unknown>,
) {
  const { objectId, edits } = request;
  if (
    typeof objectId !== "string" ||
    !Array.isArray(edits) ||
    edits.length < 1 ||
    edits.length > 64 ||
    Object.keys(request).some((key) => !["op", "objectId", "edits"].includes(key)) ||
    JSON.stringify(request).length > 2_000_000
  ) {
    throw new DxError("input.invalid", { reason: "mesh-edit-request" });
  }
  const { object, asset, mesh, generatedSurface } = sourceFor(scene, objectId, store);
  if (generatedSurface)
    throw new DxError("input.invalid", { reason: "procedural-mesh", controlledBy: generatedSurface });
  const edited = editModelingMesh(mesh, object.size, edits as ModelingMeshEdit[]);
  const prepared = store.prepare(edited.mesh);
  const prop = getPropAsset(object.assetId);
  const source =
    asset?.source ??
    (prop ? [prop.attribution, prop.sourceUrl, prop.licenseUrl].join(" · ") : "DirectorX mesh editor");
  const descriptor: StageMeshAsset = {
    id: modeledAssetId(prepared.hash, source),
    hash: prepared.hash,
    name: object.name,
    source,
  };
  const existing = scene.meshAssets?.find((candidate) => candidate.id === descriptor.id);
  const operations: PrevisOperation[] = [];
  if (existing && (existing.hash !== descriptor.hash || existing.source !== source))
    throw new DxError("input.invalid", { reason: "mesh-asset-id-conflict", assetId: existing.id });
  if (!existing) operations.push({ op: "mesh.add", asset: descriptor });
  operations.push({
    op: "object.update",
    objectId,
    patch: { kind: "box", assetId: descriptor.id, size: edited.size },
  });
  // Retire our previous generated descriptor when the edited object was its last user.
  // History and frozen jobs retain their own descriptors and the immutable geometry.
  if (
    asset &&
    asset.id !== descriptor.id &&
    asset.source &&
    asset.id === modeledAssetId(asset.hash, asset.source) &&
    !scene.objects.some((other) => other.id !== objectId && other.assetId === asset.id)
  ) {
    operations.push({ op: "mesh.delete", assetId: asset.id });
  }
  return { prepared, operations };
}
