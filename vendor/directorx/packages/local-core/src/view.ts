import {
  micros,
  ZERO,
  type ActorKind,
  type AssetView,
  type BudgetView,
  type CanvasView,
  type Failure,
  type L10n,
  type MediaType,
  type Money,
  type NodeView,
  type PendingApproval,
  type RunJobView,
  type RunState,
  type RunView,
  type Scope,
  type TakeView,
} from "@dx/contracts";
import type { ContentState } from "@dx/domain";
import { nodeStatus, outputValue, producerOf, timelineOf, viewedSource, type AssetMeta, type StatusContext } from "@dx/flow";
import type { EventStore } from "./eventstore";
import type { Db } from "./sqlite";

/**
 * The presentation projection: the creative state of the
 * selected head joined with the operational state that is never rewound (runs, money). Rebuilt on demand.
 */

interface AssetRow {
  asset_hash: string;
  byte_count: number;
  mime_type: string;
  duration_us: number | null;
  metadata_json: string;
}
interface JobRow {
  job_id: string;
  run_id: string;
  node_id: string;
  input_hash: string;
  state: RunJobView["state"] | "accepted";
  output_asset_hash: string | null;
  seq: number;
  provider: string;
  model: string;
  provider_task_id: string | null;
  estimate_micros: number;
  maximum_micros: number;
  actual_micros: number | null;
  failure_json: string | null;
  facts_json: string | null;
  started_at: string | null;
  finished_at: string | null;
}
interface RunRow {
  run_id: string;
  state: RunState;
  quote_id: string;
  scope_json: string;
  estimate_micros: number;
  maximum_micros: number;
  billed_micros: number;
  provider_micros: number;
  requested_by: ActorKind;
  created_at: string;
  updated_at: string;
}

export class ViewBuilder {
  constructor(
    private readonly db: Db,
    private readonly store: EventStore,
  ) {}

  assetMeta(hash: string): AssetMeta | undefined {
    const r = this.db.get<AssetRow>("SELECT * FROM assets WHERE asset_hash = ?", hash);
    if (!r) return undefined;
    const m = JSON.parse(r.metadata_json) as { mediaType: MediaType; width?: number | null; height?: number | null; voice?: { provider: string; id: string; name: string } };
    const remote = this.db.get<{ url: string; expires_at: string }>("SELECT url, expires_at FROM asset_remotes WHERE asset_hash = ?", hash);
    return {
      hash,
      mediaType: m.mediaType,
      mime: r.mime_type,
      sizeBytes: r.byte_count,
      width: m.width ?? null,
      height: m.height ?? null,
      durationUs: r.duration_us,
      remote: remote ? { url: remote.url, expiresAt: remote.expires_at } : null,
      voice: m.voice ?? null,
    };
  }

  statusContext(): StatusContext {
    const jobs = this.db.all<JobRow>("SELECT * FROM jobs ORDER BY rowid");
    const provenance = new Map<string, { semanticHash: string; runId: string }>();
    const active = new Map<string, "queued" | "running">();
    const latest = new Map<string, JobRow>();
    for (const j of jobs) {
      if (j.output_asset_hash) {
        provenance.set(`${j.node_id}|${j.output_asset_hash}`, { semanticHash: j.input_hash, runId: j.run_id });
        if (!provenance.has(j.output_asset_hash)) provenance.set(j.output_asset_hash, { semanticHash: j.input_hash, runId: j.run_id });
      }
      if (j.state === "queued" || j.state === "submitting") active.set(j.node_id, active.get(j.node_id) ?? "queued");
      if (j.state === "accepted" || j.state === "running") active.set(j.node_id, "running");
      latest.set(j.node_id, j);
    }
    const takes = new Map<string, number>();
    for (const j of jobs) if (j.output_asset_hash) takes.set(j.node_id, (takes.get(j.node_id) ?? 0) + 1);
    return {
      takeCount: (n) => takes.get(n) ?? 0,
      assets: (h) => this.assetMeta(h),
      provenance: (h, nodeId) => (nodeId ? provenance.get(`${nodeId}|${h}`) : undefined) ?? provenance.get(h),
      activeJob: (n) => active.get(n),
      failedFor: (n, h) => {
        const j = latest.get(n);
        return !!j && j.input_hash === h && (j.state === "failed" || j.state === "uncertain");
      },
    };
  }

