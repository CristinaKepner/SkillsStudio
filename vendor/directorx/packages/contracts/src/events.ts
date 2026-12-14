import { z } from "zod";
import { AssetHash, Sha256 } from "./ids";
import { Money } from "./money";
import type { Lane } from "./protocol";

/**
 * Event payloads the MVP writes. Each schema is the contract's (version 1, closed payloads);
 * test/contract-conformance.test.ts checks them against the contract's JSON Schema.
 */

const Approval = z.strictObject({
  id: z.uuid(),
  quoteId: z.uuid(),
  planFingerprint: Sha256,
  grantId: z.uuid(),
  policyVersion: z.string().min(1).max(4096),
});
export type Approval = z.infer<typeof Approval>;

export const RUN_STATES = ["reserved", "queued", "running", "validating", "reconciling", "cancel_requested", "succeeded", "failed", "cancelled"] as const;
export type RunState = (typeof RUN_STATES)[number];

export const Run = z.strictObject({
  id: z.uuid(),
  projectId: z.uuid(),
  state: z.enum(RUN_STATES),
  revision: z.int().min(0),
  reservationId: z.uuid(),
  userReserved: Money,
  userBilled: Money,
  providerActual: Money,
  outputs: z.array(AssetHash).max(10_000),
  receiptIds: z.array(z.string().min(1).max(4096)).max(10_000),
});
export type Run = z.infer<typeof Run>;

export const GraphPatch = z.strictObject({
  operation: z.enum(["add", "remove", "connect", "disconnect", "set"]),
  targetId: z.uuid(),
  data: z.record(z.string(), z.unknown()).refine((d) => Object.keys(d).length <= 64, "at most 64 properties"),
});
export type GraphPatch = z.infer<typeof GraphPatch>;

export const EventPayloads = {
  ProjectRenamed: z.strictObject({ title: z.string().trim().min(1).max(80) }),
  ProjectCreated: z.strictObject({
    recipePin: z.string().min(1).max(4096),
    brief: z.string().min(1).max(4096),
    referenceHashes: z.array(AssetHash).max(64),
    constraints: z.record(z.string(), z.unknown()),
  }),
  NodeAdded: z.strictObject({
    nodeId: z.uuid(),
    sceneId: z.uuid().nullable(),
    nodeType: z.string().min(1).max(4096),
    version: z.string().min(1).max(4096),
    parameters: z.record(z.string(), z.unknown()),
    upstreamIds: z.array(z.uuid()).max(64),
  }),
  ParamSet: z.strictObject({
    nodeId: z.uuid(),
    path: z.string().min(1).max(4096),
    value: z.unknown(),
    impactId: z.uuid(),
  }),
  GraphPatched: z.strictObject({
    patches: z.array(GraphPatch).min(1).max(100),
    impactId: z.uuid(),
  }),
  AssetImported: z.strictObject({
    assetHash: AssetHash,
    mediaType: z.enum(["image", "audio", "video"]),
    sizeBytes: z.int().min(0).max(9_000_000_000_000),
    grantId: z.uuid(),
  }),
  AssetAdopted: z.strictObject({
    nodeId: z.uuid(),
    assetHash: AssetHash,
    impactId: z.uuid(),
  }),
  SummaryWritten: z.strictObject({
    phase: z.string().min(1).max(4096),
    sourceHead: z.uuid(),
    oneLine: z.string().min(1).max(4096),
    fullText: z.string().min(1).max(4096),
  }),
  BranchCreated: z.strictObject({
    branchId: z.uuid(),
    fromEventId: z.uuid(),
    name: z.string().min(1).max(4096),
  }),
  HeadMoved: z.strictObject({
    checkpointId: z.uuid(),
    fromHead: z.uuid(),
    toHead: z.uuid(),
  }),
  CheckpointNamed: z.strictObject({
    checkpointId: z.uuid(),
    eventId: z.uuid(),
    name: z.string().min(1).max(4096),
  }),
  BudgetChanged: z.strictObject({
    cap: Money,
    revision: z.int().min(0),
  }),
  RenderApproved: z.strictObject({
    approval: Approval,
  }),
  JobQueued: z.strictObject({
    runId: z.uuid(),
    quoteId: z.uuid(),
    planFingerprint: Sha256,
    originHead: z.uuid(),
    intentRevision: z.int().min(0),
  }),
  CancelRequested: z.strictObject({
    runId: z.uuid(),
  }),
  RunSettled: z.strictObject({
    run: Run,
  }),
} as const;

export type EventType = keyof typeof EventPayloads;
export type EventPayload<T extends EventType> = z.infer<(typeof EventPayloads)[T]>;

/** Lane of each event type, as in the event registry. */
export const EVENT_LANE: Record<EventType, Lane> = {
  ProjectCreated: "content",
  ProjectRenamed: "content",
  NodeAdded: "content",
  ParamSet: "content",
  GraphPatched: "content",
  AssetImported: "content",
  AssetAdopted: "content",
  SummaryWritten: "content",
  BranchCreated: "control",
  HeadMoved: "control",
  CheckpointNamed: "control",
  BudgetChanged: "control",
  RenderApproved: "control",
  JobQueued: "operational",
  CancelRequested: "operational",
  RunSettled: "operational",
};

export { Approval };
