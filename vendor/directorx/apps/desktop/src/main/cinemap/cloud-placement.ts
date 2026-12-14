import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { LoadingManager } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { z } from "zod";
import { DxError, PROTOCOL, type ActorContext } from "@dx/contracts";
import type { Core } from "@dx/local-core";
import {
  createObject, validateStageMesh, STAGE_MESH_MAX_BYTES, type SceneDocument, type StageDocument, type Vec3,
} from "@dx/previs";
import type { CloudPlaceResult } from "../../shared/cinemap";
import { readCloudAsset, type CloudEntry } from "./cloud-store";
import { compileCinemapMesh } from "./objects-mesh";

const requestSchema = z.strictObject({
  commandId: z.uuid(), projectId: z.uuid(), branchId: z.uuid(), nodeId: z.uuid(), expectedHead: z.uuid(),
  sceneId: z.string().min(1).max(128), expectedSceneRevision: z.int().nonnegative(), assetId: z.string().min(1).max(128),
  position: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]), taskId: z.string().min(1).max(128).optional(),
});
const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

/** Decode only verified, self-contained meshes from the configured release. */
export async function decodeCloudMesh(entry: CloudEntry, bytes: Buffer) {
  if (entry.bytes !== bytes.length || digest(bytes) !== entry.sha256) throw new Error("cloud-asset-hash-mismatch");
  if (entry.kind === "terrain") {
    const raw = gunzipSync(bytes, { maxOutputLength: STAGE_MESH_MAX_BYTES });
    if (digest(raw) !== entry.meshSha256 || !Array.isArray(entry.sizeMeters) || entry.sizeMeters.length !== 3 ||
        !entry.sizeMeters.every(n => Number.isFinite(n) && n > 0)) throw new Error("cloud-invalid-terrain");
    const mesh: unknown = JSON.parse(raw.toString("utf8"));
    validateStageMesh(mesh);
    return { mesh, size: entry.sizeMeters };
  }
  if (bytes.length < 20 || bytes.toString("ascii", 0, 4) !== "glTF" || bytes.readUInt32LE(4) !== 2 ||
      bytes.readUInt32LE(8) !== bytes.length || bytes.toString("ascii", 16, 20) !== "JSON" ||
      20 + bytes.readUInt32LE(12) > bytes.length) throw new Error("cloud-invalid-glb");
  const metadata = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
  if (!Array.isArray(metadata.buffers) || metadata.buffers.some((buffer: {uri?: unknown}) => buffer.uri !== undefined) ||
      metadata.images?.length || metadata.textures?.length) throw new Error("cloud-glb-external-or-image-resource");
  const manager = new LoadingManager();
  manager.setURLModifier(() => { throw new Error("cloud-glb-external-resource"); });
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
  return compileCinemapMesh(gltf.scene);
}

/** A single append-only command shared by authenticated MCP and the stage window. */
export async function placeCloudAsset(core: Core, raw: unknown, actor: ActorContext,
    isCurrent: () => boolean, fetchAsset = readCloudAsset): Promise<CloudPlaceResult> {
  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success) throw new DxError("input.invalid", { reason: "cloud-placement" });
  const request = parsed.data;
  const { commandId, projectId, branchId, expectedHead, nodeId, sceneId, expectedSceneRevision, position, assetId, taskId } = request;
  if (!isCurrent() || core.projectId !== projectId) throw new DxError("state.stale", { reason: "cloud-project-changed" });
  core.checkDirectorFocus(actor, branchId, nodeId, sceneId);
  // Matching this ID in a durable receipt also checks placement coordinates and original scope.
  const objectId = "cloud-" + digest(JSON.stringify([commandId, projectId, branchId, expectedHead, nodeId, sceneId, expectedSceneRevision, position, assetId, taskId]));
  const receipt = core.read({ kind: "previs.receipt", commandId }) as {
    found: boolean; result?: { ok: boolean; branchId: string; value?: { nodeId: string; sceneId: string; document: StageDocument } };
  };
  if (receipt.found) {
    const result = receipt.result;
    if (result?.ok && result.value?.nodeId === nodeId && result.value.sceneId === sceneId &&
        result.value.document.scenes.find(s => s.sceneId === sceneId)?.objects.some(o => o.id === objectId))
      return { branchId: result.branchId, sceneId, objectId, assetId };
    throw new DxError("idempotency.conflict", { commandId });
  }
  const view = core.view();
  const document = view.nodes.find(node => node.id === nodeId)?.params.document as StageDocument | undefined;
  const scene: SceneDocument | undefined = document?.scenes?.find(s => s.sceneId === sceneId);
  if (!scene || scene.revision !== expectedSceneRevision || view.branchId !== branchId || view.head !== expectedHead)
    throw new DxError("state.stale", { reason: "cloud-target-changed" });
  const { entry, bytes } = await fetchAsset(assetId);
  const { mesh, size } = await decodeCloudMesh(entry, bytes);
  if (!isCurrent()) throw new DxError("state.stale", { reason: "cloud-project-changed" });
  core.checkDirectorFocus(actor, branchId, nodeId, sceneId);
  const { hash } = core.stageMeshes.importMesh(mesh);
  const existing = scene.meshAssets?.find(asset => asset.hash === hash);
  const asset = existing ?? { id: "cloud-mesh-" + hash.slice(7), name: entry.name, hash, source: "Cinemap cloud / " + assetId };
  const object = createObject("box", entry.name, objectId);
  object.assetId = asset.id;
  object.size = size.map(n => Math.max(n, 0.00011)) as Vec3;
  object.transform.position = [position[0], position[1] + object.size[1] / 2, position[2]];
  const result = await core.dispatchStageService({ protocol: PROTOCOL, commandId, projectId, branchId, expectedHead,
    operation: "previs.apply", payload: { nodeId, sceneId, expectedSceneRevision, ...(taskId ? { taskId } : {}),
      operations: [...(existing ? [] : [{ op: "mesh.add", asset }]), { op: "object.add", object }] },
  }, actor, "cinemap");
  if (!result.ok) throw new DxError(result.error.code as ConstructorParameters<typeof DxError>[0], result.error.details);
  return { branchId: result.branchId, sceneId, objectId, assetId };
}
