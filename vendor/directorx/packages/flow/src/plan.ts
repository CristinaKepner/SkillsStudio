import { DxError, getNodeDef, money, toFailure, type Failure, type L10n, type Money, type Scope } from "@dx/contracts";
import { topoOrder, upstreamOrder, type ContentState } from "@dx/domain";
import { hashOf } from "./hash";
import { nodeStatus, type StatusContext } from "./status";
import { convert, inputValues, producerOf, wiredSeconds, type AssetLookup, type InputItem } from "./values";
import type { PortValue } from "@dx/contracts";

const SEEDREAM_2K: Record<string, [number, number]> = { "16:9": [2560, 1440], "9:16": [1440, 2560], "1:1": [2048, 2048], "4:3": [2304, 1728], "3:4": [1728, 2304], "3:2": [2496, 1664], "2:3": [1664, 2496], "21:9": [3024, 1296] };

/** The value a generate node in this run will produce, as a priced placeholder (`pending:<nodeId>`). */
export function pendingOutput(s: ContentState, nodeId: string): PortValue | null {
  const n = s.nodes[nodeId];
  if (!n) return null;
  const hash = `pending:${nodeId}`;
  if (n.type === "gen.image") {
    const [a, b] = String(n.params["aspect"] ?? "16:9").split(":").map(Number);
    return { type: "Image", assetHash: hash, width: (a ?? 16) * 120, height: (b ?? 9) * 120 };
  }
  if (n.type === "gen.seedream") {
    // Seedream's 2K shape for the aspect (the gateway's price book has the same table).
    const [w, h] = SEEDREAM_2K[String(n.params["aspect"] ?? "16:9")] ?? SEEDREAM_2K["16:9"]!;
    const k = n.params["size"] === "4k" ? 2 : 1;
    return { type: "Image", assetHash: hash, width: w * k, height: h * k };
  }
  if (n.type === "gen.i2v" || n.type === "gen.t2v") {
    // Its planned length (a wired Length node first), so a clip that reads it as a reference can be priced: a
    // Seedance clip has 24 frames a second plus one, so 5 s arrives as 121 frames (5.04 s).
    const seconds = Math.round(wiredSeconds(inputValues(s, nodeId, "duration", "Duration", () => undefined)) ?? Number(n.params["duration"] ?? 5));
    return { type: "Video", assetHash: hash, ...(seconds > 0 ? { durationUs: Math.round(((seconds * 24 + 1) / 24) * 1e6) } : {}) };
  }
  if (n.type === "gen.tts") {
    // A wired Length node decides the length, as it does when the line is voiced.
    const seconds = wiredSeconds(inputValues(s, nodeId, "duration", "Duration", () => undefined)) ?? Number(n.params["duration"] ?? 0);
    return { type: "Audio", assetHash: hash, ...(seconds > 0 ? { durationUs: Math.round(seconds * 1e6) } : {}) };
  }
  if (n.type === "gen.dialogue") return { type: "Audio", assetHash: hash };
  if (n.type === "gen.voice" || n.type === "ref.voice")
    return { type: "VoiceProfile", voiceId: hash, name: String(n.params["name"] ?? ""), provider: "mosi", sample: { type: "Audio", assetHash: hash } };
  // Words that a node in this run will write: their length is unknown until it answers.
  if (n.type === "an.transcribe" || n.type === "an.describe") return { type: "Text", text: "", pending: true };
  return null;
}

/**
 * Plan a scoped run (R-X4: running is a scoped action, never "generate again"): the generate nodes in
 * scope and the stale generate nodes upstream of them, in topological order. Current nodes are cache hits
 * at ¥0 (R-X7); blocked nodes are reported with a reason. Every step is priced by the gateway before
 * anything runs (R-B1), and the plan's fingerprint binds the quote and the approval to exactly this plan.
 */

export interface PlannedStep {
  nodeId: string;
  nodeType: string;
  semanticHash: string;
  params: Record<string, unknown>;
  /** Inputs as they resolve now. Outputs of earlier steps in the same plan are filled in at execution. */
  inputs: Record<string, InputItem[]>;
  /** Generate nodes in this plan whose outputs this step reads. */
  pendingUpstream: string[];
  isTarget: boolean;
  /** Takes this node already has: a new run is take n+1 (seeds derive from hash and take, never chance). */
  takeIndex: number;
}

export interface PricedStep extends PlannedStep {
  capability: string;
  provider: string;
  model: string;
  estimate: Money;
  maximum: Money;
  notes: L10n[];
  summary: L10n;
  /** Provider-specific request facts the adapter needs at submit time (model id, size, steps, seed…). */
  request: Record<string, unknown>;
}

