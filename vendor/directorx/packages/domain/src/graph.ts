import { getNodeDef, isList, portAccepts, type NodeDef, type PortDef } from "@dx/contracts";
import type { ContentEdge, ContentNode, ContentState } from "./state";

/**
 * Graph rules (node definitions, "Rules for every port"): one type per port; fan-out free, fan-in only on list
 * inputs; no cycles; a wire fills the input whose type it matches. On the canvas a node shows one input
 * and one output handle, so the target port is resolved here: the first empty input of a compatible type,
 * in declared order; when every compatible input is full, a single-wire input is replaced and a list input
 * appends. A caller may name the port to choose explicitly.
 */

export type PortResolution =
  | { ok: true; sourcePort: string; targetPort: string; replaces: string[] }
  | { ok: false; reason: "same-node" | "no-output" | "no-compatible-input" | "unknown-port" | "cycle" | "unknown-type"; detail?: string };

export function resolveTargetPort(
  s: ContentState,
  source: ContentNode,
  target: ContentNode,
  requestedPort: string | null,
  requestedSourcePort: string | null = null,
): PortResolution {
  if (source.id === target.id) return { ok: false, reason: "same-node" };
  const sdef = getNodeDef(source.type);
  const tdef = getNodeDef(target.type);
  if (!sdef || !tdef) return { ok: false, reason: "unknown-type" };
  const out = requestedSourcePort ? sdef.outputs.find((p) => p.name === requestedSourcePort) : sdef.outputs[0];
  if (!out) return { ok: false, reason: requestedSourcePort ? "unknown-port" : "no-output", detail: requestedSourcePort ?? undefined };
  if (wouldCycle(s, source.id, target.id)) return { ok: false, reason: "cycle" };

  const incoming = Object.values(s.edges).filter((e) => e.target === target.id);
  const filled = (p: PortDef) => incoming.filter((e) => e.targetPort === p.name);

  if (requestedPort) {
    const p = tdef.inputs.find((x) => x.name === requestedPort);
    if (!p) return { ok: false, reason: "unknown-port", detail: requestedPort };
    if (!portAccepts(p, out.type)) return { ok: false, reason: "no-compatible-input", detail: `${out.type} → ${p.type}` };
    return { ok: true, sourcePort: out.name, targetPort: p.name, replaces: replaced(p, filled(p), source.id) };
  }

  const compatible = tdef.inputs.filter((p) => portAccepts(p, out.type));
  // Exact type before a conversion, then declared order.
  compatible.sort((a, b) => Number(a.type !== out.type) - Number(b.type !== out.type));
  if (compatible.length === 0) return { ok: false, reason: "no-compatible-input", detail: `${out.type} → ${tdef.id}` };
  const empty = compatible.find((p) => filled(p).length === 0);
  const pick = empty ?? compatible.find((p) => isList(p.mult)) ?? compatible[0]!;
  return { ok: true, sourcePort: out.name, targetPort: pick.name, replaces: replaced(pick, filled(pick), source.id) };
}

function replaced(p: PortDef, existing: ContentEdge[], sourceId: string): string[] {
  if (isList(p.mult)) return existing.filter((e) => e.source === sourceId).map((e) => e.id); // no duplicate wire
  return existing.map((e) => e.id);
}

/** Would an edge source → target close a loop? True when target already reaches source. */
export function wouldCycle(s: ContentState, sourceId: string, targetId: string): boolean {
  const out = new Map<string, string[]>();
  for (const e of Object.values(s.edges)) {
    const list = out.get(e.source) ?? [];
    list.push(e.target);
    out.set(e.source, list);
  }
  const seen = new Set<string>();
  const stack = [targetId];
  while (stack.length) {
    const n = stack.pop()!;
    if (n === sourceId) return true;
    if (seen.has(n)) continue;
    seen.add(n);
    stack.push(...(out.get(n) ?? []));
  }
  return false;
}

/** Edges into a node, grouped by input port, in creation order (list inputs append in wire order). */
export function inputsOf(s: ContentState, nodeId: string): Map<string, ContentEdge[]> {
  const m = new Map<string, ContentEdge[]>();
  for (const e of Object.values(s.edges)) {
    if (e.target !== nodeId) continue;
    const list = m.get(e.targetPort) ?? [];
    list.push(e);
    m.set(e.targetPort, list);
  }
  return m;
}

/** Required inputs that have no wire. */
export function missingInputs(s: ContentState, node: ContentNode, def: NodeDef | undefined = getNodeDef(node.type)): string[] {
  if (!def) return [];
  const wired = inputsOf(s, node.id);
  return def.inputs.filter((p) => (p.mult === "1" || p.mult === "+") && !(wired.get(p.name)?.length)).map((p) => p.name);
}

/** Every node upstream of `nodeId` (not including it), in topological order (sources first). */
export function upstreamOrder(s: ContentState, nodeId: string): string[] {
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    for (const e of Object.values(s.edges)) if (e.target === id) visit(e.source);
    if (id !== nodeId) order.push(id);
  };
  visit(nodeId);
  return order;
}

/** Every node downstream of `nodeId` (not including it). */
export function downstreamOf(s: ContentState, nodeId: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>([nodeId]);
  const stack = [nodeId];
  while (stack.length) {
    const n = stack.pop()!;
    for (const e of Object.values(s.edges)) {
      if (e.source === n && !seen.has(e.target)) {
        seen.add(e.target);
        out.push(e.target);
        stack.push(e.target);
      }
    }
  }
  return out;
}

/** Topological order of the whole graph (Kahn); stable by node position for readable plans. */
export function topoOrder(s: ContentState): string[] {
  const indeg = new Map<string, number>(Object.keys(s.nodes).map((id) => [id, 0]));
  for (const e of Object.values(s.edges)) indeg.set(e.target, (indeg.get(e.target) ?? 0) + 1);
  const byPos = (a: string, b: string) => {
    const pa = s.nodes[a]!.position, pb = s.nodes[b]!.position;
    return pa.x - pb.x || pa.y - pb.y || a.localeCompare(b);
  };
  const ready = [...indeg].filter(([, d]) => d === 0).map(([id]) => id).sort(byPos);
  const order: string[] = [];
  while (ready.length) {
    const n = ready.shift()!;
    order.push(n);
    for (const e of Object.values(s.edges)) {
      if (e.source !== n) continue;
      const d = (indeg.get(e.target) ?? 0) - 1;
      indeg.set(e.target, d);
      if (d === 0) {
        ready.push(e.target);
        ready.sort(byPos);
      }
    }
  }
  return order;
}
