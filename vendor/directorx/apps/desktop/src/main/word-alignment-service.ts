import { z } from "zod";
import { DxError, PROTOCOL, toFailure, type ActorContext, type CommandResult, type Failure } from "@dx/contracts";
import type { Core } from "@dx/local-core";
import { wordAlignmentCurrent, type DialogueClip, type DialogueWordAlignment, type SceneDocument } from "@dx/previs";
import type { WordAlignmentProgress, WordAlignmentRequest, WordAlignmentResult } from "../shared/word-alignment";

const scope = { projectId: z.uuid(), branchId: z.uuid() };
const startSchema = z.strictObject({
  ...scope, commandId: z.uuid(), expectedHead: z.uuid(), nodeId: z.uuid(),
  sceneId: z.string().min(1).max(128), expectedSceneRevision: z.int().min(0),
  clipId: z.string().min(1).max(128), taskId: z.string().min(1).max(128).optional(),
});
const querySchema = z.strictObject({ ...scope, jobId: z.uuid() });
type Request = z.infer<typeof startSchema>;
export interface AlignmentJob {
  jobId: string; projectId: string; branchId: string; nodeId: string; sceneId: string; clipId: string;
  state: "queued" | "running" | "cancelling" | "committing" | "succeeded" | "cancelled" | "failed";
  stage: "queued" | "preparing" | WordAlignmentProgress["stage"] | "saving" | "done";
  percent?: number; error?: Failure; commandId: string; expectedHead: string; expectedSceneRevision: number;
  receipt?: Omit<Extract<CommandResult, { ok: true }>, "value">;
  words?: DialogueWordAlignment["words"]; needsReview?: number;
}
interface Entry { request: Request; job: AlignmentJob; controller: AbortController; done: Promise<void> }
interface Options {
  run(request: WordAlignmentRequest, progress: (value: WordAlignmentProgress) => void, signal: AbortSignal): Promise<WordAlignmentResult>;
  isCurrent(core: Core): boolean;
}
const terminal = (j: AlignmentJob) => ["succeeded", "cancelled", "failed"].includes(j.state);

/** Jobs live with the open project. Only the ordinary core command writes content/history. */
export class WordAlignmentService {
  private readonly jobs = new Map<string, Entry>();
  private active: Entry | undefined;
  constructor(private readonly core: Core, private readonly options: Options) {}

  handle(actor: ActorContext, method: string, params: Record<string, unknown>): unknown {
    if (method === "alignment.start") return this.start(actor, params);
    const parsed = querySchema.safeParse(params);
    if (!parsed.success) throw new DxError("input.invalid", { reason: "alignment-query" });
    const request = parsed.data;
    if (request.projectId !== this.core.projectId || !this.options.isCurrent(this.core))
      throw new DxError("state.stale", { reason: "alignment-project-changed" });
    const entry = this.jobs.get(request.jobId);
    if (!entry || entry.job.branchId !== request.branchId)
      throw new DxError("not.found", { reason: "alignment-job", hint: "Jobs last until project close. Query previs_job_status(commandId) for the saved edit receipt." });
    if (method === "alignment.cancel" && !terminal(entry.job) && entry.job.state !== "committing") {
      entry.job.state = "cancelling"; entry.controller.abort();
    } else if (method !== "alignment.status" && method !== "alignment.cancel") {
      throw new DxError("input.invalid", { reason: "unknown-alignment-method" });
    }
    return this.snapshot(entry);
  }

