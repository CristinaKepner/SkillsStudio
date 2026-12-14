import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ActivityEvent } from "./activity";
import { graphFromTurns, messagePath, messageSiblings, newTurn, recapOf, reduceTurn, summarize, titleFrom, turnsOnMessagePath, type ConversationMessageGraph, type ConversationRecord, type ConversationState, type ConversationSummary, type DirectorQueueItem, type TurnOrigin, type TurnRecord } from "./conversation";
import type { Plan } from "@dx/contracts/plan";

/**
 * The Director's conversations, kept in the project folder (director/), one JSON file each, so they travel with
 * the project and outlive the app. One conversation is active: the panel shows it and new turns join it. Starting a
 * new one archives it in the history; restoring one from the history makes it active again, and the Director picks
 * it up from its recap. Written by main only, atomically (a temporary file, then a rename).
 */
export class ConversationArchive {
  private readonly dir: string;
  private convs = new Map<string, ConversationRecord>();
  private activeId: string;

  constructor(projectDir: string) {
    this.dir = join(projectDir, "director");
    mkdirSync(join(this.dir, "conversations"), { recursive: true });
    for (const f of readdirSync(join(this.dir, "conversations"))) {
      if (!f.endsWith(".json")) continue;
      try {
        const c = JSON.parse(readFileSync(join(this.dir, "conversations", f), "utf8")) as ConversationRecord;
        // A turn the app was closed during did not finish: it stopped there.
        let interrupted = false;
        c.turns = c.turns.map((t) => (t.status === "working" ? ((interrupted = true), { ...t, status: "stopped" as const, steps: t.steps.map((s) => (s.ok === null ? { ...s, ok: false } : s)) }) : t));
        const migrated = !c.messageGraph;
        if (migrated) c.messageGraph = graphFromTurns(c.turns);
        this.convs.set(c.id, c);
        if (interrupted || migrated) this.save(c);
      } catch {
        /* a damaged file is left as it is and not listed */
      }
    }
    const state = this.readState();
    this.activeId = state && this.convs.has(state.active) ? state.active : this.create().id;
  }

  /** The panel's view: the active conversation, and the history without it. */
  state(): ConversationState {
    const active = this.active();
    return { active, history: this.list().filter((s) => s.id !== active.id) };
  }

  active(): ConversationRecord {
    return this.convs.get(this.activeId) ?? this.create();
  }

