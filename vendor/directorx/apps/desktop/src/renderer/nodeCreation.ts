import { getNodeDef, isList, NODE_DEFS, portAccepts, type CanvasView, type GraphPatch, type NodeDef } from "@dx/contracts";

export type NodeCreationLink = { nodeId: string; direction: "downstream" | "upstream"; port?: string };
export type NodeCreationOption = { def: NodeDef; port?: string; portLabel?: { en: string; zh: string } };

/** Candidates come from the executable node contracts, not a second UI-only capability list. */
export function nodeCreationOptions(view: CanvasView, link?: NodeCreationLink): NodeCreationOption[] {
  const defs = NODE_DEFS.filter((def) => !def.retired);
  if (!link) return defs.map((def) => ({ def }));
  const anchor = view.nodes.find((node) => node.id === link.nodeId);
  const anchorDef = anchor && getNodeDef(anchor.type);
  if (!anchorDef) return [];
  if (link.direction === "downstream") {
    const output = anchorDef.outputs[0];
    if (!output) return [];
    return defs.flatMap((def) => def.inputs.filter((port) => portAccepts(port, output.type)).map((port) => ({ def, port: port.name, portLabel: port.label })));
  }
  // Adding an input must not silently replace an existing single-value dependency.
  const inputs = anchorDef.inputs.filter((port) => (!link.port || port.name === link.port) && (isList(port.mult) || !view.edges.some((edge) => edge.target === link.nodeId && edge.targetPort === port.name)));
  return defs.flatMap((def) => {
    const output = def.outputs[0];
    return output ? inputs.filter((port) => portAccepts(port, output.type)).map((port) => ({ def, port: port.name, portLabel: port.label })) : [];
  });
}

/** Add and connect are committed together: no orphan node if a connection is rejected, one undo step. */
export function nodeCreationPatches(option: NodeCreationOption, nodeId: string, edgeId: string, position: { x: number; y: number }, link?: NodeCreationLink): GraphPatch[] {
  const patches: GraphPatch[] = [{ operation: "add", targetId: nodeId, data: { nodeType: option.def.id, version: option.def.version, position: { x: Math.round(position.x), y: Math.round(position.y) } } }];
  if (link) patches.push({ operation: "connect", targetId: edgeId, data: {
    source: link.direction === "downstream" ? link.nodeId : nodeId,
    target: link.direction === "downstream" ? nodeId : link.nodeId,
    targetPort: option.port,
  } });
  return patches;
}
