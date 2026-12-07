import { dirname, join } from "node:path";
import { Worker } from "node:worker_threads";
import { DxError, PROTOCOL, RoadDrawRequest, RoadPresetsRequest, TerrainCancelRequest, type ActorContext, type CommandResult,
  NativeConstructionRequest, NativeTerrainRequest, TerrainCatalogRequest, TerrainInspectRequest, type TerrainEditScope,
  TerrainApplyRequest, type TerrainApplyResult, type TerrainCancelResult } from "@dx/contracts";
import { hashOf } from "@dx/flow";
import { inspectTerrain, listBrushPresets, makeConstructionStroke, makeTerrainStroke } from "./terrain-commands";
import type { Core } from "./core";
import { applyStageOperations, roadStroke, STAGE_PATH_PRESETS, validateTerrainStroke,
  type PrevisOperation, type TerrainReplaceOperation, type TerrainStroke, type SceneDocument, type StageDocument } from "@dx/previs";

export interface TerrainWorkerInput { scene: SceneDocument; geometryRoot: string; bundleRoot?: string; stroke: TerrainStroke }
export interface TerrainPreparedEdit { operation: TerrainReplaceOperation | null; placement?: PrevisOperation[]; warnings: string[] }

export interface TerrainReceipt { requestHash: string; roadObjectId?: string; createdObjectIds?: string[]; warnings: string[] }
function savedEdit(result: CommandResult | null, request: TerrainEditScope, key: string): TerrainApplyResult {
  const value = result?.ok ? result.value as { document?: StageDocument; terrainReceipt?: TerrainReceipt; roadReceipt?: TerrainReceipt } | undefined : undefined;
  const receipt = value?.terrainReceipt ?? value?.roadReceipt;
  const scene = value?.document?.scenes.find(s => s.sceneId === request.sceneId);
  if (!result?.ok || !scene || !receipt || receipt.requestHash !== key)
    throw new DxError("idempotency.conflict", { commandId: request.commandId });
  return { changed: true, sceneId: scene.sceneId, sceneRevision: scene.revision,
    branchId: result.branchId, head: result.head, objects: scene.objects.length, meshes: scene.meshAssets?.length ?? 0,
    warnings: receipt.warnings, ...(receipt.roadObjectId && {roadObjectId:receipt.roadObjectId}), ...(receipt.createdObjectIds && {createdObjectIds:receipt.createdObjectIds}) };
}

function checked<T>(parsed: { success: true; data: T } | { success: false }, method: string): T {
  if (!parsed.success) throw new DxError("input.invalid", { reason: "invalid-terrain-request", method });
  return parsed.data;
}
interface Entry { key: string; owner: string; cancelOwner: string; scope: TerrainEditScope; controller: AbortController; state: TerrainCancelResult["state"]; promise: Promise<TerrainApplyResult> }
export interface TerrainServiceOptions {
  workerFile: string; bundleRoot?: string; isCurrent(): boolean;
  /** Unit tests may inject a bounded computation; production always uses the worker. */
  run?(input: TerrainWorkerInput, signal: AbortSignal): Promise<TerrainPreparedEdit>;
}
function runWorker(input: TerrainWorkerInput, file: string, signal: AbortSignal): Promise<TerrainPreparedEdit> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new Error("terrain-cancelled")); return; }
    const worker = new Worker(file, { workerData: input, resourceLimits: { maxOldGenerationSizeMb: 1536, maxYoungGenerationSizeMb: 64, stackSizeMb: 16 } });
    let settled = false;
    const finish = (error?: Error, result?: TerrainPreparedEdit) => {
      if (settled) return; settled = true; clearTimeout(timer); signal.removeEventListener("abort", abort);
      void worker.terminate().then(() => { if (error) reject(error); else resolve(result!); }, terminationError => reject(error ?? terminationError));
    };
    const abort = () => finish(new Error("terrain-cancelled"));
    const timer = setTimeout(() => finish(new Error("terrain-computation-timeout")), 120_000);
    signal.addEventListener("abort", abort, { once: true });
    worker.on("message", (message: { type: string; result?: TerrainPreparedEdit; message?: string }) => {
      if (message.type === "result" && message.result) finish(undefined, message.result);
      else if (message.type === "error") finish(new Error(message.message ?? "terrain-computation-failed"));
    });
    worker.on("error", error => finish(error instanceof Error ? error : new Error(String(error))));
    worker.on("exit", code => { if (!settled) finish(new Error(`terrain-worker-exit:${code}`)); });
  });
}

