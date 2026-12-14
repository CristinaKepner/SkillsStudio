import type { Failure } from "./errors";
import type { Money } from "./money";
import type { L10n } from "./nodes";
import type { GroupRole } from "./board";
import type { Quote, Scope } from "./operations";
import type { ActorKind } from "./protocol";
import type { RunState } from "./events";
import type { PenetrationCollisionScope, ProgramFrameRange } from "@dx/previs";

/**
 * Projections: everything a person or an agent sees is rebuilt from the event log and the asset store
 * (Reel 04.5). The canvas view is the presentation projection of one branch at its HEAD, joined with the
 * operational state (runs, budget) that is never rewound.
 */

export type MediaType = "image" | "video" | "audio";

export type NodeStatus =
  /** Has everything it needs; an api node's output is current. */
  | "ready"
  /** A source node with nothing in it yet (no image, empty text). */
  | "empty"
  /** An api node that has never run, or whose inputs or parameters changed since its output. */
  | "stale"
  /** A required input is not wired, or an upstream node is empty. */
  | "blocked"
  | "queued"
  | "running"
  | "failed";

export interface OutputBinding {
  assetHash: string;
  mediaType: MediaType;
  /** The semantic input hash the output was made for; null for imported assets. */
  semanticHash: string | null;
  runId: string | null;
}

export interface TakeView {
  assetHash: string;
  mediaType: MediaType;
  runId: string;
  semanticHash: string;
  createdAt: string;
  provider: string;
  model: string;
  seed: number | null;
  cost: Money;
  /** How the take was made, when that is worth saying (a dialogue checked, or voiced again line by line). */
  note?: L10n | null;
}

export interface NodeView {
  id: string;
  type: string;
  version: string;
  title: string | null;
  params: Record<string, unknown>;
  position: { x: number; y: number };
  output: OutputBinding | null;
  /** Per-card render provenance; identical bytes exported twice retain separate originating revisions. */
  previsSource?: { jobId: string; projectId: string; branchId: string; head: string; nodeId: string; sceneId: string; revision: number; kind: "preview" | "export"; range?: ProgramFrameRange; fps?: number; frameCount?: number; durationUs?: number };
  takes: TakeView[];
  semanticHash: string;
  status: NodeStatus;
  /** Why the node is blocked: missing input names, or upstream node ids that are empty. */
  blockedBy: string[];
  lastFailure: Failure | null;
  createdBy: ActorKind;
  /** Generate nodes: what running it would cost now (stale upstream steps included), priced by the gateway. */
  price: { estimate: Money; maximum: Money; steps: number; retake: boolean } | null;
  /** Generate nodes: why it cannot run now, as the planner sees it (a missing input, a vendor limit). */
  cannotRun: Failure | null;
  /** The job running for this node, if any. */
  activeJob: { runId: string; startedAt: string | null; provider: string } | null;
  /** Finished runs of this node and what they billed (an answering node has no takes to show it). */
  runs?: { count: number; spent: Money };
  /**
   * A media asset node with its Source input wired: the node it shows (the producer at the end of a chain of
   * viewers) and the asset it shows now, null while that node has made nothing. Its own file stays in `output`.
   */
  viewing?: { nodeId: string; assetHash: string | null } | null;
  /** The group the node sits on, if any (r42). */
  group: string | null;
}

/** A group on the canvas (r42): a coloured panel holding nodes, which collapses into one card with their ports. */
export interface GroupView {
  id: string;
  title: string;
  /** A swatch id from the canvas palette. */
  color: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
  collapsed: boolean;
  /** What it is for (r44), so the board knows where it goes; null for a group the person made and never gave one. */
  role: GroupRole | null;
  /** The nodes on it, in the order they were added to the canvas. */
  members: string[];
  createdBy: ActorKind;
}

export interface EdgeView {
  id: string;
  source: string;
  sourcePort: string;
  target: string;
  targetPort: string;
}

export interface AssetView {
  hash: string;
  mediaType: MediaType;
  mime: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationUs: number | null;
  name: string | null;
  origin: "import" | "generated";
  createdAt: string;
  /** A preview take's voice (made by voice design or from a recording). */
  voice?: { provider: string; id: string; name: string } | null;
}

