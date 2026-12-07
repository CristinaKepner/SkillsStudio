import { checkDirectorStageAccess, checkDirectorCharacterShapes, type DirectorStageFocus } from "./director-stage-access";
import type { TerrainReceipt } from "./terrain-service";
import { PrevisBatchQueue } from "./previs-batch";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  APPROVAL_POLICY_VERSION,
  CommandEnvelope,
  DxError,
  getNodeDef,
  isOperationName,
  micros,
  MVP_RECIPE_PIN,
  newId,
  OPERATIONS,
  OperationPayloads,
  PROTOCOL,
  toFailure,
  yuan,
  type ActorContext,
  type ActorKind,
  type Approval,
  type CanvasView,
  type Command,
  type CommandResult,
  type EventEnvelope,
  type OperationName,
  type OperationPayload,
  type PendingApproval,
  type PlanView,
  type ProjectionUpdate,
  type Quote,
  type ReadQuery,
  type Scope,
  parseMarked,
} from "@dx/contracts";
import type { ContentState } from "@dx/domain";
import { hashOf, inputValues, planRun, type PlanResult } from "@dx/flow";
import { applyReading, checkReading, wiredGuides, type LocalGateway } from "@dx/gateway";
import { AssetStore, type StoredAsset } from "./assets";
import { StageMeshStore } from "./stage-meshes";
import { prepareLegacyScene, readLegacyProp } from "./legacy-props";
import { readModelingMesh } from "./modeling-mesh";
import { EventStore, type NewEvent } from "./eventstore";
import { handleAssetAdopt, handleGraphPatch, handleNodeAdd, handleParamSet, type AssetInfo, type HandlerResult } from "./handlers";
import { acquireWriterLock, projectPaths, readProjectFile, writeProjectFile } from "./project";
import { FORMAT_VERSION, SCHEMA } from "./schema";
import { Db } from "./sqlite";
import { ViewBuilder } from "./view";
import { handlePrevisApply, previsFailure, sceneAt, stageAt } from "./previs";
import { PrevisJobs, type PrevisJob, type PrevisJobUpdate, type PrevisJobSummary } from "./previs-jobs";
import { type StageDocument, scanScenePenetrations, inspectAgentRig, inspectObjectTransforms, createCamera, createObject, createRegion, getPropAsset, legacyPropIds, listMotionAssets, programRangeMetadata } from "@dx/previs";

/**
 * The local core: the only writer of a project. People (through Electron main), the Director and any
 * outside agent (through the MCP socket) call the same `dispatch`; the transport assigns the actor and
 * the catalog's roles are enforced here (operator parity, Reel 07.3). Every change is a command that
 * becomes events in one transaction, or nothing at all.
 */

export const DEFAULT_CAP = yuan(20);
const QUOTE_TTL_MS = 15 * 60_000;
const PLAN_TTL_MS = 15 * 60_000;

export interface CoreOptions {
  gateway: LocalGateway;
  owner?: string;
}

interface StageService { name: "road" | "terrain" | "cinemap"; terrainReceipt?: TerrainReceipt }

interface CachedPlan {
  plan: PlanResult;
  branchId: string;
  head: string;
  intentRevision: number;
  at: number;
}

export type Listener = (u: ProjectionUpdate) => void;

export class Core {
  readonly projectId: string;
  readonly dir: string;
  readonly db: Db;
  readonly store: EventStore;
  readonly assets: AssetStore;
  readonly stageMeshes: StageMeshStore;
  readonly views: ViewBuilder;
  readonly gateway: LocalGateway;
  readonly previsJobs: PrevisJobs;
  readonly previsBatches: PrevisBatchQueue;
  /** Installed by the desktop host. Jobs carry immutable originating scope and scene snapshots. */
  onPrevisJobQueued: ((job: PrevisJob) => void) | null = null;
  onPrevisJobCancelled: ((jobId: string) => void) | null = null;
  private readonly listeners = new Set<Listener>();
  private readonly plans = new Map<string, CachedPlan>();
  private readonly pending = new Map<string, PendingApproval>();
  private readonly releaseLock: () => void;
  private readonly expiredActors = new WeakSet<ActorContext>();
  private readonly stageFocus = new Map<string, DirectorStageFocus>();
  private readonly characterShapeGrants = new Map<string, Set<string>>();
  private chain: Promise<unknown> = Promise.resolve();
  /** Set by the executor; called after a run starts or is cancelled. */
  onRunsChanged: (() => void) | null = null;

  private constructor(dir: string, projectId: string, opts: CoreOptions) {
    this.dir = dir;
    this.projectId = projectId;
    this.gateway = opts.gateway;
    this.releaseLock = acquireWriterLock(dir, opts.owner ?? "core");
    const paths = projectPaths(dir);
    this.db = new Db(paths.db);
    this.db.exec(SCHEMA);
    this.db.run("INSERT OR IGNORE INTO meta (key, value) VALUES ('format', ?)", String(FORMAT_VERSION));
    const format = Number(this.db.get<{ value: string }>("SELECT value FROM meta WHERE key = 'format'")?.value ?? FORMAT_VERSION);
    if (format > FORMAT_VERSION) throw new DxError("input.invalid", { reason: "newer-format", format });
    this.store = new EventStore(this.db, projectId);
    this.assets = new AssetStore(paths.assets);
    this.stageMeshes = new StageMeshStore(join(paths.assets, "geometry"));
    this.views = new ViewBuilder(this.db, this.store);
    this.previsJobs = new PrevisJobs(this);
    this.previsBatches = new PrevisBatchQueue(this);
  }

  /** Create a project folder with its first events: ProjectCreated, the Main branch and a budget cap. */
  static create(dir: string, opts: CoreOptions & { title: string; brief?: string; cap?: number }): Core {
    mkdirSync(dir, { recursive: true });
    const projectId = newId();
    writeProjectFile(dir, { format: "directorx.project/1", projectId, title: opts.title, createdAt: new Date().toISOString(), recipePin: MVP_RECIPE_PIN });
    const core = new Core(dir, projectId, opts);
    const commandId = newId();
    const branchId = newId();
    core.db.tx(() => {
      core.store.beginCommand(commandId, hashOf({ op: "project.create", title: opts.title }), "project.create", "person");
      const [created] = core.store.append(commandId, "person", branchId, null, null, [
        {
          type: "ProjectCreated",
          payload: { recipePin: MVP_RECIPE_PIN, brief: opts.brief?.trim() || opts.title, referenceHashes: [], constraints: { title: opts.title } },
        },
      ]);
      const control = core.store.append(commandId, "person", branchId, null, created!.id, [
        { type: "BranchCreated", payload: { branchId, fromEventId: created!.id, name: "Main" } },
        { type: "BudgetChanged", payload: { cap: micros(opts.cap ?? DEFAULT_CAP.micros), revision: 1 } },
      ]);
      core.store.createBranch(branchId, created!.id, "Main", control.at(-1)!.id);
      core.store.setTip(branchId, created!.id, 1, control.at(-1)!.id);
      core.store.setHead(branchId, created!.id, control.at(-1)!.id);
      core.store.addCheckpoint(branchId, created!.id, "named", "Project created", control.at(-1)!.id);
      core.store.finishCommand(commandId, { ok: true, commandId, projectId, branchId, head: created!.id, cursor: core.store.cursor(), eventIds: [created!.id, ...control.map((e) => e.id)] });
    });
    return core;
  }

  static open(dir: string, opts: CoreOptions): Core {
    const meta = readProjectFile(dir);
    const core = new Core(dir, meta.projectId, opts);
    if (!core.store.head()) throw new DxError("input.invalid", { reason: "project-has-no-head" });
    return core;
  }

  closed = false;

  close(): void {
    if (this.closed) return;
    this.cancelPrevisJobs("Project closed");
    this.closed = true;
    this.listeners.clear();
    this.db.close();
    this.releaseLock();
  }

  // ─── dispatch ──────────────────────────────────────────────────────────────────────────────────────

  /** Commands run one at a time, in arrival order (one writer). */
  bindDirectorFocus(sessionId: string, focus: DirectorStageFocus): void {
    const head = this.store.head()!;
    if (focus.projectId !== this.projectId || focus.branchId !== head.branchId)
      throw new DxError("state.stale", { reason: "director-project-changed" });
    sceneAt(stageAt(this.store.stateAt(head.eventId), focus.nodeId), focus.sceneId);
    this.characterShapeGrants.delete(sessionId);
    this.stageFocus.set(sessionId, { ...focus });
  }

