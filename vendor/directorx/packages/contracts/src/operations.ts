import { z } from "zod";
import { AssetHash, Sha256 } from "./ids";
import { Money } from "./money";
import { Approval, GraphPatch, type EventType } from "./events";
import type { ActorKind } from "./protocol";
import { GROUP_ROLES } from "./board";

/**
 * The operation suite the MVP implements: a subset of the contract's operation catalog, with each payload
 * exactly as the contract's Command schema. People, the Director and outside agents (MCP) call these same
 * operations; roles are enforced by the dispatcher, not by a sentence in a prompt (operator parity, Reel 07.3).
 */

export const Scope = z.union([
  z.strictObject({ kind: z.literal("all"), targetIds: z.array(z.string()).max(0) }),
  z.strictObject({ kind: z.enum(["phase", "scene", "node"]), targetIds: z.array(z.string().min(1).max(4096)).min(1).max(128) }),
]);
export type Scope = z.infer<typeof Scope>;

export const Quote = z.strictObject({
  id: z.uuid(),
  projectId: z.uuid(),
  planFingerprint: Sha256,
  priceBookVersion: z.string().min(1).max(4096),
  estimate: Money,
  maximum: Money,
  expiresAt: z.iso.datetime(),
  scope: Scope,
});
export type Quote = z.infer<typeof Quote>;

export const RunRequest = z.strictObject({
  projectId: z.uuid(),
  branchId: z.uuid(),
  originHead: z.uuid(),
  intentRevision: z.int().min(0),
  quoteId: z.uuid(),
  planFingerprint: Sha256,
  approval: Approval,
});
export type RunRequest = z.infer<typeof RunRequest>;

export const MotionReplanInput = z.strictObject({
  objectId: z.string().min(1).max(128), startUs: z.int().min(0).max(86_400_000_000), endUs: z.int().min(1).max(86_400_000_000),
  targets: z.array(z.strictObject({ eventId: z.string().min(1).max(128), targetUs: z.int().min(0).max(86_400_000_000).optional() })).max(32),
  blendUs: z.int().min(20_000).max(500_000).optional(),
}).refine(v => v.endUs > v.startUs && v.endUs - v.startUs <= 30_000_000, { message: "Use an edit interval of at most 30 seconds." });

