import { getNodeDef, isList, type CanvasView, type EdgeView, type GroupView, type PortType } from "@dx/contracts";
import { l10n } from "./i18n";
import { nodeTitle } from "./format";

/**
 * Groups on the canvas (r42), the parts that are pure: what a collapsed group shows as its ports, how wires reach it,
 * and which group a node lands on. A collapsed group stands for its nodes as one card. Its inputs are their inputs that
 * a wire brings in from outside (and those still waiting for a required wire); its outputs are their outputs that leave
 * the group or that nothing inside reads (the group's results). Each is a handle of its own, so a new wire goes to the
 * very node and port it names.
 */

export interface GroupPort {
  /** The handle's id on the collapsed card: `i:<node>:<port>` for an input, `o:<node>` for an output. */
  handle: string;
  nodeId: string;
  port: string;
  type: PortType;
  /** The node's title and the port's name, for the row on the card. */
  label: string;
  sub: string;
  /** A required input nothing is wired into yet. */
  needs: boolean;
}

export const inHandle = (nodeId: string, port: string) => `i:${nodeId}:${port}`;
export const outHandle = (nodeId: string) => `o:${nodeId}`;

/** A collapsed card's handle back to the node and port it stands for. */
export function fromHandle(handle: string | null | undefined): { nodeId: string; port: string | null } | null {
  if (!handle) return null;
  const m = /^([io]):([^:]+)(?::(.+))?$/.exec(handle);
  return m ? { nodeId: m[2]!, port: m[3] ?? null } : null;
}

/** The group a node sits on, if it is collapsed: the card that stands for it. */
export function collapsedOf(view: CanvasView, nodeId: string): GroupView | undefined {
  const g = view.nodes.find((n) => n.id === nodeId)?.group;
  return g ? view.groups.find((x) => x.id === g && x.collapsed) : undefined;
}

export function portsOf(view: CanvasView, group: GroupView): { inputs: GroupPort[]; outputs: GroupPort[] } {
  const members = new Set(group.members);
  const byId = new Map(view.nodes.map((n) => [n.id, n]));
  // Top to bottom, then left to right: the order the nodes sit in on the panel.
  const order = [...group.members].sort((a, b) => {
    const p = byId.get(a)!.position;
    const q = byId.get(b)!.position;
    return p.y - q.y || p.x - q.x;
  });
  const inputs: GroupPort[] = [];
  const outputs: GroupPort[] = [];
  for (const id of order) {
    const n = byId.get(id)!;
    const def = getNodeDef(n.type);
    if (!def) continue;
    const incoming = view.edges.filter((e) => e.target === id);
    for (const p of def.inputs) {
      const wires = incoming.filter((e) => e.targetPort === p.name);
      const outside = wires.some((e) => !members.has(e.source));
      const needs = !wires.length && (p.mult === "1" || p.mult === "+");
      if (outside || needs) inputs.push({ handle: inHandle(id, p.name), nodeId: id, port: p.name, type: p.type, label: nodeTitle(n), sub: l10n(p.label), needs });
    }
    const out = def.outputs[0];
    if (out) {
      const leaving = view.edges.filter((e) => e.source === id);
      const result = !leaving.some((e) => members.has(e.target));
      if (result || leaving.some((e) => !members.has(e.target))) outputs.push({ handle: outHandle(id), nodeId: id, port: out.name, type: out.type, label: nodeTitle(n), sub: l10n(out.label), needs: false });
    }
  }
  return { inputs, outputs };
}

/** A wire as the canvas draws it: between two nodes, or to and from the card a collapsed group shows instead of them. */
export interface DrawnEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
}

/** Every wire, routed to collapsed cards; a wire inside one collapsed group is not drawn (null). */
export function routeEdge(view: CanvasView, e: EdgeView): DrawnEdge | null {
  const from = collapsedOf(view, e.source);
  const to = collapsedOf(view, e.target);
  if (from && to && from.id === to.id) return null;
  return {
    id: e.id,
    source: from ? from.id : e.source,
    target: to ? to.id : e.target,
    ...(from ? { sourceHandle: outHandle(e.source) } : {}),
    ...(to ? { targetHandle: inHandle(e.target, e.targetPort) } : {}),
  };
}

/** The group a node dropped at this rectangle lands on: the last-drawn expanded group under its centre, if any. */
export function groupAt(view: CanvasView, box: { x: number; y: number; width: number; height: number }): string | null {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  let hit: string | null = null;
  for (const g of view.groups) {
    if (g.collapsed) continue;
    if (cx >= g.position.x && cx <= g.position.x + g.size.width && cy >= g.position.y && cy <= g.position.y + g.size.height) hit = g.id;
  }
  return hit;
}

/** Does a list input still have room for another wire from this node (lists take each source once)? */
export function takesAnother(view: CanvasView, nodeId: string, port: string, source: string): boolean {
  const def = getNodeDef(view.nodes.find((n) => n.id === nodeId)?.type ?? "");
  const p = def?.inputs.find((x) => x.name === port);
  if (!p) return false;
  return !isList(p.mult) || !view.edges.some((e) => e.target === nodeId && e.targetPort === port && e.source === source);
}
