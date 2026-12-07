import { getNodeDef, type NodeStatus } from "@dx/contracts";
import { missingInputs, type ContentState } from "@dx/domain";
import { semanticHash } from "./semantic";
import { segmentFilled } from "./timeline";
import { emptyUpstreams, outputValue, producerOf, type AssetLookup } from "./values";

/** What the operational log knows about an output: which job made it, for which semantic hash. */
export interface OutputProvenance {
  semanticHash: string;
  runId: string;
}

export interface StatusContext {
  assets: AssetLookup;
  /** Which job made this node's output (two nodes can make identical bytes, so the node is part of the key). */
  provenance: (assetHash: string, nodeId?: string) => OutputProvenance | undefined;
  /** Jobs still in flight, by node. */
  activeJob: (nodeId: string) => "queued" | "running" | undefined;
  /** The latest failed job for this node and semantic hash, if it is the newest attempt. */
  failedFor: (nodeId: string, semanticHash: string) => boolean;
  /** How many takes a node already has (used to vary seeds deterministically across takes). */
  takeCount?: (nodeId: string) => number;
}

export interface NodeStatusInfo {
  status: NodeStatus;
  blockedBy: string[];
  semanticHash: string;
}

export function nodeStatus(s: ContentState, nodeId: string, ctx: StatusContext, memo = new Map<string, string>()): NodeStatusInfo {
  const node = s.nodes[nodeId]!;
  const def = getNodeDef(node.type);
  const h = semanticHash(s, nodeId, memo);
  if (!def) return { status: "blocked", blockedBy: ["unknown-type"], semanticHash: h };

  if (def.exec === "source") {
    // A segment has no output of its own: it is ready once one of its slots plays something.
    if (def.category === "edit") return { status: segmentFilled(s, nodeId, ctx.assets) ? "ready" : "empty", blockedBy: [], semanticHash: h };
    return { status: outputValue(s, nodeId, ctx.assets) ? "ready" : "empty", blockedBy: [], semanticHash: h };
  }

  const missing = missingInputs(s, node, def);
  const empties = emptyUpstreams(s, nodeId, ctx.assets);
  if (def.exec === "local") {
    if (missing.length || empties.length) return { status: "blocked", blockedBy: [...missing, ...empties], semanticHash: h };
    return { status: outputValue(s, nodeId, ctx.assets) ? "ready" : "empty", blockedBy: [], semanticHash: h };
  }

  // api: generate nodes
  const active = ctx.activeJob(nodeId);
  if (active) return { status: active, blockedBy: [], semanticHash: h };
  // Upstream generate nodes that have not run yet do not block planning: a run can include them, also when a
  // viewer stands between (it shows, and passes on, what its generate node will make).
  const hardEmpty = empties.filter((id) => getNodeDef(s.nodes[producerOf(s, id)]?.type ?? "")?.exec !== "api");
  if (missing.length || hardEmpty.length) return { status: "blocked", blockedBy: [...missing, ...hardEmpty], semanticHash: h };
  if (node.output) {
    const prov = ctx.provenance(node.output.assetHash, nodeId);
    if (!prov || prov.semanticHash === h) return { status: "ready", blockedBy: [], semanticHash: h };
  }
  // A node that answers in words is current when its answer was made for exactly these inputs.
  const result = node.params["result"] as { madeFor?: unknown } | null | undefined;
  if (result && typeof result === "object" && result.madeFor === h) return { status: "ready", blockedBy: [], semanticHash: h };
  if (ctx.failedFor(nodeId, h)) return { status: "failed", blockedBy: [], semanticHash: h };
  return { status: "stale", blockedBy: [], semanticHash: h };
}