  checkDirectorFocus(actor: ActorContext, branchId: unknown, nodeId: unknown, sceneId: unknown): void {
    if (this.expiredActors.has(actor)) throw new DxError("permission.denied", { reason: "director-turn-ended" });
    const focus = actor.kind === "director" && this.stageFocus.get(actor.sessionId);
    if (focus && (focus.branchId !== branchId || focus.nodeId !== nodeId || focus.sceneId !== sceneId))
      throw new DxError("permission.denied", { reason: "director-stage-focus", nodeId, sceneId });
  }

  /** Resolve consent against the live character on an authenticated, focused Director turn. */
  directorCharacterShapeTarget(actor: ActorContext, scope: DirectorStageFocus, characterId: string) {
    this.checkDirectorFocus(actor, scope.branchId, scope.nodeId, scope.sceneId);
    if (actor.kind !== "director" || !this.stageFocus.has(actor.sessionId))
      throw new DxError("permission.denied", { reason: "character-shape-needs-active-turn" });
    const head = this.store.head()!;
    if (scope.projectId !== this.projectId || scope.branchId !== head.branchId)
      throw new DxError("state.stale", { reason: "director-project-changed" });
    const scene = sceneAt(stageAt(this.store.stateAt(head.eventId), scope.nodeId), scope.sceneId);
    const object = scene.objects.find(item => item.id === characterId && item.kind === "character");
    if (!object) throw new DxError("not.found", { reason: "character-shape-target", objectId: characterId });
    return object;
  }

  /** Trusted host only. Called after the user accepts the named character in the desktop. */
  grantDirectorCharacterShape(actor: ActorContext, scope: DirectorStageFocus, characterId: string): void {
    this.directorCharacterShapeTarget(actor, scope, characterId);
    const grants = this.characterShapeGrants.get(actor.sessionId) ?? new Set<string>();
    grants.add(characterId);
    this.characterShapeGrants.set(actor.sessionId, grants);
  }

  /** A replacement with a reused ID is a new character, even when another client authored it. */
  private forgetReplacedCharacters(op: OperationName, payload: Record<string, unknown>, result: CommandResult): void {
    if (!this.characterShapeGrants.size || !result.ok || !result.eventIds.length) return;
    if (op === "head.move") {
      this.characterShapeGrants.clear();
      return;
    }
    for (const [sessionId, grants] of this.characterShapeGrants) {
      const focus = this.stageFocus.get(sessionId)!;
      if (op === "previs.apply" && payload.nodeId === focus.nodeId && payload.sceneId === focus.sceneId) {
        const { operations } = payload as OperationPayload<"previs.apply">;
        const { document } = result.value as { document: StageDocument };
        const scene = document.scenes.find(item => item.sceneId === focus.sceneId);
        const replacedScene = operations.some(item =>
          item.op === "template.apply" || (item.op === "scene.import" && item.mode !== "append"));
        if (replacedScene || !scene) {
          grants.clear();
        } else {
          for (const id of grants) {
            const recreated = operations.some(item =>
              (item.op === "object.add" && (item.object as { id: string }).id === id) ||
              (item.op === "object.duplicate" && item.newId === id));
            if (recreated || !scene.objects.some(object => object.id === id && object.kind === "character")) grants.delete(id);
          }
        }
      } else if (op === "param.set" && payload.nodeId === focus.nodeId && payload.path === "document") {
        grants.clear();
      } else if (op === "graph.patch") {
        const patches = (payload as OperationPayload<"graph.patch">).patches;
        if (patches.some(item => item.targetId === focus.nodeId &&
            (item.operation === "remove" || item.operation === "add" || Object.hasOwn(item.data.parameters ?? {}, "document"))))
          grants.clear();
      }
      if (!grants.size) this.characterShapeGrants.delete(sessionId);
    }
  }

  releaseDirectorSession(sessionId: string, actors: Iterable<ActorContext>): void {
    for (const actor of actors) this.expiredActors.add(actor);
    this.stageFocus.delete(sessionId);
    this.characterShapeGrants.delete(sessionId);
  }

  dispatch(raw: unknown, actor: ActorContext): Promise<CommandResult> {
    return this.enqueue(raw, actor);
  }

  /** Called only by the app-owned services after validating the high-level request and computing its geometry. */
  dispatchStageService(command: Command, actor: ActorContext, service: StageService["name"], terrainReceipt?: TerrainReceipt): Promise<CommandResult> {
    if (command.operation !== "previs.apply") throw new DxError("input.invalid", { reason: "stage-service-operation" });
    return this.enqueue(command, actor, { name: service, terrainReceipt });
  }

  private enqueue(raw: unknown, actor: ActorContext, service?: StageService): Promise<CommandResult> {
    const next = this.chain.then(() => this.dispatchNow(raw, actor, service));
    this.chain = next.catch(() => undefined);
    return next;
  }

  private async dispatchNow(raw: unknown, actor: ActorContext, service?: StageService): Promise<CommandResult> {
    const commandId = typeof (raw as { commandId?: unknown })?.commandId === "string" ? (raw as { commandId: string }).commandId : newId();
    try {
      if (this.expiredActors.has(actor)) throw new DxError("permission.denied", { reason: "director-turn-ended" });
      const env = CommandEnvelope.safeParse(raw);
      if (!env.success) throw new DxError("input.invalid", { reason: "envelope", issue: summarize(env.error.issues) });
      const cmd = env.data as Command;
      if (!isOperationName(cmd.operation)) throw new DxError("input.invalid", { reason: "unknown-operation", operation: cmd.operation });
      const op = cmd.operation;
      const spec = OPERATIONS[op];
      if (!spec.roles.includes(actor.kind)) throw new DxError("permission.denied", { operation: op, actor: actor.kind }, []);
      if (cmd.projectId !== this.projectId) throw new DxError("not.found", { reason: "project", projectId: cmd.projectId });
      const parsed = OperationPayloads[op].safeParse(cmd.payload);
      if (!parsed.success) throw new DxError("input.invalid", { reason: "payload", operation: op, issue: summarize(parsed.error.issues) });
      const payload = parsed.data as Record<string, unknown>;
      if (op === "previs.apply" || op === "previs.preview" || op === "previs.export")
        this.checkDirectorFocus(actor, cmd.branchId, payload.nodeId, payload.sceneId);
      if (actor.kind === "director" && this.stageFocus.has(actor.sessionId)) {
        if (op === "previs.batch-start") {
          const batch = payload as OperationPayload<"previs.batch-start">;
          for (const shot of batch.shots) this.checkDirectorFocus(actor, cmd.branchId, batch.nodeId, shot.sceneId);
        }
        if (op === "previs.batch-control") {
          const request = payload as OperationPayload<"previs.batch-control">;
          const batch = cmd.branchId && this.previsBatches.status(cmd.branchId, request.nodeId);
          if (!batch || batch.id !== request.batchId) throw new DxError("state.stale", { reason: "shot-queue-changed" });
          for (const shot of batch.items) this.checkDirectorFocus(actor, cmd.branchId, request.nodeId, shot.sceneId);
        }
        if (op === "previs.cancel") {
          const job = this.previsJobs.get(String(payload.jobId));
          this.checkDirectorFocus(actor, job.branchId, job.nodeId, job.sceneId);
        }
        if (op === "previs.apply") {
          const p = payload as OperationPayload<"previs.apply">;
          if (p.operations.some(o => o.op === "scene.reorder" || o.op === "scene.create" && o.afterSceneId !== undefined && o.afterSceneId !== p.sceneId))
            throw new DxError("permission.denied", { reason: "stage-focus-single-scene" });
        }
      }
      const requestHash = hashOf({ operation: op, projectId: cmd.projectId, branchId: cmd.branchId, expectedHead: cmd.expectedHead, payload });

      const prior = this.store.command(cmd.commandId);
      if (prior) {
        if (prior.request_hash !== requestHash) throw new DxError("idempotency.conflict", { commandId: cmd.commandId });
        if (prior.result_json) return JSON.parse(prior.result_json) as CommandResult;
      }

      // Work that cannot run inside a transaction: reading a picked file into the asset store.
      let imported: StoredAsset | null = null;
      if (op === "asset.import") imported = await this.importGranted((payload as OperationPayload<"asset.import">).fileGrantId);

      if (op === "previs.apply" && (payload as OperationPayload<"previs.apply">).operations.some(operation => operation.op === "mesh.edit")) {
        await this.prepareLegacyScene(payload.nodeId as string, payload.sceneId as string);
      }
      const result = this.db.tx(() => this.commit(cmd, op, payload, requestHash, actor, imported, service));
      this.forgetReplacedCharacters(op, payload, result);
      this.publish(spec.content ? "commit" : op.startsWith("run") || op === "render.approve" ? "run" : "commit");
      this.previsBatches.wake();
      if (op === "run.start" || op === "run.cancel") this.onRunsChanged?.();
      if ((op === "previs.preview" || op === "previs.export") && result.ok) {
        const jobId = (result.value as { jobId: string }).jobId;
        this.previsJobs.notify(jobId);
      }
      return result;
    } catch (err) {
      return { ok: false, commandId, error: toFailure(err) };
    }
  }