export interface Pricer {
  readonly priceBookVersion: string;
  price(step: PlannedStep, s: ContentState, assets: AssetLookup): Omit<PricedStep, keyof PlannedStep>;
}

export interface PlanOptions {
  /** Run the target again even if its output is current: a new take, never an overwrite. */
  retake: boolean;
}

export interface PlanResult {
  scope: Scope;
  options: PlanOptions;
  steps: PricedStep[];
  cached: string[];
  blocked: Array<{ nodeId: string; reason: Failure }>;
  estimate: Money;
  maximum: Money;
  priceBookVersion: string;
  planFingerprint: string;
}

export function planRun(s: ContentState, scope: Scope, options: PlanOptions, ctx: StatusContext, pricer: Pricer): PlanResult {
  const targets = targetsOf(s, scope);
  const inPlan = new Set<string>();
  for (const t of targets) {
    for (const id of [...upstreamOrder(s, t), t]) if (getNodeDef(s.nodes[id]?.type ?? "")?.exec === "api") inPlan.add(id);
  }
  const order = topoOrder(s).filter((id) => inPlan.has(id));
  const memo = new Map<string, string>();
  const steps: PricedStep[] = [];
  const cached: string[] = [];
  const blocked: PlanResult["blocked"] = [];
  const willRun = new Set<string>();

  for (const nodeId of order) {
    const node = s.nodes[nodeId]!;
    const def = getNodeDef(node.type)!;
    const isTarget = targets.includes(nodeId);
    const st = nodeStatus(s, nodeId, ctx, memo);
    const upstreamRunning = upstreamOrder(s, nodeId).filter((u) => willRun.has(u));
    if (st.status === "queued" || st.status === "running") {
      blocked.push({ nodeId, reason: new DxError("state.stale", { reason: "already-running" }).failure });
      continue;
    }
    if (st.status === "blocked") {
      blocked.push({ nodeId, reason: new DxError("input.invalid", { reason: "missing-input", missing: st.blockedBy.join(",") }).failure });
      continue;
    }
    if (st.status === "ready" && !(isTarget && options.retake) && upstreamRunning.length === 0) {
      cached.push(nodeId);
      continue;
    }
    const inputs: Record<string, InputItem[]> = {};
    for (const port of def.inputs) {
      inputs[port.name] = inputValues(s, nodeId, port.name, port.type, ctx.assets);
      // Outputs an earlier step of this run will make: priced from a placeholder, resolved at execution. A viewer
      // in between passes on what its generate node makes.
      for (const e of Object.values(s.edges)) {
        if (e.target !== nodeId || e.targetPort !== port.name) continue;
        const maker = producerOf(s, e.source);
        if (!willRun.has(maker)) continue;
        const placeholder = pendingOutput(s, maker);
        if (placeholder) inputs[port.name]!.push(...convert(placeholder, port.type));
      }
    }
    const planned: PlannedStep = {
      nodeId,
      nodeType: node.type,
      semanticHash: st.semanticHash,
      params: { ...node.params },
      inputs,
      pendingUpstream: upstreamRunning,
      isTarget,
      takeIndex: ctx.takeCount?.(nodeId) ?? 0,
    };
    try {
      steps.push({ ...planned, ...pricer.price(planned, s, ctx.assets) });
      willRun.add(nodeId);
    } catch (err) {
      blocked.push({ nodeId, reason: toFailure(err) });
    }
  }

  const estimate = money.add(...steps.map((x) => x.estimate));
  const maximum = money.add(...steps.map((x) => x.maximum));
  const planFingerprint = hashOf({
    scope,
    options,
    priceBookVersion: pricer.priceBookVersion,
    steps: steps.map((x) => ({ nodeId: x.nodeId, semanticHash: x.semanticHash, provider: x.provider, model: x.model, maximum: x.maximum.micros, request: x.request })),
    blocked: blocked.map((b) => [b.nodeId, b.reason.code]),
  });
  return { scope, options, steps, cached, blocked, estimate, maximum, priceBookVersion: pricer.priceBookVersion, planFingerprint };
}

function targetsOf(s: ContentState, scope: Scope): string[] {
  if (scope.kind === "all") return Object.keys(s.nodes).filter((id) => getNodeDef(s.nodes[id]!.type)?.exec === "api");
  if (scope.kind === "node") {
    for (const id of scope.targetIds) if (!s.nodes[id]) throw new DxError("scope.invalid", { nodeId: id, reason: "not-found" });
    return [...scope.targetIds];
  }
  throw new DxError("scope.invalid", { kind: scope.kind, reason: "the MVP runs nodes or everything; scenes and phases arrive with recipes" });
}