  list(): ConversationSummary[] {
    return [...this.convs.values()]
      .filter((c) => c.turns.length > 0 || c.id === this.activeId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((c) => summarize(c, c.id === this.activeId));
  }

  /** What the Director is told of the active conversation before its next turn. */
  recap(origin?: TurnOrigin): string {
    return recapOf(this.withOriginHead(origin));
  }

  /** The latest incomplete or reviewable plan, ready to be resumed by the next turn. */
  resumePlan(origin?: TurnOrigin): Plan | undefined {
    for (const turn of [...turnsOnMessagePath(this.withOriginHead(origin))].reverse()) {
      const plan = turn.plan;
      if (plan && (plan.review.status !== "none" || plan.frontier.stage !== null)) return plan;
    }
    return undefined;
  }

  beginTurn(meta: Parameters<typeof newTurn>[0], origin?: TurnOrigin): void {
    const c = this.active();
    if (c.turns.length === 0 && !c.named) c.title = titleFrom(meta.intent);
    const graph = this.graph(c);
    const mode = origin?.kind ?? "new";
    const source = origin ? graph.messages.find((message) => message.id === origin.sourceMessageId) : undefined;
    if (origin && !source) throw new Error(`no such message: ${origin.sourceMessageId}`);
    if (mode === "edit" && source?.role !== "user") throw new Error("an edit source must be a user message");
    if (mode === "reload" && source?.role !== "assistant") throw new Error("a reload source must be an assistant message");
    const userId = `${meta.turnId}:u`;
    const assistantId = `${meta.turnId}:a`;
    const previousUser = mode === "reload" ? (source?.role === "assistant" ? source.parentId : null) : mode === "edit" ? source?.parentId ?? null : graph.headId;
    if (mode !== "reload") {
      graph.messages.push({ id: userId, role: "user", parentId: previousUser, turnId: meta.turnId, ...(origin ? { sourceMessageId: origin.sourceMessageId } : {}) });
    }
    const assistantParent = mode === "reload" ? previousUser : userId;
    if (!assistantParent) throw new Error("a reload requires an existing user message");
    graph.messages.push({ id: assistantId, role: "assistant", parentId: assistantParent, turnId: meta.turnId, ...(origin ? { sourceMessageId: origin.sourceMessageId } : {}) });
    graph.revision += mode === "reload" ? 1 : 2;
    graph.headId = assistantId;
    const turn = newTurn(meta);
    c.turns.push(origin ? { ...turn, origin } : turn);
    c.updatedAt = meta.startedAt;
    this.save(c);
  }

  /** The persisted message tree used by assistant-ui branch adapters. */
  messages(): ConversationMessageGraph {
    return structuredClone(this.graph(this.active()));
  }

  messagePath(headId = this.graph(this.active()).headId) {
    return messagePath(this.graph(this.active()), headId);
  }

  messageSiblings(messageId: string) {
    return messageSiblings(this.graph(this.active()), messageId);
  }

  queue(): DirectorQueueItem[] {
    return structuredClone(this.active().queuedMessages ?? []);
  }

  replaceQueue(items: readonly DirectorQueueItem[]): DirectorQueueItem[] {
    const seen = new Set<string>();
    const normalized = items.map((item, position) => {
      if (!item.queueId || seen.has(item.queueId)) throw new Error(`duplicate queue id: ${item.queueId}`);
      seen.add(item.queueId);
      return {
        queueId: item.queueId,
        text: item.text,
        attachments: structuredClone(item.attachments ?? []),
        lane: item.lane === "steer" ? "steer" as const : "queue" as const,
        position,
        parentMessageId: item.parentMessageId ?? null,
        createdAt: item.createdAt || new Date().toISOString(),
      };
    });
    const c = this.active();
    c.queuedMessages = normalized;
    c.updatedAt = new Date().toISOString();
    this.save(c);
    return structuredClone(normalized);
  }

  /** Switches the visible transcript only; it never rewinds the canvas or starts a run. */
  switchMessageHead(messageId: string): ConversationState {
    const c = this.active();
    const graph = this.graph(c);
    if (!graph.messages.some((message) => message.id === messageId)) throw new Error(`no such message: ${messageId}`);
    graph.headId = messageId;
    graph.revision += 1;
    c.updatedAt = new Date().toISOString();
    this.save(c);
    return this.state();
  }

  /** An activity event: applied to its turn, and saved when it changes what the turn is (not every word streamed). */
  apply(e: ActivityEvent): void {
    for (const c of this.convs.values()) {
      const i = c.turns.findIndex((t) => t.turnId === e.turnId);
      if (i < 0) continue;
      c.turns[i] = reduceTurn(c.turns[i]!, e);
      if (e.kind !== "text" && e.kind !== "thinking") {
        c.updatedAt = e.at;
        this.save(c);
      }
      return;
    }
  }

  /** Archive the active conversation (unless it is empty) and open a new one. */
  startNew(): ConversationState {
    if (this.active().turns.length > 0) this.activeId = this.create().id;
    this.writeState();
    return this.state();
  }

  /** Make a conversation from the history the active one again; the one that was active goes to the history. */
  restore(id: string): ConversationState {
    if (!this.convs.has(id)) throw new Error("no such conversation");
    const was = this.active();
    this.activeId = id;
    // An empty conversation left behind is not history.
    if (was.id !== id && was.turns.length === 0) this.drop(was.id);
    this.writeState();
    return this.state();
  }

  /** Open a new conversation with the selected completed turn as its readable starting history. */
  branch(turnId: string): ConversationState {
    const source = this.active();
    const at = source.turns.findIndex((turn) => turn.turnId === turnId);
    if (at < 0) throw new Error("no such turn");
    const now = new Date().toISOString();
    const turns = structuredClone(source.turns.slice(0, at + 1));
    // A branch keeps the transcript but never silently resumes the parent's unfinished execution frontier.
    if (turns.length) turns[turns.length - 1] = { ...turns[turns.length - 1]!, plan: undefined };
    const branch: ConversationRecord = { id: randomUUID(), title: source.title, createdAt: now, updatedAt: now, turns, messageGraph: graphFromTurns(turns) };
    this.convs.set(branch.id, branch);
    this.activeId = branch.id;
    this.save(branch);
    this.writeState();
    return this.state();
  }

  rename(id: string, title: string): ConversationState {
    const c = this.convs.get(id);
    const t = title.trim().slice(0, 80);
    if (c && t) {
      c.title = t;
      c.named = true;
      this.save(c);
    }
    return this.state();
  }

  /** Delete a conversation for good. Deleting the active one opens a new, empty one. An id it doesn't hold changes
   *  nothing: a file name is never made from anything else. */
  remove(id: string): ConversationState {
    if (!this.convs.has(id)) return this.state();
    this.drop(id);
    if (id === this.activeId) this.activeId = this.create().id;
    this.writeState();
    return this.state();
  }

  turnOf(turnId: string): TurnRecord | undefined {
    for (const c of this.convs.values()) {
      const t = c.turns.find((x) => x.turnId === turnId);
      if (t) return t;
    }
    return undefined;
  }

  private create(): ConversationRecord {
    const at = new Date().toISOString();
    const c: ConversationRecord = { id: randomUUID(), title: "", createdAt: at, updatedAt: at, turns: [], messageGraph: { version: 1, revision: 0, headId: null, messages: [] } };
    this.convs.set(c.id, c);
    this.activeId = c.id;
    this.writeState();
    return c;
  }

  private drop(id: string): void {
    this.convs.delete(id);
    rmSync(join(this.dir, "conversations", `${id}.json`), { force: true });
  }

  private save(c: ConversationRecord): void {
    // Empty conversations live in memory only, until their first turn.
    if (c.turns.length === 0) return;
    atomicWrite(join(this.dir, "conversations", `${c.id}.json`), JSON.stringify(c, null, 1));
  }

  private graph(c: ConversationRecord): ConversationMessageGraph {
    if (!c.messageGraph) c.messageGraph = graphFromTurns(c.turns);
    return c.messageGraph;
  }

  private withOriginHead(origin?: TurnOrigin): ConversationRecord {
    const c = this.active();
    if (!origin) return c;
    const source = this.graph(c).messages.find((message) => message.id === origin.sourceMessageId);
    if (!source) throw new Error(`no such message: ${origin.sourceMessageId}`);
    return { ...c, messageGraph: { ...this.graph(c), headId: source.parentId } };
  }

  private readState(): { active: string } | null {
    const f = join(this.dir, "state.json");
    if (!existsSync(f)) return null;
    try {
      return JSON.parse(readFileSync(f, "utf8")) as { active: string };
    } catch {
      return null;
    }
  }

  private writeState(): void {
    atomicWrite(join(this.dir, "state.json"), JSON.stringify({ active: this.activeId }));
  }
}

function atomicWrite(path: string, text: string): void {
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, path);
}