  private commit(
    cmd: Command,
    op: OperationName,
    payload: Record<string, unknown>,
    requestHash: string,
    actor: ActorContext,
    imported: StoredAsset | null,
    service?: StageService,
  ): CommandResult {
    const head = this.store.head()!;
    const spec = OPERATIONS[op];
    if (spec.content || op === "head.move") {
      if (cmd.branchId !== head.branchId || cmd.expectedHead !== head.eventId)
        throw new DxError("state.stale", { reason: "head-moved", head: head.eventId, branchId: head.branchId });
    }
    const state = this.store.stateAt(head.eventId);
    this.store.beginCommand(cmd.commandId, requestHash, op, actor.kind);

    let content: HandlerResult | null = null;
    let control: NewEvent[] = [];
    let value: unknown;
    const assetInfo = (h: string) => this.assetInfo(h);

    switch (op) {
      case "project.rename": {
        const { title } = payload as OperationPayload<"project.rename">;
        if (title !== state.title) content = {
          events: [{ type: "ProjectRenamed", payload: { title } }],
          checkpoint: { reason: "command", label: "Rename project" },
        };
        value = { title };
        break;
      }
      case "previs.apply": {
        const p = payload as OperationPayload<"previs.apply">;
        const original = actor.kind === "director" && !service
          ? sceneAt(stageAt(state, p.nodeId), p.sceneId, p.expectedSceneRevision) : undefined;
        const grants = this.characterShapeGrants.get(actor.sessionId);
        if (original) checkDirectorStageAccess(original, p.operations, this.stageMeshes,
          this.stageFocus.get(actor.sessionId)?.allowPropModeling, grants);
        const applied = handlePrevisApply(state, p, this.stageMeshes, hash => this.assetInfo(hash)?.mediaType);
        if (original) checkDirectorCharacterShapes(original, sceneAt(applied.document, p.sceneId), p.operations, grants);
        for (const scene of applied.document.scenes) for (const asset of scene.meshAssets ?? []) {
          if (asset.hash !== applied.pendingMesh?.hash) this.stageMeshes.verify(asset.hash);
        }
        if (applied.content) applied.pendingMesh?.save();
        content = applied.content;
        if (applied.content && typeof payload["taskId"] === "string") this.previsJobs.recordTask(String(payload["nodeId"]), String(payload["sceneId"]), payload["taskId"], cmd.commandId, "succeeded", "Scene edit committed");
        value = { nodeId: payload["nodeId"], sceneId: payload["sceneId"], dryRun: payload["dryRun"] === true, document: applied.document, ...(service?.terrainReceipt ? { terrainReceipt: service.terrainReceipt } : {}) };
        break;
      }
      case "previs.preview":
      case "previs.export": {
        const job = this.previsJobs.queue(cmd, payload as OperationPayload<"previs.preview">, op === "previs.preview" ? "preview" : "export");
        const { scene: _snapshot, ...summary } = job;
        value = summary;
        break;
      }
      case "previs.batch-start":
        value = this.previsBatches.start(cmd, payload as OperationPayload<"previs.batch-start">);
        break;
      case "previs.batch-control":
        value = this.previsBatches.control(cmd, payload as OperationPayload<"previs.batch-control">);
        break;
      case "previs.cancel":
        value = this.previsJobs.update((payload as OperationPayload<"previs.cancel">).jobId, { state: "cancelled" });
        break;
      case "node.add":
        content = handleNodeAdd(state, payload as OperationPayload<"node.add">, actor.kind);
        break;
      case "param.set":
        content = handleParamSet(state, payload as OperationPayload<"param.set">, actor.kind);
        break;
      case "graph.patch":
        content = handleGraphPatch(state, payload as OperationPayload<"graph.patch">, actor.kind, assetInfo, (h) => this.views.assetMeta(h));
        break;
      case "asset.adopt": {
        const p = payload as OperationPayload<"asset.adopt">;
        const generated = !!this.db.get("SELECT 1 FROM jobs WHERE output_asset_hash = ?", p.assetHash);
        content = handleAssetAdopt(state, p, assetInfo, generated);
        break;
      }
      case "asset.import": {
        const a = imported!;
        const grantId = (payload as OperationPayload<"asset.import">).fileGrantId;
        content = { events: [], checkpoint: null };
        if (!this.assetInfo(a.hash)) {
          content.events.push({ type: "AssetImported", payload: { assetHash: a.hash, mediaType: a.mediaType, sizeBytes: a.sizeBytes, grantId } });
        } else if (!state.assets[a.hash]) {
          const info = this.assetInfo(a.hash)!;
          content.events.push({ type: "AssetImported", payload: { assetHash: a.hash, mediaType: info.mediaType, sizeBytes: info.sizeBytes, grantId: info.grantId } });
        }
        value = { assetHash: a.hash, mediaType: a.mediaType, width: a.width, height: a.height, durationUs: a.durationUs, name: a.name };
        this.db.run("UPDATE file_grants SET consumed_at = ? WHERE grant_id = ?", new Date().toISOString(), grantId);
        break;
      }
      case "summary.write":
        content = { events: [{ type: "SummaryWritten", payload }], checkpoint: { reason: "command", label: "Summary" } };
        break;
      case "head.move":
        control = this.handleHeadMove(payload as OperationPayload<"head.move">, head);
        break;
      case "checkpoint.name": {
        const p = payload as OperationPayload<"checkpoint.name">;
        const c = this.store.checkpoint(p.checkpointId);
        if (!c) throw new DxError("not.found", { checkpointId: p.checkpointId });
        control = [{ type: "CheckpointNamed", payload: { checkpointId: c.checkpoint_id, eventId: c.event_id, name: p.label } }];
        break;
      }
      case "budget.set": {
        const p = payload as OperationPayload<"budget.set">;
        const b = this.views.budget();
        if (p.expectedRevision !== b.revision) throw new DxError("state.stale", { reason: "budget-revision", revision: b.revision });
        control = [{ type: "BudgetChanged", payload: { cap: p.cap, revision: b.revision + 1 } }];
        break;
      }
      case "run.estimate":
        value = this.handleEstimate(payload as OperationPayload<"run.estimate">, head, state, actor);
        break;
      case "render.approve": {
        const r = this.handleApprove(payload as OperationPayload<"render.approve">, actor);
        control = r.events;
        value = r.approval;
        break;
      }
      case "run.start": {
        const r = this.handleStart(payload as OperationPayload<"run.start">, actor.kind);
        control = r.events;
        value = r.runId;
        break;
      }
      case "run.cancel": {
        const p = payload as OperationPayload<"run.cancel">;
        const run = this.db.get<{ state: string }>("SELECT state FROM runs WHERE run_id = ?", p.runId);
        if (!run) throw new DxError("not.found", { runId: p.runId });
        if (["succeeded", "failed", "cancelled"].includes(run.state)) throw new DxError("state.stale", { reason: "run-finished", state: run.state });
        control = [{ type: "CancelRequested", payload: { runId: p.runId } }];
        break;
      }
      case "project.create":
        throw new DxError("input.invalid", { reason: "project-exists" });
    }

    let newHead = head.eventId;
    let branchId = head.branchId;
    const written: EventEnvelope[] = [];

    if (content && content.events.length) {
      // An edit from an earlier checkpoint opens a branch; the old path is kept, never overwritten (R-S4).
      const branch = this.store.branch(branchId)!;
      if (branch.tip_event_id !== head.eventId) {
        const fresh = newId();
        const n = this.store.branches().length + 1;
        const ev = this.store.append(cmd.commandId, actor.kind, fresh, null, head.eventId, [
          { type: "BranchCreated", payload: { branchId: fresh, fromEventId: head.eventId, name: `Branch ${n}` } },
        ]);
        this.store.createBranch(fresh, head.eventId, `Branch ${n}`, ev[0]!.id);
        written.push(...ev);
        branchId = fresh;
      }
      const evs = this.store.append(cmd.commandId, actor.kind, branchId, head.eventId, null, content.events);
      written.push(...evs);
      const s2 = this.store.advance(head.eventId, evs)!;
      newHead = evs.filter((e) => e.lane === "content").at(-1)!.id;
      this.store.setTip(branchId, newHead, s2.intentRevision, evs.at(-1)!.id);
      if (content.checkpoint) this.store.addCheckpoint(branchId, newHead, content.checkpoint.reason, content.checkpoint.label, evs.at(-1)!.id);
      this.store.setHead(branchId, newHead, evs.at(-1)!.id);
    }
    if (control.length) {
      const evs = this.store.append(cmd.commandId, actor.kind, branchId, null, newHead, control);
      written.push(...evs);
      const queued = evs.find((e) => e.type === "JobQueued");
      if (queued) this.writeRun(queued.id);
      this.applyControl(evs, branchId);
      const h = this.store.head()!;
      newHead = h.eventId;
      branchId = h.branchId;
    }

    const result: CommandResult = {
      ok: true,
      commandId: cmd.commandId,
      projectId: this.projectId,
      branchId,
      head: newHead,
      cursor: this.store.cursor(),
      eventIds: written.map((e) => e.id),
      ...(value !== undefined ? { value } : {}),
    };
    this.store.finishCommand(cmd.commandId, result);
    return result;
  }

