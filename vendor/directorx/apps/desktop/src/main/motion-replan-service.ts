import { z } from "zod";
import { DxError, MotionReplanInput, newId, PROTOCOL, type ActorContext, type CommandResult } from "@dx/contracts";
import type { Core } from "@dx/local-core";
import { applyStageOperations, planMotionReplan, PrevisError, type StageDocument } from "@dx/previs";
import type { ReplanDraft, ReplanQuery, ReplanStart } from "../shared/motion-replan";

const scope = { projectId: z.uuid(), branchId: z.uuid() };
const querySchema = z.strictObject({ ...scope, planId: z.uuid() });
const startSchema = z.strictObject({ ...scope, expectedHead: z.uuid(), commandId: z.uuid(), nodeId: z.uuid(),
  sceneId: z.string().min(1).max(128), expectedSceneRevision: z.int().min(0), request: MotionReplanInput });
const applySchema = querySchema.extend({ commandId: z.uuid(), expectedHead: z.uuid() });
const frameSchema = applySchema.extend({ timeUs: z.int().min(0).max(86_400_000_000), cameraId: z.string().min(1).max(128).optional() });
interface Entry { draft: ReplanDraft; previewJobs: string[]; applyKey?: string; applying?: Promise<CommandResult> }

/** App and MCP share one reviewable draft; every accepted change uses the ordinary core writer. */
export class MotionReplanService {
  private readonly entries = new Map<string, Entry>();
  private active: Entry | undefined;
  private closed = false;
  private readonly unsubscribe: () => void;
  constructor(private readonly core: Core, private readonly options: { isCurrent(): boolean; onDraft(draft: ReplanDraft | null): void }) {
    this.unsubscribe = core.subscribe(() => {
      const entry = this.active;
      if (entry?.draft.state === "preview" && !this.matches(entry.draft)) {
        entry.draft.state = "stale"; delete entry.draft.scene; this.active = undefined; options.onDraft(null);
      }
    });
  }
  private matches(d: ReplanStart): boolean {
    const view = this.core.view();
    return (!this.closed && this.options.isCurrent()) && d.projectId === this.core.projectId && d.branchId === view.branchId && d.expectedHead === view.head;
  }
  private assertCurrent(d: ReplanStart) {
    if (!this.matches(d)) throw new DxError("state.stale", { reason: "replan-source-changed", hint: "Read the scene and create a fresh preview; never apply an obsolete plan." });
  }
  private summary(entry: Entry): Omit<ReplanDraft, "scene"> {
    const { scene: _candidate, ...result } = entry.draft; return structuredClone(result);
  }
  async handle(actor: ActorContext, method: string, raw: Record<string, unknown>): Promise<unknown> {
    try { return await this.handleRequest(actor, method, raw); }
    catch (error) {
      if (error instanceof z.ZodError) throw new DxError("input.invalid", { reason: "invalid-replan-request", issues: error.issues });
      if (error instanceof PrevisError) throw new DxError("input.invalid", { reason: error.reason, ...error.details });
      throw error;
    }
  }
  private async handleRequest(actor: ActorContext, method: string, raw: Record<string, unknown>): Promise<unknown> {
    if (method === "replan.current") {
      const parsed = z.strictObject(scope).parse(raw);
      if (parsed.projectId !== this.core.projectId || !(!this.closed && this.options.isCurrent())) throw new DxError("state.stale", { reason: "replan-project-changed" });
      return this.active?.draft.branchId === parsed.branchId ? structuredClone(this.active.draft) : null;
    }
    if (method === "replan.start") return this.start(startSchema.parse(raw));
    const query = querySchema.parse({ projectId: raw.projectId, branchId: raw.branchId, planId: raw.planId });
    const entry = this.get(query), draft = entry.draft;
    this.core.checkDirectorFocus(actor, draft.branchId, draft.nodeId, draft.sceneId);
    if (method === "replan.status") { querySchema.parse(raw); return this.summary(entry); }
    if (method === "replan.cancel") {
      querySchema.parse(raw);
      if (draft.state === "preview" || draft.state === "stale") {
        draft.state = "cancelled"; delete draft.scene;
        if (this.active === entry) { this.active = undefined; this.options.onDraft(null); }
        await this.cancelFrames(entry, actor);
      }
      return this.summary(entry);
    }
    if (method === "replan.apply") {
      const args = applySchema.parse(raw), key = JSON.stringify(args);
      if (entry.applyKey) {
        if (entry.applyKey !== key) throw new DxError("idempotency.conflict", { commandId: args.commandId });
        return entry.applying;
      }
      this.assertReady(entry, args.expectedHead);
      draft.state = "applying"; entry.applyKey = key;
      entry.applying = this.core.dispatch({ protocol: PROTOCOL, projectId: draft.projectId, branchId: draft.branchId,
        expectedHead: draft.expectedHead, commandId: args.commandId, operation: "previs.apply",
        payload: { nodeId: draft.nodeId, sceneId: draft.sceneId, expectedSceneRevision: draft.expectedSceneRevision,
          operations: [{ op: "motion.replan", request: draft.request }] } }, actor).then(result => {
        draft.receipt = result; draft.state = result.ok ? "applied" : "stale"; delete draft.scene;
        if (this.active === entry) { this.active = undefined; this.options.onDraft(null); }
        return result;
      });
      return entry.applying;
    }
    if (method === "replan.frame") {
      const args = frameSchema.parse(raw); this.assertReady(entry, args.expectedHead);
      const result = await this.core.dispatch({ protocol: PROTOCOL, projectId: draft.projectId, branchId: draft.branchId,
        expectedHead: draft.expectedHead, commandId: args.commandId, operation: "previs.preview",
        payload: { nodeId: draft.nodeId, sceneId: draft.sceneId, expectedSceneRevision: draft.expectedSceneRevision,
          motionReplan: draft.request, timeUs: args.timeUs, ...(args.cameraId ? { cameraId: args.cameraId } : {}) } }, actor);
      if (result.ok) {
        entry.previewJobs.push((result.value as { jobId: string }).jobId);
        if (draft.state === "cancelled" || draft.state === "stale") await this.cancelFrames(entry, actor);
      }
      return result;
    }
    throw new DxError("input.invalid", { reason: "unknown-replan-method" });
  }
  private start(request: ReplanStart): Omit<ReplanDraft, "scene"> {
    if (request.projectId !== this.core.projectId || !(!this.closed && this.options.isCurrent())) throw new DxError("state.stale", { reason: "replan-project-changed" });
    const prior = this.entries.get(request.commandId);
    if (prior) {
      const { planId: _id, state: _state, summary: _summary, scene: _scene, receipt: _receipt, ...original } = prior.draft;
      if (JSON.stringify(original) !== JSON.stringify(request)) throw new DxError("idempotency.conflict", { commandId: request.commandId });
      return this.summary(prior);
    }
    this.assertCurrent(request);
    if (this.active) throw new DxError("job.uncertain", { reason: "replan-preview-already-open", planId: this.active.draft.planId });
    if (this.entries.size >= 128) throw new DxError("runtime.unavailable", { reason: "replan-session-limit" });
    const read = this.core.read({ kind: "previs.read", nodeId: request.nodeId, sceneId: request.sceneId }) as { document: StageDocument };
    const scene = read.document.scenes.find(s => s.sceneId === request.sceneId)!;
    if (scene.revision !== request.expectedSceneRevision) throw new DxError("state.stale", { reason: "replan-scene-changed" });
    const planned = planMotionReplan(scene, request.request);
    // Preview and apply pass the identical operation/validator (including size and schema limits).
    const candidate = applyStageOperations(read.document, request.sceneId, [{ op: "motion.replan", request: request.request }]).scenes.find(s => s.sceneId === request.sceneId)!;
    const entry: Entry = { draft: { ...request, planId: request.commandId, state: "preview", summary: planned.summary, scene: candidate }, previewJobs: [] };
    this.entries.set(request.commandId, entry); this.active = entry;
    this.options.onDraft(structuredClone(entry.draft));
    return this.summary(entry);
  }
  private get(query: ReplanQuery): Entry {
    if (query.projectId !== this.core.projectId || !(!this.closed && this.options.isCurrent())) throw new DxError("state.stale", { reason: "replan-project-changed" });
    const entry = this.entries.get(query.planId);
    if (!entry || entry.draft.branchId !== query.branchId) throw new DxError("not.found", { reason: "replan-draft", hint: "Drafts last until project close." });
    return entry;
  }
  private assertReady(entry: Entry, expectedHead: string) {
    if (expectedHead !== entry.draft.expectedHead) throw new DxError("state.stale", { reason: "replan-head-mismatch" });
    this.assertCurrent(entry.draft);
    if (entry.draft.state !== "preview") throw new DxError("input.invalid", { reason: "replan-not-preview", state: entry.draft.state });
  }
  private async cancelFrames(entry: Entry, actor: ActorContext) {
    for (const jobId of new Set(entry.previewJobs)) {
      const view = this.core.view();
      await this.core.dispatch({ protocol: PROTOCOL, projectId: this.core.projectId, branchId: view.branchId, expectedHead: view.head,
        commandId: newId(), operation: "previs.cancel", payload: { jobId } }, actor);
    }
    entry.previewJobs = [];
  }
  async close(actor: ActorContext) {
    this.closed = true; this.unsubscribe();
    await Promise.allSettled([...this.entries.values()].map(entry => entry.applying));
    for (const entry of this.entries.values()) await this.cancelFrames(entry, actor);
    this.active = undefined; this.options.onDraft(null);
  }
}
