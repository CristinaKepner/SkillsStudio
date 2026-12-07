import { isRawArchive, localArchiveEntry } from "./archive";
import { matchesOriginalModels, matchesOriginalTemplate } from "./raw-fingerprint";
import { legacyWorkerCode, missingConverter } from "./legacy-runtime";
import { cloudSceneEntries } from "./scene-packages";
import { Worker } from "node:worker_threads";
import { randomUUID } from "node:crypto";
import { DxError, PROTOCOL, type ActorContext } from "@dx/contracts";
import type { Core } from "@dx/local-core";
import type { SceneDocument, StageDocument } from "@dx/previs";
import type { CinemapImportRequest, CinemapImportResult, CinemapProgress } from "../../shared/cinemap";
import type { CinemapPreparedScene, CinemapWorkerInput } from "./worker";
import { getBundledEntry } from "./bundled";

const active = new WeakSet<Core>();
const requests = new WeakMap<Core, Map<string, { key: string; promise: Promise<CinemapImportResult> }>>();
export interface CinemapServiceOptions {
  archiveRoot: string;
  bundledRoot?: string;
  workerFile: string;
  onProgress?: (p: CinemapProgress) => void;
  isCurrent?: () => boolean;
}
function convert(input: CinemapWorkerInput, options: CinemapServiceOptions, legacy: boolean): Promise<CinemapPreparedScene> {
  return new Promise((resolve, reject) => {
    const code = legacy ? legacyWorkerCode() : null;
    if (legacy && !code) throw new Error(missingConverter);
    // eval receives only the checked installation bytes, never a path or script from the archive.
    const worker = new Worker(code ?? options.workerFile, { eval: !!code, execArgv: [], workerData: input, resourceLimits: { maxOldGenerationSizeMb: 2048, maxYoungGenerationSizeMb: 128, stackSizeMb: 16 } });
    let settled = false;
    const finish = (error?: Error, value?: CinemapPreparedScene) => {
      if (settled) return; settled = true; clearTimeout(timer);
      void worker.terminate();
      if (error) reject(error); else resolve(value!);
    };
    const timer = setTimeout(() => finish(new Error("cinemap-conversion-timeout")), 5 * 60_000);
    worker.on("message", (msg: { type: string; progress?: CinemapProgress; result?: CinemapPreparedScene; message?: string }) => {
      if (msg.type === "progress" && msg.progress) options.onProgress?.(msg.progress);
      else if (msg.type === "result" && msg.result) finish(undefined, msg.result);
      else if (msg.type === "error") finish(new Error(msg.message ?? "cinemap-conversion-failed"));
    });
    worker.on("error", finish);
    worker.on("exit", code => { if (!settled) finish(new Error(`cinemap-worker-exit:${code}`)); });
  });
}

