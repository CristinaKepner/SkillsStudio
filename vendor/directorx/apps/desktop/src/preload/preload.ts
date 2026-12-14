/**
 * The renderer's only door: a typed, narrow API on
 * window.dx. No raw ipcRenderer, no filesystem, no shell, no SQL. Dropped files are resolved to paths here,
 * from the drop the person made, and main turns them into opaque grants.
 */
import { contextBridge, ipcRenderer, webUtils } from "electron";

const on = (channel: string) => (fn: (payload: unknown) => void) => {
  const h = (_e: unknown, payload: unknown) => fn(payload);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

const api = {
  studio: {
    focus: (selection: unknown) => ipcRenderer.invoke("studio:focus", selection),
    returnToLab: () => ipcRenderer.invoke("studio:return-to-lab"),
    selection: (selection: unknown) => ipcRenderer.send("studio:selection", selection),
    onHidden: on("studio:hidden"),
    onShown: on("studio:shown"),
    onGrantConsumed: on("studio:grant-consumed"),
  },
  surfaceContact: (request: import("@dx/contracts").SurfaceContactRequest) => ipcRenderer.invoke("surface:contact", request),
  stageView: { validate:(id:string)=>ipcRenderer.invoke("stage:view:validate",id), onRequest:on("stage:view"), reply:(answer:import("@dx/contracts").StageViewReply)=>ipcRenderer.send("stage:view:reply",answer) },
  cameraVoice: {
    recognize: (id: string, pcm: ArrayBuffer, language: "zh" | "en") => ipcRenderer.invoke("stage:voice-command", id, pcm, language),
    cancel: (id: string) => ipcRenderer.invoke("stage:cancel-voice-command", id),
  },
  referenceVideo: {
    copyPrompt: (text: string) => ipcRenderer.invoke("reference-video:copy-prompt", text),
    analyze: (request: import("../shared/reference-video").ReferenceRequest) => ipcRenderer.invoke("reference-video:analyze", request),
    cancel: (jobId: string) => ipcRenderer.invoke("reference-video:cancel", jobId),
    onProgress: on("reference-video:progress"),
  },
  motionReplan: {
    start: (params: import("../shared/motion-replan").ReplanStart) => ipcRenderer.invoke("motion-replan:call", { method: "start", params }),
    current: (params: { projectId: string; branchId: string }) => ipcRenderer.invoke("motion-replan:call", { method: "current", params }),
    apply: (params: import("../shared/motion-replan").ReplanQuery & { commandId: string; expectedHead: string }) => ipcRenderer.invoke("motion-replan:call", { method: "apply", params }),
    cancel: (params: import("../shared/motion-replan").ReplanQuery) => ipcRenderer.invoke("motion-replan:call", { method: "cancel", params }),
    onDraft: on("motion-replan:draft"),
  },
  wordAlignment: {
    run: (request: import("../shared/word-alignment").WordAlignmentRequest) => ipcRenderer.invoke("word-alignment:run", request),
    cancel: (id: string) => ipcRenderer.invoke("word-alignment:cancel", { id }),
    onProgress: on("word-alignment:progress"),
  },
  state: () => ipcRenderer.invoke("app:state"),
  mediaTools: {
    status: () => ipcRenderer.invoke("media-tools:status"),
    retry: () => ipcRenderer.invoke("media-tools:retry"),
    onStatus: on("media-tools:status"),
  },
  project: {
    create: (title: string, brief?: string) => ipcRenderer.invoke("project:new", { title, brief }),
    open: (dir?: string) => ipcRenderer.invoke("project:open", { dir }),
    close: () => ipcRenderer.invoke("project:close"),
    reveal: () => ipcRenderer.invoke("project:reveal"),
    onOpened: on("project:opened"),
  },
  core: {
    dispatch: (command: unknown) => ipcRenderer.invoke("core:dispatch", { command }),
    read: (query: unknown) => ipcRenderer.invoke("core:read", { query }),
    decline: (id: string) => ipcRenderer.invoke("core:decline", { id }),
    capabilities: () => ipcRenderer.invoke("core:capabilities"),
    onUpdate: on("core:update"),
  },
  files: {
    saveGlb: (projectId:string,name:string,bytes:ArrayBuffer) => ipcRenderer.invoke("files:save-glb",{projectId,name,bytes}),
    recording: (projectId: string, bytes: ArrayBuffer) => ipcRenderer.invoke("files:recording", { projectId, bytes }),
    discardRecording: (grantId: string) => ipcRenderer.invoke("files:discard-recording", { grantId }),
    microphone: () => ipcRenderer.invoke("files:microphone"),
    pick: (kind: "media" | "image" | "video" | "audio") => ipcRenderer.invoke("files:pick", { kind }),
    grantDropped: (files: File[]) => ipcRenderer.invoke("files:grant", { paths: files.map((f) => webUtils.getPathForFile(f)).filter(Boolean) }),
  },
  settings: {
    set: (partial: Record<string, unknown>) => ipcRenderer.invoke("settings:set", partial),
    setKeys: (keys: { ark?: string | null; hf?: string | null; mosi?: string | null }) => ipcRenderer.invoke("keys:set", keys),
  },
  providers: {
    voices: () => ipcRenderer.invoke("provider:voices"),
  },
  assets: {
    reveal: (hash: string) => ipcRenderer.invoke("asset:reveal", { hash }),
  },
  timeline: {
    render: (quality: "preview" | "export") => ipcRenderer.invoke("timeline:render", { quality }),
    reveal: (file: string) => ipcRenderer.invoke("timeline:reveal", { file }),
  },
  cinemap: {
    catalog: () => ipcRenderer.invoke("cinemap:catalog"),
    cloudSearch: (query: string, offset: number, limit: number, kind: string) => ipcRenderer.invoke("cinemap:cloud-search", { query, offset, limit, kind }),
    scenePreview: (templateId: string) => ipcRenderer.invoke("cinemap:scene-preview", { templateId }),
    cloudPreview: (assetId: string) => ipcRenderer.invoke("cinemap:cloud-preview", { assetId }),
    cloudPlace: (request: unknown) => ipcRenderer.invoke("cinemap:cloud-place", request),
    chooseArchive: () => ipcRenderer.invoke("cinemap:choose"),
    importScene: (request: unknown) => ipcRenderer.invoke("cinemap:import", request),
    onProgress: on("cinemap:progress"),
  },
  terrain: {
    prefabMesh: (id: string) => ipcRenderer.invoke("terrain:prefab-mesh", id),
    apply: (params: unknown) => ipcRenderer.invoke("terrain:call", { method: "apply", params }),
    cancel: (params: unknown) => ipcRenderer.invoke("terrain:call", { method: "cancel", params }),
  },
  director: {
    codexModels: (refresh?: boolean) => ipcRenderer.invoke("director:codex-models", { refresh }),
    runtimes: (refresh?: boolean) => ipcRenderer.invoke("director:runtimes", { refresh }),
    start: (intent: string, runtime?: string, context?: unknown, origin?: unknown) => ipcRenderer.invoke("director:start", { intent, runtime, context, origin }),
    stop: (turnId: string) => ipcRenderer.invoke("director:stop", { turnId }),
    conversation: () => ipcRenderer.invoke("director:conversation"),
    newConversation: () => ipcRenderer.invoke("director:new"),
    restore: (id: string) => ipcRenderer.invoke("director:restore", { id }),
    branch: (turnId: string) => ipcRenderer.invoke("director:branch", { turnId }),
    switchHead: (messageId: string) => ipcRenderer.invoke("director:switch-head", { messageId }),
    queue: () => ipcRenderer.invoke("director:queue"),
    replaceQueue: (items: unknown[]) => ipcRenderer.invoke("director:queue:replace", { items }),
    rename: (id: string, title: string) => ipcRenderer.invoke("director:rename", { id, title }),
    remove: (id: string) => ipcRenderer.invoke("director:delete", { id }),
    onActivity: on("director:activity"),
    onTurn: on("director:turn"),
  },
  onMenu: on("menu"),
};

// The same-origin timeline portal uses the opener's React state and callbacks only.
// Electron inherits this preload for about:blank children, so expose no second bridge there.
if (!(window.location.href === "about:blank" && window.name === "moss-stage-timeline")) {
  contextBridge.exposeInMainWorld("dx", api);
}
export type DxApi = typeof api;
