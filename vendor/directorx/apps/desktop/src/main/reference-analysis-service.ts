import { DxError, newId, ReferenceAnalysisQuery, ReferenceAnalysisStart, ReferenceCurrentCompare, ReferenceRenderCompare, type ActorContext } from "@dx/contracts";
import { hashOf } from "@dx/flow";
import type { Core, PrevisJob } from "@dx/local-core";
import type { PreviewSample, SceneDocument } from "@dx/previs";
import type { ReferenceProgress } from "../shared/reference-video";
import type { ReferenceAudioStore } from "./reference-audio";
import { analyzeReferenceVideo } from "./reference-video";
import { compareCurrentReference, compareReferenceRender, planCurrentReferenceSamples, referenceCompareSize } from "./reference-render-compare";

type Row = {
  key: string;
  node_id: string;
  scene_id: string;
  branch_id: string;
  state: string;
  detail: string;
  owner: string;
};
export class ReferenceAnalysisService {
  private readonly closing = new AbortController();
  private confirm?: (allowed: boolean) => void;
  private active?: { controller: AbortController; promise: Promise<void> };
  private comparing = false;

  constructor(
    private core: Core,
    private cacheDir: string,
    private audioStore: (hash: string) => ReferenceAudioStore,
    private showConsent: (jobId: string, name: string) => void,
    private dismissConsent: (jobId: string) => void,
    private renderSamples: (job: PrevisJob, samples: PreviewSample[], signal: AbortSignal) => Promise<string[]>,
    private selection: () => import("@dx/director").CodexSelection | undefined = () => undefined,
  ) {
    core.db.exec(
      "CREATE TABLE IF NOT EXISTS reference_jobs(id TEXT PRIMARY KEY,key TEXT NOT NULL,node_id TEXT NOT NULL,scene_id TEXT NOT NULL,branch_id TEXT NOT NULL,state TEXT NOT NULL,detail TEXT NOT NULL,owner TEXT NOT NULL)",
    );
    core.db.exec(
      "CREATE TABLE IF NOT EXISTS reference_frames(job_id TEXT NOT NULL,shot_index INTEGER NOT NULL,time_us INTEGER NOT NULL,jpeg TEXT NOT NULL,PRIMARY KEY(job_id,shot_index))",
    );
    core.db.run(
      "UPDATE reference_jobs SET state='failed',detail=? WHERE state='running'",
      JSON.stringify({ error: "Reference analysis interrupted by project shutdown" }),
    );
  }
  answerConsent(allowed: boolean, jobId: string) {
    if (this.pendingId === jobId) this.confirm?.(allowed);
  }
  private pendingId?: string;
  private confirmVision(jobId: string, name: string, signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
      const closed = () => finish(false);
      const finish = (allowed: boolean) => {
        clearTimeout(timer);
        signal.removeEventListener("abort", closed);
        this.confirm = undefined;
        this.pendingId = undefined;
        this.dismissConsent(jobId);
        if (allowed && !signal.aborted) resolve();
        else reject(new Error("reference-vision-not-approved"));
      };
      const timer = setTimeout(closed, 120000);
      signal.addEventListener("abort", closed, { once: true });
      this.confirm = finish;
      this.pendingId = jobId;
      this.update(jobId, "running", { phase: "awaiting-user-approval", progress: 0 });
      this.showConsent(jobId, name);
    });
  }
  private update(id: string, state: string, detail: unknown) {
    this.core.db.run("UPDATE reference_jobs SET state=?,detail=? WHERE id=?", state, JSON.stringify(detail), id);
  }
  private async compareCurrent(actor: ActorContext, raw: Record<string, unknown>) {
    const input = ReferenceCurrentCompare.safeParse(raw);
    if (!input.success) throw new DxError("input.invalid", { reason: "invalid-reference-samples", issues: input.error.issues });
    const { projectId, branchId, nodeId, sceneId, expectedHead, expectedSceneRevision } = input.data;
    const { head, branchId: currentBranch } = this.core.view();
    if (this.core.closed || this.core.projectId !== projectId || currentBranch !== branchId || !head
      || (expectedHead && expectedHead !== head))
      throw new DxError("state.stale", { reason: "reference-project-changed" });
    this.core.checkDirectorFocus(actor, branchId, nodeId, sceneId);
    const { scene } = this.core.read({ kind: "previs.read", nodeId, sceneId }) as { scene: SceneDocument };
    if (scene.revision !== expectedSceneRevision)
      throw new DxError("state.stale", { reason: "reference-scene-revision-changed", revision: scene.revision });
    const source = scene.referenceVideo?.assetHash;
    const sourceFile = source && this.core.assetPath(source);
    if (!sourceFile) throw new DxError("not.found", { reason: "reference-comparison-video" });
    const samples = planCurrentReferenceSamples(scene, input.data);
    if (this.comparing) throw new DxError("runtime.unavailable", { reason: "reference-comparison-running" });
    this.comparing = true;
    const local = new AbortController();
    const signal = AbortSignal.any([local.signal, this.closing.signal, AbortSignal.timeout(60_000)]);
    const jobId = newId(), now = new Date().toISOString();
    const job: PrevisJob = {
      jobId, commandId: jobId, projectId, branchId, head, nodeId, sceneId, revision: scene.revision,
      scene, kind: "preview", settings: referenceCompareSize(scene.exportSettings),
      state: "queued", progress: 0, createdAt: now, updatedAt: now,
    };
    try {
      const result = await compareCurrentReference(job, samples, sourceFile, poses => this.renderSamples(job, poses, signal), signal);
      this.core.checkDirectorFocus(actor, branchId, nodeId, sceneId);
      signal.throwIfAborted();
      return result;
    } finally {
      local.abort();
      this.comparing = false;
    }
  }
  async handle(actor: ActorContext, method: string, raw: Record<string, unknown>) {
    if (method === "reference.compare-current") return this.compareCurrent(actor, raw);
    if (method === "reference.compare") {
      const { projectId, branchId, nodeId, sceneId, jobId, frames } = ReferenceRenderCompare.parse(raw);
      if (this.core.projectId !== projectId || this.core.view().branchId !== branchId)
        throw new DxError("state.stale", { reason: "reference-project-changed" });
      this.core.checkDirectorFocus(actor, branchId, nodeId, sceneId);
      const job = this.core.previsJobs.get(jobId);
      if (job.branchId !== branchId || job.nodeId !== nodeId || job.sceneId !== sceneId)
        throw new DxError("permission.denied", { reason: "reference-scene-scope" });
      if (job.kind !== "export" || (job.format ?? "video") !== "video" || job.state !== "succeeded" || !job.assetHash)
        throw new DxError("input.invalid", { reason: "reference-completed-video-export-required" });
      const source = job.scene.referenceVideo?.assetHash;
      const sourceFile = source && this.core.assetPath(source);
      const renderFile = this.core.assetPath(job.assetHash);
      if (!sourceFile || !renderFile) throw new DxError("not.found", { reason: "reference-comparison-video" });
      return compareReferenceRender(job, frames, sourceFile, renderFile, this.closing.signal);
    }
    if (!["reference.start", "reference.status", "reference.frame", "reference.cancel"].includes(method))
      throw new DxError("input.invalid", { reason: "unknown-reference-operation" });
    const { shotIndex, ...query } = raw;
    const start = method === "reference.start" ? ReferenceAnalysisStart.parse(raw) : undefined;
    const input = start ?? ReferenceAnalysisQuery.parse(query);
    const { jobId, projectId, nodeId, sceneId, branchId } = input;
    if (this.core.projectId !== projectId || this.core.view().branchId !== branchId)
      throw new DxError("state.stale", { reason: "reference-project-changed" });
    this.core.checkDirectorFocus(actor, branchId, nodeId, sceneId);
    const row = this.core.db.get<Row>("SELECT * FROM reference_jobs WHERE id=?", jobId);
    // Integration clients share the project's integration token. A Director's turn token binds its session ID.
    const owner = actor.kind === "director" ? actor.kind + ":" + actor.sessionId : actor.kind;
    if (row && (row.node_id !== nodeId || row.scene_id !== sceneId || row.branch_id !== branchId))
      throw new DxError("permission.denied", { reason: "reference-scene-scope" });
    if (start) {
      const input = start;
      if (row && row.key !== hashOf(input)) throw new DxError("idempotency.conflict", { commandId: jobId });
      if (row) return { jobId, state: row.state };
      if (this.active) throw new DxError("input.invalid", { reason: "reference-analysis-running" });
      this.core.read({ kind: "previs.read", nodeId, sceneId });
      const file = this.core.assetPath(input.assetHash);
      if (!file || this.core.assetInfo(input.assetHash)?.mediaType !== "video")
        throw new DxError("not.found", { reason: "reference-project-video" });
      this.core.db.run(
        "INSERT INTO reference_jobs(id,key,node_id,scene_id,branch_id,state,detail,owner) VALUES(?,?,?,?,?,'running','{}',?)",
        jobId,
        hashOf(input),
        nodeId,
        sceneId,
        branchId,
        owner,
      );
      const controller = new AbortController();
      const vision = input.vision === true || input.smartWhiteModel === true;
      const codexSelection = this.selection();
      const approved = vision
        ? this.confirmVision(jobId, input.name || input.assetHash, controller.signal)
        : Promise.resolve();
      const promise = approved
        .then(() => {
          controller.signal.throwIfAborted();
          if (this.core.view().branchId !== branchId)
            throw new DxError("state.stale", { reason: "reference-project-changed" });
          this.core.checkDirectorFocus(actor, branchId, nodeId, sceneId);
          return analyzeReferenceVideo({
            request: { ...input, vision }, codexSelection,
            file,
            signal: controller.signal,
            cacheDir: this.cacheDir,
            audioStore: this.audioStore(input.assetHash),
            ffmpeg: process.env.DX_FFMPEG || "ffmpeg",
            ffprobe: process.env.DX_FFPROBE || "ffprobe",
            onProgress: (progress: ReferenceProgress) => this.update(jobId, "running", progress),
          });
        })
        .then((result) => {
          controller.signal.throwIfAborted();
          this.core.db.tx(() => {
            const shots = result.shots.map(({ thumbnail, ...shot }, index) => {
              this.core.db.run(
                "INSERT INTO reference_frames(job_id,shot_index,time_us,jpeg) VALUES(?,?,?,?)",
                jobId,
                index,
                shot.keyframeUs,
                thumbnail.replace(/^data:image\/jpeg;base64,/, ""),
              );
              return shot;
            });
            const source = {
              assetHash: input.assetHash,
              name: input.name ?? "Reference",
              durationUs: result.durationUs,
              width: result.width,
              height: result.height,
              fps: result.fps,
            };
            this.update(jobId, "succeeded", { ...result, shots, source });
          });
        })
        .catch((error) =>
          this.update(jobId, controller.signal.aborted ? "cancelled" : "failed", { error: String(error) }),
        )
        .finally(() => {
          this.active = undefined;
        });
      this.active = { controller, promise };
      return { jobId, state: "running" };
    }
    if (!row) throw new DxError("not.found", { reason: "reference-job", jobId });
    if (method === "reference.cancel") {
      if (row.owner !== owner) throw new DxError("permission.denied", { reason: "reference-job-owner" });
      if (row.state === "running") {
        this.active?.controller.abort();
        await this.active?.promise;
        return { jobId, state: "cancelled" };
      }
    }
    const detail = JSON.parse(row.detail);
    if (method === "reference.frame") {
      const shot =
        row.state === "succeeded" &&
        typeof shotIndex === "number" &&
        Number.isSafeInteger(shotIndex) &&
        this.core.db.get<{ time_us: number; jpeg: string }>(
          "SELECT time_us,jpeg FROM reference_frames WHERE job_id=? AND shot_index=?",
          jobId,
          shotIndex,
        );
      if (!shot) throw new DxError("not.found", { reason: "reference-shot-frame" });
      return { jobId, keyframeUs: shot.time_us, data: shot.jpeg };
    }
    return { jobId, state: row.state, ...detail };
  }
  async close() {
    this.closing.abort();
    this.active?.controller.abort();
    await this.active?.promise;
  }
}
