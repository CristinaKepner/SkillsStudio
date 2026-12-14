import { savingCodexSelection } from "./codex-selection";
import { APPROVAL_POLICY_VERSION, DEFAULT_VOICE_ID, getNodeDef, newId, toFailure, type Approval, type CanvasView, type PendingApproval, type Quote, type TimelineView } from "@dx/contracts";
import type { ConversationState } from "@dx/director/conversation";
import { normalizeDirectorContext, referencedNodeIdsFromIntent, type DirectorAttachment, type DirectorContext, type DirectorReference } from "@dx/director/context";
import type { TurnOrigin } from "@dx/director/conversation";
import { unlinkPatches, type UnlinkChange } from "@dx/flow/unlink";
import { CommandFailed, dx, plan, send } from "./bridge";
import { blockedLine, failureText, nodeTitle, PROVIDER_NAME, trackTitle, yuan } from "./format";
import { l10n, t } from "./i18n";
import { useStore } from "./store";
import { nodeCreationOptions, nodeCreationPatches, type NodeCreationLink, type NodeCreationOption } from "./nodeCreation";
import { waitForPendingEdits } from "./pending-edits";

/**
 * Every canvas interaction is a typed operation (the same suite the Director uses over MCP). Nothing here
 * mutates local state directly: the core commits, and the projection update redraws the canvas.
 */

const view = (): CanvasView => {
  const v = useStore.getState().view;
  if (!v) throw new Error("no project");
  return v;
};

function report(err: unknown): void {
  const f = err instanceof CommandFailed ? err.failure : null;
  useStore.getState().toast({ tone: "bad", title: f ? failureText(f) : String((err as Error)?.message ?? err) });
}

async function guarded<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch (err) {
    report(err);
    return undefined;
  }
}

export function addNode(type: string, position: { x: number; y: number }, opts: { output?: string; parameters?: Record<string, unknown>; title?: string; group?: string } = {}) {
  const def = getNodeDef(type);
  if (!def) return Promise.resolve(undefined);
  const id = newId();
  return guarded(async () => {
    await send(view(), "graph.patch", {
      impactId: newId(),
      patches: [{ operation: "add", targetId: id, data: { nodeType: def.id, version: def.version, position: { x: Math.round(position.x), y: Math.round(position.y) }, ...(opts.parameters ? { parameters: opts.parameters } : {}), ...(opts.output ? { output: opts.output } : {}), ...(opts.title ? { title: opts.title } : {}), ...(opts.group ? { group: opts.group } : {}) } }],
    });
    useStore.getState().set({ selected: id, panel: "inspector" });
    return id;
  });
}

export const connect = (source: string, target: string, targetPort?: string) =>
  guarded(() => send(view(), "graph.patch", { impactId: newId(), patches: [{ operation: "connect", targetId: newId(), data: { source, target, ...(targetPort ? { targetPort } : {}) } }] }));

export function createConnectedNode(option: NodeCreationOption, position: { x: number; y: number }, link?: NodeCreationLink) {
  return guarded(async () => {
    const current = view();
    const available = nodeCreationOptions(current, link).some((candidate) => candidate.def.id === option.def.id && candidate.port === option.port);
    if (!available) return undefined;
    const id = newId();
    await send(current, "graph.patch", { impactId: newId(), patches: nodeCreationPatches(option, id, newId(), position, link) });
    useStore.getState().set({ selected: id, panel: "inspector" });
    return id;
  });
}

/** One undo step: loose wires first (a removed node takes its own wires with it), then the nodes. */
export function removeElements(nodeIds: string[], edgeIds: string[]) {
  const gone = new Set(nodeIds);
  const edges = view().edges.filter((e) => edgeIds.includes(e.id) && !gone.has(e.source) && !gone.has(e.target));
  const patches = [...edges.map((e) => ({ operation: "disconnect", targetId: e.id, data: {} })), ...nodeIds.map((id) => ({ operation: "remove", targetId: id, data: {} }))];
  if (!patches.length) return Promise.resolve(undefined);
  if (nodeIds.includes(useStore.getState().selected ?? "")) useStore.getState().set({ selected: null, panel: useStore.getState().panel === "inspector" ? null : useStore.getState().panel });
  return guarded(() => send(view(), "graph.patch", { impactId: newId(), patches }));
}
export const removeNodes = (ids: string[]) => removeElements(ids, []);
export const removeEdges = (ids: string[]) => removeElements([], ids);

