import {
  DEFAULT_TRACKS,
  defaultTrackId,
  DxError,
  getNodeDef,
  isList,
  newId,
  PatchAddData,
  PatchConnectData,
  PatchEmptyData,
  PatchGroupData,
  PatchSetData,
  PatchTrackData,
  paramSchema,
  portAccepts,
  REDUCER_VERSION,
  type ActorKind,
  type EventEnvelope,
  type GraphPatch,
  type MediaType,
  type NodeDef,
  type OperationName,
  type OperationPayload,
} from "@dx/contracts";
import { reduce, wouldCycle, type ContentState } from "@dx/domain";
import { timelineOf, type AssetLookup } from "@dx/flow";
import type { NewEvent } from "./eventstore";
import { createStage } from "@dx/previs";

/**
 * Validation for the content operations: pure functions of the state at HEAD that return the events to
 * append. A rejected command writes nothing. graph.patch is
 * validated patch by patch against a working copy, so a batch from the Director is all or nothing.
 */

export interface HandlerResult {
  events: NewEvent[];
  /** Checkpoint label for the boundary after this command (undo/redo), or null for none. */
  checkpoint: { reason: "command" | "take"; label: string } | null;
}

export interface AssetInfo {
  hash: string;
  mediaType: MediaType;
  sizeBytes: number;
  grantId: string;
}

export function invalid(reason: string, details: Record<string, unknown> = {}): DxError {
  return new DxError("input.invalid", { reason, ...details });
}

export function requireDef(type: string, version?: string): NodeDef {
  const def = getNodeDef(type);
  if (!def) throw new DxError("graph.invalid", { reason: "unknown-node-type", nodeType: type });
  if (version && version.split(".")[0] !== def.version.split(".")[0])
    throw new DxError("graph.invalid", { reason: "unsupported-version", nodeType: type, version, supported: def.version });
  return def;
}

export function validateParams(def: NodeDef, params: Record<string, unknown>, actor: ActorKind = "person"): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) {
    const p = def.params.find((x) => x.name === k);
    if (!p) throw new DxError("input.invalid", { reason: "unknown-parameter", nodeType: def.id, parameter: k });
    // A result is written by the engine when the node runs; nobody sets it by hand.
    if (p.type === "result") throw new DxError("input.invalid", { reason: "read-only-parameter", nodeType: def.id, parameter: k });
    const r = paramSchema(p).safeParse(v);
    if (!r.success) throw new DxError("input.invalid", { reason: "bad-parameter", nodeType: def.id, parameter: k, issue: r.error.issues[0]?.message ?? "invalid" });
    // A speaker's consent is the person's to give: anyone else may only leave it at its default.
    if (p.personOnly && actor !== "person" && JSON.stringify(r.data) !== JSON.stringify(p.default))
      throw new DxError("permission.denied", { reason: "person-only-parameter", nodeType: def.id, parameter: k, actor });
    out[k] = r.data;
  }
  return out;
}

/** The output media type a node can hold, if it holds stored media. */
export function holdsMedia(def: NodeDef): MediaType | null {
  switch (def.preview) {
    case "image":
    case "output-image":
      return "image";
    case "video":
    case "output-video":
      return "video";
    case "audio":
    case "output-audio":
      return "audio";
    default:
      return null;
  }
}

function fakeEvent(type: string, payload: Record<string, unknown>, actor: ActorKind): EventEnvelope {
  return {
    id: newId(),
    sequence: 0,
    projectId: "",
    branchId: null,
    lane: "content",
    parentEventId: null,
    causalHead: null,
    commandId: "",
    actor,
    type,
    schemaVersion: 1,
    reducerVersion: REDUCER_VERSION,
    recordedAt: new Date(0).toISOString(),
    payload,
  };
}

/** Is the id already taken: by a node, a group or a track, or kept for one of the three default tracks? */
function taken(s: ContentState, id: string): boolean {
  return !!(s.nodes[id] || s.groups[id] || s.tracks[id] || DEFAULT_TRACKS.some((t) => defaultTrackId(s.projectId, t.key) === id));
}

export function handleNodeAdd(s: ContentState, p: OperationPayload<"node.add">, actor: ActorKind): HandlerResult {
  if (taken(s, p.nodeId)) throw invalid("node-exists", { nodeId: p.nodeId });
  const def = requireDef(p.nodeType, p.version);
  const parameters = validateParams(def, p.parameters, actor);
  if (def.id === "scene.program") parameters["document"] = createStage();
  const events: NewEvent[] = [{ type: "NodeAdded", payload: { ...p, version: def.version, parameters, upstreamIds: [] } }];
  // upstreamIds are node-to-node edges (the contract); they become explicit connects with resolved ports.
  if (p.upstreamIds.length) {
    let work = reduce(s, fakeEvent("NodeAdded", { ...p, parameters, upstreamIds: [] }, actor));
    const patches: GraphPatch[] = [];
    for (const src of p.upstreamIds) {
      const patch = connectPatch(work, src, p.nodeId, null);
      patches.push(patch);
      work = reduce(work, fakeEvent("GraphPatched", { patches: [patch], impactId: newId() }, actor));
    }
    events.push({ type: "GraphPatched", payload: { patches, impactId: newId() } });
  }
  return { events, checkpoint: { reason: "command", label: `Add ${def.title.en}` } };
}

