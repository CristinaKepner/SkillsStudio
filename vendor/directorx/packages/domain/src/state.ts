import type { ActorKind, GroupRole, MediaType } from "@dx/contracts";

/** The creative (content) projection of one branch at one head: reduce(ancestors of head). */
export interface ContentNode {
  id: string;
  type: string;
  version: string;
  title: string | null;
  params: Record<string, unknown>;
  position: { x: number; y: number };
  createdBy: ActorKind;
  /** The adopted output: an imported file for asset nodes, the chosen take for generate nodes. */
  output: { assetHash: string; mediaType: MediaType; semanticHash: string | null; runId: string | null } | null;
  /** The group (a panel on the canvas) the node sits on, if any. */
  group: string | null;
}

/**
 * A group: a coloured panel on the canvas that holds nodes (r42). Nodes keep their own absolute positions; moving the
 * panel moves them with it. Collapsed, it stands for its nodes as one card whose ports are theirs.
 */
export interface ContentGroup {
  id: string;
  title: string;
  /** A swatch id from the canvas palette. */
  color: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
  collapsed: boolean;
  /** What it is for (r44): where the board puts it. Null for a group the person made and never gave one. */
  role: GroupRole | null;
  createdBy: ActorKind;
}

/** A track on the timeline (r42): a named lane that segments sit on. Its order is its place, top to bottom. */
export interface ContentTrack {
  id: string;
  title: string;
  /** What it is for: pictures (clips, stills) or sound. A hint for where new segments go, never a limit. */
  media: "picture" | "sound";
  order: number;
}

export interface ContentEdge {
  id: string;
  source: string;
  sourcePort: string;
  target: string;
  targetPort: string;
}

export interface ContentAsset {
  hash: string;
  mediaType: MediaType;
  sizeBytes: number;
  grantId: string;
}

export interface ContentSummary {
  eventId: string;
  phase: string;
  oneLine: string;
  fullText: string;
  sourceHead: string;
  actor: ActorKind;
  recordedAt: string;
}

export interface ContentState {
  projectId: string;
  title: string;
  brief: string;
  recipePin: string;
  constraints: Record<string, unknown>;
  nodes: Record<string, ContentNode>;
  edges: Record<string, ContentEdge>;
  groups: Record<string, ContentGroup>;
  tracks: Record<string, ContentTrack>;
  /** Assets this branch has imported or adopted. Bytes are global and immutable; this is reachability. */
  assets: Record<string, ContentAsset>;
  summaries: ContentSummary[];
  /** Number of content events applied: the branch's intent revision at this head. */
  intentRevision: number;
}

export function emptyState(projectId: string): ContentState {
  return {
    projectId,
    title: "",
    brief: "",
    recipePin: "",
    constraints: {},
    nodes: {},
    edges: {},
    groups: {},
    tracks: {},
    assets: {},
    summaries: [],
    intentRevision: 0,
  };
}