/** Move a wire to another input of the same node, as one step. */
export const moveWire = (edgeId: string, targetPort: string) => {
  const e = view().edges.find((x) => x.id === edgeId);
  if (!e) return Promise.resolve(undefined);
  return guarded(() =>
    send(view(), "graph.patch", {
      impactId: newId(),
      patches: [
        { operation: "disconnect", targetId: e.id, data: {} },
        { operation: "connect", targetId: newId(), data: { source: e.source, target: e.target, targetPort } },
      ],
    }),
  );
};

/** Moves are layout only: re-sent once if the engine committed meanwhile. A move can also put a node on a group, or
 *  take it off one (`group`: its id, or null), in the same step; groups dragged with them move in it too. */
export const moveNodes = (moves: Array<{ id: string; x: number; y: number; group?: string | null }>, groups: Array<{ id: string; x: number; y: number }> = []) =>
  moves.length || groups.length
    ? guarded(() =>
        send(
          view(),
          "graph.patch",
          {
            impactId: newId(),
            patches: [
              ...groups.map((g) => ({ operation: "set", targetId: g.id, data: { kind: "group", position: { x: Math.round(g.x), y: Math.round(g.y) } } })),
              ...moves.map((m) => ({ operation: "set", targetId: m.id, data: { position: { x: Math.round(m.x), y: Math.round(m.y) }, ...(m.group !== undefined ? { group: m.group } : {}) } })),
            ],
          },
          { retryStale: true },
        ),
      )
    : Promise.resolve(undefined);

export const rename = (id: string, title: string) => guarded(() => send(view(), "graph.patch", { impactId: newId(), patches: [{ operation: "set", targetId: id, data: { title: title.slice(0, 80) } }] }, { retryStale: true }));

export const setParam = (nodeId: string, name: string, value: unknown) => guarded(() => send(view(), "param.set", { nodeId, path: name, value, impactId: newId() }));

/** Open the line editor on a node's words (a Line node, or a voice-over's or dialogue's own), the caret at `at`. */
export function openLineEditor(nodeId: string, at?: number) {
  useStore.getState().set({ lineEditor: { nodeId, ...(at !== undefined ? { at } : {}) } });
}

/** Where a node's own words live: a Line node's text, a voice-over's line, a dialogue's script. */
export function wordsParam(type: string): string | null {
  return type === "ref.line" ? "text" : type === "gen.tts" ? "line" : type === "gen.dialogue" ? "script" : null;
}

/**
 * A voice-over's or dialogue's own line, voice or length moved into a reference node wired into it, as one undo
 * step: a Line node holding the words (the node's own words emptied), a Voice node with the chosen voice, a Length
 * node with the length. Several nodes can then share it.
 */