  private start(actor: ActorContext, raw: Record<string, unknown>): AlignmentJob {
    const parsed = startSchema.safeParse(raw);
    if (!parsed.success) throw new DxError("input.invalid", { reason: "alignment-request" });
    const request = parsed.data;
    if (request.projectId !== this.core.projectId || !this.options.isCurrent(this.core))
      throw new DxError("state.stale", { reason: "alignment-project-changed" });
    const prior = this.jobs.get(request.commandId);
    if (prior) {
      if (JSON.stringify(prior.request) !== JSON.stringify(request)) throw new DxError("idempotency.conflict", { commandId: request.commandId });
      return this.snapshot(prior);
    }
    const receipt = this.core.read({ kind: "previs.receipt", commandId: request.commandId }) as { found: boolean };
    if (receipt.found) throw new DxError("idempotency.conflict", { reason: "alignment-command-already-used", hint: "Query previs_job_status(commandId); do not repeat the edit." });
    if (this.active) throw new DxError("job.uncertain", { reason: "alignment-busy", jobId: this.active.job.jobId });
    // Never evict an idempotency record and accidentally re-execute a cancelled job.
    if (this.jobs.size >= 256) throw new DxError("runtime.unavailable", { reason: "alignment-session-limit", hint: "Close and reopen this project before starting more alignments." });
    const clip = this.readSource(request);
    if (!clip.wordAlignmentEnabled || !clip.audio) throw new DxError("input.invalid", { reason: "alignment-needs-enabled-audio", clipId: request.clipId });
    if (clip.durationUs > 30_000_000 || clip.text.length > 512 || !clip.text.trim())
      throw new DxError("input.invalid", { reason: "alignment-clip-limit", maxDurationUs: 30_000_000, maxCharacters: 512 });
    const entry: Entry = {
      request, controller: new AbortController(), done: Promise.resolve(),
      job: { ...request, jobId: request.commandId, state: "queued", stage: "queued" },
    };
    this.jobs.set(request.commandId, entry); this.active = entry;
    // Return the job ID before media preparation, downloading or CPU inference starts.
    entry.done = Promise.resolve().then(() => this.execute(entry, actor));
    return this.snapshot(entry);
  }

  private readSource(request: Request): DialogueClip {
    if (!this.options.isCurrent(this.core)) throw new DxError("state.stale", { reason: "alignment-project-changed" });
    const current = this.core.read({ kind: "previs.read", nodeId: request.nodeId, sceneId: request.sceneId }) as
      { branchId: string; head: string; scene: SceneDocument };
    if (current.branchId !== request.branchId || current.head !== request.expectedHead || current.scene.revision !== request.expectedSceneRevision)
      throw new DxError("state.stale", { reason: "alignment-source-changed", hint: "Read the scene and replan with a new commandId." });
    const clip = current.scene.dialogue?.find(c => c.id === request.clipId);
    if (!clip) throw new DxError("not.found", { reason: "alignment-dialogue" });
    return clip;
  }
  private snapshot(entry: Entry): AlignmentJob { return structuredClone(entry.job); }

  private async execute(entry: Entry, actor: ActorContext): Promise<void> {
    const { job, request, controller } = entry;
    const timeout = setTimeout(() => controller.abort(new Error("alignment-timeout")), 15 * 60_000);
    try {
      controller.signal.throwIfAborted();
      job.state = "running"; job.stage = "preparing";
      const result = await this.options.run({ id: request.commandId, projectId: request.projectId, nodeId: request.nodeId,
        sceneId: request.sceneId, clipId: request.clipId }, progress => {
        if (!controller.signal.aborted && progress.id === job.jobId) {
          job.stage = progress.stage; job.percent = progress.percent;
        }
      }, controller.signal);
      controller.signal.throwIfAborted();
      const clip = this.readSource(request);
      if (!clip.wordAlignmentEnabled || !wordAlignmentCurrent({ ...clip, wordAlignment: result.alignment }))
        throw new DxError("state.stale", { reason: "alignment-source-changed" });
      job.state = "committing"; job.stage = "saving"; delete job.percent;
      // Freeze the original head and revision. No silent refresh after an intervening edit/undo.
      const saved = await this.core.dispatch({
        protocol: PROTOCOL, projectId: request.projectId, branchId: request.branchId, expectedHead: request.expectedHead,
        commandId: request.commandId, operation: "previs.apply",
        payload: { nodeId: request.nodeId, sceneId: request.sceneId, expectedSceneRevision: request.expectedSceneRevision,
          ...(request.taskId ? { taskId: request.taskId } : {}),
          operations: [{ op: "dialogue.update", clipId: request.clipId, patch: { wordAlignment: result.alignment, wordTimingLocked: true } }] },
      }, actor);
      if (!saved.ok) throw saved.error;
      const { value: _document, ...receipt } = saved;
      job.receipt = receipt; job.words = result.alignment.words;
      job.needsReview = job.words.filter(w => w.timing === "missing").length;
      job.state = "succeeded"; job.stage = "done";
    } catch (error) {
      const cancelled = controller.signal.aborted && controller.signal.reason?.message !== "alignment-timeout";
      job.state = cancelled ? "cancelled" : "failed";
      job.error = toFailure(controller.signal.reason?.message === "alignment-timeout" ? controller.signal.reason : error);
    } finally {
      clearTimeout(timeout); if (this.active === entry) this.active = undefined;
    }
  }
  async close(): Promise<void> {
    const active = this.active;
    if (active && active.job.state !== "committing") active.controller.abort();
    await active?.done;
  }
}
