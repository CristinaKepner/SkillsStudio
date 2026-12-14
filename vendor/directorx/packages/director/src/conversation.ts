import type { ActivityEvent, StepNote, StructuredToolResult } from "./activity";
import type { DirectorContext } from "./context";
import { parsePlan, type Plan } from "@dx/contracts/plan";

/**
 * A Director conversation: the turns asked one after another in the Director panel, kept with the project so
 * the person can leave it, start another and come back to it later (the history). Each turn still runs on its
 * own; what the Director remembers of the earlier turns is the short recap below, written into the next one.
 * No imports beyond types: the renderer uses the same reducer as main.
 */

export interface TurnStep {
  callId: string;
  tool: string;
  input: unknown;
  ok: boolean | null;
  summary: string;
  note?: StepNote;
  structured?: StructuredToolResult;
  at: string;
}

export interface TurnRecord {
  source?: "reference-video";
  turnId: string;
  intent: string;
  runtime: string;
  version: string | null;
  startedAt: string;
  checkpointId: string | null;
  model: string | null;
  reasoningEffort?: string | null;
  status: "working" | "done" | "error" | "stopped";
  steps: TurnStep[];
  texts: string[];
  result: string | null;
  costUsd: number | null;
  error: string | null;
  /** Context captured when this request was submitted; absent in older conversation files. */
  context?: DirectorContext;
  /** Latest valid structured Plan snapshot emitted by the turn's MCP tools. */
  plan?: Plan;
  /** How this execution was created when it is a sibling of an existing message. */
  origin?: TurnOrigin;
}

export interface TurnOrigin {
  kind: "new" | "edit" | "reload";
  sourceMessageId: string;
}

export interface ConversationMessage {
  id: string;
  role: "user" | "assistant";
  parentId: string | null;
  turnId: string;
  /** The previous message this version was derived from, not its tree parent. */
  sourceMessageId?: string;
}

export interface ConversationMessageGraph {
  version: 1;
  revision: number;
  headId: string | null;
  /** Stored in creation order, with parents before children. */
  messages: ConversationMessage[];
}

export interface DirectorQueueItem {
  queueId: string;
  text: string;
  attachments: DirectorContext["attachments"];
  lane: "queue" | "steer";
  position: number;
  parentMessageId: string | null;
  createdAt: string;
}

export interface ConversationRecord {
  id: string;
  /** The first request, until the person renames it. */
  title: string;
  /** Renamed by the person: the title no longer follows the first request. */
  named?: boolean;
  createdAt: string;
  updatedAt: string;
  turns: TurnRecord[];
  /** Optional on old files; ConversationArchive migrates the linear transcript on load. */
  messageGraph?: ConversationMessageGraph;
  /** Composer messages waiting for a Director turn; renderer queue is only a projection of this list. */
  queuedMessages?: DirectorQueueItem[];
}

/** A history entry: enough to find a conversation again without loading its turns. */
export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  turns: number;
  /** What the turns cost on the person's own runtime account, where it reports it (Claude Code does). */
  costUsd: number | null;
  runtime: string | null;
  /** The last thing the Director said, one line. */
  last: string | null;
  active: boolean;
}

/** What the panel needs: the conversation in it, and the rest of the history (newest first). */
export interface ConversationState {
  active: ConversationRecord;
  history: ConversationSummary[];
}

export function newTurn(meta: Pick<TurnRecord, "turnId" | "intent" | "runtime" | "version" | "startedAt" | "checkpointId" | "context" | "source">): TurnRecord {
  return { ...meta, model: null, status: "working", steps: [], texts: [], result: null, costUsd: null, error: null };
}

/**
 * A deterministic migration for conversations written before message siblings existed.
 * The first implementation is intentionally linear; new edits/reloads use the persisted graph below.
 */