export function extractToNode(nodeId: string, what: "words" | "voice" | "voice_a" | "voice_b" | "duration") {
  const n = view().nodes.find((x) => x.id === nodeId);
  if (!n) return Promise.resolve(undefined);
  const id = newId();
  const at = { x: Math.round(n.position.x - 270), y: Math.round(n.position.y + (what === "words" ? 0 : what === "duration" ? 250 : what === "voice_b" ? 380 : 140)) };
  const words = wordsParam(n.type);
  let add: { nodeType: string; parameters: Record<string, unknown>; title?: string };
  let port: string;
  let clear: Record<string, unknown> | null = null;
  if (what === "words" && words) {
    add = { nodeType: "ref.line", parameters: { text: String(n.params[words] ?? "") }, title: nodeTitle(n) };
    port = words;
    clear = { [words]: "" };
  } else if (what === "duration") {
    add = { nodeType: "ref.duration", parameters: { seconds: Math.max(0.5, Number(n.params["duration"] ?? 5) || 5) } };
    port = "duration";
  } else {
    add = { nodeType: "ref.timbre", parameters: { voice: String(n.params[what] ?? "") || DEFAULT_VOICE_ID } };
    port = what;
  }
  const def = getNodeDef(add.nodeType)!;
  return guarded(async () => {
    await send(view(), "graph.patch", {
      impactId: newId(),
      patches: [
        { operation: "add", targetId: id, data: { nodeType: def.id, version: def.version, position: at, parameters: add.parameters, ...(add.title ? { title: add.title } : {}) } },
        { operation: "connect", targetId: newId(), data: { source: id, target: nodeId, targetPort: port } },
        ...(clear ? [{ operation: "set", targetId: nodeId, data: { parameters: clear } }] : []),
      ],
    });
    return id;
  });
}

/**
 * Plain text wired into speech, made a Line node so how it is said can be marked: a Line node with its words
 * takes the Text node's wires into voice-overs and dialogues; the Text node goes when nothing else reads it.
 */
export function textToLine(textNodeId: string) {
  const v = view();
  const src = v.nodes.find((x) => x.id === textNodeId);
  if (!src || src.type !== "asset.text") return Promise.resolve(undefined);
  const out = v.edges.filter((e) => e.source === textNodeId);
  const spoken = out.filter((e) => {
    const target = v.nodes.find((x) => x.id === e.target);
    return (target?.type === "gen.tts" && e.targetPort === "line") || (target?.type === "gen.dialogue" && e.targetPort === "script");
  });
  if (!spoken.length) return Promise.resolve(undefined);
  const id = newId();
  const def = getNodeDef("ref.line")!;
  const keep = out.length > spoken.length;
  return guarded(async () => {
    await send(v, "graph.patch", {
      impactId: newId(),
      patches: [
        { operation: "add", targetId: id, data: { nodeType: def.id, version: def.version, position: { x: Math.round(src.position.x), y: Math.round(src.position.y + (keep ? 170 : 0)) }, parameters: { text: String(src.params["text"] ?? "") }, ...(src.title ? { title: src.title } : {}) } },
        ...spoken.map((e) => ({ operation: "disconnect", targetId: e.id, data: {} })),
        ...spoken.map((e) => ({ operation: "connect", targetId: newId(), data: { source: id, target: e.target, targetPort: e.targetPort } })),
        ...(keep ? [] : [{ operation: "remove", targetId: textNodeId, data: {} }]),
      ],
    });
    return id;
  });
}

/** A voice-over for a Line node, wired to it and placed to its right. */
export function addVoiceOverFor(lineNodeId: string) {
  const n = view().nodes.find((x) => x.id === lineNodeId);
  if (!n) return Promise.resolve(undefined);
  const def = getNodeDef("gen.tts")!;
  const id = newId();
  return guarded(async () => {
    await send(view(), "graph.patch", {
      impactId: newId(),
      patches: [
        { operation: "add", targetId: id, data: { nodeType: def.id, version: def.version, position: { x: Math.round(n.position.x + 300), y: Math.round(n.position.y) } } },
        { operation: "connect", targetId: newId(), data: { source: lineNodeId, target: id, targetPort: "line" } },
      ],
    });
    return id;
  });
}

export const adoptTake = (nodeId: string, assetHash: string) => guarded(() => send(view(), "asset.adopt", { nodeId, assetHash, impactId: newId() }));

