/** Production integration ports. Compile-checked; no claim of live service binding. */
import type {
  Command,
  CommandResult,
  EventEnvelope,
  ProjectView,
  ProjectionFrame,
  NodePlan,
  Quote,
  Approval,
  Run,
  Money,
  Failure,
  TimelineIR,
  Recipe,
  AgentContext,
  DecisionPoint,
} from "./generated";
export type UUID = string;
export type SHA256 = `sha256:${string}`;
export type Result<T> = { ok: true; value: T } | { ok: false; error: Failure };
export interface ActorContext {
  accountId: UUID;
  actorId: UUID;
  role: "person" | "director" | "engine" | "integration";
  deviceId: UUID;
  scopes: ReadonlySet<string>;
  grantIds: ReadonlySet<UUID>;
}
export interface PublicSession {
  accountId: UUID;
  displayName: string;
  expiresAt: string;
  scopes: readonly string[];
  revision: number;
}
export interface AuthPort {
  beginSignIn(input: {
    provider: "mossland";
    returnIntent: "account" | "checkout";
  }): Promise<{ flowId: UUID; authorizationUrl: string }>;
  completeSignIn(input: {
    flowId: UUID;
    code: string;
    state: string;
  }): Promise<Result<PublicSession>>;
  currentSession(): Promise<PublicSession | null>;
  signOut(input: { revokeRemote: boolean }): Promise<void>;
  // Host-only caller. Token is scoped to this callback and is never returned in a projection.
  withAccessToken<T>(
    audience: "gateway" | "commerce" | "sync",
    fn: (token: string) => Promise<T>,
  ): Promise<T>;
}
export interface OperationPort {
  dispatch(actor: ActorContext, command: Command): Promise<CommandResult>;
  committedResult(
    actor: ActorContext,
    projectId: UUID,
    commandId: UUID,
  ): Promise<CommandResult | null>;
  snapshot(
    actor: ActorContext,
    projectId: UUID,
    branchId: UUID,
  ): Promise<ProjectView>;
  subscribe(
    actor: ActorContext,
    input: {
      projectId: UUID;
      branchId: UUID;
      afterCursor: number;
      subscriptionId: UUID;
    },
    send: (frame: ProjectionFrame) => void,
  ): () => void;
}
export interface OutboxIntent {
  id: UUID;
  kind:
    | "run.submit"
    | "run.cancel"
    | "export.compose"
    | "payment.create"
    | "refund.submit";
  aggregateId: UUID;
  version: number;
  payloadHash: SHA256;
  createdAt: string;
}
export interface CommitBundle {
  expectedHead: UUID | null;
  events: readonly EventEnvelope[];
  outbox: readonly OutboxIntent[];
  result: CommandResult;
}
export interface EventStorePort {
  // All writes, head CAS, unique command record and outbox insert commit or roll back together.
  commit(
    actor: ActorContext,
    command: Command,
    bundle: CommitBundle,
  ): Promise<CommandResult>;
  ancestry(projectId: UUID, head: UUID): AsyncIterable<EventEnvelope>;
  page(
    projectId: UUID,
    afterSequence: number,
    limit: number,
  ): Promise<{ events: EventEnvelope[]; nextCursor: number | null }>;
}
export interface AssetMetadata {
  hash: SHA256;
  byteLength: number;
  mime:
    | "image/png"
    | "image/jpeg"
    | "video/mp4"
    | "video/webm"
    | "audio/wav"
    | "audio/mpeg";
  durationUs: number | null;
  width: number | null;
  height: number | null;
  sampleRate: number | null;
  channels: number | null;
  probeVersion: string;
}
export interface FileGrant {
  id: UUID;
  displayName: string;
  expiresAt: string | null;
}
export interface UploadSession {
  id: UUID;
  assetHash: SHA256;
  expectedBytes: number;
  expiresAt: string;
  parts: readonly {
    number: number;
    uploadUrl: string;
    requiredHeaders: Readonly<Record<string, string>>;
  }[];
}
export interface AssetPort {
  importFile(
    actor: ActorContext,
    input: { projectId: UUID; grant: FileGrant; declaredMime: string },
  ): Promise<Result<AssetMetadata>>;
  inspect(projectId: UUID, hash: SHA256): Promise<AssetMetadata>;
  createUpload(
    actor: ActorContext,
    input: {
      projectId: UUID;
      hash: SHA256;
      byteLength: number;
      purpose: "remote_inference" | "sync" | "training";
      grantId: UUID;
    },
  ): Promise<UploadSession>;
  completeUpload(
    actor: ActorContext,
    input: {
      sessionId: UUID;
      parts: readonly { number: number; etag: string }[];
    },
  ): Promise<{ verifiedHash: SHA256; assetId: UUID }>;
  download(
    actor: ActorContext,
    input: { projectId: UUID; hash: SHA256; purpose: "preview" | "export" },
  ): Promise<{
    url: string;
    expiresAt: string;
    expectedBytes: number;
    sha256: SHA256;
  }>;
  purgeLocal(
    actor: ActorContext,
    input: { projectId: UUID; hashes: readonly SHA256[]; impactId: UUID },
  ): Promise<{ removed: SHA256[]; stillReferenced: SHA256[] }>;
}
export interface ProviderCapabilities {
  providerId: string;
  adapterVersion: string;
  modelVersion: string;
  capability: string;
  fidelities: readonly ("sketch" | "animatic" | "draft" | "final")[];
  controls: readonly string[];
  maximumDurationUs: number;
  supportsIdempotency: boolean;
  supportsLookupByRequest: boolean;
  supportsCancel: boolean;
}
export interface ProviderJob {
  providerId: string;
  jobId: string;
  requestKey: UUID;
  state:
    | "accepted"
    | "running"
    | "succeeded"
    | "failed"
    | "cancelled"
    | "unknown";
  outputIds: readonly string[];
  actual: Money | null;
  receiptId: string | null;
  failure: Failure | null;
}
export interface ProviderPort {
  capabilities(): Promise<ProviderCapabilities[]>;
  submit(
    input: {
      requestKey: UUID;
      node: NodePlan;
      resolvedAssetIds: readonly string[];
      authorizationId: UUID;
    },
    signal: AbortSignal,
  ): Promise<ProviderJob>;
  lookup(input: {
    requestKey: UUID;
    jobId: string | null;
  }): Promise<ProviderJob>;
  cancel(input: { requestKey: UUID; jobId: string }): Promise<ProviderJob>;
}
export interface ExecutionPort {
  quote(
    actor: ActorContext,
    input: { projectId: UUID; nodes: NodePlan[]; planFingerprint: SHA256 },
  ): Promise<Quote>;
  approve(
    actor: ActorContext,
    input: {
      quoteId: UUID;
      planFingerprint: SHA256;
      purpose: "exploration" | "final" | "autofix";
      parentGrantId: UUID | null;
    },
  ): Promise<Approval>;
  start(
    actor: ActorContext,
    input: {
      requestKey: UUID;
      projectId: UUID;
      branchId: UUID;
      originHead: UUID;
      intentRevision: number;
      quote: Quote;
      approval: Approval;
    },
  ): Promise<Run>;
  reconcile(actor: ActorContext, input: { runId: UUID }): Promise<Run>;
}
export type ModelTurn =
  | { kind: "done" }
  | { kind: "ask"; questionKey: string }
  | { kind: "command"; command: Command };