export function handleParamSet(s: ContentState, p: OperationPayload<"param.set">, actor: ActorKind = "person"): HandlerResult {
  const node = s.nodes[p.nodeId];
  if (!node) throw new DxError("not.found", { nodeId: p.nodeId });
  const def = requireDef(node.type);
  const value = validateParams(def, { [p.path]: p.value }, actor)[p.path];
  return {
    events: [{ type: "ParamSet", payload: { ...p, value } }],
    checkpoint: { reason: "command", label: `Set ${p.path}` },
  };
}

/** Resolve a connect into a patch with explicit ports, or throw a typed reason. */
export function connectPatch(s: ContentState, sourceId: string, targetId: string, targetPort: string | null, sourcePort: string | null = null, edgeId = newId()): GraphPatch {
  const source = s.nodes[sourceId];
  const target = s.nodes[targetId];
  if (!source || !target) throw new DxError("not.found", { reason: "node", nodeId: source ? targetId : sourceId });
  if (sourceId === targetId) throw new DxError("graph.invalid", { reason: "same-node" });
  const sdef = requireDef(source.type);
  const tdef = requireDef(target.type);
  const out = sourcePort ? sdef.outputs.find((o) => o.name === sourcePort) : sdef.outputs[0];
  if (!out) throw new DxError("graph.invalid", { reason: "no-output", nodeType: sdef.id, port: sourcePort ?? "" });
  if (wouldCycle(s, sourceId, targetId)) throw new DxError("graph.invalid", { reason: "cycle" });
  const incoming = Object.values(s.edges).filter((e) => e.target === targetId);
  let port = targetPort ? tdef.inputs.find((i) => i.name === targetPort) : undefined;
  if (targetPort && !port) throw new DxError("graph.invalid", { reason: "unknown-port", nodeType: tdef.id, port: targetPort });
  if (port && !portAccepts(port, out.type)) throw new DxError("graph.invalid", { reason: "type-mismatch", from: out.type, to: port.type, port: port.name });
  if (!port) {
    const compatible = tdef.inputs.filter((i) => portAccepts(i, out.type)).sort((a, b) => Number(a.type !== out.type) - Number(b.type !== out.type));
    if (!compatible.length) throw new DxError("graph.invalid", { reason: "no-compatible-input", from: out.type, nodeType: tdef.id });
    port = compatible.find((i) => !incoming.some((e) => e.targetPort === i.name)) ?? compatible.find((i) => isList(i.mult)) ?? compatible[0]!;
  }
  if (isList(port.mult) && incoming.some((e) => e.targetPort === port!.name && e.source === sourceId))
    throw new DxError("graph.invalid", { reason: "already-connected", port: port.name });
  return { operation: "connect", targetId: edgeId, data: { source: sourceId, sourcePort: out.name, target: targetId, targetPort: port.name } };
}