/** Picked or dropped files: import each by its grant, then add a node holding it (one undo step per file). */
export async function importGrants(grants: Array<{ grantId: string; name: string }>, at: { x: number; y: number }, into?: string, group?: string) {
  let i = 0;
  for (const g of grants) {
    const r = await guarded(() => send(view(), "asset.import", { fileGrantId: g.grantId }));
    if (!r) continue;
    const a = r.value as { assetHash: string; mediaType: "image" | "video" | "audio"; name: string | null };
    if (into && i === 0) {
      await adoptTake(into, a.assetHash);
    } else {
      const title = (a.name ?? g.name).replace(/\.[a-z0-9]+$/i, "").slice(0, 40);
      await addNode(`asset.${a.mediaType}`, { x: at.x + i * 28, y: at.y + i * 28 }, { output: a.assetHash, title, ...(group ? { group } : {}) });
    }
    i++;
  }
}

export async function undo() {
  const projectId = useStore.getState().view?.projectId;
  await waitForPendingEdits();
  const current = useStore.getState().view;
  if (current?.projectId !== projectId) return;
  const to = current?.history.undoTo;
  if (to) await guarded(() => send(current!, "head.move", { checkpointId: to }, { retryStale: true }));
}
export async function redo() {
  const projectId = useStore.getState().view?.projectId;
  await waitForPendingEdits();
  const current = useStore.getState().view;
  if (current?.projectId !== projectId) return;
  const to = current?.history.redoTo;
  if (to) await guarded(() => send(current!, "head.move", { checkpointId: to }, { retryStale: true }));
}
export const moveHead = (checkpointId: string) => guarded(() => send(view(), "head.move", { checkpointId }, { retryStale: true }));

export const setCap = (yuanCap: number) =>
  guarded(() => send(view(), "budget.set", { cap: { currency: "CNY", micros: Math.round(yuanCap * 1_000_000) }, expectedRevision: view().budget.revision }));

// ─── runs: plan → quote → the person approves → start ─────────────────────────────────────────────────

/** Price a run and open the approval sheet. Nothing runs from here. */
export async function runNode(nodeId: string, retake = false) {
  const s = useStore.getState();
  try {
    const p = await plan({ kind: "node", targetIds: [nodeId] }, retake);
    if (p.blocked.length) {
      const b = p.blocked[0]!;
      s.toast({ tone: "bad", title: blockedLine(b.reason, s.view?.nodes.find((n) => n.id === b.nodeId), s.view) });
      return;
    }
    if (!p.steps.length) {
      s.toast({ tone: "info", title: t("appr.nothing") });
      return;
    }
    s.set({ approval: { nodeId, plan: p, quote: null, pending: null, busy: true, failure: null } });
    const r = await send(view(), "run.estimate", { scope: p.scope, planFingerprint: p.planFingerprint });
    s.set({ approval: { nodeId, plan: p, quote: r.value as Quote, pending: null, busy: false, failure: null } });
  } catch (err) {
    const f = err instanceof CommandFailed ? err.failure : null;
    const a = useStore.getState().approval;
    if (a) s.set({ approval: { ...a, busy: false, failure: f } });
    else report(err);
  }
}

/** The person approves a quote (render.approve is person-only), then the run starts against the current head. */
export async function approve(quote: Quote): Promise<boolean> {
  const s = useStore.getState();
  const draft = s.approval;
  if (draft) s.set({ approval: { ...draft, busy: true, failure: null } });
  try {
    const a = await send(view(), "render.approve", { quote, policyVersion: APPROVAL_POLICY_VERSION });
    const approval = a.value as Approval;
    const v = (await dx().core.read({ kind: "canvas.view" })) as CanvasView;
    await send(v, "run.start", { run: { projectId: v.projectId, branchId: v.branchId, originHead: v.head, intentRevision: v.intentRevision, quoteId: quote.id, planFingerprint: quote.planFingerprint, approval } });
    // A request the Director made is answered once its run starts.
    if (draft?.pending) await dx().core.decline(draft.pending.id);
    s.set({ approval: null });
    const step = draft?.plan.steps.at(-1);
    const node = v.nodes.find((n) => n.id === step?.nodeId);
    if (step && node)
      s.toast({
        tone: "agent",
        title: t("toast.running", { node: nodeTitle(node), provider: l10n(PROVIDER_NAME[step.provider]) || step.provider }),
        sub: quote.maximum.micros > 0 ? t("toast.held", { price: yuan(quote.maximum) }) : t("toast.free"),
      });
    return true;
  } catch (err) {
    const f = err instanceof CommandFailed ? err.failure : null;
    const cur = useStore.getState().approval;
    if (cur) s.set({ approval: { ...cur, busy: false, failure: f ?? toFailure(err) } });
    else report(err);
    return false;
  }
}

