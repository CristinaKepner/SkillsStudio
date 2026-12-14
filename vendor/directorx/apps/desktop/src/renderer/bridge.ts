import { newId, PROTOCOL, type CanvasView, type CommandResult, type Failure, type PlanView, type Scope } from "@dx/contracts";
import type { ConversationState, DirectorQueueItem, TurnOrigin } from "@dx/director/conversation";
import type { DirectorContext } from "@dx/director";
import type { CloudAssetPage, CloudPlaceRequest, CloudPlaceResult, CinemapCatalog, CinemapImportRequest, CinemapImportResult, CinemapProgress } from "../shared/cinemap";
import type { StageMeshData } from "@dx/previs";
import type { TerrainApplyRequest, TerrainApplyResult, TerrainCancelRequest, TerrainCancelResult } from "@dx/contracts";
import type { MediaToolStatus } from "../shared/media-tools";
import type { WordAlignmentRequest, WordAlignmentResult, WordAlignmentProgress } from "../shared/word-alignment";

import type { ReplanDraft, ReplanQuery, ReplanStart } from "../shared/motion-replan";

export type StudioSelection = {
  sceneId: string; sceneName: string; timeUs: number;
  shot?: { id: string; name: string; index: number };
  object?: { id: string; name: string; kind: string };
  camera?: { id: string; name: string };
};

/** The preload's API (src/preload/preload.ts), as the renderer sees it. */
export interface DxBridge {
  studio: {
    focus(selection: { branchId: string; nodeId: string; sceneId: string; allowPropModeling?: boolean } | null): Promise<void>;
    returnToLab(): Promise<void>;
    /** What the person has selected on the stage, for the host's director chat. */
    selection(selection: StudioSelection | null): void;
    onHidden(fn: () => void): () => void;
    onShown(fn: () => void): () => void;
    onGrantConsumed(fn: () => void): () => void;
  };
  surfaceContact(request: import("@dx/contracts").SurfaceContactRequest): Promise<import("@dx/contracts").SurfaceContactReport>;
  stageView: { validate(id:string):Promise<boolean>; onRequest(fn:(msg:import("@dx/contracts").StageViewMessage)=>void):()=>void; reply(answer:import("@dx/contracts").StageViewReply):void };
  cameraVoice: { recognize(id: string, pcm: ArrayBuffer, language: "zh" | "en"): Promise<string>; cancel(id: string): Promise<void> };
  referenceVideo: import("../shared/reference-video").ReferenceVideoBridge;
  terrain: {
    prefabMesh(id: string): Promise<StageMeshData>;
    apply(request: TerrainApplyRequest): Promise<TerrainApplyResult>;
    cancel(request: TerrainCancelRequest): Promise<TerrainCancelResult>;
  };
  motionReplan: {
    start(request: ReplanStart): Promise<Omit<ReplanDraft, "scene">>;
    current(scope: { projectId: string; branchId: string }): Promise<ReplanDraft | null>;
    apply(request: ReplanQuery & { commandId: string; expectedHead: string }): Promise<CommandResult>;
    cancel(request: ReplanQuery): Promise<Omit<ReplanDraft, "scene">>;
    onDraft(fn: (draft: ReplanDraft | null) => void): () => void;
  };
  wordAlignment: {
    run(request: WordAlignmentRequest): Promise<WordAlignmentResult>;
    cancel(id: string): Promise<void>;
    onProgress(fn: (progress: WordAlignmentProgress) => void): () => void;
  };
  state(): Promise<AppState>;
  mediaTools: {
    status(): Promise<MediaToolStatus>;
    retry(): Promise<MediaToolStatus>;
    onStatus(fn: (status: MediaToolStatus) => void): () => void;
  };
  project: {
    create(title: string, brief?: string): Promise<{ project: ProjectInfo; view: CanvasView }>;
    open(dir?: string): Promise<{ project: ProjectInfo; view: CanvasView } | null>;
    close(): Promise<unknown>;
    reveal(): Promise<unknown>;
    onOpened(fn: (p: unknown) => void): () => void;
  };
  core: {
    dispatch(command: unknown): Promise<CommandResult>;
    read(query: unknown): Promise<unknown>;
    decline(id: string): Promise<unknown>;
    capabilities(): Promise<Array<{ providerId: string; ready: boolean; credential: string | null; credentialRequired: boolean }>>;
    onUpdate(fn: (u: unknown) => void): () => void;
  };
  files: {
    saveGlb(projectId:string,name:string,bytes:ArrayBuffer):Promise<string|null>;
    recording(projectId: string, bytes: ArrayBuffer): Promise<{ grantId: string; name: string }>;
    discardRecording(grantId: string): Promise<void>;
    microphone(): Promise<boolean>;
    pick(kind: "media" | "image" | "video" | "audio"): Promise<Array<{ grantId: string; name: string }>>;
    grantDropped(files: File[]): Promise<Array<{ grantId: string; name: string }>>;
  };
  settings: {
    set(partial: Record<string, unknown>): Promise<AppSettings>;
    setKeys(keys: { ark?: string | null; hf?: string | null; mosi?: string | null }): Promise<unknown>;
  };
  providers: {
    voices(): Promise<VoiceInfo[]>;
  };
  assets: {
    /** Show the asset's file in Finder (the project's content-addressed copy). */
    reveal(hash: string): Promise<unknown>;
  };
  timeline: {
    /** The cut: one MP4 in the project's exports/, also kept as an asset to play. */
    render(quality: "preview" | "export"): Promise<{ file: string; assetHash: string; durationUs: number; sizeBytes: number }>;
    /** Show an exported cut in Finder (only files in the open project's exports/). */
    reveal(file: string): Promise<unknown>;
  };
  director: {
    codexModels(refresh?: boolean): Promise<import("@dx/director").CodexModelCatalog>;
    runtimes(refresh?: boolean): Promise<RuntimeInfo[]>;
    start(intent: string, runtime?: string, context?: DirectorContext, origin?: TurnOrigin): Promise<{ turnId: string } | { error: string }>;
    stop(turnId: string): Promise<unknown>;
    /** The open project's active conversation and history (null with no project). */
    conversation(): Promise<ConversationState | null>;
    newConversation(): Promise<ConversationState | { error: "busy" } | null>;
    restore(id: string): Promise<ConversationState | { error: "busy" } | null>;
    branch(turnId: string): Promise<ConversationState | { error: "busy" } | null>;
    switchHead(messageId: string): Promise<ConversationState | { error: "busy" } | null>;
    queue(): Promise<DirectorQueueItem[]>;
    replaceQueue(items: readonly DirectorQueueItem[]): Promise<DirectorQueueItem[]>;
    rename(id: string, title: string): Promise<ConversationState | null>;
    remove(id: string): Promise<ConversationState | { error: "busy" } | null>;
    onActivity(fn: (e: unknown) => void): () => void;
    onTurn(fn: (e: unknown) => void): () => void;
  };
  cinemap: {
    catalog(): Promise<CinemapCatalog>;
    cloudSearch(query: string, offset: number, limit: number, kind: string): Promise<CloudAssetPage>;
    scenePreview(templateId: string): Promise<string | null>;
    cloudPreview(assetId: string): Promise<string | null>;
    cloudPlace(request: CloudPlaceRequest): Promise<CloudPlaceResult>;
    chooseArchive(): Promise<CinemapCatalog | null>;
    importScene(request: CinemapImportRequest): Promise<CinemapImportResult>;
    onProgress(fn: (progress: CinemapProgress) => void): () => void;
  };
  onMenu(fn: (channel: unknown) => void): () => void;
}