export interface BudgetView {
  cap: Money;
  /** Billed by finished runs, across every branch: money is never rewound. */
  spent: Money;
  /** Held by runs still in flight (their maximum). */
  reserved: Money;
  revision: number;
}

export interface RunJobView {
  nodeId: string;
  state: "queued" | "submitting" | "running" | "succeeded" | "failed" | "cancelled" | "uncertain";
  provider: string;
  model: string;
  providerTaskId: string | null;
  estimate: Money;
  actual: Money | null;
  outputAsset: string | null;
  failure: Failure | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface RunView {
  id: string;
  state: RunState;
  scope: Scope;
  quoteId: string;
  estimate: Money;
  maximum: Money;
  userBilled: Money;
  providerActual: Money;
  jobs: RunJobView[];
  requestedBy: ActorKind;
  createdAt: string;
  updatedAt: string;
}

export interface PlanStep {
  nodeId: string;
  nodeType: string;
  capability: string;
  provider: string;
  model: string;
  semanticHash: string;
  estimate: Money;
  maximum: Money;
  /** What the gateway will actually send: snapped duration, forced ratio, words-only subject… */
  notes: L10n[];
  /** Plain-language summary of the request for the approval card. */
  summary: L10n;
}

export interface PlanView {
  scope: Scope;
  planFingerprint: string;
  steps: PlanStep[];
  /** Nodes in scope that are current and will not run (¥0). */
  cached: string[];
  /** Nodes that cannot run, and why (missing inputs, unsupported combination). */
  blocked: Array<{ nodeId: string; reason: Failure }>;
  estimate: Money;
  maximum: Money;
  priceBookVersion: string;
}

/** A run the Director (or an outside agent) asked for; only the person can approve it. */
export interface PendingApproval {
  id: string;
  quote: Quote;
  plan: PlanView;
  requestedBy: ActorKind;
  reason: string;
  createdAt: string;
}

export interface SummaryView {
  eventId: string;
  phase: string;
  oneLine: string;
  fullText: string;
  actor: ActorKind;
  recordedAt: string;
}

export interface CheckpointView {
  id: string;
  eventId: string;
  label: string;
  reason: string;
  createdAt: string;
}

export interface HistoryView {
  /** The checkpoint at HEAD. */
  current: string | null;
  undoTo: string | null;
  redoTo: string | null;
  named: CheckpointView[];
  branches: Array<{ id: string; name: string; tip: string; hidden: boolean; current: boolean }>;
}

export interface CanvasView {
  projectId: string;
  branchId: string;
  head: string;
  cursor: number;
  intentRevision: number;
  title: string;
  brief: string;
  nodes: NodeView[];
  edges: EdgeView[];
  /** Groups on the canvas, panels behind their nodes (r42). */
  groups: GroupView[];
  assets: Record<string, AssetView>;
  budget: BudgetView;
  runs: RunView[];
  pendingApprovals: PendingApproval[];
  summaries: SummaryView[];
  history: HistoryView;
  /** The timeline: its tracks and what sits on them (Reel 06.13; tracks and free placement since r42). */
  timeline: TimelineView;
}

/** What one slot of a segment plays: the producer's output, as it is now. */
export interface TimelineClip {
  assetHash: string;
  kind: "video" | "image" | "audio";
  durationUs: number | null;
  /** The node that makes it (through any viewers between). */
  from: string;
}

export interface TimelineSegment {
  nodeId: string;
  title: string;
  /** 1-based place on the timeline. */
  index: number;
  startUs: number;
  durationUs: number;
  picture: TimelineClip | null;
  voice: TimelineClip | null;
  /** Music, and how far into it this segment starts (it carries on from the segment before when that one has it too). */
  music: (TimelineClip & { offsetUs: number }) | null;
  clipVolume: number;
  voiceVolume: number;
  voiceAtUs: number;
  musicVolume: number;
  /** Into the next segment: a crossfade, or a cut. */
  transition: "fade" | "cut";
}

/** A track (r42): a named lane on the timeline. The first track's pictures are in front of every other's. */
export interface TimelineTrack {
  id: string;
  /** The name the person gave it; empty for a default track not yet stored, which the app names in its language. */
  title: string;
  media: "picture" | "sound";
  /** A default track (picture, voice, music): its key. */
  key: "picture" | "voice" | "music" | null;
  /** A default track shown before anything stored it (renaming, moving or adding a track stores the defaults). */
  implicit: boolean;
}

/** One piece on a track: a segment (edit.clip), or one part of an old linked segment (edit.segment). */
export interface TimelineItem {
  /** The node's id, and for a linked segment's part `<node id>:<part>`. */
  id: string;
  nodeId: string;
  part: "media" | "picture" | "voice" | "music";
  trackId: string;
  startUs: number;
  durationUs: number;
  /** How far into its media it begins. */
  trimUs: number;
  /** What plays; null while nothing is wired in, or its producer has made nothing yet (a gap in the cut). */
  clip: TimelineClip | null;
  volume: number;
  fadeInUs: number;
  fadeOutUs: number;
  /** An old linked segment's music bed: it loops when it runs short, as it always did. */
  loop: boolean;
  /** Part of an old linked segment: placed by its order; Split into tracks makes it a segment of its own. */
  linked: boolean;
  /** No start set: it follows the piece before it on its track. */
  auto: boolean;
  title: string;
}

export interface TimelineView {
  tracks: TimelineTrack[];
  /** Every piece on every track, top track first, then by start. */
  items: TimelineItem[];
  /** Old linked segments, in order, as the timeline had them before r42. */
  segments: TimelineSegment[];
  /** Where the last piece ends. */
  durationUs: number;
}

// ─── Reads ─────────────────────────────────────────────────────────────────────────────────────────────

export type ReadQuery =
  | { kind: "previs.list"; nodeId?: string }
  | { kind: "previs.read"; nodeId: string; sceneId?: string }
  | { kind: "previs.mesh"; projectId: string; hash: string }
  | { kind: "previs.legacy-prop"; projectId: string; assetId: string }
  | { kind: "previs.modeling-mesh"; nodeId: string; sceneId: string; objectId: string; element?: "vertex" | "edge" | "face"; offset?: number; limit?: number }
  | { kind: "previs.rig-inspect"; nodeId: string; sceneId: string; objectId: string; timeUs: number; jointIds?: string[]; cameraId?: string }
  | { kind: "previs.object-inspect"; nodeId: string; sceneId: string; objectIds: string[]; timeUs: number }
  | { kind: "previs.collision-check"; nodeId: string; sceneId: string; startUs: number; endUs: number; shotId?: string; actorIds?: string[]; otherIds?: string[]; collisionScope?: PenetrationCollisionScope; minDepthM?: number; maxResults?: number }
  | { kind: "previs.diagnostics"; nodeId: string; sceneId: string; timeUs: number }
  | { kind: "previs.batch-status"; nodeId: string; branchId: string }
  | { kind: "previs.job-status"; jobId?: string; nodeId?: string; sceneId?: string }
  | { kind: "previs.receipt"; commandId: string }
  | { kind: "previs.frame"; jobId: string }
  | { kind: "canvas.view" }
  | { kind: "run.plan"; scope: Scope }
  | { kind: "events.page"; afterSequence: number; limit: number }
  | { kind: "agent.context" }
  | { kind: "agent.resolve_reference"; nodeId: string }
  | { kind: "agent.resolve_asset_reference"; assetHash: string }
  | { kind: "agent.resolve_group_reference"; groupId: string }
  | { kind: "reading.check"; nodeId?: string; text?: string };

/** Pushed to subscribers after every commit and on run progress. */
export interface ProjectionUpdate {
  projectId: string;
  cursor: number;
  reason: "commit" | "run" | "approval" | "agent";
  view: CanvasView;
}

export interface PrevisBatchItem {
  sceneId: string; shotId: string; expectedSceneRevision: number; name: string;
  state: "waiting" | "running" | "succeeded" | "failed" | "cancelled";
  jobId?: string; error?: string;
}
export interface PrevisBatchStatus {
  id: string; nodeId: string; projectId: string; branchId: string; frozenHead: string;
  mode: "running" | "draining" | "paused" | "ended" | "completed";
  items: PrevisBatchItem[]; activeJobId?: string; progress: number;
}