  private applyControl(evs: EventEnvelope[], branchId: string): void {
    for (const ev of evs) {
      switch (ev.type) {
        case "HeadMoved": {
          const c = this.store.checkpoint(ev.payload["checkpointId"] as string)!;
          this.store.setHead(c.branch_id, c.event_id, ev.id);
          break;
        }
        case "CheckpointNamed":
          this.store.renameCheckpoint(ev.payload["checkpointId"] as string, ev.payload["name"] as string, "named");
          break;
        case "JobQueued":
        case "RenderApproved":
        case "BudgetChanged":
        case "CancelRequested":
          break;
        default:
          void branchId;
      }
    }
  }

  private handleHeadMove(p: OperationPayload<"head.move">, head: { branchId: string; eventId: string }): NewEvent[] {
    const c = this.store.checkpoint(p.checkpointId);
    if (!c) throw new DxError("not.found", { checkpointId: p.checkpointId });
    return [{ type: "HeadMoved", payload: { checkpointId: c.checkpoint_id, fromHead: head.eventId, toHead: c.event_id } }];
  }

  // ─── runs: plan → estimate (quote) → approve → start ─────────────────────────────────────────────

  plan(scope: Scope, retake = false): PlanView {
    const head = this.store.head()!;
    const s = this.store.stateAt(head.eventId);
    const plan = planRun(s, scope, { retake }, this.views.statusContext(), this.gateway);
    this.plans.set(plan.planFingerprint, { plan, branchId: head.branchId, head: head.eventId, intentRevision: s.intentRevision, at: Date.now() });
    for (const [k, v] of this.plans) if (Date.now() - v.at > PLAN_TTL_MS) this.plans.delete(k);
    return toPlanView(plan);
  }