export interface ProjectInfo {
  projectId: string;
  dir: string;
  title: string;
}
export interface AppSettings {
  language: "zh" | "en";
  theme: "dark" | "light" | "system";
  runtime: "claude-code" | "codex" | null;
  model: string | null;
  codexModel: string | null;
  codexReasoningEffort: string | null;
  modelIds: Record<string, string>;
  recent: Array<{ dir: string; title: string; openedAt: string }>;
  lastProject: string | null;
  /** The right sidebar's width once dragged; null: each panel's own. */
  sideWidth: number | null;
  /** Legacy colour preferences, retained for profile compatibility; the canvas now uses neutral wires and ports. */
  typeColors: Record<string, string>;
  cinemapArchive?: string | null;
}
export interface AppState {
  studio?: boolean;
  embedded?: boolean;
  studioVisible?: boolean;
  settings: AppSettings;
  keys: { ark: boolean; hf: boolean; mosi: boolean; arkTail: string | null; mosiTail: string | null };
  project: ProjectInfo | null;
  platform: string;
  version: string;
}
export interface VoiceInfo {
  id: string;
  name: string;
  createdAt: number;
}
export interface RuntimeInfo {
  id: "claude-code" | "codex";
  label: string;
  path: string | null;
  version: string | null;
  available: boolean;
  note: string | null;
}

declare global {
  interface Window {
    dx: DxBridge;
  }
}

export const dx = (): DxBridge => window.dx;

export class CommandFailed extends Error {
  constructor(readonly failure: Failure) {
    super(failure.code);
  }
}

let lastOwn: { projectId: string; branchId: string; head: string; cursor: number } | null = null;
let queue: Promise<unknown> = Promise.resolve();

/**
 * Send a person's command against the head the view shows. A command that only moves or renames nodes is
 * re-sent once against the new head if the engine committed in between (an output landing); anything that
 * changes meaning surfaces state.stale so the person sees the new canvas first.
 * The person's commands go one at a time: a line committing on blur while a slider moves would otherwise
 * race the same head, and the second edit would come back stale.
 */
export function send(view: CanvasView, operation: string, payload: Record<string, unknown>, opts: { retryStale?: boolean } = {}): Promise<CommandResult & { ok: true }> {
  const next = queue.then(() => sendNow(view, operation, payload, opts));
  queue = next.catch(() => undefined);
  return next;
}

async function sendNow(view: CanvasView, operation: string, payload: Record<string, unknown>, opts: { retryStale?: boolean }): Promise<CommandResult & { ok: true }> {
  let v = view;
  for (let attempt = 0; attempt < 2; attempt++) {
    // The person's own last commit may be newer than the pushed view (import, then add): build on it.
    const base = lastOwn && lastOwn.projectId === v.projectId && lastOwn.cursor > v.cursor ? lastOwn : v;
    const r = await dx().core.dispatch({ protocol: PROTOCOL, commandId: newId(), projectId: v.projectId, branchId: base.branchId, expectedHead: base.head, operation, payload });
    if (r.ok) {
      lastOwn = { projectId: r.projectId, branchId: r.branchId, head: r.head, cursor: r.cursor };
      return r;
    }
    if (r.error.code === "state.stale" && attempt === 0 && (opts.retryStale ?? false)) {
      v = (await dx().core.read({ kind: "canvas.view" })) as CanvasView;
      continue;
    }
    throw new CommandFailed(r.error);
  }
  throw new Error("unreachable");
}

export async function plan(scope: Scope, retake = false): Promise<PlanView> {
  return (await dx().core.read({ kind: "run.plan", scope, retake })) as PlanView;
}

export const assetUrl = (hash: string): string => `dx-asset://asset/${hash.replace(/^sha256:/, "")}`;