/** UI and authenticated MCP requests share this exact atomic, append-only import. */
export function importCinemapScene(core: Core, request: CinemapImportRequest, actor: ActorContext, options: CinemapServiceOptions): Promise<CinemapImportResult> {
  const commandId = request.commandId ?? randomUUID();
  if (!/^[0-9a-f-]{36}$/i.test(commandId)) return Promise.reject(new Error("cinemap-invalid-command-id"));
  let cache = requests.get(core); if (!cache) { cache = new Map(); requests.set(core, cache); }
  const key = JSON.stringify({ ...request, commandId });
  const existing = cache.get(commandId);
  if (existing) return existing.key === key ? existing.promise : Promise.reject(new DxError("idempotency.conflict", { commandId }));
  const promise = perform(core, { ...request, commandId }, actor, options);
  cache.set(commandId, { key, promise });
  if (cache.size > 64) cache.delete(cache.keys().next().value!);
  return promise;
}
async function perform(core: Core, request: CinemapImportRequest & { commandId: string }, actor: ActorContext, options: CinemapServiceOptions): Promise<CinemapImportResult> {
  if (request.projectId !== core.projectId) throw new DxError("state.stale", { reason: "cinemap-project-changed" });
  const receipt = core.read({ kind: "previs.receipt", commandId: request.commandId }) as { found: boolean; result: any };
  if (receipt.found) {
    const value = receipt.result?.value, prior = value?.document?.scenes?.find((scene: SceneDocument) => scene.sceneId === request.commandId) as SceneDocument | undefined;
    if (receipt.result?.ok && value.nodeId === request.nodeId && value.sceneId === request.sceneId && prior?.meshAssets?.every(asset => asset.source === `Cinemap archive / ${request.templateId}`))
      return { sceneId: prior.sceneId, branchId: receipt.result.branchId, templateId: request.templateId, objects: prior.objects.length, meshes: prior.meshAssets.length, warnings: [] };
    throw new DxError("idempotency.conflict", { commandId: request.commandId });
  }
  if (active.has(core)) throw new Error("cinemap-import-already-running");
  const before = core.view(), node = before.nodes.find(node => node.id === request.nodeId);
  const stage = node?.params["document"] as StageDocument | undefined;
  const target = stage?.scenes?.find(scene => scene.sceneId === request.sceneId);
  if (!target || target.revision !== request.expectedSceneRevision ||
    request.branchId !== undefined && request.branchId !== before.branchId || request.expectedHead !== undefined && request.expectedHead !== before.head)
    throw new DxError("state.stale", { reason: "cinemap-target-changed" });
  if (request.source !== undefined && request.source !== "builtin" && request.source !== "archive") throw new Error("cinemap-invalid-source");
  const bundled = request.source !== "archive" && options.bundledRoot ? getBundledEntry(options.bundledRoot, request.templateId) : null;
  const cloud = request.source !== "archive" && !bundled ? cloudSceneEntries.find(row => row.id === request.templateId) : undefined;
  if (request.source === "builtin" && !bundled && !cloud) throw new Error("cinemap-builtin-not-found");
  const entry = bundled ?? cloud ?? (options.archiveRoot ? localArchiveEntry(options.archiveRoot, request.templateId) : null);
  if (!entry) throw new Error("scene-package-template-not-found");
  if (!entry.importable) throw new Error(entry.reason ?? "cinemap-unavailable");
  const raw = !bundled && !cloud && isRawArchive(options.archiveRoot);
  const cloudFallback = raw && !legacyWorkerCode();
  if (cloudFallback && (!cloudSceneEntries.some(row => row.id === request.templateId) ||
      !matchesOriginalTemplate(options.archiveRoot, request.templateId) || !matchesOriginalModels(options.archiveRoot)))
    throw new Error(missingConverter);
  active.add(core);
  try {
    const prepared = await convert({ cloud: !!cloud || cloudFallback, archiveRoot: options.archiveRoot, ...(bundled ? { bundleRoot: options.bundledRoot } : {}),
      templateId: request.templateId, geometryRoot: core.stageMeshes.root, sceneId: request.commandId }, options, raw && !cloudFallback);
    if (options.isCurrent && !options.isCurrent()) throw new DxError("state.stale", { reason: "cinemap-project-changed" });
    const result = await core.dispatchStageService({ protocol: PROTOCOL, projectId: before.projectId, branchId: before.branchId, expectedHead: before.head,
      commandId: request.commandId, operation: "previs.apply", payload: { nodeId: request.nodeId, sceneId: request.sceneId,
        expectedSceneRevision: request.expectedSceneRevision, operations: [{ op: "scene.import", mode: "append", scene: prepared.scene }] } }, actor, "cinemap");
    if (!result.ok) throw new DxError(result.error.code as ConstructorParameters<typeof DxError>[0], result.error.details);
    options.onProgress?.({ stage: "complete", templateId: request.templateId, message: "已导入新场次" });
    return { sceneId: prepared.scene.sceneId, branchId: result.branchId, templateId: request.templateId, ...prepared.stats, warnings: prepared.warnings };
  } catch (error) {
    options.onProgress?.({ stage: "error", templateId: request.templateId, message: error instanceof Error ? error.message : String(error) });
    throw error;
  } finally { active.delete(core); }
}
