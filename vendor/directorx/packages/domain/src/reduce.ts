import {
  defaultParams,
  getNodeDef,
  GROUP_ROLES,
  type GroupRole,
  type EventEnvelope,
  type EventPayload,
  type MediaType,
} from "@dx/contracts";
import { resolveTargetPort } from "./graph";
import type { ContentGroup, ContentNode, ContentState, ContentTrack } from "./state";

/**
 * reduce(state, event) for the content lane. Pure and deterministic: the same events in the same parent
 * order always give the same state (R-S5), which is what makes checkpoints pointers and branches free.
 * Control and operational events never reach this function.
 */
export function reduce(state: ContentState, ev: EventEnvelope): ContentState {
  const s: ContentState = { ...state, intentRevision: state.intentRevision + 1 };
  switch (ev.type) {
    case "ProjectRenamed": {
      const { title } = ev.payload as EventPayload<"ProjectRenamed">;
      return { ...s, title, constraints: { ...s.constraints, title } };
    }
    case "ProjectCreated": {
      const p = ev.payload as EventPayload<"ProjectCreated">;
      const title = typeof p.constraints["title"] === "string" ? (p.constraints["title"] as string) : p.brief.slice(0, 80);
      return { ...s, title, brief: p.brief, recipePin: p.recipePin, constraints: { ...p.constraints } };
    }
    case "NodeAdded": {
      const p = ev.payload as EventPayload<"NodeAdded">;
      const nodes = { ...s.nodes, [p.nodeId]: makeNode(s, p.nodeId, p.nodeType, p.version, p.parameters, undefined, null, ev.actor) };
      let edges = s.edges;
      p.upstreamIds.forEach((sourceId, i) => {
        const source = nodes[sourceId];
        const target = nodes[p.nodeId]!;
        if (!source) return;
        const port = resolveTargetPort({ ...s, nodes, edges }, source, target, null);
        if (!port.ok) return;
        const id = derivedId(ev.id, i);
        edges = { ...edges, [id]: { id, source: sourceId, sourcePort: port.sourcePort, target: p.nodeId, targetPort: port.targetPort } };
      });
      return { ...s, nodes, edges };
    }
    case "ParamSet": {
      const p = ev.payload as EventPayload<"ParamSet">;
      const node = s.nodes[p.nodeId];
      if (!node) return s;
      return { ...s, nodes: { ...s.nodes, [p.nodeId]: { ...node, params: { ...node.params, [p.path]: p.value } } } };
    }
    case "GraphPatched": {
      const p = ev.payload as EventPayload<"GraphPatched">;
      let nodes = s.nodes;
      let edges = s.edges;
      let groups = s.groups;
      let tracks = s.tracks;
      for (const patch of p.patches) {
        const d = patch.data as Record<string, unknown>;
        const id = patch.targetId;
        switch (patch.operation) {
          case "add": {
            if (d["kind"] === "group") {
              groups = { ...groups, [id]: makeGroup(id, d, ev.actor) };
              break;
            }
            if (d["kind"] === "track") {
              // Storing the default tracks again (two edits sent from one view) keeps them as they are.
              if (!tracks[id]) tracks = { ...tracks, [id]: makeTrack(id, d, tracks) };
              break;
            }
            const node = makeNode(
              { ...s, nodes },
              id,
              String(d["nodeType"]),
              String(d["version"]),
              (d["parameters"] as Record<string, unknown> | undefined) ?? {},
              d["position"] as { x: number; y: number } | undefined,
              typeof d["title"] === "string" ? (d["title"] as string) : null,
              ev.actor,
            );
            node.group = typeof d["group"] === "string" && groups[d["group"] as string] ? (d["group"] as string) : null;
            nodes = { ...nodes, [id]: node };
            break;
          }
          case "remove": {
            if (nodes[id]) {
              const { [id]: _gone, ...rest } = nodes;
              nodes = rest;
              edges = Object.fromEntries(Object.entries(edges).filter(([, e]) => e.source !== id && e.target !== id));
            } else if (groups[id]) {
              // A group goes; its nodes stay where they are, on the canvas itself.
              const { [id]: _gone, ...rest } = groups;
              groups = rest;
              nodes = Object.fromEntries(Object.entries(nodes).map(([k, n]) => [k, n.group === id ? { ...n, group: null } : n]));
            } else if (tracks[id]) {
              const { [id]: _gone, ...rest } = tracks;
              tracks = rest;
            }
            break;
          }
          case "connect": {
            const source = String(d["source"]);
            const target = String(d["target"]);
            const targetPort = String(d["targetPort"]);
            if (!nodes[source] || !nodes[target]) break;
            const def = getNodeDef(nodes[target]!.type);
            const port = def?.inputs.find((x) => x.name === targetPort);
            // A single-wire input keeps only the newest wire.
            if (port && (port.mult === "1" || port.mult === "?")) {
              edges = Object.fromEntries(
                Object.entries(edges).filter(([, e]) => !(e.target === target && e.targetPort === targetPort)),
              );
            }
            edges = {
              ...edges,
              [id]: { id, source, sourcePort: String(d["sourcePort"]), target, targetPort },
            };
            break;
          }
          case "disconnect": {
            if (!edges[id]) break;
            const { [id]: _gone, ...rest } = edges;
            edges = rest;
            break;
          }
          case "set": {
            // A group or a track is changed only by a patch that says so; anything else is a node.
            const node = d["kind"] === undefined ? nodes[id] : undefined;
            if (node) {
              const next: ContentNode = { ...node };
              if (d["position"]) next.position = { ...(d["position"] as { x: number; y: number }) };
              if (typeof d["title"] === "string") next.title = (d["title"] as string).trim() || null;
              if (d["parameters"] && typeof d["parameters"] === "object") next.params = { ...node.params, ...(d["parameters"] as Record<string, unknown>) };
              if (d["group"] !== undefined) next.group = typeof d["group"] === "string" && groups[d["group"] as string] ? (d["group"] as string) : null;
              nodes = { ...nodes, [id]: next };
              break;
            }
            const group = d["kind"] === "group" ? groups[id] : undefined;
            if (group) {
              const next: ContentGroup = { ...group };
              if (typeof d["title"] === "string") next.title = (d["title"] as string).trim();
              if (typeof d["color"] === "string") next.color = d["color"] as string;
              if (typeof d["collapsed"] === "boolean") next.collapsed = d["collapsed"] as boolean;
              if (d["role"] !== undefined) next.role = roleOf(d["role"]);
              if (d["size"]) next.size = { ...(d["size"] as { width: number; height: number }) };
              if (d["position"]) {
                next.position = { ...(d["position"] as { x: number; y: number }) };
                // Moving a group moves its nodes with it; a resize from the top or left edge moves only the panel.
                if (!d["size"]) {
                  const dx = next.position.x - group.position.x;
                  const dy = next.position.y - group.position.y;
                  if (dx || dy)
                    nodes = Object.fromEntries(
                      Object.entries(nodes).map(([k, n]) => [k, n.group === id ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } } : n]),
                    );
                }
              }
              groups = { ...groups, [id]: next };
              break;
            }
            const track = d["kind"] === "track" ? tracks[id] : undefined;
            if (track) {
              const next: ContentTrack = { ...track };
              if (typeof d["title"] === "string") next.title = (d["title"] as string).trim() || track.title;
              if (d["media"] === "picture" || d["media"] === "sound") next.media = d["media"];
              if (typeof d["order"] === "number" && Number.isFinite(d["order"])) next.order = d["order"] as number;
              tracks = { ...tracks, [id]: next };
            }
            break;
          }
        }
      }
      return { ...s, nodes, edges, groups, tracks };
    }
    case "AssetImported": {
      const p = ev.payload as EventPayload<"AssetImported">;
      return {
        ...s,
        assets: { ...s.assets, [p.assetHash]: { hash: p.assetHash, mediaType: p.mediaType, sizeBytes: p.sizeBytes, grantId: p.grantId } },
      };
    }
    case "AssetAdopted": {
      const p = ev.payload as EventPayload<"AssetAdopted">;
      const node = s.nodes[p.nodeId];
      const asset = s.assets[p.assetHash];
      if (!node || !asset) return s;
      return {
        ...s,
        nodes: {
          ...s.nodes,
          [p.nodeId]: { ...node, output: { assetHash: p.assetHash, mediaType: asset.mediaType as MediaType, semanticHash: null, runId: null } },
        },
      };
    }
    case "SummaryWritten": {
      const p = ev.payload as EventPayload<"SummaryWritten">;
      return {
        ...s,
        summaries: [
          ...s.summaries,
          { eventId: ev.id, phase: p.phase, oneLine: p.oneLine, fullText: p.fullText, sourceHead: p.sourceHead, actor: ev.actor, recordedAt: ev.recordedAt },
        ],
      };
    }
    default:
      // An unknown content event is never a harmless no-op.
      throw new Error(`reducer ${ev.reducerVersion} cannot apply content event ${ev.type}`);
  }
}