/** A run the Director asked for: the person sees the same sheet, with the Director's reason on it. */
export function reviewPending(pa: PendingApproval) {
  const nodeId = pa.plan.steps.at(-1)?.nodeId ?? "";
  useStore.getState().set({ approval: { nodeId, plan: pa.plan, quote: pa.quote, pending: pa, busy: false, failure: null } });
}

export const declinePending = (pa: PendingApproval) => dx().core.decline(pa.id);

export const cancelRun = (runId: string) => guarded(() => send(view(), "run.cancel", { runId }));

// ─── the Director ──────────────────────────────────────────────────────────────────────────────────────

export async function startDirector(intent: string, references: readonly DirectorReference[] = [], attachments: readonly DirectorAttachment[] = [], contextOverride?: DirectorContext, origin?: TurnOrigin) {
  const s = useStore.getState();
  const text = intent.trim();
  if (!text && !attachments.length) return false;
  if (!s.stageFocus) s.set({ panel: "director" });
  const visibleReferences = new Set(referencedNodeIdsFromIntent(text));
  const referencedNodeIds = references.filter((reference): reference is { kind: "node"; id: string } => reference.kind === "node").map((reference) => reference.id);
  for (const id of referencedNodeIds) {
    const node = s.view?.nodes.find((candidate) => candidate.id === id);
    if (node && text.includes(`@${nodeTitle(node)}`)) visibleReferences.add(id);
  }
  const refs = [...visibleReferences];
  const selectedNodeIds = s.selected && s.view?.nodes.some((node) => node.id === s.selected) ? [s.selected] : [];
  const referencedAssetHashes = [...new Set(references.filter((reference) => reference.kind === "asset").map((reference) => reference.id))];
  const referencedGroupIds = [...new Set(references.filter((reference) => reference.kind === "group").map((reference) => reference.id))];
  const focus = s.stageFocus;
  const previs = focus && s.view ? {
    projectId: s.view.projectId, branchId: s.view.branchId, nodeId: focus.nodeId, sceneId: focus.sceneId,
    regionId: focus.regionId, objectIds: focus.objectIds, allowPropModeling: s.allowPropModeling,
  } : undefined;
  const context = normalizeDirectorContext(contextOverride ?? {
    selectedNodeIds, referencedNodeIds: refs, referencedAssetHashes, referencedGroupIds, attachments, previs,
  }, { allowModeling: !contextOverride && !origin });
  const selection = savingCodexSelection();
  if (selection && !await selection) return false;
  if (s.allowPropModeling) s.set({ allowPropModeling: false });
  const r = await dx().director.start(text, undefined, context, origin);
  if ("error" in r) {
    s.toast({ tone: "bad", title: r.error === "no-runtime" ? t("dir.noRuntime") : t("error.system") });
    return false;
  }
  return true;
}

export const stopDirector = (turnId: string) => dx().director.stop(turnId);

export async function branchConversation(turnId: string) {
  const state = await dx().director.branch(turnId);
  if (state && !("error" in state)) showConversation(state);
  return state;
}

export async function switchDirectorHead(messageId: string) {
  const state = await dx().director.switchHead(messageId);
  if (state && !("error" in state)) showConversation(state);
  return state;
}

// ─── the Director's conversations: the one in the panel, and the history ─────────────────────────────

/** Show a conversation state from main: its turns in the panel, the rest in the history. */
export function showConversation(c: ConversationState | null) {
  const s = useStore.getState();
  if (!c) return s.set({ conversation: null, turns: [], history: [] });
  const { turns, ...meta } = c.active;
  s.set({ conversation: { id: meta.id, title: meta.title, createdAt: meta.createdAt, updatedAt: meta.updatedAt, ...(meta.messageGraph ? { messageGraph: meta.messageGraph } : {}) }, turns, history: c.history });
}

