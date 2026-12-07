import { getNodeDef, type NodeDef } from "@dx/contracts";
import { inputsOf, type ContentState } from "@dx/domain";
import { hashOf } from "./hash";
import { viewedSource } from "./values";

/**
 * The semantic input hash (one of three distinct hashes): node type and version, canonical
 * parameters that rerun the node, and the ordered identities of what is wired into each input. It decides
 * staleness. It excludes the provider and model version (an incidental vendor change never makes accepted
 * media stale) and the canvas layout and title (moving a node changes nothing).
 *
 * An upstream node's identity is its output's bytes when it has stored output (an imported or generated
 * asset), and its own semantic hash otherwise (text, tables, references, controls). So adopting another
 * take upstream makes everything downstream stale, and editing a camera move does too.
 */
export function semanticHash(s: ContentState, nodeId: string, memo: Map<string, string> = new Map()): string {
  const cached = memo.get(nodeId);
  if (cached) return cached;
  const node = s.nodes[nodeId];
  if (!node) return "sha256:" + "0".repeat(64);
  const def = getNodeDef(node.type);
  const inputs: Record<string, string[]> = {};
  const wired = inputsOf(s, nodeId);
  for (const port of def?.inputs ?? []) {
    const edges = wired.get(port.name) ?? [];
    // An input added after this node was made, left empty, leaves its hash as it was.
    if (!edges.length && port.since && olderThan(node.version, port.since)) continue;
    inputs[port.name] = edges.map((e) => `${identity(s, e.source, memo)}#${e.sourcePort}`);
  }
  const h = hashOf({ type: node.type, version: node.version, params: semanticParams(def, node.params, node.version), inputs });
  memo.set(nodeId, h);
  return h;
}

export function identity(s: ContentState, nodeId: string, memo: Map<string, string>): string {
  const node = s.nodes[nodeId];
  if (!node) return "missing";
  // A viewer is what it shows: a new take upstream makes what reads the viewer stale, its own file does not.
  const viewed = viewedSource(s, nodeId);
  if (viewed) return identity(s, viewed, memo);
  if (node.output) return node.output.assetHash;
  const def = getNodeDef(node.type);
  // A node that answers in words is identified by its answer, so a new answer makes what reads it stale.
  if (def?.params.some((p) => p.type === "result")) {
    const r = node.params["result"] as { text?: unknown } | null | undefined;
    if (typeof r?.text === "string") return hashOf({ result: r.text });
  }
  // A media node without bytes is empty: its identity is "empty", so filling it changes downstream hashes.
  if (def && (def.exec === "api" || def.preview === "image" || def.preview === "video" || def.preview === "audio")) {
    return `empty:${def.exec === "api" ? semanticHash(s, nodeId, memo) : nodeId}`;
  }
  return semanticHash(s, nodeId, memo);
}

export function semanticParams(def: NodeDef | undefined, params: Record<string, unknown>, version?: string): Record<string, unknown> {
  if (!def) return { ...params };
  const out: Record<string, unknown> = {};
  for (const p of def.params) {
    if (!p.reruns) continue;
    const value = params[p.name] ?? p.default;
    // A parameter added after this node was made, at its default, leaves its hash as it was.
    if (p.since && version && olderThan(version, p.since) && JSON.stringify(value) === JSON.stringify(p.default)) continue;
    out[p.name] = value;
  }
  return out;
}

/** Is version a older than b? (Dotted numbers: "1.0.0" < "1.1.0" < "1.10.0".) */
export function olderThan(a: string, b: string): boolean {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d < 0;
  }
  return false;
}
