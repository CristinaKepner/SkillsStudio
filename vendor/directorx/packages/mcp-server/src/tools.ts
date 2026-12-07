import {
  CATEGORIES,
  clearMarks,
  findWritten,
  getNodeDef,
  GROUP_ROLE_INFO,
  hasSpan,
  markSpan,
  newId,
  NODE_DEFS,
  parseMarked,
  PAUSE_DEFAULT,
  PROTOCOL,
  setPause,
  setReading,
  type DeliveryKind,
  type CanvasView,
  type GroupRole,
  type CommandResult,
  type Failure,
  type PendingApproval,
  type PlanView,
  type Quote,
} from "@dx/contracts";
import { around, Board, BOARD, blockSize, bottom, cardSize, editLayout, flowLayout, INSET, layBoard, overlaps, panelAround, right, roleColour, type Box } from "@dx/flow/board";
import type { OutputRef } from "@dx/contracts/plan";

/**
 * The Director's tools: thin translations from an agent's request to the operation suite. Nothing here
 * holds state or authority; the core validates everything, the actor comes from the socket's token, and
 * spending needs the person's approval. The same calls back the MCP server and the tests.
 */

export interface CoreLike {
  dispatch(command: unknown): Promise<CommandResult>;
  read<T = unknown>(query: Record<string, unknown>): Promise<T>;
  call<T = unknown>(method: string, params: Record<string, unknown>): Promise<T>;
}

export class ToolError extends Error {
  constructor(readonly failure: Failure) {
    super(`${failure.code}${failure.details["reason"] ? ` (${String(failure.details["reason"])})` : ""}`);
  }
}

const HINTS: Record<string, string> = {
  "state.stale": "The canvas changed since you read it. Call get_canvas and try again.",
  "graph.invalid": "The connection or node is not allowed: check port types with list_node_types.",
  "input.invalid": "A value is not allowed: check the parameter's options and range with list_node_types.",
  "permission.denied": "Only the person can do that (approve money, move the cap, undo).",
  "budget.cap": "The run would go over the project's budget cap. Tell the person; do not try to work around it.",
  "credentials.missing": "The vendor key is not set. Tell the person to add it in Settings.",
  "not.found": "That id does not exist on the canvas. Call get_canvas for current ids.",
  "asset.missing": "That asset hash is not in the project. Use a hash from get_canvas.",
};

export function describeFailure(f: Failure): Record<string, unknown> {
  return { ok: false, error: { code: f.code, ...f.details }, hint: HINTS[f.code] ?? "Read the error and adjust, or explain it to the person." };
}

export interface BuildNode {
  ref: string;
  type: string;
  params?: Record<string, unknown>;
  title?: string;
  x?: number;
  y?: number;
}
/** A mark put on a line by the words it goes on. */
export interface LineMark {
  kind: DeliveryKind | "pause" | "reading" | "clear";
  /** The words as written (marks left out); for a pause, the words it comes after. */
  text: string;
  /** Which time the words appear, from 1. */
  occurrence?: number;
  /** long: hold; slow and fast: pace; pause: seconds. */
  value?: number;
  /** reading: tone-numbered pinyin or words to say. */
  read?: string;
}

export interface BuildConnection {
  from: string;
  to: string;
  port?: string;
}

/**
 * A group in a build (r42; r44): a new one (`ref`), titled and coloured, with what it is for (`role`, where the board puts
 * it); or one on the canvas (`group`, its id) that new nodes join. Its nodes are refs of new nodes, or ids of nodes on no
 * group yet, which move onto it.
 */
export interface BuildGroup {
  ref?: string;
  group?: string;
  title?: string;
  role?: GroupRole;
  color?: string;
  nodes: string[];
}

/** A group as organize_canvas lays it out: a new one (`ref`) or one on the canvas (`group`), and the nodes on it. */
export interface OrganizeGroup {
  ref?: string;
  group?: string;
  title?: string;
  role?: GroupRole;
  color?: string;
  nodes: string[];
}

/** What running a node costs, in a line the Director can quote. */
function costOf(d: (typeof NODE_DEFS)[number]): string {
  if (d.exec !== "api") return "free";
  switch (d.capability) {
    case "image.generate":
      return "free (MOSS-Image demo)";
    case "vision.describe":
      return "free for a limited time (MOSS-VL)";
    case "speech.generate":
    case "voice.create":
      return "priced per character spoken (MOSS, ¥0.02 per 100)";
    case "speech.transcribe":
      return "priced per second of sound (¥2 an hour on Diarize Pro, ¥0.80 on Transcribe 1.0)";
    default:
      return "priced per run (Seedance)";
  }
}

/**
 * A node named by its id, or by the start of it when that is at least 8 characters and names one node only. Nothing
 * shorter: a stray ref or an empty string must never reach one of the person's nodes.
 */
export function findNode(view: Pick<CanvasView, "nodes">, refOrId: string): CanvasView["nodes"][number] | null {
  const exact = view.nodes.find((n) => n.id === refOrId);
  if (exact) return exact;
  if (refOrId.length < 8) return null;
  const hits = view.nodes.filter((n) => n.id.startsWith(refOrId));
  if (hits.length > 1) throw new ToolError({ code: "input.invalid", messageKey: "", retryable: false, actionKeys: [], correlationId: newId(), details: { reason: "ambiguous-id", id: refOrId } });
  return hits[0] ?? null;
}

export class DirectorTools {
  constructor(private readonly core: CoreLike) {}

  private async view(): Promise<CanvasView> {
    return this.core.read<CanvasView>({ kind: "canvas.view" });
  }