export const OperationPayloads = {
  "previs.apply": z.strictObject({
    nodeId: z.uuid(), sceneId: z.string().min(1).max(128), expectedSceneRevision: z.int().min(0),
    operations: z.array(z.record(z.string(), z.unknown())).min(1).max(100), dryRun: z.boolean().optional(), taskId: z.string().min(1).max(128).optional(),
  }),
  "previs.preview": z.strictObject({
    nodeId: z.uuid(), sceneId: z.string().min(1).max(128), expectedSceneRevision: z.int().min(0),
    frame: z.int().min(0).max(216_000).optional(),
    timeUs: z.int().min(0).max(86_400_000_000).optional(),
    cameraId: z.string().min(1).max(128).optional(),
    motionReplan: MotionReplanInput.optional(),
    taskId: z.string().min(1).max(128).optional(),
    settings: z.strictObject({ width: z.int().min(64).max(3840), height: z.int().min(64).max(3840), fps: z.int().min(1).max(60) }).optional(),
  }).refine((sample) => sample.frame === undefined || sample.timeUs === undefined, { message: "frame and timeUs are mutually exclusive" }),
  "previs.export": z.strictObject({
    nodeId: z.uuid(), sceneId: z.string().min(1).max(128), expectedSceneRevision: z.int().min(0),
    format: z.enum(["video", "audio", "package", "reconstruction-bundle"]).optional(),
    shotId: z.string().min(1).max(128).optional(),
    baselineHead: z.uuid().optional(),
    taskId: z.string().min(1).max(128).optional(),
    settings: z.strictObject({ width: z.int().min(64).max(3840), height: z.int().min(64).max(3840), fps: z.int().min(1).max(60) }).optional(),
    range: z.strictObject({ startFrame: z.int().min(0), endFrame: z.int().min(1) })
      .refine((range) => range.endFrame > range.startFrame, { message: "endFrame must exceed startFrame" }).optional(),
  }),
  "previs.batch-start": z.strictObject({ nodeId: z.uuid(), shots: z.array(z.strictObject({
    sceneId: z.string().min(1).max(128), shotId: z.string().min(1).max(128), expectedSceneRevision: z.int().min(0),
  })).min(1).max(512) }),
  "previs.batch-control": z.strictObject({ nodeId: z.uuid(), batchId: z.uuid(), action: z.enum(["pause", "cancel-current", "resume", "end"]) }),
  "previs.cancel": z.strictObject({ jobId: z.uuid() }),
  "project.rename": z.strictObject({ title: z.string().trim().min(1).max(80) }),
  "project.create": z.strictObject({
    recipePin: z.string().min(1).max(4096),
    brief: z.string().min(1).max(4096),
    referenceHashes: z.array(AssetHash).max(64),
    constraints: z.record(z.string(), z.unknown()),
  }),
  "node.add": z.strictObject({
    nodeId: z.uuid(),
    sceneId: z.uuid().nullable(),
    nodeType: z.string().min(1).max(4096),
    version: z.string().min(1).max(4096),
    parameters: z.record(z.string(), z.unknown()),
    upstreamIds: z.array(z.uuid()).max(64),
  }),
  "param.set": z.strictObject({
    nodeId: z.uuid(),
    path: z.string().min(1).max(4096),
    value: z.unknown(),
    impactId: z.uuid(),
  }),
  "graph.patch": z.strictObject({
    patches: z.array(GraphPatch).min(1).max(100),
    impactId: z.uuid(),
  }),
  "head.move": z.strictObject({
    checkpointId: z.uuid(),
  }),
  "checkpoint.name": z.strictObject({
    checkpointId: z.uuid(),
    label: z.string().min(1).max(4096),
  }),
  "run.estimate": z.strictObject({
    scope: Scope,
    planFingerprint: Sha256,
  }),
  "render.approve": z.strictObject({
    quote: Quote,
    policyVersion: z.string().min(1).max(4096),
  }),
  "run.start": z.strictObject({
    run: RunRequest,
  }),
  "run.cancel": z.strictObject({
    runId: z.uuid(),
  }),
  "asset.adopt": z.strictObject({
    nodeId: z.uuid(),
    assetHash: AssetHash,
    impactId: z.uuid(),
  }),
  "asset.import": z.strictObject({
    fileGrantId: z.uuid(),
  }),
  "budget.set": z.strictObject({
    cap: Money,
    expectedRevision: z.int().min(0),
  }),
  "summary.write": z.strictObject({
    phase: z.string().min(1).max(4096),
    sourceHead: z.uuid(),
    oneLine: z.string().min(1).max(4096),
    fullText: z.string().min(1).max(4096),
  }),
} as const;

export type OperationName = keyof typeof OperationPayloads;
export type OperationPayload<O extends OperationName> = z.infer<(typeof OperationPayloads)[O]>;

export interface OperationSpec {
  name: OperationName;
  /** Who may call it, from the operation catalog. */
  roles: readonly ActorKind[];
  events: readonly EventType[];
  /** The catalog's phase; MVP marks an operation brought forward from a later phase. */
  phase: "P0" | "P2→MVP";
  /** Does it change creative state (content lane)? Those need a fresh expectedHead. */
  content: boolean;
}

const EVERYONE = ["person", "director", "integration", "evaluation"] as const;

