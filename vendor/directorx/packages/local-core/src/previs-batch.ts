import {
  DxError,
  newId,
  type Command,
  type OperationPayload,
  type PrevisBatchItem,
  type PrevisBatchStatus,
} from "@dx/contracts";
import { hashOf } from "@dx/flow";
import type { Core } from "./core";
import { sceneAt, stageAt } from "./previs";

type Item = PrevisBatchItem & { signature: string };
type Batch = Omit<PrevisBatchStatus, "items" | "progress"> & {
  signature: string;
  items: Item[];
};
type Row = { data: string };
const terminal = (state?: string) =>
  state === "succeeded" || state === "failed" || state === "cancelled";

/** Local scheduler. Jobs and their owning item are claimed in the same project DB transaction. */
export class PrevisBatchQueue {
  private scheduled = false;
  private active = false;
  constructor(private readonly core: Core) {
    core.db.exec(
      "CREATE TABLE IF NOT EXISTS previs_batches(id TEXT PRIMARY KEY, branch_id TEXT NOT NULL, node_id TEXT NOT NULL, mode TEXT NOT NULL, active_job TEXT, data TEXT NOT NULL CHECK(json_valid(data)))",
    );
    core.db.exec(
      "CREATE INDEX IF NOT EXISTS previs_batch_scope ON previs_batches(branch_id,node_id)",
    );
    core.db.exec(
      "CREATE INDEX IF NOT EXISTS previs_batch_active ON previs_batches(active_job)",
    );
    core.db.exec(
      "CREATE TABLE IF NOT EXISTS previs_batch_success(branch_id TEXT NOT NULL,node_id TEXT NOT NULL,signature TEXT NOT NULL,job_id TEXT NOT NULL,PRIMARY KEY(branch_id,node_id,signature))",
    );
    // The jobs service has already marked interrupted encoder processes failed. Reconcile success receipts
    // as well, including a crash between a committed output card and the next scheduling microtask.
    core.db.tx(() => {
      for (const b of this.open()) {
        this.reconcile(b);
        if (b.mode !== "completed" && b.mode !== "ended") b.mode = "paused";
        this.save(b);
      }
    });
  }
  private open(): Batch[] {
    return this.core.db
      .all<Row>(
        "SELECT data FROM previs_batches WHERE mode IN ('running','draining') OR active_job IS NOT NULL",
      )
      .map((r) => JSON.parse(r.data) as Batch);
  }
  private latest(branchId: string, nodeId: string): Batch | undefined {
    const r = this.core.db.get<Row>(
      "SELECT data FROM previs_batches WHERE branch_id=? AND node_id=? ORDER BY rowid DESC LIMIT 1",
      branchId,
      nodeId,
    );
    return r && (JSON.parse(r.data) as Batch);
  }
  private save(b: Batch) {
    this.core.db.run(
      "INSERT INTO previs_batches(id,branch_id,node_id,mode,active_job,data) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET mode=excluded.mode,active_job=excluded.active_job,data=excluded.data",
      b.id,
      b.branchId,
      b.nodeId,
      b.mode,
      b.activeJobId ?? null,
      JSON.stringify(b),
    );
  }
  private job(id: string) {
    return this.core.db.get<{
      state: string;
      progress: number;
      error?: string;
    }>(
      "SELECT json_extract(job_json,'$.state') state,json_extract(job_json,'$.progress') progress,json_extract(job_json,'$.error') error FROM previs_jobs WHERE job_id=?",
      id,
    );
  }
  status(branchId: string, nodeId: string): PrevisBatchStatus | null {
    const b = this.latest(branchId, nodeId);
    if (!b) return null;
    const { signature: _sig, items, ...metadata } = b;
    const done = items.filter((i) => i.state === "succeeded").length;
    return {
      ...metadata,
      items: items.map(({ signature: _s, ...item }) => item),
      progress:
        (done +
          (b.activeJobId ? (this.job(b.activeJobId)?.progress ?? 0) : 0)) /
        items.length,
    };
  }
  private assertScope(command: Command) {
    const head = this.core.store.head()!;
    if (
      command.branchId !== head.branchId ||
      command.expectedHead !== head.eventId
    )
      throw new DxError("state.stale", {
        reason: "head-moved",
        branchId: head.branchId,
        head: head.eventId,
      });
    return head;
  }
  start(cmd: Command, input: OperationPayload<"previs.batch-start">) {
    const head = this.assertScope(cmd),
      source = stageAt(this.core.store.stateAt(head.eventId), input.nodeId);
    const scenes = new Map<string, string>(),
      unique = new Set<string>(),
      items: Item[] = [];
    for (const request of input.shots) {
      const key = JSON.stringify([request.sceneId, request.shotId]);
      if (unique.has(key)) continue;
      unique.add(key);
      const scene = sceneAt(
          source,
          request.sceneId,
          request.expectedSceneRevision,
        ),
        shot = scene.shots.find((s) => s.id === request.shotId);
      if (!shot)
        throw new DxError("not.found", {
          reason: "previs-shot",
          shotId: request.shotId,
        });
      let sceneHash = scenes.get(scene.sceneId);
      if (!sceneHash) {
        sceneHash = hashOf(scene);
        scenes.set(scene.sceneId, sceneHash);
      }
      const signature = hashOf([sceneHash, shot.id]);
      const success = this.core.db.get<{ job_id: string }>(
        "SELECT job_id FROM previs_batch_success WHERE branch_id=? AND node_id=? AND signature=?",
        head.branchId,
        input.nodeId,
        signature,
      );
      items.push({
        ...request,
        signature,
        name: scene.name + " · " + shot.name,
        state: success ? "succeeded" : "waiting",
        ...(success ? { jobId: success.job_id } : {}),
      });
    }
    const signature = hashOf(items.map((i) => i.signature)),
      old = this.latest(head.branchId, input.nodeId);
    if (old?.signature === signature && old.mode !== "ended")
      return this.status(head.branchId, input.nodeId);
    if (old && (old.activeJobId || !["completed", "ended"].includes(old.mode)))
      throw new DxError("input.invalid", {
        reason: "finish-or-end-existing-shot-queue",
      });
    const b: Batch = {
      id: newId(),
      nodeId: input.nodeId,
      projectId: cmd.projectId,
      branchId: head.branchId,
      frozenHead: head.eventId,
      signature,
      items,
      mode: items.every((i) => i.state === "succeeded")
        ? "completed"
        : "running",
    };
    this.save(b);
    this.active ||= b.mode === "running";
    return this.status(head.branchId, input.nodeId);
  }
  control(cmd: Command, input: OperationPayload<"previs.batch-control">) {
    const head = this.assertScope(cmd);
    const b = this.latest(head.branchId, input.nodeId);
    if (!b || b.id !== input.batchId)
      throw new DxError("state.stale", { reason: "shot-queue-changed" });
    this.reconcile(b);
    if (b.mode === "completed") {
      this.save(b);
      return this.status(head.branchId, input.nodeId);
    }
    if (input.action === "resume") {
      b.mode = "running";
      this.active = true;
    } else if (input.action === "end") {
      b.mode = "ended";
    } else b.mode = b.activeJobId ? "draining" : "paused";
    this.save(b);
    if (input.action === "cancel-current" && b.activeJobId)
      this.core.previsJobs.update(b.activeJobId, { state: "cancelled" });
    return this.status(head.branchId, input.nodeId);
  }
  private reconcile(b: Batch) {
    if (b.activeJobId) {
      const item = b.items.find((i) => i.jobId === b.activeJobId),
        job = this.job(b.activeJobId);
      if (!item || !job)
        throw new DxError("state.stale", { reason: "missing-frozen-shot-job" });
      if (!terminal(job.state)) return;
      item.state = job.state as Item["state"];
      if (job.error) item.error = job.error;
      if (item.state === "succeeded")
        this.core.db.run(
          "INSERT OR IGNORE INTO previs_batch_success(branch_id,node_id,signature,job_id) VALUES(?,?,?,?)",
          b.branchId,
          b.nodeId,
          item.signature,
          b.activeJobId,
        );
      else if (b.mode !== "ended") b.mode = "paused";
      delete b.activeJobId;
    }
    if (b.items.every((i) => i.state === "succeeded")) b.mode = "completed";
    else if (b.mode === "draining") b.mode = "paused";
  }
  changed(jobId: string) {
    if (
      !this.core.db.get(
        "SELECT id FROM previs_batches WHERE active_job=?",
        jobId,
      )
    )
      return;
    this.active = true;
    this.wake();
  }
  wake() {
    if (this.scheduled || !this.active || this.core.closed) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      if (this.core.closed) return;
      this.active = false;
      for (const batch of this.open()) {
        let nextJob: string | undefined,
          changed = false;
        this.core.db.tx(() => {
          const before = JSON.stringify(batch);
          this.reconcile(batch);
          if (
            batch.branchId !== this.core.store.head()?.branchId &&
            batch.mode === "running"
          )
            batch.mode = batch.activeJobId ? "draining" : "paused";
          if (batch.mode === "running" && !batch.activeJobId) {
            const item = batch.items.find((i) => i.state !== "succeeded");
            if (item)
              try {
                const frozen = {
                  eventId: batch.frozenHead,
                  branchId: batch.branchId,
                };
                const job = this.core.previsJobs.queue(
                  {
                    commandId: newId(),
                    branchId: batch.branchId,
                    expectedHead: batch.frozenHead,
                  },
                  {
                    nodeId: batch.nodeId,
                    sceneId: item.sceneId,
                    expectedSceneRevision: item.expectedSceneRevision,
                    shotId: item.shotId,
                    format: "video",
                  },
                  "export",
                  frozen,
                );
                batch.activeJobId = nextJob = item.jobId = job.jobId;
                item.state = "running";
                delete item.error;
              } catch (error) {
                item.state = "failed";
                item.error = String(error);
                batch.mode = "paused";
              }
          }
          if (before !== JSON.stringify(batch)) {
            this.save(batch);
            changed = true;
          }
        });
        if (batch.mode === "running" || batch.activeJobId) this.active = true;
        if (nextJob) this.core.previsJobs.notify(nextJob);
        if (changed) this.core.publish("run");
      }
    });
  }
}
