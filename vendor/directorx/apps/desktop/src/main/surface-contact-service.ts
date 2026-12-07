import { getPropAsset } from "@dx/previs";
import { readLegacyProp } from "@dx/local-core";
import { Worker } from "node:worker_threads";
import { DxError, SurfaceContactRequest, type ActorContext, type SurfaceContactReport } from "@dx/contracts";
import type { Core } from "@dx/local-core";
import type { SceneDocument, StageMeshData } from "@dx/previs";
import type { SurfaceContactInput } from "./surface-contact-worker";

const active = new WeakSet<Core>();
type Measurement = Pick<SurfaceContactReport, "toleranceM" | "samples">;

function measure(workerFile: string, input: SurfaceContactInput): Promise<Measurement> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerFile, { workerData: input });
    const timeout = setTimeout(() => {
      void worker.terminate();
      reject(new Error("surface-check-timeout"));
    }, 25_000);
    worker.once("message", (reply: { result: Measurement } | { error: string }) => {
      clearTimeout(timeout);
      if ("result" in reply) resolve(reply.result);
      else reject(new Error(reply.error));
    });
    worker.once("error", error => { clearTimeout(timeout); reject(error); });
    worker.once("exit", code => {
      clearTimeout(timeout);
      reject(new Error(`surface-worker-exit:${code}`));
    });
  });
}

export async function checkSurfaceContact(core: Core, actor: ActorContext, params: unknown, workerFile: string): Promise<SurfaceContactReport> {
  const parsed = SurfaceContactRequest.safeParse(params);
  if (!parsed.success) throw new DxError("input.invalid", { reason: "invalid-surface-contact", issues: parsed.error.issues });
  const request = parsed.data;
  const { projectId, branchId, nodeId, sceneId, expectedSceneRevision, actorId, sourcePart, target, shotId, timesUs } = request;
  core.checkDirectorFocus(actor, branchId, nodeId, sceneId);
  const query = { kind: "previs.read" as const, nodeId, sceneId };
  const scope = core.read(query) as { projectId: string; branchId: string; head: string; scene: SceneDocument };
  if (projectId !== scope.projectId || branchId !== scope.branchId || expectedSceneRevision !== scope.scene.revision)
    throw new DxError("state.stale", { reason: "surface-contact-scene-changed" });
  if (scope.scene.objects.find(object => object.id === actorId)?.kind !== "character")
    throw new DxError("input.invalid", { reason: "surface-source-character-required", actorId });
  const shot = shotId ? scope.scene.shots.find(item => item.id === shotId) : undefined;
  if (shotId && (!shot || timesUs.some(timeUs => timeUs < shot.inUs || timeUs >= shot.outUs)))
    throw new DxError("input.invalid", { reason: "surface-time-outside-shot", shotId });
  const meshes = new Map<string, StageMeshData>();
  if (target.kind === "object") {
    const counterpart = scope.scene.objects.find(object => object.id === target.objectId);
    if (!counterpart || counterpart.kind === "group" || (target.part && counterpart.kind !== "character"))
      throw new DxError("input.invalid", { reason: "invalid-surface-target", objectId: target.objectId });
    if (target.objectId === actorId && (!target.part || target.part === "body" || target.part === sourcePart))
      throw new DxError("input.invalid", { reason: "choose-different-self-surface", actorId, sourcePart });
    const descriptor = scope.scene.meshAssets?.find(asset => asset.id === counterpart.assetId);
    if (counterpart.assetId && getPropAsset(counterpart.assetId)) meshes.set(counterpart.assetId, await readLegacyProp(counterpart.assetId));
    if (descriptor) {
      try {
        const asset = core.read({ kind: "previs.mesh", projectId, hash: descriptor.hash }) as { mesh: StageMeshData };
        meshes.set(descriptor.id, asset.mesh);
      } catch {
        // The sampler reports the selected mesh as missing; never substitute primitive geometry.
      }
    }
  }
  if (active.has(core)) throw new DxError("runtime.unavailable", { reason: "surface-check-already-running" });
  active.add(core);
  let result: Measurement;
  try {
    result = await measure(workerFile, { scene: scope.scene, request, meshes });
  } catch (error) {
    throw new DxError("runtime.unavailable", { reason: error instanceof Error ? error.message : "surface-check-failed" });
  } finally {
    active.delete(core);
  }
  core.checkDirectorFocus(actor, branchId, nodeId, sceneId);
  const current = core.read(query) as typeof scope;
  if (current.branchId !== branchId || current.head !== scope.head || current.scene.revision !== expectedSceneRevision)
    throw new DxError("state.stale", { reason: "surface-contact-scene-changed" });
  return { projectId, branchId, head: scope.head, nodeId, sceneId, revision: expectedSceneRevision,
    actorId, sourcePart, target, ...(shotId && { shotId }), ...result };
}