export function handleGraphPatch(
  s: ContentState,
  p: OperationPayload<"graph.patch">,
  actor: ActorKind,
  asset: (hash: string) => AssetInfo | undefined,
  meta: AssetLookup = () => undefined,
): HandlerResult {
  let work = s;
  const patches: GraphPatch[] = [];
  const extra: NewEvent[] = [];
  const labels: string[] = [];
  for (const raw of p.patches) {
    let patch = raw;
    const kind = (raw.data as { kind?: unknown }).kind;
    switch (raw.operation) {
      case "add": {
        if (kind === "group") {
          const d = parse(PatchGroupData, raw.data);
          if (taken(work, raw.targetId)) throw invalid("node-exists", { nodeId: raw.targetId });
          if (!d.position || !d.size) throw invalid("bad-patch", { issue: "a group needs a position and a size" });
          checkPosition(d.position);
          patch = { operation: "add", targetId: raw.targetId, data: { kind: "group", title: (d.title ?? "").trim(), color: d.color ?? "sky", position: d.position, size: d.size, collapsed: d.collapsed ?? false, ...(d.role ? { role: d.role } : {}) } };
          labels.push("Add group");
          break;
        }
        if (kind === "track") {
          const d = parse(PatchTrackData, raw.data);
          const isDefault = DEFAULT_TRACKS.some((t) => defaultTrackId(work.projectId, t.key) === raw.targetId);
          // The default tracks stored again (two edits sent from one view before it updated): already there, so nothing.
          if (isDefault && work.tracks[raw.targetId]) continue;
          if (work.nodes[raw.targetId] || work.groups[raw.targetId] || work.tracks[raw.targetId]) throw invalid("node-exists", { nodeId: raw.targetId });
          // The defaults are stored before any other track, or they would vanish from the timeline.
          if (!isDefault && !Object.keys(work.tracks).length) throw invalid("tracks-not-stored", { trackId: raw.targetId });
          if (!d.title?.trim() || !d.media) throw invalid("bad-patch", { issue: "a track needs a title and what it is for" });
          const order = d.order ?? Math.max(0, ...Object.values(work.tracks).map((t) => t.order)) + 1;
          patch = { operation: "add", targetId: raw.targetId, data: { kind: "track", title: d.title.trim(), media: d.media, order } };
          labels.push("Add track");
          break;
        }
        const d = parse(PatchAddData, raw.data);
        if (taken(work, raw.targetId)) throw invalid("node-exists", { nodeId: raw.targetId });
        if (d.position) checkPosition(d.position);
        const def = requireDef(d.nodeType, d.version);
        const parameters = validateParams(def, d.parameters ?? {}, actor);
        if (def.id === "scene.program") parameters["document"] = createStage();
        const data: Record<string, unknown> = { nodeType: def.id, version: def.version, parameters };
        if (d.position) data["position"] = d.position;
        if (d.title) data["title"] = d.title;
        if (d.group) {
          if (!work.groups[d.group]) throw new DxError("not.found", { groupId: d.group });
          data["group"] = d.group;
        }
        patch = { operation: "add", targetId: raw.targetId, data };
        labels.push(`Add ${def.title.en}`);
        // MVP: an add may carry the asset the node holds (a dropped file becomes one undo step).
        const output = d.output;
        if (output) {
          const a = asset(output);
          if (!a) throw new DxError("asset.missing", { assetHash: output.slice(0, 15) });
          if (holdsMedia(def) !== a.mediaType) throw new DxError("graph.invalid", { reason: "media-mismatch", nodeType: def.id, mediaType: a.mediaType });
          if (!work.assets[output]) extra.push({ type: "AssetImported", payload: { assetHash: a.hash, mediaType: a.mediaType, sizeBytes: a.sizeBytes, grantId: a.grantId } });
          work = applyPatch(work, patch, actor);
          if (!work.assets[output]) work = reduce(work, fakeEvent("AssetImported", { assetHash: a.hash, mediaType: a.mediaType, sizeBytes: a.sizeBytes, grantId: a.grantId }, actor));
          patches.push(patch);
          extra.push({ type: "AssetAdopted", payload: { nodeId: raw.targetId, assetHash: a.hash, impactId: newId() } });
          continue;
        }
        break;
      }
      case "remove": {
        parse(PatchEmptyData, raw.data);
        if (work.groups[raw.targetId]) {
          labels.push("Ungroup");
          break;
        }
        if (work.tracks[raw.targetId]) {
          // A track goes only once nothing plays on it, however a piece came to be there (the track's id, a default's
          // key, or what it plays): its segments would otherwise move to another lane unasked.
          if (timelineOf(work, meta).items.some((it) => it.trackId === raw.targetId)) throw invalid("track-not-empty", { trackId: raw.targetId });
          // A default track also holds the parts of old linked segments: their pictures, and the voices or music wired in.
          const key = DEFAULT_TRACKS.find((t) => defaultTrackId(work.projectId, t.key) === raw.targetId)?.key;
          const linked = Object.values(work.nodes).filter((n) => n.type === "edit.segment");
          if (key && linked.some((n) => key === "picture" || Object.values(work.edges).some((e) => e.target === n.id && e.targetPort === key)))
            throw invalid("track-not-empty", { trackId: raw.targetId });
          labels.push("Delete track");
          break;
        }
        if (!work.nodes[raw.targetId]) throw new DxError("not.found", { nodeId: raw.targetId });
        if (actor === "director" && work.nodes[raw.targetId]?.type === "scene.program")
          throw new DxError("permission.denied", { reason: "stage-node-removal", nodeId: raw.targetId });
        labels.push("Delete node");
        break;
      }
      case "connect": {
        const d = parse(PatchConnectData, raw.data);
        if (work.edges[raw.targetId]) throw invalid("edge-exists", { edgeId: raw.targetId });
        patch = connectPatch(work, d.source, d.target, d.targetPort ?? null, d.sourcePort ?? null, raw.targetId);
        labels.push("Connect");
        break;
      }
      case "disconnect": {
        parse(PatchEmptyData, raw.data);
        if (!work.edges[raw.targetId]) throw new DxError("not.found", { edgeId: raw.targetId });
        labels.push("Disconnect");
        break;
      }
      case "set": {
        if (kind === "group") {
          const d = parse(PatchGroupData, raw.data);
          const group = work.groups[raw.targetId];
          if (!group) throw new DxError("not.found", { groupId: raw.targetId });
          if (d.position) {
            checkPosition(d.position);
            // Moved, its nodes move with it: each must land somewhere on the canvas too.
            if (!d.size) {
              const dx = d.position.x - group.position.x;
              const dy = d.position.y - group.position.y;
              for (const n of Object.values(work.nodes)) if (n.group === group.id) checkPosition({ x: n.position.x + dx, y: n.position.y + dy });
            }
          }
          labels.push(
            d.collapsed !== undefined
              ? d.collapsed
                ? "Collapse group"
                : "Expand group"
              : d.title !== undefined
                ? "Rename group"
                : d.color !== undefined
                  ? "Group colour"
                  : d.role !== undefined && !d.position
                    ? "Group role"
                    : d.size
                    ? "Resize group"
                    : "Move group",
          );
          break;
        }
        if (kind === "track") {
          const d = parse(PatchTrackData, raw.data);
          if (!work.tracks[raw.targetId]) throw new DxError("not.found", { trackId: raw.targetId });
          labels.push(d.title !== undefined ? "Rename track" : "Move track");
          break;
        }
        const d = parse(PatchSetData, raw.data);
        const target = work.nodes[raw.targetId];
        if (!target) throw new DxError("not.found", { nodeId: raw.targetId });
        if (d.position) checkPosition(d.position);
        if (d.group && !work.groups[d.group]) throw new DxError("not.found", { groupId: d.group });
        if (d.parameters) {
          // The same checks as a param.set, a speaker's consent included.
          const parameters = validateParams(requireDef(target.type), d.parameters, actor);
          patch = { operation: "set", targetId: raw.targetId, data: { ...d, parameters } };
          labels.push(`Set ${Object.keys(parameters).join(", ")}`);
        } else labels.push(d.title !== undefined ? "Rename" : d.group !== undefined && !d.position ? (d.group ? "Group" : "Ungroup") : "Move");
        break;
      }
    }
    work = applyPatch(work, patch, actor);
    patches.push(patch);
  }
  if (!patches.length) throw invalid("nothing-to-change");
  // The patches go first; an adopted asset is imported and bound after its node exists.
  const events: NewEvent[] = [{ type: "GraphPatched", payload: { patches, impactId: p.impactId } }];
  const imports = extra.filter((e) => e.type === "AssetImported");
  const adopts = extra.filter((e) => e.type === "AssetAdopted");
  events.unshift(...imports);
  events.push(...adopts);
  const label = labels.length === 1 ? labels[0]! : `${labels.length} changes`;
  return { events, checkpoint: { reason: "command", label } };
}

