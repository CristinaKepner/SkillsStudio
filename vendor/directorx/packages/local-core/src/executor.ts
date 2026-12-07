import { tmpdir } from "node:os";
import { join } from "node:path";
import { rm } from "node:fs/promises";
import { DxError, getNodeDef, micros, newId, toFailure, type Failure, type FailureCode, type Run, type RunState } from "@dx/contracts";
import { planRun, semanticHash, type PricedStep } from "@dx/flow";
import type { AssetReader, ProviderJob } from "@dx/gateway";
import type { Core } from "./core";
import { firstFrame } from "./probe";

/**
 * The run executor (provider adapters and uncertain dispatch):
 *   1. the run, its jobs and an outbox intent per job were committed with JobQueued (durable intent first);
 *   2. a worker claims an intent, submits, and stores the provider task id before marking it delivered;
 *   3. it polls with a per-provider interval; terminal receipts and validated media decide completion;
 *   4. outputs are downloaded at once into the content-addressed store (provider URLs expire);
 *   5. an output binds to the node only if the run's ticket still matches the branch (same node, same
 *      semantic input hash); otherwise it is kept as a take the person can still choose;
 *   6. when every job is terminal the run settles: failed or cancelled work bills ¥0 (R-B6).
 * On restart, a job caught between submit and record is marked uncertain, never resubmitted blindly; so is one whose
 * submit got no answer (a timeout, a dropped connection), since the vendor may have taken it. Closing the project
 * leaves every job as it is, for the next start to pick up.
 */

interface JobRow {
  job_id: string;
  run_id: string;
  node_id: string;
  input_hash: string;
  state: string;
  seq: number;
  provider: string;
  model: string;
  step_json: string;
  provider_task_id: string | null;
  estimate_micros: number;
  maximum_micros: number;
  actual_micros: number | null;
  output_asset_hash: string | null;
  last_event_id: string;
}
interface RunRow {
  run_id: string;
  branch_id: string;
  state: RunState;
  maximum_micros: number;
  quote_id: string;
  last_event_id: string;
}

interface ProviderCompletionRow {
  provider: string;
  provider_task_id: string;
  job_id: string;
  output_asset_hash: string | null;
  result_json: string | null;
  facts_json: string;
  actual_micros: number | null;
  recorded_event_id: string;
  completed_at: string;
}

const POLL_MS: Record<string, number> = { "volcengine-ark": 5_000, "moss-image-hf": 1_000, "mosi-tts": 2_000, "mosi-asr": 3_000 };
const TAKE_EXT: Record<string, string> = { video: "mp4", image: "png", audio: "wav" };
const MAX_SUBMIT_ATTEMPTS = 3;

export interface ExecutorOptions {
  /** Base tick; tests use a small number. */
  tickMs?: number;
  /** Poll interval per provider (defaults: Seedance 5 s, MOSS-Image 1 s). */
  pollMs?: Record<string, number>;
  owner?: string;
}

export class Executor {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private readonly inflight = new Map<string, Promise<void>>();
  private readonly lastPoll = new Map<string, number>();
  private readonly aborts = new Map<string, AbortController>();
  private stopped = false;
  private readonly tickMs: number;
  private readonly pollMs: Record<string, number>;
  private readonly owner: string;

  constructor(
    private readonly core: Core,
    opts: ExecutorOptions = {},
  ) {
    this.tickMs = opts.tickMs ?? 1_000;
    this.pollMs = { ...POLL_MS, ...(opts.pollMs ?? {}) };
    this.owner = opts.owner ?? `executor-${process.pid}`;
    core.onRunsChanged = () => this.kick();
  }

  start(): void {
    this.reconcileOnStart();
    this.kick();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    for (const a of this.aborts.values()) a.abort();
    await Promise.allSettled([...this.inflight.values()]);
  }