export async function loadConversation() {
  showConversation(await dx().director.conversation());
}

const busyNote = () => useStore.getState().toast({ tone: "info", title: t("hist.busy") });

/** Keep the conversation in the history and start a new one. */
export async function newConversation() {
  const r = await dx().director.newConversation();
  if (r && "error" in r) return busyNote();
  showConversation(r);
  useStore.getState().set({ historyOpen: false });
  setTimeout(() => document.querySelector<HTMLTextAreaElement>(".side.director #director-input")?.focus(), 30);
}

/** Bring a conversation back from the history: its turns in the panel, and the Director told of them next turn. */
export async function restoreConversation(id: string) {
  const r = await dx().director.restore(id);
  if (r && "error" in r) return busyNote();
  showConversation(r);
  useStore.getState().set({ historyOpen: false });
}

export async function renameConversation(id: string, title: string) {
  showConversation(await dx().director.rename(id, title));
}

export async function deleteConversation(id: string) {
  const r = await dx().director.remove(id);
  if (r && "error" in r) return busyNote();
  showConversation(r);
}

// ─── groups (r42): coloured panels that hold nodes ──────────────────────────────────────────────────────

/** A node's card as the canvas measured it: where it is and how big. */
export interface Box {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Room around the nodes in a new group, and the panel's header above them. */
export const GROUP_PAD = 28;
export const GROUP_HEAD = 40;
const GROUP_COLOURS = ["sky", "jade", "amber", "violet", "coral", "teal", "peony", "leaf", "azure", "orchid", "citron", "rose", "slate"];

/** One step: a group just larger than the given nodes, holding them. */
export function groupNodes(boxes: Box[]) {
  if (!boxes.length) return Promise.resolve(undefined);
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.width));
  const y1 = Math.max(...boxes.map((b) => b.y + b.height));
  const id = newId();
  const color = GROUP_COLOURS[view().groups.length % GROUP_COLOURS.length]!;
  return guarded(async () => {
    await send(view(), "graph.patch", {
      impactId: newId(),
      patches: [
        {
          operation: "add",
          targetId: id,
          data: { kind: "group", title: "", color, position: { x: Math.round(x0 - GROUP_PAD), y: Math.round(y0 - GROUP_PAD - GROUP_HEAD) }, size: { width: Math.round(x1 - x0 + GROUP_PAD * 2), height: Math.round(y1 - y0 + GROUP_PAD * 2 + GROUP_HEAD) } },
        },
        ...boxes.map((b) => ({ operation: "set", targetId: b.id, data: { group: id } })),
      ],
    });
    return id;
  });
}

/** An empty group, to put nodes on. */
export function addGroup(at: { x: number; y: number }) {
  const id = newId();
  const color = GROUP_COLOURS[view().groups.length % GROUP_COLOURS.length]!;
  return guarded(async () => {
    await send(view(), "graph.patch", { impactId: newId(), patches: [{ operation: "add", targetId: id, data: { kind: "group", title: "", color, position: { x: Math.round(at.x), y: Math.round(at.y) }, size: { width: 480, height: 320 } } }] });
    return id;
  });
}

/** A group's name, colour, or whether it is folded into one card. */
export const setGroup = (id: string, data: { title?: string; color?: string; collapsed?: boolean }) =>
  guarded(() => send(view(), "graph.patch", { impactId: newId(), patches: [{ operation: "set", targetId: id, data: { kind: "group", ...data } }] }, { retryStale: true }));

/** The group goes; its nodes stay where they are. */
export const ungroup = (id: string) => guarded(() => send(view(), "graph.patch", { impactId: newId(), patches: [{ operation: "remove", targetId: id, data: {} }] }));

