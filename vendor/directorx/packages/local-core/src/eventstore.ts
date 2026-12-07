import {
  EVENT_LANE,
  EventPayloads,
  newId,
  REDUCER_VERSION,
  type ActorKind,
  type EventEnvelope,
  type EventType,
  type Lane,
} from "@dx/contracts";
import { canonicalJson, emptyState, reduceAll, type ContentState } from "@dx/domain";
import { hashOf } from "@dx/flow";
import type { Db } from "./sqlite";

/**
 * The append-only log. One physical log; creative state replays along a head's
 * content ancestry (never `sequence <= x`, which would mix branches); control and operational events
 * reference their causal head without becoming creative ancestors. Snapshots every 50 content events
 * are caches with a state hash: a corrupt one is discarded and rebuilt from verified events.
 */

export const SNAPSHOT_EVERY = 50;

interface EventRow {
  sequence: number;
  event_id: string;
  project_id: string;
  branch_id: string | null;
  lane: Lane;
  parent_event_id: string | null;
  causal_head: string | null;
  command_id: string;
  actor: ActorKind;
  event_type: string;
  schema_version: number;
  reducer_version: string;
  payload_json: string;
  recorded_at: string;
  event_hash: string;
}

export interface NewEvent {
  type: EventType;
  payload: Record<string, unknown>;
}

export interface BranchRow {
  branch_id: string;
  fork_event_id: string;
  tip_event_id: string;
  intent_revision: number;
  name: string;
  hidden: number;
}

export interface CheckpointRow {
  checkpoint_id: string;
  branch_id: string;
  event_id: string;
  label: string;
  reason: string;
  created_at: string;
}

export const DEVICE = "local";

export class EventStore {
  private readonly cache = new Map<string, ContentState>();

  constructor(
    private readonly db: Db,
    readonly projectId: string,
  ) {}

  // ─── commands ──────────────────────────────────────────────────────────────────────────────────────

  command(commandId: string): { request_hash: string; operation: string; result_json: string | null } | undefined {
    return this.db.get("SELECT request_hash, operation, result_json FROM commands WHERE command_id = ?", commandId);
  }

  beginCommand(commandId: string, requestHash: string, operation: string, actor: string): void {
    this.db.run("INSERT INTO commands (command_id, request_hash, operation, actor) VALUES (?, ?, ?, ?)", commandId, requestHash, operation, actor);
  }

  finishCommand(commandId: string, result: unknown): void {
    this.db.run("UPDATE commands SET result_json = ?, committed_at = ? WHERE command_id = ?", JSON.stringify(result), new Date().toISOString(), commandId);
  }

  // ─── events ────────────────────────────────────────────────────────────────────────────────────────