  private handleEstimate(p: OperationPayload<"run.estimate">, head: { branchId: string; eventId: string }, s: ContentState, actor: ActorContext): Quote {
    const cached = this.plans.get(p.planFingerprint);
    if (!cached) throw new DxError("state.stale", { reason: "plan-unknown" }, ["plan.refresh"]);
    // A head that moved for unrelated reasons (a summary, a node moved) leaves the plan as it was.
    if ((cached.head !== head.eventId || cached.intentRevision !== s.intentRevision) && !this.planStillCurrent(cached.plan))
      throw new DxError("state.stale", { reason: "plan-changed" }, ["plan.refresh"]);
    if (hashOf(cached.plan.scope) !== hashOf(p.scope)) throw new DxError("scope.invalid", { reason: "scope-mismatch" });
    const { plan } = cached;
    if (plan.blocked.length) throw new DxError("input.invalid", { reason: "blocked", nodeId: plan.blocked[0]!.nodeId, cause: plan.blocked[0]!.reason.code, ...plan.blocked[0]!.reason.details });
    if (!plan.steps.length) throw new DxError("input.invalid", { reason: "nothing-to-run" });
    const quote: Quote = {
      id: newId(),
      projectId: this.projectId,
      planFingerprint: plan.planFingerprint,
      priceBookVersion: plan.priceBookVersion,
      estimate: plan.estimate,
      maximum: plan.maximum,
      expiresAt: new Date(Date.now() + QUOTE_TTL_MS).toISOString(),
      scope: plan.scope,
    };
    this.db.run(
      `INSERT INTO quotes (quote_id, plan_fingerprint, plan_json, branch_id, head, intent_revision, estimate_micros, maximum_micros,
         price_book_version, expires_at, created_at, actor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      quote.id,
      plan.planFingerprint,
      JSON.stringify(plan),
      head.branchId,
      head.eventId,
      s.intentRevision,
      plan.estimate.micros,
      plan.maximum.micros,
      plan.priceBookVersion,
      quote.expiresAt,
      new Date().toISOString(),
      actor.kind,
    );
    if (actor.turnId) this.db.run("INSERT INTO quote_agent_context (quote_id, turn_id) VALUES (?,?)", quote.id, actor.turnId);
    return quote;
  }

  private quoteRow(id: string) {
    return this.db.get<{ quote_id: string; plan_fingerprint: string; plan_json: string; branch_id: string; head: string; intent_revision: number; maximum_micros: number; expires_at: string }>(
      "SELECT * FROM quotes WHERE quote_id = ?",
      id,
    );
  }

  /** A person's approval of exactly one quote (render.approve is person-only in the catalog). */
  private handleApprove(p: OperationPayload<"render.approve">, actor: ActorContext): { events: NewEvent[]; approval: Approval } {
    const q = this.quoteRow(p.quote.id);
    if (!q || q.plan_fingerprint !== p.quote.planFingerprint || q.maximum_micros !== p.quote.maximum.micros) throw new DxError("not.found", { reason: "quote", quoteId: p.quote.id });
    if (Date.parse(q.expires_at) < Date.now()) throw new DxError("quote.expired", { quoteId: q.quote_id }, ["plan.refresh"]);
    if (p.policyVersion !== APPROVAL_POLICY_VERSION) throw new DxError("input.invalid", { reason: "policy-version", expected: APPROVAL_POLICY_VERSION });
    const approval: Approval = { id: newId(), quoteId: q.quote_id, planFingerprint: q.plan_fingerprint, grantId: newId(), policyVersion: p.policyVersion };
    this.db.run(
      "INSERT INTO approvals (approval_id, quote_id, plan_fingerprint, grant_id, policy_version, actor, created_at) VALUES (?,?,?,?,?,?,?)",
      approval.id,
      approval.quoteId,
      approval.planFingerprint,
      approval.grantId,
      approval.policyVersion,
      actor.kind,
      new Date().toISOString(),
    );
    const request = this.db.get<{ turn_id: string | null; work_item_id: string | null }>(
      "SELECT turn_id, work_item_id FROM approval_requests WHERE quote_id = ? AND withdrawn_at IS NULL ORDER BY created_at DESC LIMIT 1",
      q.quote_id,
    );
    const quoteContext = this.db.get<{ turn_id: string | null }>("SELECT turn_id FROM quote_agent_context WHERE quote_id = ?", q.quote_id);
    const turnId = request?.turn_id ?? quoteContext?.turn_id ?? actor.turnId ?? null;
    const workItemId = request?.work_item_id ?? null;
    if (turnId || workItemId) this.db.run("INSERT INTO approval_provenance (approval_id, turn_id, work_item_id) VALUES (?,?,?)", approval.id, turnId, workItemId);
    for (const [id, pa] of this.pending) if (pa.quote.id === q.quote_id) this.pending.delete(id);
    return { events: [{ type: "RenderApproved", payload: { approval } }], approval };
  }

  private handleStart(p: OperationPayload<"run.start">, actor: ActorKind): { events: NewEvent[]; runId: string } {
    const r = p.run;
    if (r.projectId !== this.projectId) throw new DxError("not.found", { reason: "project" });
    const q = this.quoteRow(r.quoteId);
    if (!q || q.plan_fingerprint !== r.planFingerprint) throw new DxError("not.found", { reason: "quote", quoteId: r.quoteId });
    if (Date.parse(q.expires_at) < Date.now()) throw new DxError("quote.expired", { quoteId: q.quote_id }, ["plan.refresh"]);
    // A shape-valid approval grants nothing by itself: it must be the stored, unused record.
    const a = this.db.get<{ approval_id: string; quote_id: string; plan_fingerprint: string; grant_id: string; consumed_by_run: string | null }>(
      "SELECT * FROM approvals WHERE approval_id = ?",
      r.approval.id,
    );
    if (!a || a.quote_id !== q.quote_id || a.plan_fingerprint !== r.planFingerprint || a.grant_id !== r.approval.grantId)
      throw new DxError("permission.denied", { reason: "approval" });
    if (a.consumed_by_run) throw new DxError("idempotency.conflict", { reason: "approval-used", runId: a.consumed_by_run });
    const provenance = this.db.get<{ turn_id: string | null; work_item_id: string | null }>("SELECT turn_id, work_item_id FROM approval_provenance WHERE approval_id = ?", a.approval_id);
    // The run starts where the person is now; the quote stays valid while re-planning there gives the same plan.
    const head = this.store.head()!;
    const now = this.store.stateAt(head.eventId);
    if (r.branchId !== head.branchId || r.originHead !== head.eventId || r.intentRevision !== now.intentRevision)
      throw new DxError("state.stale", { reason: "ticket-mismatch" }, ["plan.refresh"]);
    const plan = JSON.parse(q.plan_json) as PlanResult;
    if (q.head !== head.eventId && !this.planStillCurrent(plan)) throw new DxError("state.stale", { reason: "plan-changed" }, ["plan.refresh"]);
    for (const st of plan.steps) this.gateway.assertReady(st.provider);
    // The cap blocks, kindly (R-B2): spent + held + this run's maximum must fit.
    const b = this.views.budget();
    if (b.spent.micros + b.reserved.micros + plan.maximum.micros > b.cap.micros)
      throw new DxError("budget.cap", { cap: b.cap.micros, spent: b.spent.micros, reserved: b.reserved.micros, needed: plan.maximum.micros }, ["budget.raise"]);

    const runId = newId();
    const events: NewEvent[] = [
      { type: "JobQueued", payload: { runId, quoteId: q.quote_id, planFingerprint: q.plan_fingerprint, originHead: head.eventId, intentRevision: now.intentRevision } },
    ];
    // Rows that reference the JobQueued event are written by writeRun once it has an id.
    this.pendingRun = {
      runId,
      plan,
      quote: { quote_id: q.quote_id, plan_fingerprint: q.plan_fingerprint, branch_id: head.branchId, head: head.eventId, intent_revision: now.intentRevision },
      actor,
      approvalId: a.approval_id,
      turnId: provenance?.turn_id ?? null,
      workItemId: provenance?.work_item_id ?? null,
      now: new Date().toISOString(),
    };
    return { events, runId };
  }

  private pendingRun: { runId: string; plan: PlanResult; quote: { quote_id: string; plan_fingerprint: string; branch_id: string; head: string; intent_revision: number }; actor: ActorKind; approvalId: string; turnId: string | null; workItemId: string | null; now: string } | null = null;

  /** Re-plan the same scope at the current head: is it still exactly the plan that was priced? */
  private planStillCurrent(plan: PlanResult): boolean {
    try {
      const head = this.store.head()!;
      const again = planRun(this.store.stateAt(head.eventId), plan.scope, plan.options, this.views.statusContext(), this.gateway);
      return again.planFingerprint === plan.planFingerprint;
    } catch {
      return false;
    }
  }

  /** Called inside the commit after JobQueued exists: the run, its jobs, the outbox intents, the hold. */
  private writeRun(jobQueuedId: string): void {
    const pr = this.pendingRun;
    if (!pr) return;
    this.pendingRun = null;
    const { runId, plan, quote: q, actor, approvalId, turnId, workItemId, now } = pr;
    this.db.run(
      `INSERT INTO runs (run_id, branch_id, origin_head, intent_revision, plan_fingerprint, quote_id, request_key, state, last_event_id,
         scope_json, estimate_micros, maximum_micros, requested_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      runId,
      q.branch_id,
      q.head,
      q.intent_revision,
      q.plan_fingerprint,
      q.quote_id,
      newId(),
      "queued",
      jobQueuedId,
      JSON.stringify(plan.scope),
      plan.estimate.micros,
      plan.maximum.micros,
      actor,
      now,
      now,
    );
    if (turnId || workItemId) this.db.run("INSERT INTO run_provenance (run_id, turn_id, work_item_id) VALUES (?,?,?)", runId, turnId, workItemId);
    plan.steps.forEach((st, i) => {
      const jobId = newId();
      this.db.run(
        `INSERT INTO jobs (job_id, run_id, node_id, input_hash, execution_fingerprint, state, last_event_id, seq, provider, model, step_json,
           estimate_micros, maximum_micros) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        jobId,
        runId,
        st.nodeId,
        st.semanticHash,
        hashOf({ semantic: st.semanticHash, provider: st.provider, model: st.model, request: st.request }),
        "queued",
        jobQueuedId,
        i,
        st.provider,
        st.model,
        JSON.stringify(st),
        st.estimate.micros,
        st.maximum.micros,
      );
      this.db.run(
        "INSERT INTO outbox (outbox_id, caused_by_event_id, request_key, destination, payload_json, state) VALUES (?,?,?,?,?,?)",
        newId(),
        jobQueuedId,
        jobId,
        "gateway",
        JSON.stringify({ jobId, runId }),
        "pending",
      );
    });
    this.db.run("UPDATE approvals SET consumed_by_run = ? WHERE approval_id = ?", runId, approvalId);
    this.db.run(
      "INSERT INTO ledger_entries (entry_id, server_entry_id, run_id, kind, currency, amount_micros, recorded_event_id) VALUES (?,?,?,?,?,?,?)",
      newId(),
      newId(),
      runId,
      "hold",
      "CNY",
      plan.maximum.micros,
      jobQueuedId,
    );
  }

  // ─── pending approvals (a run an agent asked for) ─────────────────────────────────────────────────

  /** An agent asks; only the person approves. Returns the pending request the UI shows. */
  requestApproval(quoteId: string, actor: ActorKind | ActorContext, reason: string, workItemId?: string): PendingApproval {
    const actorKind = typeof actor === "string" ? actor : actor.kind;
    const turnId = typeof actor === "string" ? null : actor.turnId ?? null;
    const q = this.quoteRow(quoteId);
    if (!q) throw new DxError("not.found", { reason: "quote", quoteId });
    if (Date.parse(q.expires_at) < Date.now()) throw new DxError("quote.expired", { quoteId }, ["plan.refresh"]);
    const plan = JSON.parse(q.plan_json) as PlanResult;
    const quote: Quote = {
      id: q.quote_id,
      projectId: this.projectId,
      planFingerprint: q.plan_fingerprint,
      priceBookVersion: plan.priceBookVersion,
      estimate: plan.estimate,
      maximum: plan.maximum,
      expiresAt: q.expires_at,
      scope: plan.scope,
    };
    const pa: PendingApproval = { id: newId(), quote, plan: toPlanView(plan), requestedBy: actorKind, reason: reason.slice(0, 500), createdAt: new Date().toISOString() };
    this.db.run(
      "INSERT INTO approval_requests (request_id, quote_id, turn_id, work_item_id, reason, created_at) VALUES (?,?,?,?,?,?)",
      pa.id,
      quoteId,
      turnId,
      workItemId?.trim() || null,
      pa.reason,
      pa.createdAt,
    );
    this.pending.set(pa.id, pa);
    this.publish("approval");
    return pa;
  }

  declineApproval(id: string): void {
    this.db.run("UPDATE approval_requests SET withdrawn_at = ? WHERE request_id = ? AND withdrawn_at IS NULL", new Date().toISOString(), id);
    this.pending.delete(id);
    this.publish("approval");
  }

  /** Requests still worth showing: unexpired, and still the plan the canvas would run now. */
  pendingApprovals(): PendingApproval[] {
    const head = this.store.head()?.eventId;
    for (const [id, pa] of this.pending) {
      const q = this.quoteRow(pa.quote.id);
      // Priced for a canvas that has since changed: approving it could only fail its ticket check.
      const stale = !q || (q.head !== head && !this.planStillCurrent(JSON.parse(q.plan_json) as PlanResult));
      // Answered: the person approved this quote and its run started (from any client).
      const used = !!this.db.get("SELECT 1 FROM runs WHERE quote_id = ?", pa.quote.id);
      if (Date.parse(pa.quote.expiresAt) < Date.now() || stale || used) this.pending.delete(id);
    }
    return [...this.pending.values()];
  }

  // ─── file grants (host only) ───────────────────────────────────────────────────────────────────────

  /** The host turns a picked file into an opaque grant; the renderer and agents never see the path. */
  registerFileGrant(path: string, kind = "reference"): string {
    const id = newId();
    this.db.run("INSERT INTO file_grants (grant_id, path, kind, created_at) VALUES (?,?,?,?)", id, path, kind, new Date().toISOString());
    return id;
  }

  private async importGranted(grantId: string): Promise<StoredAsset> {
    const g = this.db.get<{ path: string; consumed_at: string | null }>("SELECT path, consumed_at FROM file_grants WHERE grant_id = ?", grantId);
    if (!g) throw new DxError("permission.denied", { reason: "file-grant" });
    if (g.consumed_at) throw new DxError("idempotency.conflict", { reason: "grant-used" });
    const a = await this.assets.importFile(g.path);
    this.db.tx(() => this.registerAsset(a, "import"));
    return a;
  }

  /** Index stored bytes (immutable row). Needs an event to point at: the asset's first import or output. */
  /** `extra`: facts that belong to these bytes, such as the voice a preview take was made with. */
  registerAsset(a: StoredAsset, origin: "import" | "generated", eventId?: string, remote?: { url: string; expiresAt: string } | null, extra?: Record<string, unknown>): void {
    if (this.db.get("SELECT 1 FROM assets WHERE asset_hash = ?", a.hash)) return;
    const reg = eventId ?? this.store.head()!.eventId;
    this.db.run(
      "INSERT INTO assets (asset_hash, byte_count, mime_type, duration_us, metadata_json, registered_event_id) VALUES (?,?,?,?,?,?)",
      a.hash,
      a.sizeBytes,
      a.mime,
      a.durationUs,
      JSON.stringify({ mediaType: a.mediaType, width: a.width, height: a.height, name: a.name, origin, codec: a.codec, ...(extra ?? {}) }),
      reg,
    );
    this.db.run("INSERT INTO asset_locations (asset_hash, relative_path, available, last_verified_at, last_event_id) VALUES (?,?,1,?,?)", a.hash, a.relativePath, new Date().toISOString(), reg);
    if (remote) this.db.run("INSERT OR REPLACE INTO asset_remotes (asset_hash, url, expires_at) VALUES (?,?,?)", a.hash, remote.url, remote.expiresAt);
  }

  assetInfo(hash: string): AssetInfo | undefined {
    const r = this.db.get<{ byte_count: number; metadata_json: string }>("SELECT byte_count, metadata_json FROM assets WHERE asset_hash = ?", hash);
    if (!r) return undefined;
    const m = JSON.parse(r.metadata_json) as { mediaType: AssetInfo["mediaType"] };
    const ev = this.db.get<{ payload_json: string }>("SELECT payload_json FROM events WHERE event_type = 'AssetImported' AND json_extract(payload_json, '$.assetHash') = ? ORDER BY sequence LIMIT 1", hash);
    const grantId = ev ? (JSON.parse(ev.payload_json) as { grantId: string }).grantId : newId();
    return { hash, mediaType: m.mediaType, sizeBytes: r.byte_count, grantId };
  }

  assetPath(hash: string): string | null {
    const r = this.db.get<{ relative_path: string }>("SELECT relative_path FROM asset_locations WHERE asset_hash = ? AND available = 1", hash);
    return r ? this.assets.pathOf(r.relative_path) : null;
  }

  // ─── reads and subscriptions ───────────────────────────────────────────────────────────────────────

  /** Private renderer resource read: immutable job scope, never a general filesystem grant. */
  previsAudio(jobId: string, hash: string): { hash: string; data: string } {
    const job = this.previsJobs.get(jobId);
    if (!job.scene.dialogue?.some(clip => clip.audio?.hash === hash) || this.assetInfo(hash)?.mediaType !== "audio")
      throw new DxError("not.found", { reason: "previs-job-audio", jobId, hash });
    const path = this.assetPath(hash);
    const stat = path ? statSync(path, { throwIfNoEntry: false }) : undefined;
    if (!path || !stat?.isFile() || stat.size > 200 * 1024 * 1024)
      throw new DxError("asset.missing", { reason: "previs-job-audio", hash });
    const bytes = readFileSync(path);
    if (`sha256:${createHash("sha256").update(bytes).digest("hex")}` !== hash)
      throw new DxError("asset.missing", { reason: "previs-job-audio-hash-mismatch", hash });
    return { hash, data: bytes.toString("base64") };
  }

  previsJobUpdate(jobId: string, update: PrevisJobUpdate): PrevisJobSummary { return this.previsJobs.update(jobId, update); }
  finishPrevisJob(jobId: string, file: string): Promise<PrevisJobSummary> { return this.previsJobs.finish(jobId, file); }
  cancelPrevisJobs(reason = "Project closed"): void { this.previsJobs.cancelAll(reason); }

  view(): CanvasView {
    const v = this.views.canvas(this.pendingApprovals());
    // What running each generate node would cost now, from the same planner and price book the run uses.
    const head = this.store.head()!;
    const s = this.store.stateAt(head.eventId);
    const ctx = this.views.statusContext();
    const previsOutputs = new Map(this.previsJobs.list().filter((j) => j.state === "succeeded" && j.outputNodeId).map((j) => [j.outputNodeId!, j]));
    for (const n of v.nodes) {
      if (n.type === "scene.program") n.params = { ...n.params, document: this.previsJobs.withRecords(n.id, stageAt(s, n.id)) };
      const outputSource = previsOutputs.get(n.id);
      if (outputSource) n.previsSource = { jobId: outputSource.jobId, projectId: outputSource.projectId, branchId: outputSource.branchId, head: outputSource.head, nodeId: outputSource.nodeId, sceneId: outputSource.sceneId, revision: outputSource.revision, kind: outputSource.kind,
        ...(outputSource.kind === "export" && outputSource.range ? programRangeMetadata(outputSource.range, outputSource.settings.fps) : {}) };
      if (getNodeDef(n.type)?.exec !== "api" || n.status === "running" || n.status === "queued") continue;
      try {
        const retake = n.status === "ready";
        const plan = planRun(s, { kind: "node", targetIds: [n.id] }, { retake }, ctx, this.gateway);
        const blocked = plan.blocked.find((b) => b.nodeId === n.id) ?? plan.blocked[0];
        if (blocked) n.cannotRun = blocked.reason;
        else if (plan.steps.length) n.price = { estimate: plan.estimate, maximum: plan.maximum, steps: plan.steps.length, retake };
      } catch (err) {
        n.cannotRun = toFailure(err);
      }
    }
    return v;
  }

  private async prepareLegacyScene(nodeId: string, sceneId: string) {
    const state = this.store.stateAt(this.store.head()!.eventId);
    await prepareLegacyScene(sceneAt(stageAt(state, nodeId), sceneId));
  }

  /** Geometry-dependent reads hydrate compatibility data before entering the synchronous core projection. */
  async readForClient(q: ReadQuery | { kind: "run.plan"; scope: Scope; retake?: boolean }) {
    if (q.kind === "previs.legacy-prop") {
      if (q.projectId !== this.projectId) throw new DxError("state.stale", { reason: "previs-project-changed" });
      return readLegacyProp(q.assetId);
    }
    if (q.kind === "previs.diagnostics" || q.kind === "previs.collision-check" || q.kind === "previs.modeling-mesh")
      await this.prepareLegacyScene(q.nodeId, q.sceneId);
    return this.read(q);
  }

  read(q: ReadQuery | { kind: "run.plan"; scope: Scope; retake?: boolean }): unknown {
    switch (q.kind) {
      case "previs.modeling-mesh": {
        const head = this.store.head()!;
        const scene = sceneAt(stageAt(this.store.stateAt(head.eventId), q.nodeId), q.sceneId);
        try {
          return { projectId: this.projectId, branchId: head.branchId, head: head.eventId, nodeId: q.nodeId,
            sceneId: scene.sceneId, revision: scene.revision, ...readModelingMesh(scene, this.stageMeshes, q) };
        } catch (error) {
          throw previsFailure(error);
        }
      }
      case "previs.mesh": {
        if (q.projectId !== this.projectId) throw new DxError("state.stale", { reason: "previs-project-changed" });
        return { projectId: this.projectId, hash: q.hash, mesh: this.stageMeshes.read(q.hash) };
      }
      case "previs.list": {
        const head = this.store.head()!;
        const state = this.store.stateAt(head.eventId);
        return { projectId: this.projectId, branchId: head.branchId, head: head.eventId, nodes: Object.values(state.nodes)
          .filter((n) => n.type === "scene.program" && (!q.nodeId || n.id === q.nodeId))
          .map((n) => ({ nodeId: n.id, title: n.title, scenes: stageAt(state, n.id).scenes.map((s) => ({ sceneId: s.sceneId, revision: s.revision, name: s.name, shots: s.shots.length, regions: s.regions.length, tasks: s.tasks.length })) })) };
      }
      case "previs.read": {
        const head = this.store.head()!;
        const document = this.previsJobs.withRecords(q.nodeId, stageAt(this.store.stateAt(head.eventId), q.nodeId));
        return { projectId: this.projectId, branchId: head.branchId, head: head.eventId, nodeId: q.nodeId, document,
          creationDefaults: { note: "Uncommitted creation payloads with fresh IDs; these are not scene instances until an add operation succeeds.", box: createObject("box"), character: createObject("character", "Performer"), camera: createCamera(), region: createRegion() },
          motionLibrary: listMotionAssets(),
          propLibrary: [...new Set(document.scenes.flatMap(legacyPropIds))].map(id => getPropAsset(id)!),
          assetLibrary: { search: "previs_cloud_assets", place: "previs_place_cloud_asset" },
          ...(q.sceneId ? { scene: sceneAt(document, q.sceneId), jobs: this.previsJobs.list({ nodeId: q.nodeId, sceneId: q.sceneId }) } : {}) };
      }
      case "previs.rig-inspect":
      case "previs.collision-check":
      case "previs.object-inspect": {
        const head = this.store.head()!;
        const scene = sceneAt(stageAt(this.store.stateAt(head.eventId), q.nodeId), q.sceneId);
        const scope = { projectId: this.projectId, branchId: head.branchId, head: head.eventId, nodeId: q.nodeId, sceneId: q.sceneId, revision: scene.revision };
        try {
          if (q.kind === "previs.collision-check") {
            const meshes = q.collisionScope === "self" ? undefined
              : this.stageMeshes.forDiagnostics(scene.meshAssets ?? [], { allowMissing: true });
            return { ...scope, ...scanScenePenetrations(scene, q, meshes) };
          }
          return q.kind === "previs.rig-inspect"
            ? { ...scope, ...inspectAgentRig(scene, q.objectId, q.timeUs, q) }
            : { ...scope, timeUs: q.timeUs, objects: inspectObjectTransforms(scene, q.objectIds, q.timeUs) };
        } catch (error) { throw previsFailure(error); }
      }
      case "previs.diagnostics":
        return this.previsJobs.diagnostics(q.nodeId, q.sceneId, q.timeUs);
      case "previs.batch-status":
        return { projectId: this.projectId, batch: this.previsBatches.status(q.branchId, q.nodeId) };
      case "previs.job-status":
        return { projectId: this.projectId, jobs: this.previsJobs.list(q) };
      case "previs.frame": {
        const job = this.previsJobs.get(q.jobId);
        const path = job.kind === "preview" && job.state === "succeeded" && job.assetHash ? this.assetPath(job.assetHash) : null;
        if (!path || statSync(path).size > 5_000_000) throw new DxError("not.found", { reason: "previs-frame-unavailable", jobId: q.jobId });
        return { data: readFileSync(path).toString("base64"), mimeType: "image/png" };
      }
      case "previs.receipt": {
        const receipt = this.store.command(q.commandId);
        return { commandId: q.commandId, found: !!receipt, result: receipt?.result_json ? JSON.parse(receipt.result_json) : null };
      }
      case "reading.check":
        return this.readingCheck(q.nodeId, q.text);
      case "canvas.view":
        return this.view();
      case "run.plan":
        return this.plan(q.scope, "retake" in q ? !!q.retake : false);
      case "events.page":
        return this.store.page(q.afterSequence, q.limit);
      case "agent.context":
        return this.agentContext();
      case "agent.resolve_reference":
        return this.resolveAgentReference(q.nodeId);
      case "agent.resolve_asset_reference":
        return this.resolveAgentAssetReference(q.assetHash);
      case "agent.resolve_group_reference":
        return this.resolveAgentGroupReference(q.groupId);
    }
  }

  /**
   * How a voice-over's line or a dialogue's script will be read (text typed on the node and wired in, with the
   * reading guides wired into it), or any text on its own: where a voice may misread it, and the text each speech
   * model would be sent. Nothing is spent.
   */
  readingCheck(nodeId?: string, text?: string): Record<string, unknown> {
    const s = this.store.stateAt(this.store.head()!.eventId);
    let words = text ?? "";
    let guides: ReturnType<typeof wiredGuides> = [];
    if (nodeId) {
      const node = s.nodes[nodeId];
      if (!node) throw new DxError("not.found", { nodeId });
      const assets = this.views.statusContext().assets;
      if (node.type === "ref.line") {
        // A line on its own: read with the guides of every voice-over and dialogue it is wired into.
        words = String(node.params["text"] ?? "");
        const fed = Object.values(s.edges).filter((e) => e.source === nodeId).map((e) => e.target);
        guides = [...new Set(fed)].flatMap((id) => wiredGuides(inputValues(s, id, "reading", "ReadingGuide", assets)));
      } else {
        const port = node.type === "gen.dialogue" ? "script" : node.type === "gen.tts" ? "line" : null;
        if (!port) throw new DxError("input.invalid", { reason: "not-spoken", nodeType: node.type });
        const wired = inputValues(s, nodeId, port, "Line", assets).flatMap((v) => (v.type === "Line" && !v.pending ? [v.text] : []));
        words = [...wired, String(node.params[port] ?? "")].filter((t) => t.trim()).join("\n");
        guides = wiredGuides(inputValues(s, nodeId, "reading", "ReadingGuide", assets));
      }
    }
    const sent = (target: "flash" | "pro" | "ttsd") => applyReading(words, guides, target);
    const flash = sent("flash");
    const ttsd = sent("ttsd");
    const marked = parseMarked(words);
    const delivery = {
      marks: marked.spans.map((x) => ({ kind: x.kind, text: marked.text.slice(x.start, x.end), ...(x.value !== undefined ? { value: x.value } : {}) })),
      pauses: marked.pauses.map((x) => ({ after: marked.text.slice(Math.max(0, x.at - 8), x.at), seconds: x.seconds })),
      ...(marked.spans.length
        ? {
            how: "Made on the take: each marked line is voiced as written and once more with short pauses at the marks' edges to find the words, the words are reshaped (pitch kept), and the line is heard back. A dialogue with delivery marks is voiced line by line on MOSS-TTS 1.5 Flash.",
            ...(flash.delivery && !words.includes("\n") ? { markers: flash.delivery.located } : {}),
          }
        : {}),
    };
    return {
      text: words,
      guides: guides.length,
      findings: checkReading(words, guides),
      applied: flash.applied,
      delivery,
      sent: { "moss-tts-1.5-flash": flash.input, "moss-tts-1.0-pro": sent("pro").input, "moss-ttsd-1.0": ttsd.pinyin || flash.delivery ? null : ttsd.input },
      ...(ttsd.pinyin ? { note: "MOSS-TTSD takes no pinyin: a dialogue with pinyin readings is voiced line by line on MOSS-TTS 1.5 Flash." } : {}),
    };
  }

  /** What the Director reads each turn: derived from HEAD, never stored (derive, don't restore). */
  agentContext(): Record<string, unknown> {
    const v = this.view();
    const jobs = new Map(v.runs.flatMap((run) => run.jobs.map((job) => [`${run.id}:${job.nodeId}`, job] as const)));
    const tasks = v.runs.map((run) => {
      const provenance = this.db.get<{ turn_id: string | null; work_item_id: string | null }>("SELECT turn_id, work_item_id FROM run_provenance WHERE run_id = ?", run.id);
      const state = run.state === "succeeded" ? "completed" : run.state === "cancelled" ? "cancelled" : run.state === "failed" ? "failed" : ["queued", "reserved"].includes(run.state) ? "queued" : "running";
      return {
        taskId: run.id,
        state,
        scope: run.scope,
        ...(provenance?.turn_id ? { turnId: provenance.turn_id } : {}),
        ...(provenance?.work_item_id ? { workItemId: provenance.work_item_id } : {}),
        updatedAt: run.updatedAt,
        jobs: run.jobs.map((job) => ({ nodeId: job.nodeId, state: job.state, provider: job.provider, model: job.model, providerTaskId: job.providerTaskId, outputAsset: job.outputAsset, failure: job.failure?.code ?? null })),
        outputs: run.jobs.filter((job) => job.outputAsset).map((job) => ({ nodeId: job.nodeId, assetHash: job.outputAsset })),
      };
    });
    const outputs = v.nodes.flatMap((node) => {
      const takes = node.takes.length
        ? node.takes
        : node.output
          ? [{ assetHash: node.output.assetHash, mediaType: node.output.mediaType, runId: "", provider: "canvas", model: "", semanticHash: "", createdAt: "", seed: null, cost: { currency: "CNY", micros: 0 } }]
          : [];
      return takes.map((take) => ({
        logicalId: node.id,
        recordId: `${node.id}:${take.runId || take.assetHash}`,
        nodeId: node.id,
        assetHash: take.assetHash,
        mediaType: take.mediaType,
        status: node.output?.assetHash === take.assetHash ? "current" : "superseded",
        source: {
          ...(node.previsSource ? { previs: node.previsSource } : {}),
          runId: take.runId || null,
          provider: take.provider,
          model: take.model,
          providerTaskId: jobs.get(`${take.runId}:${node.id}`)?.providerTaskId ?? null,
          ...(() => {
            const runId = take.runId;
            if (!runId) return {};
            const provenance = this.db.get<{ turn_id: string | null; work_item_id: string | null }>("SELECT turn_id, work_item_id FROM run_provenance WHERE run_id = ?", runId);
            return { ...(provenance?.turn_id ? { turnId: provenance.turn_id } : {}), ...(provenance?.work_item_id ? { workItemId: provenance.work_item_id } : {}) };
          })(),
        },
      }));
    });
    return {
      project: { id: v.projectId, title: v.title, brief: v.brief, head: v.head, branchId: v.branchId },
      budget: { capYuan: v.budget.cap.micros / 1e6, spentYuan: v.budget.spent.micros / 1e6, reservedYuan: v.budget.reserved.micros / 1e6 },
      nodes: v.nodes.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title ?? getNodeDef(n.type)?.title.en ?? n.type,
        status: n.status,
        position: n.position,
        params: n.params,
        ...(n.previsSource ? { previsSource: n.previsSource } : {}),
        output: n.output ? { assetHash: n.output.assetHash, mediaType: n.output.mediaType } : null,
        blockedBy: n.blockedBy,
        // Why its last run failed, so the Director can say it (a refusal, a missing key) and not only that it did.
        ...(n.status === "failed" && n.lastFailure ? { failure: { code: n.lastFailure.code, ...(n.lastFailure.details["reason"] ? { reason: n.lastFailure.details["reason"] } : {}), ...(n.lastFailure.details["message"] ? { message: String(n.lastFailure.details["message"]).slice(0, 200) } : {}) } } : {}),
        ...(n.group ? { group: n.group } : {}),
        by: n.createdBy,
      })),
      edges: v.edges.map((e) => ({ id: e.id, from: `${e.source}.${e.sourcePort}`, to: `${e.target}.${e.targetPort}` })),
      // The board (r44): each group with what it is for and who made it (the person's are theirs to change).
      groups: v.groups.map((g) => ({ id: g.id, title: g.title, role: g.role, color: g.color, collapsed: g.collapsed, by: g.createdBy, members: g.members })),
      ...(v.nodes.some((n) => !n.group)
        ? { onNoGroup: v.nodes.filter((n) => !n.group).map((n) => n.id), order: "Some nodes are on no group: put the canvas in order with organize_canvas before building on it." }
        : {}),
      // The timeline: its tracks top to bottom (the first one's pictures in front), and where each piece sits, in seconds.
      timeline: {
        seconds: v.timeline.durationUs / 1e6,
        tracks: v.timeline.tracks.map((t) => ({ id: t.id, title: t.title || t.key, ...(t.key ? { key: t.key } : {}), media: t.media })),
        pieces: v.timeline.items.map((i) => ({ node: i.nodeId, ...(i.linked ? { part: i.part, linked: true } : {}), track: i.trackId, start: i.startUs / 1e6, length: i.durationUs / 1e6, plays: i.clip?.kind ?? null })),
      },
      // What the Director can use: the person's imports, and what the nodes show; not every take and frame ever made.
      assets: Object.values(v.assets)
        .filter((a) => a.origin === "import" || v.nodes.some((n) => n.output?.assetHash === a.hash))
        .map((a) => ({ hash: a.hash, mediaType: a.mediaType, name: a.name, width: a.width, height: a.height, seconds: a.durationUs ? a.durationUs / 1e6 : null, origin: a.origin })),
      tasks,
      outputs,
      recentSummaries: v.summaries.slice(-3).map((s) => s.oneLine),
      pendingApprovals: v.pendingApprovals.map((p) => ({ id: p.id, estimateYuan: p.quote.estimate.micros / 1e6 })),
    };
  }

  /** Resolve one host-supplied live reference by exact id; never fall back to a title or id prefix. */
  resolveAgentReference(nodeId: string): Record<string, unknown> {
    const v = this.view();
    const node = v.nodes.find((candidate) => candidate.id === nodeId);
    if (!node) throw new DxError("not.found", { reason: "stale-reference", nodeId });
    const upstream = v.edges.filter((edge) => edge.target === nodeId).map((edge) => ({ id: edge.source, port: edge.targetPort }));
    const downstream = v.edges.filter((edge) => edge.source === nodeId).map((edge) => ({ id: edge.target, port: edge.sourcePort }));
    return {
      head: v.head,
      reference: {
        sourceNodeId: node.id,
        node: {
          id: node.id,
          type: node.type,
          title: node.title ?? getNodeDef(node.type)?.title.en ?? node.type,
          status: node.status,
          params: node.params,
          ...(node.previsSource ? { previsSource: node.previsSource } : {}),
          output: node.output ? { assetHash: node.output.assetHash, mediaType: node.output.mediaType } : null,
          ...(node.group ? { group: node.group } : {}),
        },
        upstream,
        downstream,
      },
    };
  }

  resolveAgentAssetReference(assetHash: string): Record<string, unknown> {
    const v = this.view();
    const asset = v.assets[assetHash];
    if (!asset) throw new DxError("not.found", { reason: "stale-reference", assetHash });
    return { head: v.head, reference: { kind: "asset", asset } };
  }

  resolveAgentGroupReference(groupId: string): Record<string, unknown> {
    const v = this.view();
    const group = v.groups.find((candidate) => candidate.id === groupId);
    if (!group) throw new DxError("not.found", { reason: "stale-reference", groupId });
    return { head: v.head, reference: { kind: "group", group } };
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  publish(reason: ProjectionUpdate["reason"]): void {
    if (!this.listeners.size) return;
    const view = this.view();
    for (const fn of this.listeners) {
      try {
        fn({ projectId: this.projectId, cursor: view.cursor, reason, view });
      } catch {
        /* a broken subscriber never breaks the core */
      }
    }
  }

  // ─── engine commits (the executor's write path) ───────────────────────────────────────────────────

  /** System writes by the engine actor: they are not commands anyone can send (no UI or agent path). */
  engineCommit<T>(operation: string, fn: (ctx: { commandId: string }) => T): T {
    return this.db.tx(() => {
      const commandId = newId();
      this.store.beginCommand(commandId, hashOf({ operation, commandId }), operation, "engine");
      const out = fn({ commandId });
      this.store.finishCommand(commandId, { ok: true, commandId, operation });
      return out;
    });
  }

  /** Append content events at a branch's tip as the engine; the person's head follows if it was there. */
  engineContent(commandId: string, branchId: string, events: NewEvent[], checkpoint: { reason: "take" | "command"; label: string } | null): EventEnvelope[] {
    const branch = this.store.branch(branchId);
    if (!branch) throw new DxError("not.found", { branchId });
    const head = this.store.head()!;
    const followed = head.branchId === branchId && head.eventId === branch.tip_event_id;
    const evs = this.store.append(commandId, "engine", branchId, branch.tip_event_id, null, events);
    const s = this.store.advance(branch.tip_event_id, evs)!;
    const tip = evs.filter((e) => e.lane === "content").at(-1)!.id;
    this.store.setTip(branchId, tip, s.intentRevision, evs.at(-1)!.id);
    if (checkpoint) this.store.addCheckpoint(branchId, tip, checkpoint.reason, checkpoint.label, evs.at(-1)!.id);
    if (followed) this.store.setHead(branchId, tip, evs.at(-1)!.id);
    return evs;
  }

  engineOperational(commandId: string, branchId: string, events: NewEvent[]): EventEnvelope[] {
    const head = this.store.head()!;
    return this.store.append(commandId, "engine", branchId, null, head.eventId, events);
  }
}

function toPlanView(plan: PlanResult): PlanView {
  return {
    scope: plan.scope,
    planFingerprint: plan.planFingerprint,
    steps: plan.steps.map((s) => ({
      nodeId: s.nodeId,
      nodeType: s.nodeType,
      capability: s.capability,
      provider: s.provider,
      model: s.model,
      semanticHash: s.semanticHash,
      estimate: s.estimate,
      maximum: s.maximum,
      notes: s.notes,
      summary: s.summary,
    })),
    cached: plan.cached,
    blocked: plan.blocked,
    estimate: plan.estimate,
    maximum: plan.maximum,
    priceBookVersion: plan.priceBookVersion,
  };
}

function summarize(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>): string {
  return issues
    .slice(0, 3)
    .map((i) => `${i.path.map(String).join(".") || "(root)"}: ${i.message}`)
    .join("; ")
    .slice(0, 400);
}

export { PROTOCOL };