/** A change React Flow made locally was refused: draw the canvas again as the core has it. */
export function redrawCanvas() {
  const s = useStore.getState();
  s.set({ canvasRedraw: s.canvasRedraw + 1 });
}

/** A group dragged: its new place. Its nodes move with it, in the core. */
export const moveGroup = (id: string, x: number, y: number) =>
  guarded(() => send(view(), "graph.patch", { impactId: newId(), patches: [{ operation: "set", targetId: id, data: { kind: "group", position: { x: Math.round(x), y: Math.round(y) } } }] }, { retryStale: true }));

/** A group resized: its new rectangle, and in the same step the nodes that now sit on it, or no longer do. */
export const resizeGroup = (id: string, rect: { x: number; y: number; width: number; height: number }, join: string[], leave: string[]) =>
  guarded(() =>
    send(
      view(),
      "graph.patch",
      {
        impactId: newId(),
        patches: [
          { operation: "set", targetId: id, data: { kind: "group", position: { x: Math.round(rect.x), y: Math.round(rect.y) }, size: { width: Math.round(rect.width), height: Math.round(rect.height) } } },
          ...join.map((n) => ({ operation: "set", targetId: n, data: { group: id } })),
          ...leave.map((n) => ({ operation: "set", targetId: n, data: { group: null } })),
        ],
      },
      { retryStale: true },
    ),
  );

// ─── timeline (r42): tracks, and segments placed on them ─────────────────────────────────────────────

const secs = (us: number) => Math.round(us / 1000) / 1000;

/** The default tracks stored, named in the app's language, before the first change to tracks (renaming one, say). */
function storeDefaults(tl: TimelineView) {
  return tl.tracks.some((x) => x.implicit) ? tl.tracks.map((x, i) => ({ operation: "add", targetId: x.id, data: { kind: "track", title: trackTitle(x), media: x.media, order: i + 1 } })) : [];
}

export function addTrack(media: "picture" | "sound") {
  const tl = view().timeline;
  const id = newId();
  return guarded(async () => {
    await send(view(), "graph.patch", {
      impactId: newId(),
      // No order: the core puts it after the last track (a count could tie with one left by a deleted track).
      patches: [...storeDefaults(tl), { operation: "add", targetId: id, data: { kind: "track", title: t(media === "picture" ? "timeline.newPictureTrack" : "timeline.newSoundTrack", { n: tl.tracks.length + 1 }), media } }],
    });
    return id;
  });
}

export function renameTrack(id: string, title: string) {
  const tl = view().timeline;
  const name = title.trim().slice(0, 40);
  if (!name) return Promise.resolve(undefined);
  return guarded(() => send(view(), "graph.patch", { impactId: newId(), patches: [...storeDefaults(tl), { operation: "set", targetId: id, data: { kind: "track", title: name } }] }));
}

/** A track one place up (-1) or down (1). The order is written for every track, so places stay whole numbers. */
export function moveTrack(id: string, by: -1 | 1) {
  const tl = view().timeline;
  const ids = tl.tracks.map((x) => x.id);
  const i = ids.indexOf(id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= ids.length) return Promise.resolve(undefined);
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  return guarded(() => send(view(), "graph.patch", { impactId: newId(), patches: [...storeDefaults(tl), ...ids.map((x, k) => ({ operation: "set", targetId: x, data: { kind: "track", order: k + 1 } }))] }));
}

export function deleteTrack(id: string) {
  const tl = view().timeline;
  return guarded(() => send(view(), "graph.patch", { impactId: newId(), patches: [...storeDefaults(tl), { operation: "remove", targetId: id, data: {} }] }));
}