export function reduceAll(initial: ContentState, events: Iterable<EventEnvelope>): ContentState {
  let s = initial;
  for (const ev of events) s = reduce(s, ev);
  return s;
}

function makeNode(
  s: ContentState,
  id: string,
  type: string,
  version: string,
  parameters: Record<string, unknown>,
  position: { x: number; y: number } | undefined,
  title: string | null,
  actor: EventEnvelope["actor"],
): ContentNode {
  const def = getNodeDef(type);
  const params = { ...(def ? defaultParams(def) : {}), ...parameters };
  return {
    id,
    type,
    version,
    title,
    params,
    position: position ? { x: position.x, y: position.y } : defaultPosition(Object.keys(s.nodes).length),
    createdBy: actor,
    output: null,
    group: null,
  };
}

function makeGroup(id: string, d: Record<string, unknown>, actor: EventEnvelope["actor"]): ContentGroup {
  const at = (d["position"] as { x: number; y: number } | undefined) ?? { x: 0, y: 0 };
  const size = (d["size"] as { width: number; height: number } | undefined) ?? { width: 480, height: 320 };
  return {
    id,
    title: typeof d["title"] === "string" ? (d["title"] as string).trim() : "",
    color: typeof d["color"] === "string" ? (d["color"] as string) : "sky",
    position: { x: at.x, y: at.y },
    size: { width: size.width, height: size.height },
    collapsed: d["collapsed"] === true,
    role: roleOf(d["role"]),
    createdBy: actor,
  };
}

const roleOf = (v: unknown): GroupRole | null => (typeof v === "string" && (GROUP_ROLES as readonly string[]).includes(v) ? (v as GroupRole) : null);

function makeTrack(id: string, d: Record<string, unknown>, tracks: Record<string, ContentTrack>): ContentTrack {
  const last = Math.max(0, ...Object.values(tracks).map((t) => t.order));
  return {
    id,
    title: typeof d["title"] === "string" && (d["title"] as string).trim() ? (d["title"] as string).trim() : "Track",
    media: d["media"] === "sound" ? "sound" : "picture",
    order: typeof d["order"] === "number" && Number.isFinite(d["order"]) ? (d["order"] as number) : last + 1,
  };
}

/** Where a node lands when nobody placed it: a loose grid, left to right. */
export function defaultPosition(index: number): { x: number; y: number } {
  return { x: 80 + (index % 4) * 340, y: 80 + Math.floor(index / 4) * 260 };
}

/** A stable UUID-shaped id for the i-th edge an event creates implicitly (NodeAdded.upstreamIds). */
function derivedId(eventId: string, i: number): string {
  return eventId.slice(0, 32) + i.toString(16).padStart(4, "0");
}