export interface PricedInferencePort {
  // This authorization must cover the LLM call itself, independently of any proposed render.
  next(input: {
    context: AgentContext;
    recipe: Recipe;
    authorizationId: UUID;
    outputSchemaVersion: "directorx-model-turn/1";
    signal: AbortSignal;
  }): Promise<Result<ModelTurn>>;
}
export interface MediaPort {
  probe(input: { projectId: UUID; assetHash: SHA256 }): Promise<AssetMetadata>;
  compose(
    input: {
      projectId: UUID;
      timeline: TimelineIR;
      presetId: "vertical_1080" | "landscape_1080" | "square_1080";
      intentManifestHash: SHA256;
      signal: AbortSignal;
    },
    progress: (p: { completedFrames: number; totalFrames: number }) => void,
  ): Promise<{
    asset: AssetMetadata;
    encoderVersion: string;
    argvDigest: SHA256;
  }>;
}
export interface SyncPort {
  // Immutable segments first, then branch-ref CAS. A conflict is explicit; no last-write-wins HEAD.
  putSegment(
    actor: ActorContext,
    input: { projectId: UUID; segmentHash: SHA256; byteLength: number },
  ): Promise<{ uploadUrl: string; expiresAt: string }>;
  advanceBranch(
    actor: ActorContext,
    input: {
      projectId: UUID;
      branchId: UUID;
      expectedRemoteHead: UUID | null;
      newHead: UUID;
      segmentHashes: SHA256[];
    },
  ): Promise<Result<{ remoteRevision: number }>>;
  pull(
    actor: ActorContext,
    input: { projectId: UUID; afterRevision: number },
  ): Promise<{
    revision: number;
    segments: SHA256[];
    branchHeads: Readonly<Record<UUID, UUID>>;
    tombstones: readonly UUID[];
  }>;
}