  /**
   * Append a batch for one command. Content events chain from `contentParent` in order; the last content
   * event is the new tip. Payloads are validated against the closed v1 schemas before anything is written.
   */
  append(
    commandId: string,
    actor: ActorKind,
    branchId: string | null,
    contentParent: string | null,
    causalHead: string | null,
    items: NewEvent[],
  ): EventEnvelope[] {
    const out: EventEnvelope[] = [];
    let parent = contentParent;
    let causal = causalHead;
    for (const item of items) {
      const payload = EventPayloads[item.type].parse(item.payload) as Record<string, unknown>;
      const lane = EVENT_LANE[item.type];
      const id = newId();
      const recordedAt = new Date().toISOString();
      const parentId = lane === "content" ? parent : null;
      const parentHash = parentId ? this.db.get<{ event_hash: string }>("SELECT event_hash FROM events WHERE event_id = ?", parentId)?.event_hash ?? null : null;
      const eventHash = hashOf({ id, type: item.type, lane, parentId, parentHash, causal, commandId, actor, payload, recordedAt });
      const r = this.db.run(
        `INSERT INTO events (event_id, project_id, branch_id, lane, parent_event_id, causal_head, command_id, actor, event_type,
           schema_version, reducer_version, payload_json, recorded_at, event_hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id,
        this.projectId,
        branchId,
        lane,
        parentId,
        lane === "content" ? null : causal,
        commandId,
        actor,
        item.type,
        1,
        REDUCER_VERSION,
        canonicalJson(payload),
        recordedAt,
        eventHash,
      );
      out.push({
        id,
        sequence: r.lastInsertRowid,
        projectId: this.projectId,
        branchId,
        lane,
        parentEventId: parentId,
        causalHead: lane === "content" ? null : causal,
        commandId,
        actor,
        type: item.type,
        schemaVersion: 1,
        reducerVersion: REDUCER_VERSION,
        recordedAt,
        payload,
      });
      if (lane === "content") {
        parent = id;
        causal = id;
      }
    }
    return out;
  }

  event(id: string): EventEnvelope | undefined {
    const row = this.db.get<EventRow>("SELECT * FROM events WHERE event_id = ?", id);
    return row ? toEnvelope(row) : undefined;
  }

  cursor(): number {
    return this.db.get<{ s: number | null }>("SELECT MAX(sequence) AS s FROM events")?.s ?? 0;
  }

  page(afterSequence: number, limit: number): EventEnvelope[] {
    return this.db.all<EventRow>("SELECT * FROM events WHERE sequence > ? ORDER BY sequence LIMIT ?", afterSequence, Math.min(limit, 1000)).map(toEnvelope);
  }

  /** Content ancestors of `head`, root first. */
  ancestry(head: string): EventEnvelope[] {
    const rows = this.db.all<EventRow & { depth: number }>(
      `WITH RECURSIVE anc(event_id, depth) AS (
         SELECT ?, 0
         UNION ALL
         SELECT e.parent_event_id, anc.depth + 1 FROM events e JOIN anc ON e.event_id = anc.event_id
         WHERE e.parent_event_id IS NOT NULL
       )
       SELECT e.*, anc.depth FROM anc JOIN events e ON e.event_id = anc.event_id ORDER BY anc.depth DESC`,
      head,
    );
    return rows.map(toEnvelope);
  }

  isAncestor(ancestor: string, of: string): boolean {
    const r = this.db.get<{ ok: number }>(
      `WITH RECURSIVE anc(event_id) AS (
         SELECT ? UNION ALL
         SELECT e.parent_event_id FROM events e JOIN anc ON e.event_id = anc.event_id WHERE e.parent_event_id IS NOT NULL
       ) SELECT 1 AS ok FROM anc WHERE event_id = ? LIMIT 1`,
      of,
      ancestor,
    );
    return !!r;
  }

  /** The creative state at a content head: nearest valid snapshot plus the remaining ancestors. */
  stateAt(head: string): ContentState {
    const hit = this.cache.get(head);
    if (hit) return hit;
    const chain = this.ancestry(head);
    let base: ContentState | null = null;
    let from = 0;
    for (let i = chain.length - 1; i >= 0; i--) {
      const snap = this.db.get<{ state_json: string; state_hash: string }>(
        "SELECT state_json, state_hash FROM snapshots WHERE head_event_id = ? AND reducer_version = ?",
        chain[i]!.id,
        REDUCER_VERSION,
      );
      if (!snap) continue;
      const state = JSON.parse(snap.state_json) as ContentState;
      if (hashOf(state) !== snap.state_hash) {
        this.db.run("DELETE FROM snapshots WHERE head_event_id = ? AND reducer_version = ?", chain[i]!.id, REDUCER_VERSION);
        continue;
      }
      base = state;
      from = i + 1;
      break;
    }
    const state = reduceAll(base ?? emptyState(this.projectId), chain.slice(from));
    this.remember(head, state);
    if (chain.length - from >= SNAPSHOT_EVERY) this.snapshot(head, state);
    return state;
  }

  /** After a commit: extend a cached parent state instead of replaying. */
  advance(fromHead: string | null, events: EventEnvelope[]): ContentState | null {
    const content = events.filter((e) => e.lane === "content");
    if (!content.length) return fromHead ? this.stateAt(fromHead) : null;
    const base = fromHead ? this.stateAt(fromHead) : emptyState(this.projectId);
    const state = reduceAll(base, content);
    this.remember(content.at(-1)!.id, state);
    return state;
  }

  /**
   * The state as it is, keys in the order things were made: wires into one input are read in that order (a node's
   * identity, the order its references reach a model), so sorted keys would change what replay gives. The hash is of
   * the canonical form, so the check is the same either way.
   */
  private snapshot(head: string, state: ContentState): void {
    this.db.run(
      "INSERT OR REPLACE INTO snapshots (head_event_id, reducer_version, state_json, state_hash, created_at) VALUES (?, ?, ?, ?, ?)",
      head,
      REDUCER_VERSION,
      JSON.stringify(state),
      hashOf(state),
      new Date().toISOString(),
    );
  }

  private remember(head: string, state: ContentState): void {
    this.cache.set(head, state);
    if (this.cache.size > 32) this.cache.delete(this.cache.keys().next().value!);
  }

  // ─── branches, checkpoints, heads ──────────────────────────────────────────────────────────────────

  createBranch(branchId: string, forkEventId: string, name: string, lastEventId: string): void {
    this.db.run(
      "INSERT INTO branches (branch_id, fork_event_id, tip_event_id, intent_revision, name, hidden, last_event_id) VALUES (?, ?, ?, 0, ?, 0, ?)",
      branchId,
      forkEventId,
      forkEventId,
      name,
      lastEventId,
    );
  }

  branch(branchId: string): BranchRow | undefined {
    return this.db.get<BranchRow>("SELECT * FROM branches WHERE branch_id = ?", branchId);
  }

  branches(): BranchRow[] {
    return this.db.all<BranchRow>("SELECT * FROM branches ORDER BY rowid");
  }

  setTip(branchId: string, tip: string, intentRevision: number, lastEventId: string): void {
    this.db.run("UPDATE branches SET tip_event_id = ?, intent_revision = ?, last_event_id = ? WHERE branch_id = ?", tip, intentRevision, lastEventId, branchId);
  }

  addCheckpoint(branchId: string, eventId: string, reason: "pick" | "take" | "render" | "named" | "command", label: string, lastEventId: string): string {
    const id = newId();
    this.db.run(
      "INSERT INTO checkpoints (checkpoint_id, branch_id, event_id, label, reason, last_event_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      id,
      branchId,
      eventId,
      label,
      reason,
      lastEventId,
      new Date().toISOString(),
    );
    return id;
  }

  checkpoint(id: string): CheckpointRow | undefined {
    return this.db.get<CheckpointRow>("SELECT * FROM checkpoints WHERE checkpoint_id = ?", id);
  }

  checkpointAt(eventId: string): CheckpointRow | undefined {
    return this.db.get<CheckpointRow>("SELECT * FROM checkpoints WHERE event_id = ? ORDER BY rowid LIMIT 1", eventId);
  }

  renameCheckpoint(id: string, label: string, reason?: "named"): void {
    if (reason) this.db.run("UPDATE checkpoints SET label = ?, reason = ? WHERE checkpoint_id = ?", label, reason, id);
    else this.db.run("UPDATE checkpoints SET label = ? WHERE checkpoint_id = ?", label, id);
  }

  namedCheckpoints(): CheckpointRow[] {
    return this.db.all<CheckpointRow>("SELECT * FROM checkpoints WHERE reason <> 'command' ORDER BY rowid DESC LIMIT 50");
  }

  /**
   * The step a content event belongs to (r44): the impactId its command's edit carries. Commands that share one are one
   * step for the person, so a change too big for one command (100 changes at most) still undoes and redoes in one go.
   */
  impactOf(eventId: string): string | null {
    const row = this.db.get<{ payload_json: string }>(
      "SELECT payload_json FROM events WHERE command_id = (SELECT command_id FROM events WHERE event_id = ?) AND event_type IN ('GraphPatched', 'ParamSet') ORDER BY sequence LIMIT 1",
      eventId,
    );
    const impact = row ? (JSON.parse(row.payload_json) as { impactId?: unknown }).impactId : null;
    return typeof impact === "string" ? impact : null;
  }

  /** The nearest checkpoint strictly above `head` on its content ancestry, past any of the head's own step: where undo goes. */
  undoTarget(head: string): CheckpointRow | undefined {
    const chain = this.ancestry(head);
    const step = this.impactOf(head);
    for (let i = chain.length - 2; i >= 0; i--) {
      const c = this.checkpointAt(chain[i]!.id);
      if (c && !(step && this.impactOf(c.event_id) === step)) return c;
    }
    return undefined;
  }

  /** The first checkpoint after `head` on the path to the branch tip, at the end of its step: where redo goes. */
  redoTarget(head: string, tip: string): CheckpointRow | undefined {
    if (head === tip || !this.isAncestor(head, tip)) return undefined;
    const chain = this.ancestry(tip);
    const at = chain.findIndex((e) => e.id === head);
    let found: CheckpointRow | undefined;
    let step: string | null = null;
    for (let i = at + 1; i < chain.length; i++) {
      const c = this.checkpointAt(chain[i]!.id);
      if (!c) continue;
      if (found && !(step && this.impactOf(c.event_id) === step)) break;
      if (!found) step = this.impactOf(c.event_id);
      found = c;
    }
    return found;
  }

  head(): { branchId: string; eventId: string } | undefined {
    const r = this.db.get<{ selected_branch_id: string; selected_event_id: string }>("SELECT selected_branch_id, selected_event_id FROM device_heads WHERE device_id = ?", DEVICE);
    return r ? { branchId: r.selected_branch_id, eventId: r.selected_event_id } : undefined;
  }

  setHead(branchId: string, eventId: string, lastEventId: string): void {
    this.db.run(
      `INSERT INTO device_heads (device_id, selected_branch_id, selected_event_id, last_event_id) VALUES (?, ?, ?, ?)
       ON CONFLICT(device_id) DO UPDATE SET selected_branch_id = excluded.selected_branch_id, selected_event_id = excluded.selected_event_id, last_event_id = excluded.last_event_id`,
      DEVICE,
      branchId,
      eventId,
      lastEventId,
    );
  }
}

function toEnvelope(r: EventRow): EventEnvelope {
  return {
    id: r.event_id,
    sequence: r.sequence,
    projectId: r.project_id,
    branchId: r.branch_id,
    lane: r.lane,
    parentEventId: r.parent_event_id,
    causalHead: r.causal_head,
    commandId: r.command_id,
    actor: r.actor,
    type: r.event_type,
    schemaVersion: 1,
    reducerVersion: r.reducer_version,
    recordedAt: r.recorded_at,
    payload: JSON.parse(r.payload_json) as Record<string, unknown>,
  };
}