  budget(): BudgetView {
    const ev = this.db.get<{ payload_json: string }>("SELECT payload_json FROM events WHERE event_type = 'BudgetChanged' ORDER BY sequence DESC LIMIT 1");
    const b = ev ? (JSON.parse(ev.payload_json) as { cap: Money; revision: number }) : { cap: ZERO, revision: 0 };
    const sum = (kind: string) => this.db.get<{ s: number | null }>("SELECT SUM(amount_micros) AS s FROM ledger_entries WHERE kind = ?", kind)?.s ?? 0;
    return { cap: b.cap, spent: micros(sum("charge") - sum("refund")), reserved: micros(Math.max(0, sum("hold") - sum("release"))), revision: b.revision };
  }

  runs(limit = 20): RunView[] {
    const rows = this.db.all<RunRow>("SELECT * FROM runs ORDER BY created_at DESC LIMIT ?", limit);
    return rows.map((r) => {
      const jobs = this.db.all<JobRow>("SELECT * FROM jobs WHERE run_id = ? ORDER BY seq", r.run_id);
      return {
        id: r.run_id,
        state: r.state,
        scope: JSON.parse(r.scope_json) as Scope,
        quoteId: r.quote_id,
        estimate: micros(r.estimate_micros),
        maximum: micros(r.maximum_micros),
        userBilled: micros(r.billed_micros),
        providerActual: micros(r.provider_micros),
        jobs: jobs.map(jobView),
        requestedBy: r.requested_by,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });
  }

  takes(nodeId: string): TakeView[] {
    const rows = this.db.all<JobRow & { created: string }>(
      "SELECT j.*, COALESCE(j.finished_at, j.started_at, '') AS created FROM jobs j WHERE j.node_id = ? AND j.output_asset_hash IS NOT NULL ORDER BY j.rowid DESC",
      nodeId,
    );
    return rows.map((j) => {
      const facts = j.facts_json ? (JSON.parse(j.facts_json) as Record<string, unknown>) : {};
      const meta = this.assetMeta(j.output_asset_hash!);
      return {
        assetHash: j.output_asset_hash!,
        mediaType: meta?.mediaType ?? "video",
        runId: j.run_id,
        semanticHash: j.input_hash,
        createdAt: j.created,
        provider: j.provider,
        model: j.model,
        seed: typeof facts["seed"] === "number" ? (facts["seed"] as number) : null,
        // What the person paid for this take: the vendor's actual, never more than the approved maximum.
        cost: micros(Math.min(j.actual_micros ?? 0, j.maximum_micros)),
        note: takeNote(facts),
      };
    });
  }

  assets(): Record<string, AssetView> {
    const out: Record<string, AssetView> = {};
    for (const r of this.db.all<AssetRow & { created: string }>(
      "SELECT a.*, e.recorded_at AS created FROM assets a JOIN events e ON e.event_id = a.registered_event_id ORDER BY e.sequence",
    )) {
      const m = JSON.parse(r.metadata_json) as { mediaType: MediaType; width?: number | null; height?: number | null; name?: string | null; origin?: "import" | "generated"; voice?: { provider: string; id: string; name: string } };
      out[r.asset_hash] = {
        hash: r.asset_hash,
        mediaType: m.mediaType,
        mime: r.mime_type,
        sizeBytes: r.byte_count,
        width: m.width ?? null,
        height: m.height ?? null,
        durationUs: r.duration_us,
        name: m.name ?? null,
        origin: m.origin ?? "import",
        createdAt: r.created,
        ...(m.voice ? { voice: m.voice } : {}),
      };
    }
    return out;
  }

  nodes(s: ContentState, ctx: StatusContext = this.statusContext()): NodeView[] {
    const memo = new Map<string, string>();
    const latestFailure = new Map<string, Failure>();
    const runs = new Map<string, { count: number; micros: number }>();
    for (const j of this.db.all<{ node_id: string; failure_json: string | null; state: string; actual_micros: number | null; maximum_micros: number }>(
      "SELECT node_id, failure_json, state, actual_micros, maximum_micros FROM jobs ORDER BY rowid",
    )) {
      if (j.state === "failed" && j.failure_json) latestFailure.set(j.node_id, JSON.parse(j.failure_json) as Failure);
      else latestFailure.delete(j.node_id);
      if (j.state === "succeeded" || j.state === "failed") {
        const r = runs.get(j.node_id) ?? { count: 0, micros: 0 };
        runs.set(j.node_id, { count: r.count + (j.state === "succeeded" ? 1 : 0), micros: r.micros + Math.min(j.actual_micros ?? 0, j.maximum_micros) });
      }
    }
    return Object.values(s.nodes).map((n) => {
      const st = nodeStatus(s, n.id, ctx, memo);
      const prov = n.output ? ctx.provenance(n.output.assetHash, n.id) : undefined;
      return {
        id: n.id,
        type: n.type,
        version: n.version,
        title: n.title,
        params: n.params,
        position: n.position,
        output: n.output ? { ...n.output, semanticHash: prov?.semanticHash ?? null, runId: prov?.runId ?? null } : null,
        takes: this.takes(n.id),
        semanticHash: st.semanticHash,
        status: st.status,
        blockedBy: st.blockedBy,
        lastFailure: st.status === "failed" ? latestFailure.get(n.id) ?? null : null,
        createdBy: n.createdBy,
        price: null,
        cannotRun: null,
        activeJob: this.activeJob(n.id),
        runs: { count: runs.get(n.id)?.count ?? 0, spent: micros(runs.get(n.id)?.micros ?? 0) },
        viewing: viewedSource(s, n.id) ? { nodeId: producerOf(s, n.id), assetHash: (outputValue(s, n.id, ctx.assets) as { assetHash?: string } | null)?.assetHash ?? null } : null,
        group: n.group ?? null,
      };
    });
  }

  activeJob(nodeId: string): NodeView["activeJob"] {
    const j = this.db.get<{ run_id: string; started_at: string | null; provider: string }>(
      "SELECT run_id, started_at, provider FROM jobs WHERE node_id = ? AND state IN ('queued','submitting','accepted','running') ORDER BY rowid DESC LIMIT 1",
      nodeId,
    );
    return j ? { runId: j.run_id, startedAt: j.started_at, provider: j.provider } : null;
  }

  canvas(pending: PendingApproval[]): CanvasView {
    const head = this.store.head()!;
    const branch = this.store.branch(head.branchId)!;
    const s = this.store.stateAt(head.eventId);
    const current = this.store.checkpointAt(head.eventId);
    const undo = this.store.undoTarget(head.eventId);
    const redo = this.store.redoTarget(head.eventId, branch.tip_event_id);
    return {
      projectId: this.store.projectId,
      branchId: head.branchId,
      head: head.eventId,
      cursor: this.store.cursor(),
      intentRevision: s.intentRevision,
      title: s.title,
      brief: s.brief,
      nodes: this.nodes(s),
      edges: Object.values(s.edges),
      groups: Object.values(s.groups).map((g) => ({ ...g, members: Object.values(s.nodes).filter((n) => n.group === g.id).map((n) => n.id) })),
      assets: this.assets(),
      budget: this.budget(),
      runs: this.runs(),
      pendingApprovals: pending,
      summaries: s.summaries.slice(-20).map((x) => ({ eventId: x.eventId, phase: x.phase, oneLine: x.oneLine, fullText: x.fullText, actor: x.actor, recordedAt: x.recordedAt })),
      history: {
        current: current?.checkpoint_id ?? null,
        undoTo: undo?.checkpoint_id ?? null,
        redoTo: redo?.checkpoint_id ?? null,
        named: this.store.namedCheckpoints().map((c) => ({ id: c.checkpoint_id, eventId: c.event_id, label: c.label, reason: c.reason, createdAt: c.created_at })),
        branches: this.store.branches().map((b) => ({ id: b.branch_id, name: b.name, tip: b.tip_event_id, hidden: !!b.hidden, current: b.branch_id === head.branchId })),
      },
      timeline: timelineOf(s, (h) => this.assetMeta(h)),
    };
  }
}

function jobView(j: JobRow): RunJobView {
  return {
    nodeId: j.node_id,
    state: j.state === "accepted" ? "running" : j.state,
    provider: j.provider,
    model: j.model,
    providerTaskId: j.provider_task_id,
    estimate: micros(j.estimate_micros),
    actual: j.actual_micros === null ? null : micros(j.actual_micros),
    outputAsset: j.output_asset_hash,
    failure: j.failure_json ? (JSON.parse(j.failure_json) as Failure) : null,
    startedAt: j.started_at,
    finishedAt: j.finished_at,
  };
}

/** A dialogue take says whether it was checked against its script, and whether it was voiced again line by line. */
export function takeNote(facts: Record<string, unknown>): L10n | null {
  const base = linesNote(facts);
  const made = typeof facts["delivery"] === "string" ? facts["delivery"] : "";
  const missed = typeof facts["deliveryMissed"] === "string" ? facts["deliveryMissed"] : "";
  if (!made && !missed) return base;
  const zh = (s: string) => s.replace(/stressed/g, "重读").replace(/light/g, "轻读").replace(/held/g, "拖长").replace(/run together/g, "连读").replace(/slower/g, "放慢").replace(/faster/g, "加快").replace(/ · /g, "、");
  const en = [made && `Marks made: ${made}`, missed && `not placed (its words were not found): ${missed}`].filter(Boolean).join("; ");
  const cn = [made && `已做标注：${zh(made)}`, missed && `未能放上（没找到对应的词）：${zh(missed)}`].filter(Boolean).join("；");
  return base ? { en: `${base.en}. ${en}`, zh: `${base.zh}。${cn}` } : { en, zh: cn };
}

function linesNote(facts: Record<string, unknown>): L10n | null {
  const heard = typeof facts["heard"] === "string" ? facts["heard"] : "";
  const total = heard.split("/")[1] ?? "";
  const doubt = typeof facts["doubtful"] === "string" ? facts["doubtful"] : "";
  const unsure = doubt ? { en: `; line ${doubt} may not match the script, listen to it`, zh: `；第 ${doubt} 句可能与台本不符，请试听` } : { en: "", zh: "" };
  // Each speaker's lines voiced in one take, so a voice stays the same from line to line.
  const together = typeof facts["grouped"] === "string" ? { en: ", each speaker's lines in one take", zh: "，每位说话人的台词一次生成" } : { en: "", zh: "" };
  if (facts["fellBack"] === true) {
    const missing = String(facts["missing"] ?? "");
    return { en: `Voiced again line by line${together.en}: MOSS-TTSD left out line ${missing}${unsure.en}`, zh: `已逐句重配${together.zh}：MOSS-TTSD 漏了第 ${missing} 句${unsure.zh}` };
  }
  if (facts["voicing"] === "lines") return { en: `Voiced line by line${together.en}${unsure.en}`, zh: `逐句生成${together.zh}${unsure.zh}` };
  if (facts["checked"] === true) return { en: `Checked: all ${total} lines heard`, zh: `已核对：${total} 句都在` };
  if (facts["checked"] === false) return { en: "Not checked: the check could not run", zh: "未核对：核对未能运行" };
  if (doubt) return { en: `The words may not match the line, listen to it`, zh: `字句可能与台词不符，请试听` };
  return null;
}