/** Far beyond any canvas a person uses; it keeps a group's move from carrying its nodes off to infinity. */
const FAR = 1e7;

function checkPosition(p: { x: number; y: number }): void {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || Math.abs(p.x) > FAR || Math.abs(p.y) > FAR) throw invalid("bad-position");
}

function applyPatch(s: ContentState, patch: GraphPatch, actor: ActorKind): ContentState {
  return reduce(s, fakeEvent("GraphPatched", { patches: [patch], impactId: newId() }, actor));
}

function parse<T>(schema: { safeParse(v: unknown): { success: true; data: T } | { success: false; error: { issues: Array<{ message: string; path: PropertyKey[] }> } } }, v: unknown): T {
  const r = schema.safeParse(v);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new DxError("input.invalid", { reason: "bad-patch", issue: i ? `${i.path.join(".")}: ${i.message}` : "invalid" });
  }
  return r.data;
}

export function handleAssetAdopt(
  s: ContentState,
  p: OperationPayload<"asset.adopt">,
  asset: (hash: string) => AssetInfo | undefined,
  generated: boolean,
): HandlerResult {
  const node = s.nodes[p.nodeId];
  if (!node) throw new DxError("not.found", { nodeId: p.nodeId });
  const def = requireDef(node.type);
  const a = asset(p.assetHash);
  if (!a) throw new DxError("asset.missing", { assetHash: p.assetHash.slice(0, 15) });
  if (holdsMedia(def) !== a.mediaType) throw new DxError("graph.invalid", { reason: "media-mismatch", nodeType: def.id, mediaType: a.mediaType });
  const events: NewEvent[] = [];
  if (!s.assets[p.assetHash]) events.push({ type: "AssetImported", payload: { assetHash: a.hash, mediaType: a.mediaType, sizeBytes: a.sizeBytes, grantId: a.grantId } });
  events.push({ type: "AssetAdopted", payload: { ...p } });
  return { events, checkpoint: { reason: generated ? "take" : "command", label: generated ? "Choose take" : "Use asset" } };
}

export function operationLabel(op: OperationName): string {
  return op;
}