  /** Send a command made against the current head; retry once if someone else changed the head meanwhile. */
  private async send(operation: string, payload: Record<string, unknown>): Promise<CommandResult & { ok: true }> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const v = await this.view();
      const r = await this.core.dispatch({ protocol: PROTOCOL, commandId: newId(), projectId: v.projectId, branchId: v.branchId, expectedHead: v.head, operation, payload });
      if (r.ok) return r;
      if (r.error.code === "state.stale" && attempt === 0) continue;
      throw new ToolError(r.error);
    }
    throw new Error("unreachable");
  }

  async getCanvas(): Promise<unknown> {
    return this.core.read({ kind: "agent.context" });
  }

  /** Resolve a typed live reference captured by the host; stale ids fail instead of guessing by title. */
  async resolveNodeReference(input: { nodeId: string }): Promise<unknown> {
    if (!input.nodeId.trim()) throw new Error("nodeId is required.");
    return this.core.read({ kind: "agent.resolve_reference", nodeId: input.nodeId });
  }

  async resolveContextReference(input: { kind: "node" | "asset" | "group"; id: string }): Promise<unknown> {
    if (!input.id.trim()) throw new Error("reference id is required.");
    if (input.kind === "node") return this.resolveNodeReference({ nodeId: input.id });
    if (input.kind === "asset") return this.core.read({ kind: "agent.resolve_asset_reference", assetHash: input.id });
    return this.core.read({ kind: "agent.resolve_group_reference", groupId: input.id });
  }

  /** Preflight output bindings before a WorkItem can claim success. External provider refs remain opaque. */
  async validateOutputReferences(refs: readonly OutputRef[]): Promise<void> {
    const context = await this.core.read<{ assets?: Array<{ hash: string }> }>({ kind: "agent.context" });
    for (const ref of refs) {
      if (ref.kind === "canvas-node") {
        const match = /^node:(.+)$/.exec(ref.locator);
        if (!match) throw new ToolError({ code: "input.invalid", messageKey: "", retryable: false, actionKeys: [], correlationId: newId(), details: { reason: "invalid-node-output-locator", locator: ref.locator } });
        await this.resolveNodeReference({ nodeId: match[1]! });
      } else if (ref.kind === "asset") {
        const hash = ref.locator.startsWith("asset:") ? ref.locator.slice("asset:".length) : ref.locator;
        if (!context.assets?.some((asset) => asset.hash === hash)) throw new ToolError({ code: "asset.missing", messageKey: "", retryable: false, actionKeys: [], correlationId: newId(), details: { assetHash: hash } });
      } else if (ref.kind === "canvas-group") {
        const match = /^group:(.+)$/.exec(ref.locator);
        if (!match) throw new ToolError({ code: "input.invalid", messageKey: "", retryable: false, actionKeys: [], correlationId: newId(), details: { reason: "invalid-group-output-locator", locator: ref.locator } });
        await this.resolveContextReference({ kind: "group", id: match[1]! });
      }
    }
  }

  /** Where a voice may misread a node's line or script (or any text), and what each speech model would be sent. */
  async checkReading(input: { nodeId?: string; text?: string }): Promise<unknown> {
    if (!input.nodeId && !input.text) throw new Error("Give a nodeId (a voice-over or dialogue) or the text to check.");
    return this.core.read({ kind: "reading.check", ...(input.nodeId ? { nodeId: input.nodeId } : { text: input.text }) });
  }

  /**
   * Delivery and reading marks put on a line by the words they go on, so the line is never retyped (a model
   * retyping Chinese changes characters). The marks go where the words are: a Line node (given, or wired into the
   * voice-over or dialogue), or the speech node's own text. Plain Text nodes are never marked: their words are also
   * prompts, so spoken words that need marks go in a Line node. Marking words that already carry the mark changes
   * nothing.
   */
  async markLine(input: { nodeId: string; marks: LineMark[] }): Promise<unknown> {
    const view = await this.view();
    const node = findNode(view, input.nodeId);
    const fail = (code: Failure["code"], details: Record<string, unknown>) => new ToolError({ code, messageKey: "", retryable: false, actionKeys: [], correlationId: newId(), details });
    if (!node) throw fail("not.found", { nodeId: input.nodeId });
    const port = node.type === "gen.dialogue" ? "script" : node.type === "gen.tts" ? "line" : null;
    const toLine = "Spoken words that need marks go in a Line node (ref.line): add one with these words, wire it into the voice-over's line (or the dialogue's script) in place of the Text node, then mark the Line node.";
    if (node.type === "asset.text") throw fail("input.invalid", { reason: "plain-text-node", nodeType: node.type, fix: toLine });
    // In the order they are spoken: wired lines first, then the node's own.
    const texts: Array<{ nodeId: string; path: string; was: string; now: string; plain?: boolean }> = [];
    const add = (nodeId: string, path: string, v: unknown, plain = false) => texts.push({ nodeId, path, was: String(v ?? ""), now: String(v ?? ""), ...(plain ? { plain } : {}) });
    if (node.type === "ref.line") add(node.id, "text", node.params["text"]);
    else if (port) {
      for (const e of view.edges.filter((x) => x.target === node.id && x.targetPort === port)) {
        const src = view.nodes.find((n) => n.id === e.source);
        if (src?.type === "ref.line") add(src.id, "text", src.params["text"]);
        else if (src?.type === "asset.text") add(src.id, "text", src.params["text"], true);
      }
      add(node.id, port, node.params[port]);
    } else throw fail("input.invalid", { reason: "not-spoken", nodeType: node.type });
    /** The `occurrence`-th time the words are said, counted across the texts in order. */
    const locate = (words: string, occurrence: number) => {
      let left = occurrence;
      for (const t of texts) {
        const m = parseMarked(t.now);
        for (let at = findWritten(m, words); at >= 0; at = m.text.indexOf(words, at + 1)) if (--left === 0) return { t, m, at };
      }
      return null;
    };
    for (const mark of input.marks) {
      const words = mark.text.trim();
      if (!words || words.includes("\n")) throw fail("input.invalid", { reason: "words-on-one-line", words: mark.text });
      const found = locate(words, mark.occurrence ?? 1);
      if (!found) throw fail("not.found", { reason: "words-not-in-line", words, occurrence: mark.occurrence ?? 1 });
      const { t, m, at } = found;
      if (t.plain) throw fail("input.invalid", { reason: "words-in-text-node", words, textNode: t.nodeId, fix: toLine });
      const end = at + words.length;
      if (mark.kind === "pause") t.now = setPause(t.now, end, mark.value ?? PAUSE_DEFAULT);
      else if (mark.kind === "reading") {
        if (!mark.read?.trim()) throw fail("input.invalid", { reason: "reading-needs-read", words });
        t.now = setReading(t.now, at, end, mark.read);
      } else if (mark.kind === "clear") t.now = clearMarks(t.now, at, end);
      else {
        const there = mark.kind === "long" ? m.spans.some((x) => x.kind === "long" && x.start === at && x.end === end && (mark.value === undefined || x.value === mark.value)) : hasSpan(m, at, end, mark.kind) && (mark.value === undefined || m.spans.every((x) => x.kind !== mark.kind || x.end <= at || x.start >= end || x.value === mark.value));
        if (!there) t.now = markSpan(t.now, at, end, mark.kind, mark.value);
      }
    }
    const changed: string[] = [];
    for (const t of texts.filter((x) => x.now !== x.was)) {
      await this.send("param.set", { nodeId: t.nodeId, path: t.path, value: t.now, impactId: newId() });
      changed.push(t.nodeId === node.id ? t.path : `${t.path} (${t.nodeId.slice(0, 8)})`);
    }
    const check = await this.core.read<{ delivery?: unknown; findings?: unknown }>({ kind: "reading.check", nodeId: node.id });
    return { ok: true, nodeId: node.id, changed, texts: texts.filter((t) => !t.plain).map((t) => ({ nodeId: t.nodeId, text: t.now })), delivery: check.delivery };
  }

  listNodeTypes(): unknown {
    return CATEGORIES.map((c) => ({
      category: c.id,
      // A retired type still plays in the projects that have it; new work uses the one that replaced it.
      nodes: NODE_DEFS.filter((d) => d.category === c.id && !d.retired).map((d) => ({
        type: d.id,
        title: d.title.en,
        purpose: d.description.en,
        inputs: d.inputs.map((p) => ({ name: p.name, type: p.type, required: p.mult === "1" || p.mult === "+", many: p.mult === "*" || p.mult === "+", note: p.note?.en })),
        output: d.outputs[0] ? { name: d.outputs[0].name, type: d.outputs[0].type } : null,
        // A result is written by the run, never set: listed apart so it is read, not written.
        params: d.params
          .filter((p) => p.type !== "result")
          .map((p) => ({
            name: p.name,
            type: p.type,
            default: p.default,
            ...(p.options ? { options: p.options.map((o) => o.value) } : {}),
            ...(p.min !== undefined ? { min: p.min, max: p.max } : {}),
            ...(p.unit ? { unit: p.unit } : {}),
            ...(p.personOnly ? { personOnly: "only the person can change it; leave it at its default" } : {}),
            // How to fill it: a reading guide's rules are rows of [written, read as], with tone-numbered pinyin.
            ...(p.help ? { help: p.help.en } : {}),
          })),
        ...(d.params.some((p) => p.type === "result") ? { answers: "after it runs, its words are in params.result.text (get_canvas)" } : {}),
        costs: costOf(d),
      })),
    }));
  }

  /** A card's size on this canvas: a viewer at its media's shape, when the media is known. */
  private sizer(view: CanvasView) {
    return (n: { type: string; params?: Record<string, unknown>; output?: { assetHash: string } | null }) => {
      const a = n.output ? view.assets[n.output.assetHash] : undefined;
      return cardSize(n.type, n.params ?? {}, a?.width && a.height ? a.height / a.width : null);
    };
  }

  /** The canvas as the board sees it: every panel, and the nodes on no panel except those about to move. */
  private boardOf(view: CanvasView, moving: Set<string> = new Set()): Board {
    const size = this.sizer(view);
    return new Board(
      view.groups.map((g) => ({ id: g.id, role: g.role, box: { x: g.position.x, y: g.position.y, w: g.size.width, h: g.size.height } })),
      view.nodes.filter((n) => !n.group && !moving.has(n.id)).map((n) => ({ id: n.id, x: n.position.x, y: n.position.y, ...size(n) })),
    );
  }

  /** Send changes as one step for the person: one command, or several of at most 100 changes under one impact. */
  private async sendSteps(patches: Array<Record<string, unknown>>): Promise<number> {
    const impactId = newId();
    let steps = 0;
    for (let i = 0; i < patches.length; i += 100) {
      await this.send("graph.patch", { patches: patches.slice(i, i + 100), impactId });
      steps++;
    }
    return steps;
  }

  async buildGraph(input: { nodes?: BuildNode[]; connections?: BuildConnection[]; groups?: BuildGroup[] }): Promise<unknown> {
    const nodes = input.nodes ?? [];
    const connections = input.connections ?? [];
    const groups = input.groups ?? [];
    const bad = (code: Failure["code"], details: Record<string, unknown>) => new ToolError({ code, messageKey: "", retryable: false, actionKeys: [], correlationId: newId(), details });
    if (!nodes.length && !connections.length && !groups.length) throw bad("input.invalid", { reason: "nothing-to-build" });
    const view = await this.view();
    const fresh = new Map<string, BuildNode>();
    for (const n of nodes) {
      if (fresh.has(n.ref)) throw bad("input.invalid", { reason: "duplicate-ref", ref: n.ref });
      const def = getNodeDef(n.type);
      if (!def || def.retired) throw bad("graph.invalid", { reason: "unknown-node-type", type: n.type });
      fresh.set(n.ref, n);
    }
    const there = (refOrId: string) => {
      const n = findNode(view, refOrId);
      if (!n) throw bad("not.found", { reason: "unknown-ref", ref: refOrId });
      return n;
    };

    // The groups: a new one (ref), or one on the canvas (group: its id). A node sits on one group at most.
    const keyOf = (g: BuildGroup) => g.group ?? g.ref ?? "";
    const listed = new Map<string, string>();
    for (const g of groups) {
      if (!!g.ref === !!g.group) throw bad("input.invalid", { reason: "group-needs-ref-or-id", how: "give a new group a ref, or name a group on the canvas by its id in group" });
      if (g.group && !view.groups.some((x) => x.id === g.group)) throw bad("not.found", { reason: "unknown-group", group: g.group });
      if (g.ref && (fresh.has(g.ref) || groups.filter((x) => x.ref === g.ref).length > 1)) throw bad("input.invalid", { reason: "duplicate-ref", ref: g.ref });
      for (const m of g.nodes) {
        if (listed.has(m)) throw bad("input.invalid", { reason: "node-in-two-groups", ref: m, groups: [listed.get(m), keyOf(g)] });
        listed.set(m, keyOf(g));
      }
    }
    // Nodes already on the canvas put on a group: from no group (they move onto it), or already on it.
    const moving = new Map<string, string>();
    for (const [m, key] of listed) {
      if (fresh.has(m)) continue;
      const n = there(m);
      if (n.group === key) continue;
      if (n.group) throw bad("input.invalid", { reason: "node-on-another-group", node: n.id, group: n.group, how: "organize_canvas moves nodes between groups; never move the person's nodes off their groups unless asked" });
      moving.set(n.id, key);
    }

    // Where each new node goes: the group it is listed on; a segment on the film's edit group (made with the first
    // segment); otherwise the one group the nodes it is wired to sit on (never the edit group).
    const zh = /[㐀-鿿]/.test(`${view.title} ${view.nodes.map((n) => n.title ?? "").join("")} ${groups.map((g) => g.title ?? "").join("")}`);
    const specs = new Map<string, { id: string; isNew: boolean; role: GroupRole; title: string; color: string | null }>();
    for (const g of groups) {
      const on = g.group ? view.groups.find((x) => x.id === g.group)! : null;
      specs.set(keyOf(g), on ? { id: on.id, isNew: false, role: on.role ?? "other", title: on.title, color: on.color } : { id: newId(), isNew: true, role: g.role ?? "other", title: (g.title ?? "").slice(0, 80), color: g.color ?? null });
    }
    const home = new Map<string, string>();
    for (const n of nodes) if (listed.has(n.ref)) home.set(n.ref, listed.get(n.ref)!);
    const cut = view.groups.find((g) => g.role === "edit");
    let editKey: string | null = cut?.id ?? [...specs].find(([, sp]) => sp.role === "edit")?.[0] ?? null;
    for (const n of nodes) {
      if (home.has(n.ref) || n.type !== "edit.clip") continue;
      if (!editKey) {
        editKey = specs.has("edit") ? "__edit" : "edit";
        specs.set(editKey, { id: newId(), isNew: true, role: "edit", title: zh ? GROUP_ROLE_INFO.edit.title.zh : GROUP_ROLE_INFO.edit.title.en, color: null });
      } else if (!specs.has(editKey)) specs.set(editKey, { id: cut!.id, isNew: false, role: "edit", title: cut!.title, color: cut!.color });
      home.set(n.ref, editKey);
    }
    for (let changed = true; changed; ) {
      changed = false;
      for (const n of nodes) {
        if (home.has(n.ref) || (n.x !== undefined && n.y !== undefined)) continue;
        const near = connections.filter((c) => c.from === n.ref || c.to === n.ref).map((c) => (c.from === n.ref ? c.to : c.from));
        const homes = new Set(near.map((r) => (fresh.has(r) ? home.get(r) : (findNode(view, r)?.group ?? undefined))).filter((k): k is string => !!k && k !== editKey));
        if (homes.size !== 1) continue;
        const key = [...homes][0]!;
        if (!specs.has(key)) {
          const g = view.groups.find((x) => x.id === key)!;
          specs.set(key, { id: g.id, isNew: false, role: g.role ?? "other", title: g.title, color: g.color });
        }
        home.set(n.ref, key);
        changed = true;
      }
    }

    // The layout. Groups on the canvas grow first (what they push aside moves), then new groups go where the board puts
    // them, then any new node on no group.
    const size = this.sizer(view);
    const board = this.boardOf(view, new Set(moving.keys()));
    const pos = new Map<string, { x: number; y: number }>();
    const cardOf = (k: string) => (fresh.has(k) ? { key: k, ...size(fresh.get(k)!) } : { key: k, ...size(there(k)) });
    const linksAmong = (keys: Set<string>) => connections.map((c) => ({ from: fresh.has(c.from) ? c.from : (findNode(view, c.from)?.id ?? c.from), to: fresh.has(c.to) ? c.to : (findNode(view, c.to)?.id ?? c.to) })).filter((l) => keys.has(l.from) && keys.has(l.to));
    const trackRow = (k: string) => {
      const t = String((fresh.get(k)?.params ?? findNode(view, k)?.params ?? {})["track"] ?? "picture");
      const i = view.timeline.tracks.findIndex((x) => x.id === t || x.key === t);
      return i >= 0 ? i : 0;
    };
    const memberKeys = (key: string) => [...nodes.filter((n) => home.get(n.ref) === key).map((n) => n.ref), ...[...moving].filter(([, k]) => k === key).map(([id]) => id)];
    const grown = new Map<string, Box>();
    for (const [key, sp] of specs) {
      if (sp.isNew) continue;
      const add = memberKeys(key);
      if (!add.length) continue;
      const g = view.groups.find((x) => x.id === sp.id)!;
      const members = view.nodes.filter((n) => n.group === g.id).map((n) => ({ id: n.id, x: n.position.x, y: n.position.y, ...size(n), track: trackRow(n.id) }));
      const content = members.length ? around(members) : { x: g.position.x + INSET.x, y: g.position.y + INSET.y, w: 0, h: 0 };
      const boxes: Box[] = [...members];
      if (sp.role === "edit") {
        // A segment goes at the end of its track's row, or on a row of its own below.
        for (const k of add) {
          const c = cardOf(k);
          const row = boxes.filter((b) => "track" in b && (b as { track: number }).track === trackRow(k));
          const at = row.length ? { x: Math.max(...row.map(right)) + BOARD.rowGap, y: row[0]!.y } : { x: content.x, y: Math.max(...boxes.map(bottom), content.y - BOARD.rowGap) + BOARD.rowGap };
          pos.set(k, at);
          boxes.push(Object.assign({ x: at.x, y: at.y, w: c.w, h: c.h }, { track: trackRow(k) }));
        }
      } else {
        const cards = add.map(cardOf);
        const inner = flowLayout(cards, linksAmong(new Set(add)));
        const block = blockSize(cards, inner);
        // On to the right when it continues from what the group holds; otherwise a new row below it.
        const ids = new Set(members.map((m) => m.id));
        const all = linksAmong(new Set([...add, ...ids]));
        const continues = all.some((l) => ids.has(l.from) && !ids.has(l.to)) && !all.some((l) => ids.has(l.to) && !ids.has(l.from));
        const at = members.length && !continues ? { x: content.x, y: bottom(content) + BOARD.rowGap } : members.length ? { x: right(content) + BOARD.colGap, y: content.y } : { x: content.x, y: content.y };
        for (const c of cards) pos.set(c.key, { x: at.x + inner.get(c.key)!.x, y: at.y + inner.get(c.key)!.y });
        boxes.push({ ...at, ...block });
      }
      const panel = around([{ x: g.position.x, y: g.position.y, w: g.size.width, h: g.size.height }, panelAround(boxes)]);
      grown.set(g.id, panel);
      board.resize(g.id, panel);
    }
    const madeGroups = new Map<string, string>();
    const used = view.groups.map((g) => g.color);
    for (const [key, sp] of specs) {
      if (!sp.isNew) continue;
      const add = memberKeys(key);
      if (!add.length) continue;
      const cards = add.map(cardOf);
      const inner =
        sp.role === "edit"
          ? editLayout(add.map((k) => ({ ...cardOf(k), row: trackRow(k) })).sort((a, b) => a.row - b.row))
          : flowLayout(cards, linksAmong(new Set(add)));
      const block = blockSize(cards, inner);
      const box = board.place(sp.id, sp.role, { w: block.w + INSET.x + BOARD.pad, h: block.h + INSET.y + BOARD.pad });
      for (const c of cards) pos.set(c.key, { x: box.x + INSET.x + inner.get(c.key)!.x, y: box.y + INSET.y + inner.get(c.key)!.y });
      sp.color ??= roleColour(sp.role, used);
      used.push(sp.color);
      madeGroups.set(key, sp.id);
    }
    const loose = nodes.filter((n) => !home.has(n.ref));
    const chosen = loose.filter((n) => n.x !== undefined && n.y !== undefined);
    for (const n of chosen) pos.set(n.ref, { x: n.x!, y: n.y! });
    const auto = loose.filter((n) => !chosen.includes(n));
    if (auto.length) {
      const cards = auto.map((n) => cardOf(n.ref));
      const inner = flowLayout(cards, linksAmong(new Set(auto.map((n) => n.ref))));
      const block = blockSize(cards, inner);
      const box = board.place("loose", "other", block);
      for (const c of cards) pos.set(c.key, { x: box.x + inner.get(c.key)!.x, y: box.y + inner.get(c.key)!.y });
    }

    // The changes: new groups first, then groups that grew or moved aside, the new nodes, those that moved onto a
    // group, and the wires.
    const ids = new Map<string, string>();
    for (const n of nodes) ids.set(n.ref, newId());
    const round = (p: { x: number; y: number }) => ({ x: Math.round(p.x), y: Math.round(p.y) });
    const patches: Array<Record<string, unknown>> = [];
    for (const [key, id] of madeGroups) {
      const sp = specs.get(key)!;
      const b = board.box(id)!;
      patches.push({ operation: "add", targetId: id, data: { kind: "group", title: sp.title, color: sp.color, role: sp.role, position: round(b), size: { width: Math.round(b.w), height: Math.round(b.h) } } });
    }
    // A group that grew is set by its panel alone, its nodes staying; one a later group pushed aside takes its nodes along.
    const shift = new Map<string, { x: number; y: number }>();
    for (const [id, g0] of grown) {
      const b = board.box(id)!;
      const d = { x: b.x - g0.x, y: b.y - g0.y };
      patches.push({ operation: "set", targetId: id, data: { kind: "group", position: round(b), size: { width: Math.round(b.w), height: Math.round(b.h) } } });
      if (!d.x && !d.y) continue;
      shift.set(id, d);
      for (const n of view.nodes.filter((x) => x.group === id)) patches.push({ operation: "set", targetId: n.id, data: { position: round({ x: n.position.x + d.x, y: n.position.y + d.y }) } });
    }
    // A group only pushed aside moves as a whole, its nodes with it.
    const made = new Set(madeGroups.values());
    for (const id of board.moves().keys()) if (!made.has(id) && !grown.has(id) && id !== "loose") patches.push({ operation: "set", targetId: id, data: { kind: "group", position: round(board.box(id)!) } });
    const groupIdOf = (key: string | undefined) => (key ? specs.get(key)?.id : undefined);
    const at = (k: string, key: string | undefined) => {
      const p = pos.get(k)!;
      const d = key ? shift.get(groupIdOf(key) ?? "") : undefined;
      return round(d ? { x: p.x + d.x, y: p.y + d.y } : p);
    };
    for (const n of nodes) {
      const def = getNodeDef(n.type)!;
      const g = groupIdOf(home.get(n.ref));
      patches.push({
        operation: "add",
        targetId: ids.get(n.ref)!,
        data: { nodeType: def.id, version: def.version, parameters: n.params ?? {}, position: at(n.ref, home.get(n.ref)), ...(n.title ? { title: n.title.slice(0, 80) } : {}), ...(g ? { group: g } : {}) },
      });
    }
    for (const [id, key] of moving) patches.push({ operation: "set", targetId: id, data: { group: groupIdOf(key)!, position: at(id, key) } });
    for (const c of connections) {
      const source = ids.get(c.from) ?? there(c.from).id;
      const target = ids.get(c.to) ?? there(c.to).id;
      patches.push({ operation: "connect", targetId: newId(), data: { source, target, ...(c.port ? { targetPort: c.port } : {}) } });
    }
    // One step holds at most 100 changes (a node, a wire, a group, a node put on one, a panel moved aside).
    if (patches.length > 100) throw bad("input.invalid", { reason: "too-many-changes", changes: patches.length, limit: 100, how: "split it into two build_graph calls" });
    await this.send("graph.patch", { patches, impactId: newId() });
    const joined = nodes.filter((n) => home.has(n.ref) && !listed.has(n.ref)).map((n) => ({ ref: n.ref, group: groupIdOf(home.get(n.ref))! }));
    return {
      ok: true,
      created: Object.fromEntries(ids),
      connections: connections.length,
      ...(madeGroups.size ? { groups: Object.fromEntries([...madeGroups].map(([k, id]) => [k, id])) } : {}),
      ...(joined.length ? { joined } : {}),
      ...(loose.length ? { onNoGroup: loose.map((n) => n.ref), how: "put every node on a group: list it in groups (a new group, or group: an id), or call organize_canvas" } : {}),
    };
  }

  /**
   * The canvas organised (r44): the groups the Director lists, each with its nodes, laid out on the board in one step
   * the person can undo. A group made by the Director is laid out afresh; one the person made keeps its own layout and
   * name, takes the nodes on no group listed for it, and moves as a whole. Groups not listed and nodes on no group stay
   * where they are, and the board goes around them.
   */
  async organizeCanvas(input: { groups: OrganizeGroup[] }): Promise<unknown> {
    const bad = (code: Failure["code"], details: Record<string, unknown>) => new ToolError({ code, messageKey: "", retryable: false, actionKeys: [], correlationId: newId(), details });
    const view = await this.view();
    if (!input.groups.length) throw bad("input.invalid", { reason: "nothing-to-organize" });
    const size = this.sizer(view);
    const keyOf = (g: OrganizeGroup) => g.group ?? g.ref ?? "";
    const seen = new Map<string, string>();
    const plan = input.groups.map((g) => {
      if (!!g.ref === !!g.group) throw bad("input.invalid", { reason: "group-needs-ref-or-id", how: "give a new group a ref, or name a group on the canvas by its id in group" });
      const on = g.group ? view.groups.find((x) => x.id === g.group) : null;
      if (g.group && !on) throw bad("not.found", { reason: "unknown-group", group: g.group });
      if (input.groups.filter((x) => keyOf(x) === keyOf(g)).length > 1) throw bad("input.invalid", { reason: "duplicate-ref", ref: keyOf(g) });
      const nodes = g.nodes.map((m) => {
        const n = findNode(view, m);
        if (!n) throw bad("not.found", { reason: "unknown-ref", ref: m });
        if (seen.has(n.id)) throw bad("input.invalid", { reason: "node-in-two-groups", node: n.id, groups: [seen.get(n.id), keyOf(g)] });
        seen.set(n.id, keyOf(g));
        const from = n.group ? view.groups.find((x) => x.id === n.group) : null;
        if (from && from.id !== on?.id && from.createdBy === "person") throw bad("input.invalid", { reason: "node-on-persons-group", node: n.id, group: from.id, how: "leave the person's groups as they made them unless they asked; list their group instead" });
        return n;
      });
      return { g, on, nodes, id: on?.id ?? newId(), person: on?.createdBy === "person" };
    });
    // A group of the Director's keeps what it holds that is listed nowhere else.
    for (const p of plan) if (p.on && !p.person) for (const n of view.nodes) if (n.group === p.on.id && !seen.has(n.id)) (p.nodes.push(n), seen.set(n.id, keyOf(p.g)));

    // Each group's inside, from (0, 0).
    const used: string[] = [];
    const laid = plan.map((p) => {
      const role: GroupRole = p.g.role ?? p.on?.role ?? "other";
      const inner = new Map<string, { x: number; y: number }>();
      let w: number;
      let h: number;
      if (p.person) {
        // The person's own layout stays; nodes from no group go in a row below it.
        const kept = view.nodes.filter((n) => n.group === p.on!.id);
        const ox = p.on!.position.x + INSET.x;
        const oy = p.on!.position.y + INSET.y;
        for (const n of kept) inner.set(n.id, { x: n.position.x - ox, y: n.position.y - oy });
        const extra = p.nodes.filter((n) => n.group !== p.on!.id);
        const keptBox = kept.length ? around(kept.map((n) => ({ x: n.position.x - ox, y: n.position.y - oy, ...size(n) }))) : { x: 0, y: 0, w: 0, h: 0 };
        let x = 0;
        for (const n of extra) {
          inner.set(n.id, { x, y: (kept.length ? bottom(keptBox) : 0) + BOARD.rowGap });
          x += size(n).w + BOARD.colGap;
        }
        p.nodes = [...kept, ...extra];
        w = Math.max(p.on!.size.width - INSET.x - BOARD.pad, ...p.nodes.map((n) => inner.get(n.id)!.x + size(n).w));
        h = Math.max(p.on!.size.height - INSET.y - BOARD.pad, ...p.nodes.map((n) => inner.get(n.id)!.y + size(n).h));
      } else {
        const cards = p.nodes.map((n) => ({ key: n.id, ...size(n) }));
        const ids = new Set(p.nodes.map((n) => n.id));
        const links = view.edges.filter((e) => ids.has(e.source) && ids.has(e.target)).map((e) => ({ from: e.source, to: e.target }));
        const order = new Map(view.timeline.items.map((it, i) => [it.nodeId, i]));
        const rowOf = (id: string) => {
          const it = view.timeline.items.find((x) => x.nodeId === id);
          return it ? view.timeline.tracks.findIndex((t) => t.id === it.trackId) : 0;
        };
        const pos =
          role === "edit"
            ? editLayout(cards.map((c) => ({ ...c, row: rowOf(c.key) })).sort((a, b) => a.row - b.row || (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0)))
            : flowLayout(cards, links);
        for (const [k, v] of pos) inner.set(k, v);
        ({ w, h } = blockSize(cards, pos));
      }
      const color = p.person ? p.on!.color : (p.g.color ?? p.on?.color ?? roleColour(role, used));
      used.push(color);
      return { ...p, role, inner, w: w + INSET.x + BOARD.pad, h: h + INSET.y + BOARD.pad, color };
    });

    // The board, where the listed things were; past whatever stays where it is.
    const listedGroups = new Set(plan.map((p) => p.id));
    const obstacles: Box[] = [
      ...view.groups.filter((g) => !listedGroups.has(g.id)).map((g) => ({ x: g.position.x, y: g.position.y, w: g.size.width, h: g.size.height })),
      ...view.nodes.filter((n) => !n.group && !seen.has(n.id)).map((n) => ({ x: n.position.x, y: n.position.y, ...size(n) })),
    ];
    const was = [...plan.flatMap((p) => p.nodes.map((n) => ({ x: n.position.x, y: n.position.y, w: 1, h: 1 }))), ...plan.filter((p) => p.on).map((p) => ({ x: p.on!.position.x, y: p.on!.position.y, w: 1, h: 1 }))];
    const corner = was.length ? { x: Math.min(...was.map((b) => b.x)), y: Math.min(...was.map((b) => b.y)) } : { ...BOARD.origin };
    const lay = (from: { x: number; y: number }) => {
      const at = layBoard(laid.map((p) => ({ id: p.id, role: p.role, w: p.w, h: p.h })), from);
      return { at, boxes: laid.map((p) => ({ ...at.get(p.id)!, w: p.w, h: p.h })) };
    };
    let board = lay(corner);
    const hits = () => obstacles.some((o) => board.boxes.some((b) => overlaps(b, o, BOARD.groupGap / 2)));
    if (hits()) {
      const span = around(board.boxes);
      const beside = lay({ x: Math.max(...obstacles.map(right)) + BOARD.bandGap, y: corner.y });
      const below = lay({ x: corner.x, y: Math.max(...obstacles.map(bottom)) + BOARD.bandGap });
      board = Math.abs(beside.at.get(laid[0]!.id)!.x - corner.x) <= Math.abs(below.at.get(laid[0]!.id)!.y - corner.y) + span.h ? beside : below;
    }

    const round = (p: { x: number; y: number }) => ({ x: Math.round(p.x), y: Math.round(p.y) });
    const patches: Array<Record<string, unknown>> = [];
    let moved = 0;
    for (const p of laid) {
      const at = board.at.get(p.id)!;
      const box = { position: round(at), size: { width: Math.round(p.w), height: Math.round(p.h) } };
      if (!p.on) patches.push({ operation: "add", targetId: p.id, data: { kind: "group", title: (p.g.title ?? "").slice(0, 80), color: p.color, role: p.role, ...box } });
      else patches.push({ operation: "set", targetId: p.id, data: { kind: "group", ...box, ...(p.role !== p.on.role ? { role: p.role } : {}), ...(!p.person && p.g.title !== undefined && p.g.title !== p.on.title ? { title: p.g.title.slice(0, 80) } : {}), ...(!p.person && p.color !== p.on.color ? { color: p.color } : {}) } });
      for (const n of p.nodes) {
        const q = p.inner.get(n.id)!;
        const to = round({ x: at.x + INSET.x + q.x, y: at.y + INSET.y + q.y });
        if (n.group === p.id && to.x === n.position.x && to.y === n.position.y) continue;
        patches.push({ operation: "set", targetId: n.id, data: { ...(n.group !== p.id ? { group: p.id } : {}), position: to } });
        moved++;
      }
    }
    const steps = await this.sendSteps(patches);
    const onNoGroup = view.nodes.filter((n) => !n.group && !seen.has(n.id)).length;
    return {
      ok: true,
      groups: laid.map((p) => ({ id: p.id, ...(p.g.ref ? { ref: p.g.ref } : {}), title: p.on && p.person ? p.on.title : (p.g.title ?? p.on?.title ?? ""), role: p.role, nodes: p.nodes.length })),
      moved,
      steps,
      ...(onNoGroup ? { onNoGroup, how: "nodes still on no group: list them in a group" } : {}),
    };
  }

  async setParams(input: { nodeId: string; params: Record<string, unknown> }): Promise<unknown> {
    const view = await this.view();
    const node = findNode(view, input.nodeId);
    if (!node) throw new ToolError({ code: "not.found", messageKey: "", retryable: false, actionKeys: [], correlationId: newId(), details: { nodeId: input.nodeId } });
    const changed: string[] = [];
    for (const [path, value] of Object.entries(input.params)) {
      if (JSON.stringify(node.params[path]) === JSON.stringify(value)) continue;
      await this.send("param.set", { nodeId: node.id, path, value, impactId: newId() });
      changed.push(path);
    }
    return { ok: true, nodeId: node.id, changed };
  }

  async connect(input: BuildConnection): Promise<unknown> {
    return this.buildGraph({ connections: [input] });
  }

  async disconnect(input: { edgeIds: string[] }): Promise<unknown> {
    await this.send("graph.patch", { impactId: newId(), patches: input.edgeIds.map((id) => ({ operation: "disconnect", targetId: id, data: {} })) });
    return { ok: true, removed: input.edgeIds.length };
  }

  async removeNodes(input: { nodeIds: string[] }): Promise<unknown> {
    await this.send("graph.patch", { impactId: newId(), patches: input.nodeIds.map((id) => ({ operation: "remove", targetId: id, data: {} })) });
    return { ok: true, removed: input.nodeIds.length };
  }

  async updateNodes(input: { nodes: Array<{ nodeId: string; x?: number; y?: number; title?: string }> }): Promise<unknown> {
    const patches = input.nodes.map((n) => ({
      operation: "set",
      targetId: n.nodeId,
      data: { ...(n.x !== undefined && n.y !== undefined ? { position: { x: n.x, y: n.y } } : {}), ...(n.title !== undefined ? { title: n.title } : {}) },
    }));
    await this.send("graph.patch", { impactId: newId(), patches });
    return { ok: true, updated: patches.length };
  }

  async useAsset(input: { nodeId: string; assetHash: string }): Promise<unknown> {
    await this.send("asset.adopt", { nodeId: input.nodeId, assetHash: input.assetHash, impactId: newId() });
    return { ok: true };
  }

  async estimateRun(input: { nodeId: string; newTake?: boolean }): Promise<unknown> {
    const scope = { kind: "node", targetIds: [input.nodeId] };
    const plan = await this.core.read<PlanView>({ kind: "run.plan", scope, retake: !!input.newTake });
    if (plan.blocked.length) return { ok: false, blocked: plan.blocked.map((b) => ({ nodeId: b.nodeId, ...describeFailure(b.reason) })) };
    if (!plan.steps.length) return { ok: true, upToDate: true, message: "Everything in scope is current: nothing to run (¥0). Use newTake: true for another take." };
    const r = await this.send("run.estimate", { scope, planFingerprint: plan.planFingerprint });
    const quote = r.value as Quote;
    return {
      ok: true,
      quoteId: quote.id,
      estimateYuan: quote.estimate.micros / 1e6,
      maximumYuan: quote.maximum.micros / 1e6,
      expiresAt: quote.expiresAt,
      steps: plan.steps.map((s) => ({ nodeId: s.nodeId, what: s.summary.en, yuan: s.estimate.micros / 1e6, notes: s.notes.map((n) => n.en) })),
      next: "Call request_run with this quoteId and a one-line reason. The person approves it in the app.",
    };
  }

  async requestRun(input: { quoteId: string; reason: string; workItemId?: string }): Promise<unknown> {
    const pa = await this.core.call<PendingApproval>("approval.request", { quoteId: input.quoteId, reason: input.reason, ...(input.workItemId ? { workItemId: input.workItemId } : {}) });
    return { ok: true, requestId: pa.id, estimateYuan: pa.quote.estimate.micros / 1e6, message: "Sent to the person for approval. Do not wait for it; finish your turn with write_summary." };
  }

  async writeSummary(input: { oneLine: string; details?: string }): Promise<unknown> {
    const v = await this.view();
    await this.send("summary.write", { phase: "director", sourceHead: v.head, oneLine: input.oneLine.slice(0, 500), fullText: (input.details ?? input.oneLine).slice(0, 4000) });
    return { ok: true };
  }
}