  kick(): void {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.tick(), 0);
  }

  /** Is anything left to do? (Tests wait on this.) */
  idle(): boolean {
    const open = this.core.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM runs WHERE state NOT IN ('succeeded','failed','cancelled')")?.n ?? 0;
    return open === 0 && this.inflight.size === 0;
  }

  private schedule(): void {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.tick(), this.tickMs);
  }

  private async tick(): Promise<void> {
    if (this.core.closed) {
      this.stopped = true;
      return;
    }
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      this.handleCancellations();
      this.dispatchReady();
      this.pollRunning();
      this.settleFinished();
    } catch (err) {
      console.error("[executor] tick failed", err);
    } finally {
      this.running = false;
      if (!this.core.closed && !this.idle()) this.schedule();
    }
  }

  // ─── restart reconciliation ────────────────────────────────────────────────────────────────────────

  private reconcileOnStart(): void {
    const db = this.core.db;
    db.tx(() => {
      // Leases from a previous process are void.
      db.run("UPDATE outbox SET state = 'pending', lease_owner = NULL, lease_until = NULL WHERE state = 'leased'");
      // Caught between submit and record: the provider cannot be asked by request key, so do not resubmit.
      const lost = db.all<JobRow>("SELECT * FROM jobs WHERE state = 'submitting' AND provider_task_id IS NULL");
      for (const j of lost) {
        const failure = new DxError("job.uncertain", { reason: "interrupted-during-submit", provider: j.provider }, ["vendor.console"]).failure;
        db.run("UPDATE jobs SET state = 'uncertain', failure_json = ?, finished_at = ? WHERE job_id = ?", JSON.stringify(failure), now(), j.job_id);
        db.run("UPDATE outbox SET state = 'reconciling' WHERE request_key = ?", j.job_id);
      }
      db.run("UPDATE jobs SET state = 'accepted' WHERE state = 'submitting' AND provider_task_id IS NOT NULL");
    });
  }

  // ─── cancellation ──────────────────────────────────────────────────────────────────────────────────

  private handleCancellations(): void {
    const db = this.core.db;
    const runs = db.all<{ run_id: string }>(
      `SELECT DISTINCT r.run_id FROM runs r JOIN events e ON e.event_type = 'CancelRequested' AND json_extract(e.payload_json, '$.runId') = r.run_id
       WHERE r.state NOT IN ('succeeded','failed','cancelled')`,
    );
    for (const { run_id } of runs) {
      const jobs = db.all<JobRow>("SELECT * FROM jobs WHERE run_id = ? AND state IN ('queued','submitting','accepted','running')", run_id);
      for (const j of jobs) {
        this.aborts.get(j.job_id)?.abort();
        if (j.provider_task_id) {
          const provider = this.core.gateway.provider(j.provider);
          void provider.cancel({ requestKey: j.job_id, jobId: j.provider_task_id }).catch(() => undefined);
        }
        db.tx(() => {
          db.run("UPDATE jobs SET state = 'cancelled', finished_at = ? WHERE job_id = ?", now(), j.job_id);
          db.run("UPDATE outbox SET state = 'cancelled' WHERE request_key = ?", j.job_id);
        });
      }
      db.run("UPDATE runs SET state = 'cancel_requested', updated_at = ? WHERE run_id = ? AND state NOT IN ('succeeded','failed','cancelled')", now(), run_id);
    }
    if (runs.length) this.core.publish("run");
  }

  // ─── submission ────────────────────────────────────────────────────────────────────────────────────

  private dispatchReady(): void {
    const db = this.core.db;
    const candidates = db.all<JobRow & { outbox_id: string; lease_until: string | null }>(
      `SELECT j.*, o.outbox_id, o.lease_until FROM outbox o JOIN jobs j ON j.job_id = o.request_key JOIN runs r ON r.run_id = j.run_id
       WHERE o.state = 'pending' AND o.destination = 'gateway' AND j.state = 'queued' AND r.state IN ('queued','running')
       ORDER BY r.created_at, j.seq`,
    );
    for (const j of candidates) {
      if (this.inflight.has(j.job_id)) continue;
      if (j.lease_until && Date.parse(j.lease_until) > Date.now()) continue; // backing off after a busy vendor
      const step = JSON.parse(j.step_json) as PricedStep;
      const deps = step.pendingUpstream
        .map((nodeId) => db.get<{ state: string }>("SELECT state FROM jobs WHERE run_id = ? AND node_id = ?", j.run_id, nodeId))
        .filter(Boolean) as Array<{ state: string }>;
      if (deps.some((d) => ["failed", "cancelled", "uncertain"].includes(d.state))) {
        const failure = new DxError("input.invalid", { reason: "upstream-failed" }).failure;
        db.tx(() => {
          db.run("UPDATE jobs SET state = 'cancelled', failure_json = ?, finished_at = ? WHERE job_id = ?", JSON.stringify(failure), now(), j.job_id);
          db.run("UPDATE outbox SET state = 'cancelled' WHERE request_key = ?", j.job_id);
        });
        continue;
      }
      if (deps.some((d) => d.state !== "succeeded")) continue;
      const claimed = db.run(
        "UPDATE outbox SET state = 'leased', lease_owner = ?, lease_until = ?, delivery_attempts = delivery_attempts + 1 WHERE outbox_id = ? AND state = 'pending'",
        this.owner,
        new Date(Date.now() + 5 * 60_000).toISOString(),
        j.outbox_id,
      ).changes;
      if (!claimed) continue;
      db.run("UPDATE jobs SET state = 'submitting', started_at = COALESCE(started_at, ?) WHERE job_id = ?", now(), j.job_id);
      db.run("UPDATE runs SET state = 'running', updated_at = ? WHERE run_id = ? AND state = 'queued'", now(), j.run_id);
      this.track(j.job_id, this.submit(j, step));
    }
  }

  private track(jobId: string, p: Promise<void>): void {
    const wrapped = p
      .catch((err) => console.error("[executor] job", jobId, err))
      .finally(() => {
        this.inflight.delete(jobId);
        this.aborts.delete(jobId);
        this.core.publish("run");
        this.kick();
      });
    this.inflight.set(jobId, wrapped);
  }

  private async submit(j: JobRow, planned: PricedStep): Promise<void> {
    const db = this.core.db;
    const abort = new AbortController();
    this.aborts.set(j.job_id, abort);
    const provider = this.core.gateway.provider(j.provider);
    const run = db.get<RunRow>("SELECT * FROM runs WHERE run_id = ?", j.run_id)!;
    const approval = db.get<{ grant_id: string }>("SELECT grant_id FROM approvals WHERE consumed_by_run = ?", j.run_id);
    try {
      const step = await this.prepare(j, planned, run);
      const job = await provider.submit(
        { requestKey: j.job_id, projectId: this.core.projectId, step, assets: this.reader(), authorizationId: approval?.grant_id ?? newId() },
        abort.signal,
      );
      db.tx(() => {
        db.run("UPDATE jobs SET state = 'accepted', provider_task_id = ?, step_json = ?, input_hash = ? WHERE job_id = ?", job.jobId, JSON.stringify(step), step.semanticHash, j.job_id);
        db.run(
          "INSERT INTO attempts (attempt_id, job_id, provider, provider_request_id, attempt_number, status_json, last_event_id) VALUES (?,?,?,?,?,?,?)",
          newId(),
          j.job_id,
          j.provider,
          job.jobId,
          1,
          JSON.stringify({ state: job.state, at: now() }),
          j.last_event_id,
        );
        db.run("UPDATE outbox SET state = 'delivered', lease_owner = NULL, lease_until = NULL WHERE request_key = ?", j.job_id);
      });
      this.lastPoll.set(j.job_id, Date.now());
      // Some providers answer inside the call (voice design, MOSS-VL): land the result now, no polling.
      if (job.state === "succeeded") await this.complete({ ...j, state: "accepted", provider_task_id: job.jobId, input_hash: step.semanticHash }, job, abort.signal);
      else if (job.state === "failed") this.fail(j.job_id, job.failure ?? new DxError("vendor.failed", { vendor: j.provider }).failure, job);
    } catch (err) {
      // Closing the project mid-submit leaves the job as it is: the next start marks it uncertain if it has no task id.
      if (this.stopped) return;
      const failure = toFailure(err);
      // No answer to a request that may have reached the vendor: sent again, it could be made and billed twice.
      const answered = failure.details["status"] !== undefined || failure.details["unsent"] === true;
      if (failure.code === "vendor.busy" && !answered && !abort.signal.aborted) return this.uncertain(j, failure);
      const attempts = db.get<{ delivery_attempts: number }>("SELECT delivery_attempts FROM outbox WHERE request_key = ?", j.job_id)?.delivery_attempts ?? 1;
      if (failure.code === "vendor.busy" && attempts < MAX_SUBMIT_ATTEMPTS && !abort.signal.aborted) {
        const backoff = new Date(Date.now() + 2_000 * 2 ** attempts).toISOString();
        db.tx(() => {
          db.run("UPDATE outbox SET state = 'pending', lease_owner = NULL, lease_until = ? WHERE request_key = ?", backoff, j.job_id);
          db.run("UPDATE jobs SET state = 'queued' WHERE job_id = ?", j.job_id);
        });
        return;
      }
      this.fail(j.job_id, failure);
    }
  }

  /**
   * Inputs that come from earlier steps of the same run are only known now: re-resolve them from the
   * branch tip and re-price. A request that would cost more than was approved is refused (quote.expired).
   */
  private async prepare(j: JobRow, planned: PricedStep, run: RunRow): Promise<PricedStep> {
    let step = planned;
    if (planned.pendingUpstream.length) {
      const tip = this.core.store.branch(run.branch_id)!.tip_event_id;
      const s = this.core.store.stateAt(tip);
      if (!s.nodes[j.node_id]) throw new DxError("state.stale", { reason: "node-removed" });
      const ctx = this.core.views.statusContext();
      // The job being prepared is "active" in the operational table; the re-plan must not count it.
      const own = { ...ctx, activeJob: (n: string) => (n === j.node_id ? undefined : ctx.activeJob(n)) };
      const plan = planRun(s, { kind: "node", targetIds: [j.node_id] }, { retake: true }, own, this.core.gateway);
      const fresh = plan.steps.find((x) => x.nodeId === j.node_id);
      // From here the job is about the node's inputs as they are now: a refusal is shown on the node, not lost
      // against the hash it had when the run was planned.
      const hash = semanticHash(s, j.node_id);
      this.core.db.run("UPDATE jobs SET input_hash = ? WHERE job_id = ?", hash, j.job_id);
      if (!fresh) {
        // Say why, in the step's own words (a script with three speakers, a voice that is gone), not "cannot re-plan".
        const why = plan.blocked.find((b) => b.nodeId === j.node_id) ?? plan.blocked[0];
        if (why) throw new DxError(why.reason.code as FailureCode, { ...why.reason.details, atRunTime: true }, why.reason.actionKeys);
        throw new DxError("input.invalid", { reason: "cannot-replan" });
      }
      // The approved maximum already holds the margin for what was unknown when it was priced (a clip still to be
      // made); what is known now must fit inside it.
      if (fresh.estimate.micros > j.maximum_micros) throw new DxError("quote.expired", { reason: "price-rose", approved: j.maximum_micros, now: fresh.estimate.micros });
      step = { ...fresh, semanticHash: hash };
    }
    return this.resolveFrames(step, j);
  }

  /** A clip wired into an image input becomes its first frame (the node definitions' conversions), extracted here. */
  private async resolveFrames(step: PricedStep, j: JobRow): Promise<PricedStep> {
    const req = step.request as { images?: Array<{ role: string; assetHash: string }> };
    if (!Array.isArray(req.images) || !req.images.some((i) => typeof i?.assetHash === "string" && i.assetHash.startsWith("frame-of:"))) return step;
    const images = [];
    for (const img of req.images) {
      if (!img.assetHash.startsWith("frame-of:")) {
        images.push(img);
        continue;
      }
      const video = img.assetHash.slice("frame-of:".length);
      const path = this.core.assetPath(video);
      if (!path) throw new DxError("asset.missing", { assetHash: video.slice(0, 15) });
      const out = join(tmpdir(), `dx-frame-${newId()}.png`);
      try {
        if (!(await firstFrame(path, out))) throw new DxError("input.invalid", { reason: "frame-extraction-needs-ffmpeg" });
        const stored = await this.core.assets.importFile(out, "first-frame.png");
        this.core.db.tx(() => this.core.registerAsset(stored, "generated", j.last_event_id));
        images.push({ ...img, assetHash: stored.hash });
      } finally {
        await rm(out, { force: true });
      }
    }
    return { ...step, request: { ...step.request, images } };
  }

  private reader(): AssetReader {
    return {
      meta: (h) => this.core.views.assetMeta(h),
      read: async (h) => {
        const path = this.core.assetPath(h);
        const meta = this.core.views.assetMeta(h);
        if (!path || !meta) throw new DxError("asset.missing", { assetHash: h.slice(0, 15) });
        const rel = this.core.db.get<{ relative_path: string }>("SELECT relative_path FROM asset_locations WHERE asset_hash = ?", h)!.relative_path;
        return { bytes: await this.core.assets.read(rel), mime: meta.mime };
      },
    };
  }

  // ─── polling and completion ────────────────────────────────────────────────────────────────────────

  private pollRunning(): void {
    const jobs = this.core.db.all<JobRow>("SELECT * FROM jobs WHERE state IN ('accepted','running') AND provider_task_id IS NOT NULL");
    for (const j of jobs) {
      if (this.inflight.has(j.job_id)) continue;
      const every = this.pollMs[j.provider] ?? 5_000;
      if (Date.now() - (this.lastPoll.get(j.job_id) ?? 0) < every) continue;
      this.lastPoll.set(j.job_id, Date.now());
      this.track(j.job_id, this.poll(j));
    }
  }

  private async poll(j: JobRow): Promise<void> {
    const provider = this.core.gateway.provider(j.provider);
    const abort = new AbortController();
    this.aborts.set(j.job_id, abort);
    let job: ProviderJob;
    try {
      const request = (JSON.parse(j.step_json) as PricedStep).request;
      job = await provider.lookup({ requestKey: j.job_id, jobId: j.provider_task_id!, waitMs: 300_000, request }, abort.signal);
    } catch (err) {
      const f = toFailure(err);
      if (f.code === "auth.required" || f.code === "credentials.missing" || f.code === "not.found") this.fail(j.job_id, f);
      return; // transient: poll again later
    }
    const db = this.core.db;
    if (job.state === "accepted" || job.state === "running") {
      if (j.state !== "running" && job.state === "running") db.run("UPDATE jobs SET state = 'running' WHERE job_id = ?", j.job_id);
      return;
    }
    if (job.state === "failed" || job.state === "unknown") return this.fail(j.job_id, job.failure ?? new DxError("vendor.failed", { vendor: j.provider }).failure, job);
    if (job.state === "cancelled") {
      db.run("UPDATE jobs SET state = 'cancelled', finished_at = ? WHERE job_id = ?", now(), j.job_id);
      return;
    }
    await this.complete(j, job, abort.signal);
  }

  /**
   * A finished job lands on its node: media is imported and adopted as a take; an answer in words is written
   * to the node's `result` parameter; a voice the run created rides on its preview take's asset record.
   * Either way only when the node still has the inputs the job was made for; otherwise it is kept, not applied.
   */
  private async complete(j: JobRow, job: ProviderJob, signal: AbortSignal): Promise<void> {
    const registered = j.provider_task_id
      ? this.core.db.get<ProviderCompletionRow>(
          "SELECT * FROM provider_completions WHERE provider = ? AND provider_task_id = ?",
          j.provider,
          j.provider_task_id,
        )
      : undefined;
    if (registered) {
      if (registered.job_id !== j.job_id) {
        return this.fail(j.job_id, new DxError("idempotency.conflict", { provider: j.provider, providerTaskId: j.provider_task_id, jobId: registered.job_id }).failure, job);
      }
      return this.replayCompletion(j, registered);
    }
    const primary = job.outputs.find((o) => o.role === "primary");
    const result = job.result && typeof job.result.text === "string" && job.result.text.trim() ? job.result : null;
    if (!primary && !result) return this.fail(j.job_id, new DxError("output.empty", { vendor: j.provider }).failure, job);
    let stored: Awaited<ReturnType<typeof this.core.assets.importUrl>> | null = null;
    if (primary) {
      try {
        const name = `${j.node_id.slice(0, 8)}-take.${TAKE_EXT[primary.mediaType] ?? "bin"}`;
        stored = primary.bytes ? await this.core.assets.importBytes(primary.bytes, name) : await this.core.assets.importUrl(primary.url, signal, name);
      } catch (err) {
        // The vendor made it and billed it: closing the project, or a passing network failure, leaves the job to be
        // fetched again (on the next poll, or the next start), until its link expires.
        const f = toFailure(err);
        if (this.stopped || f.code === "vendor.busy") return;
        return this.fail(j.job_id, f, job);
      }
      if (stored.mediaType !== primary.mediaType) return this.fail(j.job_id, new DxError("output.empty", { reason: "wrong-media", got: stored.mediaType }).failure, job);
    }
    let lastFrame = null;
    const lf = job.outputs.find((o) => o.role === "last_frame");
    if (lf) lastFrame = await this.core.assets.importUrl(lf.url, signal, "last-frame.jpg").catch(() => null);

    const run = this.core.db.get<RunRow>("SELECT * FROM runs WHERE run_id = ?", j.run_id)!;
    const approval = this.core.db.get<{ grant_id: string }>("SELECT grant_id FROM approvals WHERE consumed_by_run = ?", j.run_id);
    const actual = job.actual?.micros ?? null;
    this.core.engineCommit("engine.output", ({ commandId }) => {
      const tip = this.core.store.branch(run.branch_id)!.tip_event_id;
      const s = this.core.store.stateAt(tip);
      const node = s.nodes[j.node_id];
      // The ticket: same node, same semantic input hash. Otherwise the take is kept, not applied.
      const current = !!node && semanticHash(s, j.node_id) === j.input_hash;
      const events: Array<{ type: "AssetImported" | "AssetAdopted" | "ParamSet"; payload: Record<string, unknown> }> = [];
      if (stored) {
        events.push({ type: "AssetImported", payload: { assetHash: stored.hash, mediaType: stored.mediaType, sizeBytes: stored.sizeBytes, grantId: approval?.grant_id ?? newId() } });
        if (current) events.push({ type: "AssetAdopted", payload: { nodeId: j.node_id, assetHash: stored.hash, impactId: newId() } });
      }
      if (result && current)
        events.push({ type: "ParamSet", payload: { nodeId: j.node_id, path: "result", value: { text: result.text, madeFor: j.input_hash, jobId: j.job_id, at: now() }, impactId: newId() } });
      const takeNo = (this.core.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM jobs WHERE node_id = ? AND state = 'succeeded'", j.node_id)?.n ?? 0) + 1;
      const title = node ? node.title ?? getNodeDef(node.type)?.title.en ?? node.type : "removed node";
      const evs = events.length
        ? this.core.engineContent(commandId, run.branch_id, events as Parameters<typeof this.core.engineContent>[2], current ? { reason: "take", label: `Take ${takeNo} · ${title}` } : null)
        : [];
      const recordedId = evs[0]?.id ?? j.last_event_id;
      if (stored) this.core.registerAsset(stored, "generated", recordedId, primary?.url && primary.expiresAt ? { url: primary.url, expiresAt: primary.expiresAt } : null, job.voice ? { voice: job.voice } : undefined);
      if (lastFrame) this.core.registerAsset(lastFrame, "generated", recordedId);
      const db = this.core.db;
      db.run(
        "UPDATE jobs SET state = 'succeeded', output_asset_hash = ?, actual_micros = ?, facts_json = ?, finished_at = ? WHERE job_id = ?",
        stored?.hash ?? null,
        actual,
        JSON.stringify({ ...job.facts, ...(result ? { result: result.text.slice(0, 4000) } : {}), ...(job.voice ? { voice: job.voice } : {}), lastFrame: lastFrame?.hash ?? null, adopted: current }),
        now(),
        j.job_id,
      );
      if (job.receiptId)
        db.run(
          "INSERT OR IGNORE INTO receipts (provider, receipt_id, job_id, payload_json, recorded_event_id) VALUES (?,?,?,?,?)",
          j.provider,
          job.receiptId,
          j.job_id,
          JSON.stringify({ facts: job.facts, actual }),
          recordedId,
        );
      db.run(
        `INSERT INTO provider_completions
          (provider, provider_task_id, job_id, output_asset_hash, result_json, facts_json, actual_micros, recorded_event_id, completed_at)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        j.provider,
        j.provider_task_id!,
        j.job_id,
        stored?.hash ?? null,
        result ? JSON.stringify({ text: result.text }) : null,
        JSON.stringify({ ...job.facts, ...(result ? { result: result.text.slice(0, 4000) } : {}), ...(job.voice ? { voice: job.voice } : {}), lastFrame: lastFrame?.hash ?? null, adopted: current }),
        actual,
        recordedId,
        now(),
      );
    });
  }

  /** Recover a local job after a crash between provider completion and the job-row update. */
  private replayCompletion(j: JobRow, completion: ProviderCompletionRow): void {
    this.core.db.tx(() => {
      this.core.db.run(
        `UPDATE jobs
         SET state = 'succeeded', output_asset_hash = ?, actual_micros = ?, facts_json = ?, finished_at = COALESCE(finished_at, ?)
         WHERE job_id = ? AND state NOT IN ('succeeded', 'failed', 'cancelled')`,
        completion.output_asset_hash,
        completion.actual_micros,
        completion.facts_json,
        completion.completed_at,
        j.job_id,
      );
    });
  }

  /** Sent, but never answered: the vendor may have it. Never sent again; the person checks the vendor's console. */
  private uncertain(j: JobRow, cause: Failure): void {
    const failure = new DxError("job.uncertain", { reason: "no-answer-to-submit", provider: j.provider, after: String(cause.details["reason"] ?? "") }, ["vendor.console"]).failure;
    this.core.db.tx(() => {
      this.core.db.run("UPDATE jobs SET state = 'uncertain', failure_json = ?, finished_at = ? WHERE job_id = ?", JSON.stringify(failure), now(), j.job_id);
      this.core.db.run("UPDATE outbox SET state = 'reconciling', lease_owner = NULL, lease_until = NULL WHERE request_key = ?", j.job_id);
    });
  }

  private fail(jobId: string, failure: Failure, job?: ProviderJob): void {
    this.core.db.tx(() => {
      this.core.db.run(
        "UPDATE jobs SET state = 'failed', failure_json = ?, facts_json = ?, actual_micros = ?, finished_at = ? WHERE job_id = ?",
        JSON.stringify(failure),
        JSON.stringify(job?.facts ?? {}),
        job?.actual?.micros ?? null,
        now(),
        jobId,
      );
      this.core.db.run("UPDATE outbox SET state = 'cancelled' WHERE request_key = ? AND state <> 'delivered'", jobId);
    });
  }

  // ─── settlement ────────────────────────────────────────────────────────────────────────────────────

  private settleFinished(): void {
    const db = this.core.db;
    const runs = db.all<RunRow>("SELECT * FROM runs WHERE state NOT IN ('succeeded','failed','cancelled')");
    for (const run of runs) {
      const jobs = db.all<JobRow>("SELECT * FROM jobs WHERE run_id = ? ORDER BY seq", run.run_id);
      if (jobs.some((j) => ["queued", "submitting", "accepted", "running"].includes(j.state))) continue;
      if (jobs.some((j) => this.inflight.has(j.job_id))) continue;
      const succeeded = jobs.filter((j) => j.state === "succeeded");
      const state: RunState =
        run.state === "cancel_requested" || jobs.some((j) => j.state === "cancelled") ? (succeeded.length === jobs.length ? "succeeded" : "cancelled")
        : succeeded.length === jobs.length ? "succeeded" : "failed";
      // Failed renders are not charged (R-B6); a successful job bills its actual cost, never above its approved maximum.
      const billed = succeeded.reduce((sum, j) => sum + Math.min(j.actual_micros ?? j.estimate_micros, j.maximum_micros), 0);
      const providerActual = jobs.reduce((sum, j) => sum + (j.actual_micros ?? 0), 0);
      const runDoc: Run = {
        id: run.run_id,
        projectId: this.core.projectId,
        state,
        revision: 1,
        reservationId: run.quote_id,
        userReserved: micros(run.maximum_micros),
        userBilled: micros(billed),
        providerActual: micros(providerActual),
        outputs: succeeded.map((j) => j.output_asset_hash).filter((h): h is string => !!h),
        receiptIds: succeeded.map((j) => j.provider_task_id).filter((h): h is string => !!h),
      };
      this.core.engineCommit("engine.settle", ({ commandId }) => {
        const [ev] = this.core.engineOperational(commandId, run.branch_id, [{ type: "RunSettled", payload: { run: runDoc } }]);
        const ledger = (kind: string, amount: number) =>
          db.run(
            "INSERT INTO ledger_entries (entry_id, server_entry_id, run_id, kind, currency, amount_micros, recorded_event_id) VALUES (?,?,?,?,?,?,?)",
            newId(),
            newId(),
            run.run_id,
            kind,
            "CNY",
            amount,
            ev!.id,
          );
        ledger("release", run.maximum_micros);
        if (billed > 0) ledger("charge", billed);
        if (providerActual > 0) ledger("provider_cost", providerActual);
        db.run("UPDATE runs SET state = ?, billed_micros = ?, provider_micros = ?, last_event_id = ?, updated_at = ? WHERE run_id = ?", state, billed, providerActual, ev!.id, now(), run.run_id);
      });
      this.core.publish("run");
    }
  }
}

function now(): string {
  return new Date().toISOString();
}
