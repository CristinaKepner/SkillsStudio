import { mkdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { writeStructuredPackage, verifyPrevisAudio, readPrevisProxyReport, type PrevisProxyReport, type PrevisPackageReport } from "./previs-package";
import {
  DxError,
  newId,
  type Command,
  type OperationPayload,
} from "@dx/contracts";
import { hashOf } from "@dx/flow";
import {
  diagnoseScene,
  takeSlate,
  type TakeSlate,
  planMotionReplan,
  frameCount,
  PrevisError,
  resolveProgramRange,
  programRangeMetadata,
  validateScene,
  withSceneTimeline,
  effectiveCharacterSkeleton,
  type ExportSettings,
  type ProgramFrameRange,
  type SceneDocument,
  type MotionReplanRequest,
  type StageDocument,
  type TaskReceipt,
} from "@dx/previs";
import type { Core } from "./core";
import type { NewEvent } from "./eventstore";
import { sceneAt, stageAt } from "./previs";
import { writeReconstructionBundle } from "./previs-reconstruction-bundle";
import { verifyPrevisVideo } from "./previs-encode";

export type PrevisJobState =
  "queued" | "rendering" | "succeeded" | "failed" | "cancelled";
export interface PrevisJob {
  slate?: TakeSlate;
  shotId?: string;
  jobId: string;
  commandId: string;
  projectId: string;
  branchId: string;
  head: string;
  nodeId: string;
  sceneId: string;
  revision: number;
  scene: SceneDocument;
  /** An unsaved candidate, evaluated from the frozen source revision. */
  motionReplan?: MotionReplanRequest;
  kind: "preview" | "export";
  format?: "video" | "audio" | "package" | "reconstruction-bundle";
  timelineNormalizedFromLegacy?: boolean;
  baselineHead?: string;
  baselineSource?: "explicit" | "previous-scene-revision";
  baselineScene?: SceneDocument;
  outputDirectory?: string;
  outputFile?: string;
  packageReport?: PrevisPackageReport;
  packageSummary?: { keyframeRecords: number; sampleRecords: number; anchorCount: number; frameCount: number };
  frame?: number;
  timeUs?: number;
  cameraId?: string;
  settings: ExportSettings;
  /** Omitted only on previews and persisted jobs created by older app versions. */
  range?: ProgramFrameRange;
  state: PrevisJobState;
  progress: number;
  createdAt: string;
  updatedAt: string;
  assetHash?: string;
  outputNodeId?: string;
  error?: string;
  taskId?: string;
}
export interface PrevisJobUpdate {
  state: "rendering" | "failed" | "cancelled";
  progress?: number;
  error?: string;
}
export type PrevisJobSummary = Omit<PrevisJob, "scene" | "baselineScene"> & { missingCount?: number };
const terminal = (job: PrevisJob) =>
  ["succeeded", "failed", "cancelled"].includes(job.state);

/** Persisted local jobs, frozen at submission. Only the host executor can publish a completion. */
export class PrevisJobs {
  private readonly legacySlates = new Map<string, TakeSlate>();

  constructor(private readonly core: Core) {
    core.db.exec(
      "CREATE TABLE IF NOT EXISTS previs_jobs (job_id TEXT PRIMARY KEY, command_id TEXT NOT NULL UNIQUE, node_id TEXT NOT NULL, scene_id TEXT NOT NULL, job_json TEXT NOT NULL CHECK(json_valid(job_json)))",
    );
    core.db.exec(
      "CREATE TABLE IF NOT EXISTS previs_task_receipts (command_id TEXT PRIMARY KEY, node_id TEXT NOT NULL, scene_id TEXT NOT NULL, receipt_json TEXT NOT NULL CHECK(json_valid(receipt_json)))",
    );
    for (const job of this.all())
      if (!terminal(job))
        this.store({
          ...job,
          state: "failed",
          error: "Application stopped before this job completed",
          updatedAt: new Date().toISOString(),
        });
  }

  private store(job: PrevisJob): void {
    this.core.db.run(
      "INSERT INTO previs_jobs (job_id,command_id,node_id,scene_id,job_json) VALUES (?,?,?,?,?) ON CONFLICT(job_id) DO UPDATE SET job_json=excluded.job_json",
      job.jobId,
      job.commandId,
      job.nodeId,
      job.sceneId,
      JSON.stringify(job),
    );
  }

  get(jobId: string): PrevisJob {
    const row = this.core.db.get<{ job_json: string }>(
      "SELECT job_json FROM previs_jobs WHERE job_id = ?",
      jobId,
    );
    if (!row) throw new DxError("not.found", { reason: "previs-job", jobId });
    return JSON.parse(row.job_json) as PrevisJob;
  }

  all(): PrevisJob[] {
    return this.core.db
      .all<{ job_json: string }>(
        "SELECT job_json FROM previs_jobs ORDER BY rowid",
      )
      .map((r) => JSON.parse(r.job_json) as PrevisJob);
  }

  list(
    filter: { jobId?: string; nodeId?: string; sceneId?: string } = {},
  ): PrevisJobSummary[] {
    return (filter.jobId ? [this.get(filter.jobId)] : this.all())
      .filter(
        (j) =>
          (!filter.nodeId || j.nodeId === filter.nodeId) &&
          (!filter.sceneId || j.sceneId === filter.sceneId),
      )
      .map(({ scene, baselineScene: _baseline, ...job }) => {
        if (!job.slate && job.state === "succeeded" && job.assetHash) {
          let slate = this.legacySlates.get(job.jobId);
          if (!slate) {
            slate = takeSlate(scene, job);
            this.legacySlates.set(job.jobId, slate);
          }
          job.slate = slate;
        }
        return { ...job, ...(job.packageReport ? { missingCount: job.packageReport.missing.length } : {}) };
      });
  }

  recordTask(
    nodeId: string,
    sceneId: string,
    taskId: string,
    commandId: string,
    state: TaskReceipt["state"],
    detail: string,
  ): void {
    const receipt: TaskReceipt = {
      taskId,
      commandId,
      state,
      at: new Date().toISOString(),
      detail,
    };
    this.core.db.run(
      "INSERT OR IGNORE INTO previs_task_receipts (command_id,node_id,scene_id,receipt_json) VALUES (?,?,?,?)",
      commandId,
      nodeId,
      sceneId,
      JSON.stringify(receipt),
    );
  }

  /** Executor records are persisted separately from editable content, and cannot be overwritten by edits/undo. */
  withRecords(nodeId: string, document: StageDocument): StageDocument {
    const copy = structuredClone(document);
    for (const scene of copy.scenes) {
      scene.exports = this.list({ nodeId, sceneId: scene.sceneId }).map(
        (j) => ({
          jobId: j.jobId, createdAt: j.createdAt,
          ...(j.slate ? { slate: j.slate } : {}),
          sceneId: j.sceneId,
          revision: j.revision,
          state: j.state,
          kind: j.kind,
          ...(j.format ? { format: j.format } : {}),
          progress: j.progress,
          ...(j.packageReport ? { missingCount: j.packageReport.missing.length } : {}),
          ...(j.outputFile ? { outputFile: j.outputFile } : {}),
          ...(j.outputDirectory ? { outputDirectory: j.outputDirectory } : {}),
          ...(j.range ? { range: j.range, fps: j.settings.fps } : {}),
          ...(j.assetHash ? { assetHash: j.assetHash } : {}),
          ...(j.error ? { error: j.error } : {}),
        }),
      );
      scene.receipts = this.core.db
        .all<{ receipt_json: string }>(
          "SELECT receipt_json FROM previs_task_receipts WHERE node_id=? AND scene_id=? ORDER BY rowid",
          nodeId,
          scene.sceneId,
        )
        .map((r) => JSON.parse(r.receipt_json) as TaskReceipt);
    }
    return copy;
  }

  queue(
    command: Pick<Command,"commandId"|"branchId"|"expectedHead">,
    p: OperationPayload<"previs.preview"> | OperationPayload<"previs.export">,
    kind: "preview" | "export",
    frozenBatch?: { eventId: string; branchId: string },
  ): PrevisJob {
    // A local batch pins its original immutable checkpoint; later scene edits do not change an outstanding shot.
    const current = frozenBatch ?? this.core.store.head()!;
    if (
      command.branchId !== current.branchId ||
      command.expectedHead !== current.eventId
    )
      throw new DxError("state.stale", {
        reason: "head-moved",
        head: current.eventId,
        branchId: current.branchId,
      });
    const document = stageAt(
      this.core.store.stateAt(current.eventId),
      p.nodeId,
    );
    let scene = structuredClone(
      sceneAt(document, p.sceneId, p.expectedSceneRevision),
    );
    if (kind === "preview" && "motionReplan" in p && p.motionReplan)
      scene = planMotionReplan(scene, p.motionReplan).scene;
    if (p.taskId && !scene.tasks.some((t) => t.id === p.taskId))
      throw new DxError("not.found", {
        reason: "previs-task",
        sceneId: p.sceneId,
        taskId: p.taskId,
      });
    const format = kind === "export" && "format" in p ? p.format ?? "video" : "video";
    const timelineNormalizedFromLegacy = (format === "package" || format === "audio") && scene.timelineMode !== "scene";
    // New outputs use the same unified scene clock presented by the editor, including legacy projects.
    if (format === "package" || format === "audio") scene = withSceneTimeline(scene);
    const shotId = "shotId" in p ? p.shotId : undefined;
    const isolated = shotId ? scene.shots.find(s => s.id === shotId) : undefined;
    if (shotId && (!isolated || kind !== "export" || format !== "video" || ("range" in p && p.range)))
      throw new DxError("input.invalid", { reason: "invalid-isolated-shot", shotId });
    if (isolated) scene = withSceneTimeline(scene);
    const explicitBaseline = "baselineHead" in p ? p.baselineHead : undefined;
    if (explicitBaseline && format !== "package")
      throw new DxError("input.invalid", { reason: "previs-baseline-requires-package" });
    let baselineScene: SceneDocument | undefined, baselineHead: string | undefined;
    if (format === "package") {
      if (explicitBaseline) {
        if (!this.core.store.isAncestor(explicitBaseline, current.eventId) || explicitBaseline === current.eventId)
          throw new DxError("input.invalid", { reason: "previs-baseline-must-be-prior-ancestor" });
        baselineScene = structuredClone(sceneAt(stageAt(this.core.store.stateAt(explicitBaseline), p.nodeId), p.sceneId));
        baselineHead = explicitBaseline;
      } else {
        // Content heads also include exports and unrelated edits; only a different revision is a baseline.
        for (const ancestor of this.core.store.ancestry(current.eventId).slice(0, -1).reverse()) {
          try {
            const candidate = sceneAt(stageAt(this.core.store.stateAt(ancestor.id), p.nodeId), p.sceneId);
            if (candidate.revision !== scene.revision) {
              baselineScene = structuredClone(candidate); baselineHead = ancestor.id; break;
            }
          } catch { /* The node or scene did not yet exist. */ }
        }
      }
    }
    if (baselineScene) baselineScene = withSceneTimeline(baselineScene);
    const settings = p.settings ?? scene.exportSettings;
    validateScene({ ...scene, exportSettings: settings });
    const frames = frameCount(scene, settings.fps);
    if ((kind === "export" && !frames) || frames > 216_000)
      throw new DxError("input.invalid", {
        reason: "previs-no-playable-shots-or-limit",
        frames,
      });
    let range: ProgramFrameRange | undefined;
    if (kind === "export") {
      try {
        const boundary = (us: number) => Math.ceil(us * settings.fps / 1e6 - 1e-9);
        range = resolveProgramRange(scene, isolated ? { startFrame: boundary(isolated.inUs), endFrame: boundary(isolated.outUs) }
          : "range" in p ? p.range : undefined, settings.fps);
      } catch (error) {
        if (error instanceof PrevisError)
          throw new DxError("input.invalid", { reason: error.reason, ...error.details });
        throw error;
      }
    }
    if ((format === "audio" || format === "package" || format === "reconstruction-bundle") && range && (range.endFrame - range.startFrame) / settings.fps > 600)
      throw new DxError("input.invalid", { reason: "previs-audio-package-range-limit", maxSeconds: 600 });
    if (format === "package" && range) {
      const count = range.endFrame - range.startFrame;
      if (count > 18_000 || count * scene.objects.length > 60_000)
        throw new DxError("input.invalid", { reason: "previs-pose-record-limit", maxRecords: 60_000, maxFrames: 18_000 });
      const joints = scene.objects.reduce((sum, object) => sum + (effectiveCharacterSkeleton(object)?.joints.length ?? 0), 0);
      if (count * joints > 500_000)
        throw new DxError("input.invalid", { reason: "previs-joint-record-limit", maxRecords: 500_000 });
    }
    const timeUs = "timeUs" in p ? p.timeUs : undefined;
    const cameraId = "cameraId" in p ? p.cameraId : undefined;
    const frame = timeUs === undefined ? ("frame" in p ? (p.frame ?? 0) : 0) : undefined;
    if (kind === "preview" && frame !== undefined && frame >= Math.max(1, frames))
      throw new DxError("input.invalid", {
        reason: "previs-frame-range",
        frame,
        frames,
      });
    const sample = { ...(timeUs === undefined ? { frame } : { timeUs }), ...(cameraId ? { cameraId } : {}) };
    const slate = takeSlate(scene, { kind, settings, range, ...sample, shotId });
    const now = new Date().toISOString();
    const job: PrevisJob = {
      jobId: newId(),
      commandId: command.commandId,
      projectId: this.core.projectId,
      branchId: current.branchId,
      head: current.eventId,
      nodeId: p.nodeId,
      sceneId: scene.sceneId,
      revision: scene.revision,
      scene, slate, ...(isolated ? { shotId } : {}),
      ...(kind === "preview" && "motionReplan" in p && p.motionReplan ? { motionReplan: structuredClone(p.motionReplan) } : {}),
      kind,
      ...(kind === "export" ? { format, ...(timelineNormalizedFromLegacy ? { timelineNormalizedFromLegacy: true } : {}) } : {}),
      ...(baselineScene ? { baselineScene, baselineHead, baselineSource: explicitBaseline ? "explicit" as const : "previous-scene-revision" as const } : {}),
      ...(kind === "preview" ? sample : {}),
      settings: structuredClone(settings),
      ...(range ? { range } : {}),
      state: "queued",
      progress: 0,
      createdAt: now,
      updatedAt: now,
      ...(p.taskId ? { taskId: p.taskId } : {}),
    };
    this.store(job);
    return job;
  }

  notify(jobId: string): void {
    const job = this.get(jobId);
    if (job.state !== "queued") return;
    if (!this.core.onPrevisJobQueued) {
      this.update(jobId, {
        state: "failed",
        error: "Open this project in DirectorX to render 3D frames",
      });
      return;
    }
    try {
      this.core.onPrevisJobQueued(structuredClone(job));
    } catch (error) {
      this.update(jobId, { state: "failed", error: String(error) });
    }
  }

  update(jobId: string, update: PrevisJobUpdate): PrevisJobSummary {
    const job = this.get(jobId);
    if (terminal(job)) return this.list({ jobId })[0]!;
    const progress =
      update.progress === undefined
        ? job.progress
        : Math.max(0, Math.min(1, update.progress));
    this.core.db.tx(() => {
      this.store({
        ...job,
        ...update,
        progress,
        updatedAt: new Date().toISOString(),
      });
      if (
        job.taskId &&
        (update.state === "failed" || update.state === "cancelled")
      )
        this.recordTask(
          job.nodeId,
          job.sceneId,
          job.taskId,
          job.commandId,
          update.state,
          update.error ?? update.state,
        );
    });
    if (update.state === "cancelled") this.core.onPrevisJobCancelled?.(jobId);
    if (update.state !== "rendering") this.core.previsBatches.changed(jobId);
    this.core.publish("run");
    return this.list({ jobId })[0]!;
  }

  cancelAll(reason: string): void {
    for (const job of this.all())
      if (!terminal(job))
        this.update(job.jobId, { state: "cancelled", error: reason });
  }

  async finish(jobId: string, file: string): Promise<PrevisJobSummary> {
    const frozen = this.get(jobId);
    if (terminal(frozen)) return this.list({ jobId })[0]!;
    const exportMetadata = frozen.kind === "export"
      ? programRangeMetadata(resolveProgramRange(frozen.scene, frozen.range, frozen.settings.fps), frozen.settings.fps)
      : undefined;
    const proxyReport = frozen.format === "package" ? await readPrevisProxyReport(file, frozen) : undefined;
    if (exportMetadata && frozen.format === "audio")
      await verifyPrevisAudio(file, exportMetadata.frameCount / frozen.settings.fps);
    else if (exportMetadata && proxyReport?.status !== "missing")
      await verifyPrevisVideo(file, { ...frozen.settings, frames: exportMetadata.frameCount });
    if (this.core.closed) throw new DxError("runtime.unavailable", { reason: "core-closed" });
    if (terminal(this.get(jobId))) return this.list({ jobId })[0]!;
    if (frozen.format === "reconstruction-bundle") return this.finishReconstructionBundle(frozen, file);
    if (frozen.format === "package") return this.finishPackage(frozen, file, proxyReport);
    const stored = await this.core.assets.importFile(
      file,
      `${frozen.scene.name}-${frozen.format === "audio" ? "scratch.wav" : frozen.kind === "export" ? "whitebox.mp4" : "frame.png"}`,
    );
    if (this.core.closed)
      throw new DxError("runtime.unavailable", { reason: "core-closed" });
    const job = this.get(jobId);
    if (terminal(job)) return this.list({ jobId })[0]!;
    const expectedMedia = job.format === "audio" ? "audio" : job.kind === "export" ? "video" : "image";
    if (
      stored.mediaType !== expectedMedia ||
      (expectedMedia !== "audio" && (stored.width !== job.settings.width ||
      stored.height !== job.settings.height))
    )
      throw new DxError("input.invalid", {
        reason: "previs-output-invalid",
        expectedMedia,
        width: stored.width,
        height: stored.height,
      });
    // A replan sample belongs to an unsaved review, not the canvas/history. Creating the
    // ordinary image card would move the source head and invalidate its own ready draft.
    if (job.kind === "preview" && job.motionReplan) {
      this.core.db.tx(() => {
        this.core.registerAsset(stored, "generated", job.head, undefined, { previs: {
          jobId, nodeId: job.nodeId, sceneId: job.sceneId, revision: job.revision, head: job.head,
          kind: "preview", motionReplan: job.motionReplan, unsaved: true,
        } });
        this.store({ ...job, state: "succeeded", progress: 1, assetHash: stored.hash, updatedAt: new Date().toISOString() });
      });
      this.core.publish("run");
      return this.list({ jobId })[0]!;
    }
    this.core.db.tx(() => {
      const branch = this.core.store.branch(job.branchId);
      if (!branch)
        throw new DxError("not.found", {
          reason: "previs-origin-branch",
          branchId: job.branchId,
        });
      const parent = branch.tip_event_id;
      const state = this.core.store.stateAt(parent);
      const originNode = state.nodes[job.nodeId];
      const outputNodeId = newId();
      const commandId = newId();
      this.core.store.beginCommand(
        commandId,
        hashOf({ jobId, assetHash: stored.hash }),
        "previs.complete",
        "engine",
      );
      this.core.registerAsset(stored, "generated", job.head, undefined, {
        previs: {
          jobId,
          projectId: job.projectId,
          branchId: job.branchId,
          nodeId: job.nodeId,
          sceneId: job.sceneId,
          revision: job.revision,
          head: job.head,
          kind: job.kind,
          format: job.format,
          ...exportMetadata,
        },
      });
      const items: NewEvent[] = [];
      if (!state.assets[stored.hash])
        items.push({
          type: "AssetImported",
          payload: {
            assetHash: stored.hash,
            mediaType: stored.mediaType,
            sizeBytes: stored.sizeBytes,
            grantId: newId(),
          },
        });
      items.push(
        {
          type: "GraphPatched",
          payload: {
            impactId: newId(),
            patches: [
              {
                operation: "add",
                targetId: outputNodeId,
                data: {
                  nodeType:
                    job.format === "audio" ? "asset.audio" : job.kind === "export" ? "asset.video" : "asset.image",
                  version: "1.0.0",
                  parameters: {},
                  title: `${job.scene.name} · ${job.format === "audio" ? "预演音频" : job.kind === "export" ? "白模视频" : "样帧"} · r${job.revision}`,
                  position: {
                    x: (originNode?.position.x ?? 0) + 340,
                    y:
                      (originNode?.position.y ?? 0) +
                      this.list({ nodeId: job.nodeId }).filter(
                        (j) => j.state === "succeeded",
                      ).length *
                        80,
                  },
                  ...(originNode?.group ? { group: originNode.group } : {}),
                },
              },
            ],
          },
        },
        {
          type: "AssetAdopted",
          payload: {
            nodeId: outputNodeId,
            assetHash: stored.hash,
            impactId: newId(),
          },
        },
      );
      const events = this.core.store.append(
        commandId,
        "engine",
        job.branchId,
        parent,
        null,
        items,
      );
      const last = events.at(-1)!;
      const next = this.core.store.advance(parent, events)!;
      this.core.store.setTip(
        job.branchId,
        last.id,
        next.intentRevision,
        last.id,
      );
      this.core.store.addCheckpoint(
        job.branchId,
        last.id,
        "command",
        "Export whitebox reference",
        last.id,
      );
      const active = this.core.store.head()!;
      if (active.branchId === job.branchId && active.eventId === parent)
        this.core.store.setHead(job.branchId, last.id, last.id);
      this.core.store.finishCommand(commandId, {
        ok: true,
        commandId,
        projectId: job.projectId,
        branchId: job.branchId,
        head: last.id,
        cursor: this.core.store.cursor(),
        eventIds: events.map((e) => e.id),
        value: { jobId, outputNodeId, assetHash: stored.hash },
      });
      this.store({
        ...job,
        state: "succeeded",
        progress: 1,
        assetHash: stored.hash,
        outputNodeId,
        updatedAt: new Date().toISOString(),
      });
      if (job.taskId)
        this.recordTask(
          job.nodeId,
          job.sceneId,
          job.taskId,
          job.commandId,
          "succeeded",
          `${job.kind}: ${stored.hash}`,
        );
    });
    this.core.previsBatches.changed(jobId);
    this.core.publish("commit");
    return this.list({ jobId })[0]!;
  }

  private async finishReconstructionBundle(job: PrevisJob, video: string): Promise<PrevisJobSummary> {
    const output = join(this.core.dir, "exports", `reconstruction-${job.jobId}.zip`);
    const check = () => {
      if (this.core.closed || terminal(this.get(job.jobId))) throw new Error("export-cancelled");
    };
    const temporary = await writeReconstructionBundle(job, video, check);
    let published = false;
    try {
      check();
      await rename(temporary, output);
      published = true;
      check();
      this.core.db.tx(() => {
        this.store({ ...job, state: "succeeded", progress: 1, outputFile: output, updatedAt: new Date().toISOString() });
        if (job.taskId) this.recordTask(job.nodeId, job.sceneId, job.taskId, job.commandId, "succeeded", `bundle: ${output}`);
      });
    } catch (error) {
      await rm(published ? output : temporary, { force: true });
      throw error;
    }
    this.core.publish("run");
    return this.list({jobId:job.jobId})[0]!;
  }

  private async finishPackage(job: PrevisJob, proxyFile: string, proxyReport?: PrevisProxyReport): Promise<PrevisJobSummary> {
    const root = join(this.core.dir, "exports"), output = join(root, `previs-${job.jobId}`);
    const staging = join(root, `.package-${job.jobId}`);
    const check = () => {
      if (this.core.closed || terminal(this.get(job.jobId))) throw new Error("export-cancelled");
    };
    await mkdir(root, { recursive: true });
    await mkdir(staging, { recursive: false });
    try {
      const { summary, report } = await writeStructuredPackage(this.core, job, proxyFile, staging, check, proxyReport);
      check();
      await rename(staging, output);
      check();
      this.core.db.tx(() => {
        this.store({ ...job, state: "succeeded", progress: 1, outputDirectory: output, packageSummary: summary, packageReport: report, updatedAt: new Date().toISOString() });
        if (job.taskId) this.recordTask(job.nodeId, job.sceneId, job.taskId, job.commandId, "succeeded", `package: ${output}`);
      });
      this.core.publish("run");
      return this.list({ jobId: job.jobId })[0]!;
    } catch (error) {
      await rm(staging, { recursive: true, force: true });
      await rm(output, { recursive: true, force: true });
      throw error;
    }
  }

  diagnostics(nodeId: string, sceneId: string, timeUs: number): unknown {
    if (!Number.isSafeInteger(timeUs) || timeUs < 0 || timeUs > 86_400_000_000)
      throw new DxError("input.invalid", { reason: "previs-time" });
    const scene = sceneAt(
      stageAt(this.core.store.stateAt(this.core.store.head()!.eventId), nodeId),
      sceneId,
    );
    return diagnoseScene(scene, timeUs, this.core.stageMeshes.forDiagnostics(scene.meshAssets ?? []));
  }
}