/** One active, cancellable computation; a completed stroke is one ordinary undoable edit. */
export class TerrainEditService {
  private readonly entries = new Map<string, Entry>();
  private active?: Entry;
  private closed = false;
  constructor(private readonly core: Core, private readonly options: TerrainServiceOptions) {}
  async handle(actor: ActorContext, method: string, raw: Record<string, unknown>): Promise<unknown> {
    if (actor.kind === "director" && (method === "terrain.apply" || method === "terrain.cancel"))
      throw new DxError("permission.denied", { reason: "use-native-terrain-tool", method });
    if (method === "terrain.catalog") return listBrushPresets(checked(TerrainCatalogRequest.safeParse(raw), method));
    if (method === "terrain.inspect") {
      const query = checked(TerrainInspectRequest.safeParse(raw), method);
      this.assertProject(query.projectId);
      this.core.checkDirectorFocus(actor, query.branchId, query.nodeId, query.sceneId);
      const view = this.core.view();
      if (query.branchId !== view.branchId) throw new DxError("state.stale", { reason: "terrain-source-changed" });
      const document = view.nodes.find(n => n.id === query.nodeId && n.type === "scene.program")?.params.document as StageDocument | undefined;
      const scene = document?.scenes.find(s => s.sceneId === query.sceneId);
      if (!scene) throw new DxError("not.found", { reason:"terrain-scene-missing" });
      return { projectId:query.projectId, branchId:query.branchId, nodeId:query.nodeId, head:view.head, ...inspectTerrain(scene,this.core.stageMeshes,query) };
    }
    if (method === "terrain.cancel" || method === "brush.cancel") {
      const request = checked(TerrainCancelRequest.safeParse(raw), method); this.assertProject(request.projectId);
      const entry = this.entries.get(request.commandId);
      if (!entry) return { cancelled: false, state: "unknown" } satisfies TerrainCancelResult;
      this.core.checkDirectorFocus(actor, entry.scope.branchId, entry.scope.nodeId, entry.scope.sceneId);
      if (entry.cancelOwner !== (method === "brush.cancel" ? this.cancelOwner(actor) : this.owner(actor))) throw new DxError("input.invalid", { reason: "terrain-request-owner" });
      if (entry.state !== "running") return { cancelled: entry.state === "cancelled", state: entry.state } satisfies TerrainCancelResult;
      entry.state = "cancelled"; entry.controller.abort();
      await Promise.allSettled([entry.promise]);
      return { cancelled: true, state: "cancelled" } satisfies TerrainCancelResult;
    }
    if (method === "road.presets") {
      checked(RoadPresetsRequest.safeParse(raw), method);
      return { units: "metres", presets: STAGE_PATH_PRESETS.filter(p => p.kind === "road") };
    }
    const road = method === "road.draw";
    const external = road || method === "terrain.brush" || method === "construction.edit";
    const edit = this.parseEdit(method, raw);
    const { scope } = edit;
    this.assertProject(scope.projectId);
    this.core.checkDirectorFocus(actor, scope.branchId, scope.nodeId, scope.sceneId);
    // A reconnecting script has a fresh transport session. Keep stable receipts bound to the authenticated role and client.
    const owner = external ? JSON.stringify([actor.kind, actor.id]) : this.owner(actor);
    const key = hashOf({ method, owner, request: raw }), previous = this.entries.get(scope.commandId);
    if (previous) {
      if (previous.key !== key || previous.owner !== owner) throw new DxError("idempotency.conflict", { commandId: scope.commandId });
      return previous.promise;
    }
    const receipt = this.core.read({ kind: "previs.receipt", commandId: scope.commandId }) as { found: boolean; result: CommandResult | null };
    if (receipt.found) {
      if (external) return savedEdit(receipt.result, scope, key);
      throw new DxError("idempotency.conflict", { commandId: scope.commandId, reason: "terrain-command-already-recorded" });
    }
    if (this.active) throw new DxError("runtime.unavailable", { reason: "terrain-edit-already-running" });
    if (this.entries.size >= 128) this.entries.delete(this.entries.keys().next().value!);
    const stroke = edit.stroke(this.current(scope).scene);
    try { validateTerrainStroke(stroke); }
    catch (error) {
      if (!external) throw error;
      throw new DxError("input.invalid", { reason: error instanceof Error ? error.message : "invalid-native-brush" });
    }
    const request: TerrainApplyRequest = { ...scope, stroke };
    const entry: Entry = { key, owner, scope, cancelOwner:external ? this.cancelOwner(actor) : this.owner(actor), controller: new AbortController(), state: "running", promise: null! };
    this.entries.set(scope.commandId, entry); this.active = entry;
    // Defer until the cancellation handle and request cache are fully registered.
    entry.promise = Promise.resolve().then(() => this.perform(request, actor, entry, road, external)).then(result => {
      entry.state = "complete"; return result;
    }, error => { if (entry.state !== "cancelled") entry.state = "failed"; throw error; }).finally(() => { if (this.active === entry) this.active = undefined; });
    return entry.promise;
  }
  private parseEdit(method: string, raw: Record<string, unknown>): { scope: TerrainEditScope; stroke(scene: SceneDocument): TerrainStroke } {
    if (method === "terrain.brush") {
      const { brush, ...scope } = checked(NativeTerrainRequest.safeParse(raw), method);
      return {scope, stroke: scene => makeTerrainStroke(brush, scene, this.core.stageMeshes)};
    }
    if (method === "construction.edit") {
      const { path, ...scope } = checked(NativeConstructionRequest.safeParse(raw), method);
      return {scope, stroke: scene => makeConstructionStroke(path, scene)};
    }
    if (method !== "road.draw" && method !== "terrain.apply") throw new DxError("input.invalid", { reason:"unknown-terrain-method" });
    const { stroke, ...scope } = method === "road.draw" ? this.parseRoad(raw) : checked(TerrainApplyRequest.safeParse(raw), method);
    validateTerrainStroke(stroke);
    return { scope, stroke: () => structuredClone(stroke) };
  }
  private cancelOwner(actor: ActorContext): string {
    return actor.kind === "integration" ? JSON.stringify([actor.kind, actor.id]) : this.owner(actor);
  }
  private parseRoad(raw: Record<string, unknown>): TerrainApplyRequest {
    const { presetId, points, width, fitRoadbed, openWalls, roadOffset, ...scope } = checked(RoadDrawRequest.safeParse(raw), "road.draw");
    if (fitRoadbed === false && roadOffset)
      throw new DxError("input.invalid", { reason: "road-offset-requires-grading" });
    return { ...scope, stroke: roadStroke({ presetId, points, width, fitRoadbed, openWalls, roadOffset }) };
  }
  private owner(actor: ActorContext): string { return JSON.stringify([actor.kind, actor.id, actor.sessionId]); }
  private assertProject(projectId: string): void {
    if (this.closed || !this.options.isCurrent() || projectId !== this.core.projectId) throw new DxError("state.stale", { reason: "terrain-project-changed" });
  }
  private current(request: TerrainEditScope): { document: StageDocument; scene: SceneDocument } {
    this.assertProject(request.projectId);
    const view = this.core.view();
    if (view.head !== request.expectedHead || view.branchId !== request.branchId) throw new DxError("state.stale", { reason: "terrain-source-changed" });
    const document = view.nodes.find(n => n.id === request.nodeId && n.type === "scene.program")?.params.document as StageDocument | undefined;
    const scene = document?.scenes.find(s => s.sceneId === request.sceneId);
    if (!scene || scene.revision !== request.expectedSceneRevision) throw new DxError("state.stale", { reason: "terrain-scene-changed" });
    return { document: document!, scene };
  }
  private async perform(request: TerrainApplyRequest, actor: ActorContext, entry: Entry, road: boolean, external: boolean): Promise<TerrainApplyResult> {
    const { document, scene } = this.current(request);
    if (entry.controller.signal.aborted) throw new Error("terrain-cancelled");
    const input = { scene: structuredClone(scene), geometryRoot: this.core.stageMeshes.root,
      bundleRoot: this.options.bundleRoot ?? join(dirname(this.options.workerFile), "cinemap"), stroke: request.stroke };
    const result = await (this.options.run?.(input, entry.controller.signal) ?? runWorker(input, this.options.workerFile, entry.controller.signal));
    if (entry.controller.signal.aborted) throw new Error("terrain-cancelled");
    this.current(request);
    const operations = result.placement ?? (result.operation ? [result.operation] : []);
    if (road && !operations.length) throw new DxError("input.invalid", { reason: "road-path-too-short" });
    if (!operations.length) return { changed: false, sceneRevision: scene.revision, sceneId: scene.sceneId, branchId: request.branchId, head: request.expectedHead,
      objects: scene.objects.length, meshes: scene.meshAssets?.length ?? 0, warnings: result.warnings };
    const candidate = applyStageOperations(document, scene.sceneId, operations).scenes.find(s => s.sceneId === scene.sceneId)!;
    const roadObjectId = road ? candidate.objects.find(object => object.stagePath?.presetId === request.stroke.prefabId &&
      !scene.objects.some(previous => previous.id === object.id))?.id : undefined;
    if (road && !roadObjectId) throw new DxError("input.invalid", { reason: "road-path-too-short" });
    entry.state = "committing";
    const command = { protocol: PROTOCOL, projectId: request.projectId, branchId: request.branchId,
      expectedHead: request.expectedHead, commandId: request.commandId, operation: "previs.apply", payload: { nodeId: request.nodeId,
        sceneId: scene.sceneId, expectedSceneRevision: scene.revision, operations } };
    const beforeIds = new Set(scene.objects.map(o => o.id));
    const createdObjectIds = external && !road ? candidate.objects.filter(o => !beforeIds.has(o.id)).map(o => o.id) : undefined;
    const receipt = external ? {requestHash:entry.key, roadObjectId, createdObjectIds, warnings:result.warnings} : undefined;
    const committed = await this.core.dispatchStageService(command, actor, road ? "road" : "terrain", receipt);
    if (!committed.ok) throw new DxError(committed.error.code as ConstructorParameters<typeof DxError>[0], committed.error.details);
    return { changed: true, sceneRevision: candidate.revision, ...(roadObjectId ? {roadObjectId} : {}), ...(createdObjectIds && {createdObjectIds}), sceneId: scene.sceneId, branchId: committed.branchId, head: committed.head,
      objects: candidate.objects.length, meshes: candidate.meshAssets?.length ?? 0, warnings: result.warnings };
  }
  async close(): Promise<void> {
    this.closed = true;
    const entry = this.active;
    if (entry?.state === "running") { entry.state = "cancelled"; entry.controller.abort(); }
    if (entry) await Promise.allSettled([entry.promise]);
  }
}