/** A segment moved or resized on the timeline: its start, length, how far into its media it begins, and its track. */
export function placeSegment(nodeId: string, at: { startUs?: number; durationUs?: number; trimUs?: number; trackId?: string }) {
  const parameters: Record<string, unknown> = {};
  // Within the settings' limits (an hour), so a drag never makes a change the core refuses.
  const hour = 3_600_000_000;
  if (at.startUs !== undefined) parameters["start"] = secs(Math.min(hour, Math.max(0, at.startUs)));
  if (at.durationUs !== undefined) parameters["length"] = secs(Math.min(hour, Math.max(100_000, at.durationUs)));
  if (at.trimUs !== undefined) parameters["trim"] = secs(Math.min(hour, Math.max(0, at.trimUs)));
  if (at.trackId !== undefined) parameters["track"] = at.trackId;
  return guarded(() => send(view(), "graph.patch", { impactId: newId(), patches: [{ operation: "set", targetId: nodeId, data: { parameters } }] }, { retryStale: true }));
}

/**
 * A shot, a picture or a sound dragged onto a track: a segment for it, wired, at that place on the track. On the canvas
 * it goes to the right of the other segments, or for the first one at `below` (under its source's card, as measured).
 */
export function addSegmentFor(sourceId: string, trackId: string, startUs: number, below?: { x: number; y: number }) {
  const v = view();
  const src = v.nodes.find((n) => n.id === sourceId);
  const def = getNodeDef("edit.clip")!;
  if (!src) return Promise.resolve(undefined);
  const row = v.nodes.filter((n) => n.type === "edit.clip");
  const last = row.reduce<(typeof row)[number] | null>((m, n) => (!m || n.position.x > m.position.x ? n : m), null);
  const position = last ? { x: Math.round(last.position.x + 260), y: Math.round(last.position.y) } : { x: Math.round(below?.x ?? src.position.x), y: Math.round(below?.y ?? src.position.y + 300) };
  const id = newId();
  return guarded(async () => {
    await send(v, "graph.patch", {
      impactId: newId(),
      patches: [
        { operation: "add", targetId: id, data: { nodeType: def.id, version: def.version, position, parameters: { track: trackId, start: secs(Math.max(0, startUs)) } } },
        { operation: "connect", targetId: newId(), data: { source: sourceId, target: id, targetPort: "media" } },
      ],
    });
    useStore.getState().set({ selected: id, panel: "inspector" });
    return id;
  });
}

/** The old linked parts made segments of their own, and what each became: a part still drawn linked (a drag made
 *  before the canvas caught up) then moves as that segment. */
const unlinked = new Map<string, string>();
let unlinking: Promise<unknown> = Promise.resolve();

/**
 * A part of an old linked segment moved, resized or put on another track (r44): the old linked segments become
 * segments of their own, each part where it played, with this change made (unlinkPatches). However many commands that
 * takes (100 changes each at most), it is one step: they share one impact, which undo and redo pass over as one. Edits
 * go one after another, each on the canvas as the core has it then, so a second drag made before the canvas caught up
 * moves the segment the first one made. The part's new segment is selected.
 */
export function editLinked(change: UnlinkChange, sizeOf?: (nodeId: string) => { w: number; h: number } | undefined) {
  const next = unlinking.then(async () => {
    const { item, ...at } = change;
    const v = (await dx().core.read({ kind: "canvas.view" })) as CanvasView;
    if (!v.timeline.items.some((x) => x.id === item && x.linked)) {
      const made = unlinked.get(item);
      return made && v.nodes.some((n) => n.id === made) ? placeSegment(made, at) : undefined;
    }
    const old = new Set(v.timeline.segments.map((x) => x.nodeId));
    const r = unlinkPatches(v, { names: { voice: t("timeline.voice"), music: t("timeline.music"), edit: t("timeline.editGroup") }, newId, change, ...(sizeOf ? { sizeOf } : {}) });
    const impactId = newId();
    for (const patches of r.steps) if (!(await guarded(() => send(v, "graph.patch", { impactId, patches })))) return undefined;
    for (const [part, id] of r.made) unlinked.set(part, id);
    // An old segment selected is gone: the part's new segment takes its place in the inspector.
    const id = r.made.get(item);
    if (id && old.has(useStore.getState().selected ?? "")) useStore.getState().set({ selected: id });
    return undefined;
  });
  unlinking = next.catch(() => undefined);
  return next;
}