export function graphFromTurns(turns: readonly TurnRecord[]): ConversationMessageGraph {
  const messages: ConversationMessage[] = [];
  let parentId: string | null = null;
  for (const turn of turns) {
    const userId = `${turn.turnId}:u`;
    const assistantId = `${turn.turnId}:a`;
    messages.push({ id: userId, role: "user", parentId, turnId: turn.turnId });
    messages.push({ id: assistantId, role: "assistant", parentId: userId, turnId: turn.turnId });
    parentId = assistantId;
  }
  return { version: 1, revision: messages.length, headId: parentId, messages };
}

export function messagePath(graph: ConversationMessageGraph, headId = graph.headId): ConversationMessage[] {
  if (!headId) return [];
  const byId = new Map(graph.messages.map((message) => [message.id, message]));
  const path: ConversationMessage[] = [];
  let current = byId.get(headId);
  while (current) {
    path.push(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path.reverse();
}

export function messageSiblings(graph: ConversationMessageGraph, messageId: string): ConversationMessage[] {
  const message = graph.messages.find((candidate) => candidate.id === messageId);
  if (!message) return [];
  return graph.messages.filter((candidate) => candidate.role === message.role && candidate.parentId === message.parentId);
}

export function turnsOnMessagePath(c: ConversationRecord): TurnRecord[] {
  if (!c.messageGraph) return c.turns;
  const visible = new Set(messagePath(c.messageGraph).map((message) => message.turnId));
  return c.turns.filter((turn) => visible.has(turn.turnId));
}

/** One activity event applied to the turn it belongs to (the panel's and the archive's reducer). */
export function reduceTurn(turn: TurnRecord, e: ActivityEvent): TurnRecord {
  if (turn.turnId !== e.turnId) return turn;
  switch (e.kind) {
    case "start":
      return { ...turn, model: e.model, ...(e.reasoningEffort !== undefined ? { reasoningEffort: e.reasoningEffort } : {}) };
    case "text":
      return { ...turn, texts: [...turn.texts, e.text].slice(-20) };
    case "thinking":
      return turn;
    case "tool":
      return { ...turn, steps: [...turn.steps, { callId: e.callId, tool: e.tool, input: e.input, ok: null, summary: "", at: e.at }] };
    case "tool_result": {
      let plan = turn.plan;
      if (e.plan) {
        try {
          const parsed = parsePlan(e.plan);
          plan = {
            ...parsed,
            items: parsed.items.map((item) => ({
              ...item,
              outputRefs: item.outputRefs.map((output) => ({
                ...output,
                source: { turnId: turn.turnId, workItemId: item.id, toolCallId: e.callId, ...(output.source ?? {}) },
              })),
            })),
            outputs: parsed.outputs.map((record) => ({
              ...record,
              source: { turnId: turn.turnId, toolCallId: e.callId, ...(record.source ?? {}) },
            })),
          };
        } catch {
          // A malformed plan result must not erase a previously valid snapshot.
        }
      }
      return { ...turn, steps: turn.steps.map((st) => (st.callId === e.callId ? { ...st, ok: e.ok, summary: e.summary, ...(e.note ? { note: e.note } : {}), ...(e.structured ? { structured: e.structured } : {}) } : st)), ...(plan ? { plan } : {}) };
    }
    case "done":
      // runTurn emits done after error too, to close the stream and record usage.
      return { ...turn, status: turn.status === "error" || turn.status === "stopped" ? turn.status : "done", result: e.result || null, costUsd: e.usage?.costUsd ?? null, steps: turn.steps.map((st) => (st.ok === null ? { ...st, ok: true } : st)) };
    case "error": {
      const stopped = /abort|stopp/i.test(e.message);
      return { ...turn, status: stopped ? "stopped" : "error", error: stopped ? null : e.message, steps: turn.steps.map((st) => (st.ok === null ? { ...st, ok: false } : st)) };
    }
  }
}

/** A title from the first request: its first line, at most 48 characters. */
export function titleFrom(intent: string): string {
  const line = intent.trim().split(/\r?\n/)[0]?.trim() ?? "";
  const chars = Array.from(line);
  return chars.length > 48 ? `${chars.slice(0, 47).join("")}…` : line;
}

export function summarize(c: ConversationRecord, active: boolean): ConversationSummary {
  const costs = c.turns.map((t) => t.costUsd).filter((x): x is number => typeof x === "number");
  const lastTurn = c.turns.at(-1);
  const last = lastTurn ? (lastTurn.result ?? lastTurn.error ?? lastTurn.texts.at(-1) ?? null) : null;
  return {
    id: c.id,
    title: c.title,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    turns: c.turns.length,
    costUsd: costs.length ? Math.round(costs.reduce((a, b) => a + b, 0) * 1000) / 1000 : null,
    runtime: lastTurn?.runtime ?? null,
    last: last ? (last.split("\n").find((l) => l.trim()) ?? "").replace(/^#+\s*/, "").slice(0, 160) : null,
    active,
  };
}

/**
 * What the Director is told of the conversation so far, oldest first: each request, what it did, how it ended.
 * Bounded (the last `maxTurns`, each answer cut short), so a long conversation costs the same as a short one. A
 * request of several lines stays indented under its turn, so a list in it can't pass for the next turn.
 */
export function recapOf(c: ConversationRecord, maxTurns = 8, maxChars = 6000): string {
  const done = turnsOnMessagePath(c).filter((t) => t.status !== "working");
  if (!done.length) return "";
  const lines: string[] = [];
  for (const t of done.slice(-maxTurns)) {
    const tools = t.steps.map((s) => (s.summary ? `${s.tool} (${s.summary.slice(0, 80)})` : s.tool));
    const ending = t.status === "done" ? (t.result ?? "").trim() : t.status === "stopped" ? "Stopped by the person." : `Failed: ${t.error ?? ""}`;
    lines.push(
      [
        `- The person asked: ${t.intent.trim().slice(0, 600).replace(/\r?\n/g, "\n    ")}`,
        contextLine(t.context),
        planLine(t.plan),
        tools.length ? `  You used: ${tools.join("; ").slice(0, 600)}` : "",
        ending ? `  You answered: ${ending.replace(/\s+/g, " ").slice(0, 700)}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }
  let text = lines.join("\n");
  if (text.length > maxChars) text = `…${text.slice(text.length - maxChars)}`;
  const skipped = done.length - Math.min(done.length, maxTurns);
  return `${skipped ? `(${skipped} earlier turn(s) left out)\n` : ""}${text}`;
}

function contextLine(context: DirectorContext | undefined): string {
  if (!context) return "";
  const parts = [
    context.selectedNodeIds.length ? `selected nodes ${context.selectedNodeIds.join(", ")}` : "",
    context.referencedNodeIds.length ? `referenced nodes ${context.referencedNodeIds.join(", ")}` : "",
    context.referencedAssetHashes?.length ? `referenced assets ${context.referencedAssetHashes.join(", ")}` : "",
    context.referencedGroupIds?.length ? `referenced groups ${context.referencedGroupIds.join(", ")}` : "",
    context.attachments.length ? `attachments ${context.attachments.map((a) => a.name).join(", ")}` : "",
  ].filter(Boolean);
  return parts.length ? `  Context at submit time: ${parts.join("; ")}` : "";
}

function planLine(plan: Plan | undefined): string {
  if (!plan) return "";
  const counts = plan.items.reduce<Record<string, number>>((all, item) => ({ ...all, [item.status]: (all[item.status] ?? 0) + 1 }), {});
  const frontier = plan.frontier.stage === null ? "no pending frontier" : `stage ${plan.frontier.stage}, ready ${plan.frontier.ready.length}, blocked ${plan.frontier.blocked.length}`;
  return `  Plan ${plan.id} revision ${plan.revision}: ${frontier}; ${Object.entries(counts).map(([status, count]) => `${status} ${count}`).join(", ")}`;
}