export const OPERATIONS: Record<OperationName, OperationSpec> = {
  "previs.apply": { name: "previs.apply", roles: EVERYONE, events: ["ParamSet"], phase: "P2→MVP", content: true },
  "previs.preview": { name: "previs.preview", roles: EVERYONE, events: [], phase: "P2→MVP", content: false },
  "previs.export": { name: "previs.export", roles: EVERYONE, events: [], phase: "P2→MVP", content: false },
  "previs.batch-start": { name: "previs.batch-start", roles: EVERYONE, events: [], phase: "P2→MVP", content: false },
  "previs.batch-control": { name: "previs.batch-control", roles: EVERYONE, events: [], phase: "P2→MVP", content: false },
  "previs.cancel": { name: "previs.cancel", roles: EVERYONE, events: [], phase: "P2→MVP", content: false },
  "project.create": { name: "project.create", roles: ["person"], events: ["ProjectCreated", "BranchCreated", "BudgetChanged"], phase: "P0", content: true },
  "project.rename": { name: "project.rename", roles: EVERYONE, events: ["ProjectRenamed"], phase: "P0", content: true },
  "node.add": { name: "node.add", roles: EVERYONE, events: ["NodeAdded"], phase: "P0", content: true },
  "param.set": { name: "param.set", roles: EVERYONE, events: ["ParamSet"], phase: "P0", content: true },
  "graph.patch": { name: "graph.patch", roles: EVERYONE, events: ["GraphPatched"], phase: "P2→MVP", content: true },
  "head.move": { name: "head.move", roles: ["person"], events: ["HeadMoved"], phase: "P0", content: false },
  "checkpoint.name": { name: "checkpoint.name", roles: ["person"], events: ["CheckpointNamed"], phase: "P0", content: false },
  "run.estimate": { name: "run.estimate", roles: EVERYONE, events: [], phase: "P0", content: false },
  "render.approve": { name: "render.approve", roles: ["person"], events: ["RenderApproved"], phase: "P0", content: false },
  "run.start": { name: "run.start", roles: EVERYONE, events: ["JobQueued"], phase: "P0", content: false },
  "run.cancel": { name: "run.cancel", roles: ["person"], events: ["CancelRequested"], phase: "P0", content: false },
  "asset.adopt": { name: "asset.adopt", roles: EVERYONE, events: ["AssetAdopted"], phase: "P0", content: true },
  "asset.import": { name: "asset.import", roles: ["person"], events: ["AssetImported"], phase: "P0", content: true },
  "budget.set": { name: "budget.set", roles: ["person"], events: ["BudgetChanged"], phase: "P0", content: false },
  "summary.write": { name: "summary.write", roles: ["director", "evaluation"], events: ["SummaryWritten"], phase: "P0", content: true },
};

export function isOperationName(s: string): s is OperationName {
  return Object.hasOwn(OperationPayloads, s);
}

/** Policy version stamped on approvals: what the person agreed to when they approved a quote. */
export const APPROVAL_POLICY_VERSION = "mvp-approval/1";

// ─── graph.patch data shapes (the patch `data` object is open in the contract; these are the MVP's) ────

export const PatchAddData = z.strictObject({
  nodeType: z.string().min(1),
  version: z.string().min(1),
  parameters: z.record(z.string(), z.unknown()).optional(),
  position: z.strictObject({ x: z.number(), y: z.number() }).optional(),
  title: z.string().max(80).optional(),
  /** MVP: the asset the new node holds, so dropping a file onto the canvas is one undo step. */
  output: AssetHash.optional(),
  /** MVP (r42): the group the new node sits on. */
  group: z.uuid().optional(),
});
/** Ports are optional in a request; the handler resolves them by type and the event records them. */
export const PatchConnectData = z.strictObject({
  source: z.uuid(),
  sourcePort: z.string().min(1).optional(),
  target: z.uuid(),
  targetPort: z.string().min(1).optional(),
});
export const PatchSetData = z.strictObject({
  position: z.strictObject({ x: z.number(), y: z.number() }).optional(),
  title: z.string().max(80).optional(),
  /** MVP: parameters set in the same step as the rest of the patch (a line moved into its own node is one undo). */
  parameters: z.record(z.string(), z.unknown()).optional(),
  /** MVP (r42): put the node on a group, or take it off (null). */
  group: z.uuid().nullable().optional(),
});

/**
 * MVP (r42): a group, a coloured panel holding nodes, added, changed and removed by the same add, set and remove
 * patches as a node, told apart by `kind`. A new position moves its nodes with it, unless the same patch resizes it.
 * Since r44 a group may say what it is for (`role`), so the board knows where it goes; null takes the role away.
 */
export const PatchGroupData = z.strictObject({
  kind: z.literal("group"),
  title: z.string().max(80).optional(),
  color: z.string().min(1).max(32).optional(),
  position: z.strictObject({ x: z.number(), y: z.number() }).optional(),
  size: z.strictObject({ width: z.number().min(120).max(20000), height: z.number().min(72).max(20000) }).optional(),
  collapsed: z.boolean().optional(),
  role: z.enum(GROUP_ROLES).nullable().optional(),
});

/** MVP (r42): a track on the timeline, a named lane for segments; its order is its place, top to bottom. */
export const PatchTrackData = z.strictObject({
  kind: z.literal("track"),
  title: z.string().min(1).max(40).optional(),
  media: z.enum(["picture", "sound"]).optional(),
  order: z.number().min(-1e6).max(1e6).optional(),
});
export const PatchEmptyData = z.strictObject({});
