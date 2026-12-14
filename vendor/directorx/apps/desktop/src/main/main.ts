import { selectStageMediaFile } from "./stage-media-picker";
/**
 * Electron main: the window, the typed bridge, the keychain, the core's utility process and Director turns.
 * The renderer never touches the filesystem, keys or the database: it asks through the preload's narrow API,
 * and main turns picked files into opaque grants.
 */
import { app, BrowserWindow, clipboard, dialog, Menu, nativeTheme, protocol, safeStorage, shell, systemPreferences, utilityProcess, type UtilityProcess } from "electron";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { getNodeDef, newId, PROTOCOL, toFailure, type CanvasView, type CommandResult, type ProjectionUpdate } from "@dx/contracts";
import { ConversationArchive, detectRuntimes, readCodexModels, validateCodexSelection, type CodexModelCatalog, type CodexSelection, normalizeDirectorContext, runtimeFor, runTurn, type ActivityEvent, type AgentContextLike, type DirectorContext, type DirectorQueueItem, type RuntimeId, type RuntimeInfo, type TurnOrigin } from "@dx/director";
import { CoreClient } from "@dx/local-core/client";
import { fileResponse } from "./range";
import { PrevisRenderHost } from "./previs-render";
import { transcribeReferenceSpeech } from "./reference-faces";
import { analyzeReferenceVideo } from "./reference-video";
import { referenceTranscript } from "./reference-transcript";
import type { ReferenceRequest } from "../shared/reference-video";
import { WordAlignmentHost } from "./word-alignment-host";
import { isTimelineWindowRequest } from "./timeline-window";
import { glbFilename, saveSceneGlb } from "./scene-glb-save";
import { resolveExportRevealPath } from "./export-reveal-path";
import { allowViewportPointerLock, allowStageMicrophone } from "./viewport-permissions";
import type { PrevisJob } from "@dx/local-core";
import { DEFAULT_CINEMAP_ARCHIVE } from "./cinemap/archive";
import type { CinemapCatalog, CinemapImportRequest, CinemapProgress } from "../shared/cinemap";
import type { MediaToolStatus } from "../shared/media-tools";
import { ensureMediaTools } from "./media-tool-setup";
import { downloadMediaTools } from "./media-tool-download";

function studioProjectArgument(argv: string[]): string | null {
  const index = argv.indexOf("--studio-project");
  if (index < 0) return null;
  const dir = argv[index + 1];
  if (!dir || !isAbsolute(dir) || !dir.endsWith(".dxproj") || !process.env.DX_RUNTIME_DIR || !process.env.DX_USER_DATA)
    throw new Error("SkillsStudio requires an absolute .dxproj folder and a dedicated runtime and profile.");
  return resolve(dir);
}
export interface Settings {
  language: "zh" | "en";
  theme: "dark" | "light" | "system";
  runtime: RuntimeId | null;
  model: string | null;
  codexModel: string | null;
  codexReasoningEffort: string | null;
  modelIds: Record<string, string>;
  recent: Array<{ dir: string; title: string; openedAt: string }>;
  lastProject: string | null;
  /** The right sidebar's width once the person dragged its edge; null: the inspector and the Director each their own. */
  sideWidth: number | null;
  /** Each data type's colour on wires and ports, as a swatch id from the renderer's palette; a type left out keeps the theme's. */
  typeColors: Record<string, string>;
  cinemapArchive?: string | null;
}
const DEFAULTS: Settings = { language: "zh", theme: "dark", runtime: null, model: null, codexModel: null, codexReasoningEffort: null, modelIds: {}, recent: [], lastProject: null, sideWidth: null, typeColors: {} };
export interface EmbeddedStageHost {
  owner: BrowserWindow;
  contents: Electron.WebContents;
  projectDir: string;
  userData: string;
  runtimeDir: string;
  assetCache: string;
  visible(): boolean;
  /** Bring this experiment's stage forward in the Lab; resolves whether it is on screen. */
  show?(): Promise<boolean>;
  /** Clips the Lab prepared for a replicated case, the next to share first; each is imported once without a picker. */
  preparedReference?(): string[];
  returnToLab(): void;
  /** The person's current selection on this stage (scene, shot, object or camera), or null. */
  onSelection?(selection: unknown): void;
  onCoreExit(): void;
}

/** Only short strings and ids of the stage selection reach the host. */
function cleanSelection(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, any>;
  const str = (x: unknown, n = 120) => (typeof x === "string" ? x.slice(0, n) : "");
  const part = (x: any, extra: (x: any) => object = () => ({})) => (x && typeof x === "object" && typeof x.id === "string" ? { id: str(x.id, 64), name: str(x.name), ...extra(x) } : undefined);
  if (typeof v.sceneId !== "string") return null;
  return {
    sceneId: str(v.sceneId, 128), sceneName: str(v.sceneName), timeUs: Number.isFinite(v.timeUs) ? Math.max(0, Math.round(v.timeUs)) : 0,
    shot: part(v.shot, x => ({ index: Number.isInteger(x.index) ? x.index : 0 })),
    object: part(v.object, x => ({ kind: str(x.kind, 24) })),
    camera: part(v.camera),
  };
}

/** Each experiment owns its window bridge, core, history, permissions and asset resolver. */
export function createEditorRuntime(embedded?: EmbeddedStageHost) {
  const OUT = __dirname;
  const DEV_URL = embedded ? undefined : process.env.DX_RENDERER_URL;
  const USER = () => embedded?.userData ?? app.getPath("userData");
  const studioProject = embedded?.projectDir ?? studioProjectArgument(process.argv);
  const studioReady = studioProject ? join(embedded?.runtimeDir ?? process.env.DX_RUNTIME_DIR!, "studio.ready") : null;
  const visible = () => !embedded || embedded.visible();
  // A Lab director works while the stage is tucked away. Anything that needs the person to see or
  // answer something (a picker, playback, a confirmation) first brings this stage forward.
  const foreground = async () => {
    if (visible()) return true;
    if (!embedded?.show) return false;
    try { return await embedded.show(); } catch { return false; }
  };
  const referenceShared = new Set<string>();
  const cleanups: Array<() => void> = [];
  const timelineWindows = new Set<BrowserWindow>();
  let disposed = false;
  let closing = false;
  let editor: Electron.WebContents | undefined;
  let settings: Settings = DEFAULTS;
  function send(channel: string, ...args: unknown[]) {
    if (editor && !editor.isDestroyed()) editor.send(channel, ...args);
  }
  const settingsFile = () => join(USER(), "settings.json");
  function loadSettings(): void {
    try {
      const stored = JSON.parse(readFileSync(settingsFile(), "utf8")) as Partial<Settings>;
      settings = { ...DEFAULTS, ...stored };
      if (stored.codexModel === undefined && stored.runtime === "codex") {
        settings.codexModel = stored.model ?? null;
        settings.model = null;
      }
    } catch {
      settings = { ...DEFAULTS };
    }
  }
  function saveSettings(): void {
    mkdirSync(USER(), { recursive: true });
    writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  }

  /** Keys live encrypted by the OS keychain (safeStorage), never in a project, a manifest or the renderer (R-P4). */
  type Keys = { ark?: string; hf?: string; mosi?: string };
  const keysFile = () => join(USER(), "keys.bin");
  /** The keys the person saved in Settings. */
  function storedKeys(): Keys {
    try {
      const raw = readFileSync(keysFile());
      return JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString("utf8")) as Keys;
    } catch {
      return {};
    }
  }
  /**
   * The keys in use: a saved one wins; one passed in the environment fills a gap (a test run, or a launcher that
   * reads the macOS keychain), and is never written to the store by itself.
   */
  function loadKeys(): Keys {
    const k = storedKeys();
    const env = (name: string) => process.env[name] || undefined;
    return { ark: k.ark ?? env("ARK_API_KEY"), hf: k.hf ?? env("HF_TOKEN"), mosi: k.mosi ?? env("MOSS_API_KEY") };
  }
  function saveKeys(k: Keys): void {
    const text = JSON.stringify(k);
    writeFileSync(keysFile(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : Buffer.from(text, "utf8"), { mode: 0o600 });
  }

  // ─── the core's utility process ───────────────────────────────────────────────────────────────────────

  let core: UtilityProcess | null = null;
  let seq = 0;
  const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();
  let project: { projectId: string; dir: string; socketPath: string; directorToken: string; title: string } | null = null;
  let directorClient: CoreClient | null = null;
  /** The open project's Director conversations (its director/ folder). */
  let archive: ConversationArchive | null = null;
  let win: BrowserWindow | null = null;
  let previsRenderer: PrevisRenderHost | null = null;
  let referenceAnalysis: { jobId:string; controller:AbortController } | null = null;
  let wordAlignment: WordAlignmentHost | null = null;
  let mediaStatus: MediaToolStatus = { phase: "idle" };
  let mediaSetup: Promise<void> | undefined;

  function setMediaStatus(status: MediaToolStatus) {
    mediaStatus = status;
    send("media-tools:status", status);
  }

  function prepareMediaTools(): Promise<void> {
    if (process.platform !== "win32" && process.platform !== "darwin") return Promise.resolve();
    if (mediaSetup) return mediaSetup;
    setMediaStatus({ phase: "checking" });
    mediaSetup = ensureMediaTools({
      provision: async (dir) => {
        setMediaStatus({ phase: "installing" });
        await downloadMediaTools(dir);
      },
    }).then(async ({ ffmpeg, ffprobe }) => {
      process.env.DX_FFMPEG = ffmpeg;
      process.env.DX_FFPROBE = ffprobe;
      // The running core handles media imports and timeline exports; new workers inherit the environment.
      if (!closing && core) await call("media-tools.configure", { ffmpeg, ffprobe });
      setMediaStatus({ phase: "ready" });
    }).catch((error: unknown) => {
      mediaSetup = undefined;
      setMediaStatus({ phase: "failed", reason: error instanceof Error ? error.message : String(error) });
      throw error;
    });
    return mediaSetup;
  }

  function startCore(): Promise<void> {
    return new Promise((resolve, reject) => {
      const env = { ...process.env };
      if (studioProject) env.DX_STUDIO_PROJECT = studioProject;
      if (embedded) {
        env.DX_RUNTIME_DIR = embedded.runtimeDir;
        env.DX_USER_DATA = embedded.userData;
        env.DX_STUDIO_ASSET_CACHE = embedded.assetCache;
        delete env.DX_OFFICIAL_CORE;
      }
      core = utilityProcess.fork(join(OUT, "core-host.cjs"), [], { serviceName: "DirectorX core", stdio: "inherit", env });
      const owner = core;
      const visionPrompts = new Map<string,AbortController>();
      const shapePrompts = new Map<string, AbortController>();
      owner.once("exit", () => {
        for (const prompts of [visionPrompts, shapePrompts]) for (const controller of prompts.values()) controller.abort();
      });
      core.on("message", (msg: { id?: number; result?: unknown; error?: unknown; type?: string; draft?: import("../shared/motion-replan").ReplanDraft | null; update?: ProjectionUpdate; message?: string; job?: PrevisJob; dir?: string; jobId?: string; progress?: CinemapProgress; request?: import("../shared/word-alignment").WordAlignmentRequest }) => {
        if (msg.type === "ready") return resolve();
        if (msg.type === "studio:grant-consumed") {
          send("studio:grant-consumed");
          return;
        }
        if (msg.type === "shape:dismiss") {
          shapePrompts.get(String(msg.id))?.abort();
          return;
        }
        if (msg.type === "shape:confirm") {
          const {id, prompt} = msg as unknown as {id:string; prompt:import("@dx/local-core").CharacterShapePrompt};
          const reply = (allow: boolean) => {
            if (core === owner) void call("shape.reply", { id, allow }).catch(() => {});
          };
          const turn = turns.get(prompt.turnId);
          void foreground().then(shown => {
          const target = shown ? win : null;
          if (!target || target.isDestroyed() || !turn || turn.signal.aborted || project?.projectId !== prompt.projectId) {
            reply(false);
            return;
          }
          const controller = new AbortController();
          shapePrompts.set(id, controller);
          const signal = AbortSignal.any([controller.signal, turn.signal]);
          const zh = settings.language === "zh";
          void dialog.showMessageBox(target, {
            type: "question",
            message: zh ? `允许导演在下一条消息中修改角色「${prompt.characterName}」的形状？`
              : `Let the Director reshape “${prompt.characterName}” in its next message?`,
            detail: zh ? "仅对这次请求中的这个角色生效。" : "This applies only to this character for the current request.",
            buttons: zh ? ["不允许", "允许修改"] : ["Don’t allow", "Allow changes"],
            defaultId: 0, cancelId: 0, signal,
          }).then(answer => reply(visible() && answer.response === 1 && !signal.aborted && project?.projectId === prompt.projectId),
            () => reply(false)).finally(() => shapePrompts.delete(id));
          });
          return;
        }
        if (msg.type === "reference:dismiss" && msg.jobId) { visionPrompts.get(msg.jobId)?.abort(); return; }
        if (msg.type === "reference:confirm" && msg.jobId) {
          const {projectId,name,jobId}=msg as unknown as {projectId:string;name:string;jobId:string};
          const reply=(allowed:boolean)=>{ if(core===owner) void call("reference.vision.reply",{jobId,allowed}).catch(()=>{}); };
          void foreground().then(shown=>{
          const target=shown ? win : null;
          if(!target || target.isDestroyed() || project?.projectId!==projectId) {reply(false);return;}
          const controller=new AbortController();visionPrompts.set(jobId,controller);
          void dialog.showMessageBox(target,{type:"question",message:settings.language==="zh" ? "将参考片的关键帧发送给 Codex 分析？" : "Send representative frames to Codex for analysis?",
            detail:name,buttons:settings.language==="zh"?["取消","发送关键帧"]:["Cancel","Send frames"],defaultId:0,cancelId:0,signal:controller.signal
          }).then(result=>reply(visible() && result.response===1 && project?.projectId===projectId && !controller.signal.aborted),()=>reply(false)).finally(()=>visionPrompts.delete(jobId));
          });
          return;
        }
        if (msg.type === "stage:media") {
          const { selection } = msg as unknown as { selection: { id: string; projectId: string; kind: import("@dx/contracts").StageMediaPick["kind"] } };
          const reply = (value: { path?: string; error?: string }) => {
            if (core === owner) void call("stage.media.reply", { id: selection.id, ...value }).catch(() => {});
          };
          if (project?.projectId !== selection.projectId) { reply({ error: "media-project-changed" }); return; }
          // A replicated case's reference clip was chosen when the person picked the case: the
          // Director's video requests get the Lab's prepared clips first, each once, with no picker.
          const prepared = selection.kind === "video" ? embedded?.preparedReference?.().find(file => !referenceShared.has(file)) : undefined;
          if (prepared && existsSync(prepared)) { referenceShared.add(prepared); reply({ path: prepared }); return; }
          // SkillsStudio puts the reference clip of a replicated case next to the stage project.
          const referenceDir = studioProject ? join(dirname(studioProject), "reference") : null;
          void foreground().then(shown => {
            const target = shown ? win : null;
            if (!target || target.isDestroyed() || project?.projectId !== selection.projectId) { reply({ error: "desktop-picker-unavailable" }); return; }
            return selectStageMediaFile(target, selection.kind, selection.kind === "video" && referenceDir && existsSync(referenceDir) ? referenceDir : undefined).then(path => {
              reply(project?.projectId === selection.projectId ? { path } : { error: "media-project-changed" });
            });
          }).catch(() => reply({ error: "desktop-picker-unavailable" }));
          return;
        }
        if (msg.type === "stage:view") {
          const message = (msg as unknown as {message:import("@dx/contracts").StageViewMessage}).message;
          const reply = (reason:string) => { if(core===owner) void call("stage.view.reply",{id:message.id,reason}).catch(()=>{}); };
          const target = win;
          const needsForeground = ["play", "reveal", "frame", "handheld_start", "handheld_review", "record_dialogue", "glb", "history"].includes(message.request.control.action);
          if (!target || target.isDestroyed() || project?.projectId !== message.request.projectId) { reply("desktop-view-unavailable"); return; }
          const forward=async()=> {
            if (needsForeground && !(await foreground())) { reply("desktop-view-unavailable"); return; }
            try { await call("stage.view.validate", {id:message.id}); }
            catch { reply("desktop-view-expired-or-changed"); return; }
            if((needsForeground && !visible()) || core!==owner || target.isDestroyed() || project?.projectId!==message.request.projectId || Date.now()>message.deadline) { reply("desktop-view-expired"); return; }
            send("stage:view",message);
          };
          if(message.request.control.action==="record_dialogue" || message.request.control.action==="history") {
            const microphone = message.request.control.action === "record_dialogue";
            void foreground().then(shown => !shown ? reply("desktop-view-unavailable") : dialog.showMessageBox(target,{type:"question",message:microphone ? "允许导演使用麦克风为所选对白录音？ / Allow microphone recording for this dialogue?" : (message.request.control.action === "history" && message.request.control.direction === "undo" ? "撤销当前工程的上一步？ / Undo the last project edit?" : "重做当前工程的下一步？ / Redo the next project edit?"),
              buttons:["取消 / Cancel",microphone ? "录音 / Record" : "确认 / Confirm"],defaultId:0,cancelId:0}).then(r=>r.response===1?forward():reply("user-declined"),()=>reply("confirmation-unavailable")));
          } else void forward();
          return;
        }
        if (msg.type === "alignment:cancel" && msg.jobId) return wordAlignment?.cancel(msg.jobId);
        if (msg.type === "alignment:run" && msg.request) {
          const request = msg.request;
          const reply = (params: Record<string, unknown>) => { if (core === owner) void call("alignment.result", { id: request.id, ...params }).catch(() => {}); };
          if (!wordAlignment) { reply({ error: { code: "runtime.unavailable", details: { reason: "alignment-host-not-ready" } } }); return; }
          void wordAlignment.run(request, progress => {
            if (core === owner) void call("alignment.progress", { progress }).catch(() => {});
          }).then(result => reply({ result }), error => reply({ error: toFailure(error) }));
          return;
        }
        if (msg.type === "replan:draft") return send("motion-replan:draft", msg.draft);
        if (msg.type === "cinemap:progress") return send("cinemap:progress", msg.progress);
        if (msg.type === "previs:samples" && msg.job) {
          const { job, samplePoses } = msg as unknown as { job: PrevisJob; samplePoses: import("@dx/previs").PreviewSample[] };
          const reply = (value: Record<string, unknown>) => {
            if (core === owner) void call("reference.samples.reply", { jobId: job.jobId, ...value }).catch(() => {});
          };
          if (!previsRenderer || project?.projectId !== job.projectId) {
            reply({ error: "reference-render-host-unavailable" });
            return;
          }
          void previsRenderer.sample(job, samplePoses).then(pictures => reply({ pictures }), error => reply({ error: String(error) }));
          return;
        }
        if (msg.type === "previs:render" && msg.job && msg.dir) return void previsRenderer?.start(msg.job, msg.dir);
        if (msg.type === "previs:cancel" && msg.jobId) return previsRenderer?.cancel(msg.jobId);
        if (msg.type === "update") return send("core:update", msg.update);
        if (msg.type === "log") return console.error("[core]", msg.message);
        const w = msg.id !== undefined ? waiting.get(msg.id) : undefined;
        if (!w) return;
        waiting.delete(msg.id!);
        // A failure crosses IPC as an Error whose message is its code and reason (never a bare object).
        if (msg.error) {
          const f = msg.error as { code?: string; details?: { reason?: unknown } };
          w.reject(Object.assign(new Error([f.code ?? "system", f.details?.reason].filter(Boolean).join(": ")), { failure: msg.error }));
        } else w.resolve(msg.result);
      });
      core.on("exit", (code) => {
        reject(new Error("DirectorX core exited: " + code));
        wordAlignment?.cancel();
        previsRenderer?.cancelAll();
        console.error("[core] exited", code);
        core = null;
        for (const w of waiting.values()) w.reject({ code: "runtime.unavailable", messageKey: "error.runtime.unavailable", retryable: true, actionKeys: [], correlationId: newId(), details: { reason: "core-exited" } });
        waiting.clear();
        if (!closing) embedded?.onCoreExit();
      });
    });
  }

  async function call<T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    if (disposed || (closing && method !== "close")) throw new Error("Stage closed");
    if (!core) await startCore();
    const id = ++seq;
    return new Promise<T>((resolve, reject) => {
      waiting.set(id, { resolve: resolve as (v: unknown) => void, reject });
      core!.postMessage({ id, method, params });
    });
  }

  async function pushKeys(): Promise<unknown> {
    const k = loadKeys();
    return call("credentials", { ark: k.ark ?? null, hf: k.hf ?? null, mosi: k.mosi ?? null, modelIds: settings.modelIds });
  }

  async function openProject(dir: string, create?: { title: string; brief?: string }) {
    if (studioProject && resolve(dir) !== studioProject) throw new Error("Open this project from SkillsStudio.");
    await call("cinemap.configure", { path: settings.cinemapArchive || process.env["DX_CINEMAP_ARCHIVE"] || DEFAULT_CINEMAP_ARCHIVE });
    // If it can't be opened, this throws and the project open now is as it was.
    const r = await call<{ projectId: string; dir: string; socketPath: string; directorToken: string; view: CanvasView }>("open", { dir, modelCacheDir: USER(), codexSelection: codexSelection(), ...(create ? { create } : {}) });
    const same = !!project && !!directorClient && project.projectId === r.projectId && project.socketPath === r.socketPath;
    if (!same) {
      referenceAnalysis?.controller.abort();
      // The Director's turns end with the project they work in.
      stopTurns();
      directorClient?.close();
      directorClient = null;
      project = { projectId: r.projectId, dir: r.dir, socketPath: r.socketPath, directorToken: r.directorToken, title: r.view.title };
      directorClient = await CoreClient.connect(r.socketPath, r.directorToken, "directorx-app");
      try {
        archive = new ConversationArchive(r.dir);
      } catch (err) {
        archive = null;
        console.error("[main] the Director's conversations could not be opened", err);
      }
    }
    settings.lastProject = r.dir;
    settings.recent = [{ dir: r.dir, title: r.view.title, openedAt: new Date().toISOString() }, ...settings.recent.filter((x) => x.dir !== r.dir)].slice(0, 12);
    saveSettings();
    if (!embedded) win?.setTitle(`${r.view.title} · DirectorX`);
    return { project: { projectId: r.projectId, dir: r.dir, title: r.view.title }, view: r.view };
  }

  function projectsHome(): string {
    const d = process.env["DX_PROJECTS_HOME"] ?? join(homedir(), "DirectorX");
    mkdirSync(d, { recursive: true });
    return d;
  }

  function uniqueDir(title: string): string {
    const safe = title.replace(/[/\\:*?"<>|]/g, " ").trim().slice(0, 60) || "Untitled";
    let dir = join(projectsHome(), `${safe}.dxproj`);
    for (let i = 2; existsSync(dir); i++) dir = join(projectsHome(), `${safe} ${i}.dxproj`);
    return dir;
  }

  // ─── Director turns ────────────────────────────────────────────────────────────────────────────────────

  let runtimesCache: RuntimeInfo[] | null = null;
  const turns = new Map<string, AbortController>();
  /** Every running Director turn stops (its runtime is ended); used when its project closes or another opens. */
  function stopTurns(): void {
    for (const abort of turns.values()) abort.abort();
  }

  async function runtimes(refresh = false): Promise<RuntimeInfo[]> {
    if (!runtimesCache || refresh) runtimesCache = await detectRuntimes();
    return runtimesCache;
  }

  function codexSelection(s = settings): CodexSelection {
    return { model: s.codexModel, reasoningEffort: s.codexReasoningEffort };
  }
  let catalogRequest: { path: string; expires: number; result: Promise<CodexModelCatalog> } | undefined;
  async function codexCatalog(refresh = false): Promise<CodexModelCatalog> {
    const info = (await runtimes(refresh)).find(r => r.id === "codex");
    if (!info?.available || !info.path) throw new Error("Codex CLI is unavailable.");
    if (refresh || !catalogRequest || catalogRequest.path !== info.path || catalogRequest.expires < Date.now()) {
      const result = readCodexModels(info.path);
      catalogRequest = { path: info.path, expires: Date.now() + 300_000, result };
      result.catch(() => { if (catalogRequest?.result === result) catalogRequest = undefined; });
    }
    return catalogRequest.result;
  }

  async function personCommand(operation: string, payload: Record<string, unknown>): Promise<CommandResult> {
    const v = await call<CanvasView>("read", { query: { kind: "canvas.view" } });
    return call<CommandResult>("dispatch", { command: { protocol: PROTOCOL, commandId: newId(), projectId: v.projectId, branchId: v.branchId, expectedHead: v.head, operation, payload } });
  }

  function activityPublisher(conv: ConversationArchive | null) {
    return (event: ActivityEvent) => {
      try { conv?.apply(event); }
      catch (err) { console.error("[main] could not keep the Director's turn", err); }
      if (conv === archive) send("director:activity", event);
    };
  }

  function announceTurn(conv: ConversationArchive | null, meta: Parameters<ConversationArchive["beginTurn"]>[0], origin?: TurnOrigin) {
    conv?.beginTurn(meta, origin);
    send("director:turn", { ...meta, ...(origin ? { origin } : {}), conversationId: conv?.active().id ?? null, messageGraph: conv?.messages() ?? null });
  }

  async function startTurn(intent: string, runtimeId?: RuntimeId, rawContext?: unknown, origin?: TurnOrigin): Promise<{ turnId: string } | { error: string }> {
    if (!project || !directorClient) return { error: "no-project" };
    const all = await runtimes();
    const info = all.find((r) => r.id === (runtimeId ?? settings.runtime) && r.available) ?? all.find((r) => r.available);
    if (!info?.path) return { error: "no-runtime" };
    const selection = info.id === "codex" ? codexSelection() : { model: settings.model };
    const turnId = newId();
    const context = normalizeDirectorContext(rawContext, { allowModeling: !origin });
    const abort = new AbortController();
    const p = project, client = directorClient;
    if (!p || !client) return { error: "no-project" };
    const conv = archive;
    const emit = activityPublisher(conv);
    const recap = conv?.recap(origin) ?? "";
    const resumePlan = conv?.resumePlan(origin);
    // Name the checkpoint the turn starts from, so the whole turn undoes as one step.
    const before = await client.read<CanvasView>({ kind: "canvas.view" });
    let token: string;
    try {
      token = await call<string>("director.begin", { projectId: p.projectId, turnId, focus: context?.previs });
    } catch (error) {
      return { error: toFailure(error).code };
    }
    try {
      if (before.history.current) await personCommand("checkpoint.name", { checkpointId: before.history.current, label: `Before Director · ${intent.slice(0, 60)}` });
    } catch (error) {
      await call("director.end", { token }).catch(() => {});
      return { error: toFailure(error).code };
    }
    const meta = { turnId, intent, runtime: info.id, version: info.version, startedAt: new Date().toISOString(), checkpointId: before.history.current, ...(context ? { context } : {}) };
    turns.set(turnId, abort);
    const revoke = () => { void call("director.end", { token }).catch(() => {}); };
    abort.signal.addEventListener("abort", revoke, { once: true });
    announceTurn(conv, meta, origin);
    const mcpScript = join(OUT, "mcp-server.mjs");
    void runTurn(
      runtimeFor(info.id, info.path),
      intent,
      {
        readContext: async () => (await client.read({ kind: "agent.context" })) as AgentContextLike,
        summaryCount: async () => ((await client.read({ kind: "canvas.view" })) as CanvasView).summaries.length,
        writeSummary: async (oneLine, fullText) => {
          const v = (await client.read({ kind: "canvas.view" })) as CanvasView;
          await client.dispatch({ protocol: PROTOCOL, commandId: newId(), projectId: v.projectId, branchId: v.branchId, expectedHead: v.head, operation: "summary.write", payload: { phase: "director", sourceHead: v.head, oneLine, fullText } });
        },
        // The runtime starts our MCP server with Electron's own Node, pointed at this project's socket.
        mcp: (id) => ({ command: process.execPath, args: [mcpScript, "--socket", p.socketPath], env: { ELECTRON_RUN_AS_NODE: "1", DX_TOKEN: token, DX_TURN: id, DX_CLIENT: info.id, ...(resumePlan ? { DX_PLAN: JSON.stringify(resumePlan) } : {}), ...(context?.previs ? { DX_PREVIS_FOCUS: JSON.stringify(context.previs) } : {}) } }),
      },
      emit,
      abort.signal,
      { turnId, recap, context, plan: resumePlan, cwd: p.dir, ...selection },
    ).finally(() => {
      abort.signal.removeEventListener("abort", revoke);
      revoke();
      turns.delete(turnId);
    });
    return { turnId };
  }

  // ─── the window and the bridge ────────────────────────────────────────────────────────────────────────

  function configureEditorWindow(): void {
    win = embedded?.owner ?? new BrowserWindow({
      width: 1440,
      height: 900,
      minWidth: 1100,
      minHeight: 700,
      title: "DirectorX",
      titleBarStyle: "hiddenInset",
      trafficLightPosition: { x: 16, y: 17 },
      backgroundColor: nativeTheme.shouldUseDarkColors ? "#0B0D11" : "#F2F3F5",
      webPreferences: { preload: join(OUT, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
    });
    editor = embedded?.contents ?? win.webContents;
    // A same-document timeline portal is the only child window; ordinary links stay external.
    editor.setWindowOpenHandler(({ url, frameName }) => {
      if (!visible()) return { action: "deny" };
      if (isTimelineWindowRequest(url, frameName)) return {
        action: "allow", overrideBrowserWindowOptions: {
          parent: win!, width: 1200, height: 600, minWidth: 650, minHeight: 300,
          title: "时间线 · MossCreate", autoHideMenuBar: true,
          // about:blank inherits the opener's sandbox/context isolation. Its preload skips the bridge.
          webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
        },
      };
      if (url.startsWith("https://")) void shell.openExternal(url);
      return { action: "deny" };
    });
    editor.on("did-create-window", (child, details) => {
      if (!isTimelineWindowRequest(details.url, details.frameName)) return;
      timelineWindows.add(child);
      child.once("closed", () => timelineWindows.delete(child));
      child.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      child.webContents.on("will-navigate", event => event.preventDefault());
    });
    editor.on("will-navigate", (e, url) => {
      if (!(DEV_URL && url.startsWith(DEV_URL))) e.preventDefault();
    });
  }

  function registerIpc(): void {
    const contents = editor!;
    const foregroundOnly = new Set(["files:microphone", "files:pick", "files:save-glb", "project:open", "cinemap:choose", "project:reveal", "asset:reveal", "timeline:reveal"]);
    const ipcMain = {
      handle(channel: string, handler: Parameters<Electron.IpcMain["handle"]>[1]) {
        contents.ipc.handle(channel, (event, ...args) => {
          if (closing || disposed || event.senderFrame !== contents.mainFrame || (foregroundOnly.has(channel) && !visible()))
            throw new Error("This operation requires the active director.");
          return handler(event, ...args);
        });
      },
      on(channel: string, handler: Parameters<Electron.IpcMain["on"]>[1]) {
        contents.ipc.on(channel, (event, ...args) => {
          if (!closing && !disposed && event.senderFrame === contents.mainFrame) handler(event, ...args);
        });
      },
    };
    ipcMain.on("studio:selection", (_event, selection: unknown) => {
      if (embedded?.onSelection && visible()) embedded.onSelection(cleanSelection(selection));
    });
    ipcMain.handle("studio:return-to-lab", () => {
      if (embedded && visible()) embedded.returnToLab();
      else if (!embedded && studioProject) win?.close();
    });
    ipcMain.handle("stage:view:validate",(event,id:string)=>{
      if(event.sender !== editor || event.senderFrame !== editor!.mainFrame) return false;
      return call("stage.view.validate",{id}).then(()=>true,()=>false);
    });
    ipcMain.on("stage:view:reply",(event,answer:import("@dx/contracts").StageViewReply)=>{
      if(event.sender === editor && event.senderFrame===editor!.mainFrame) void call("stage.view.reply",{...answer}).catch(()=>{});
    });
    ipcMain.handle("media-tools:status", () => mediaStatus);
    ipcMain.handle("media-tools:retry", async () => {
      await prepareMediaTools().catch(() => {});
      return mediaStatus;
    });
    ipcMain.handle("studio:focus", async (event, selection: { branchId: string; nodeId: string; sceneId: string; allowPropModeling?: boolean } | null) => {
      if (!studioProject || !studioReady || !project || event.sender !== editor || event.senderFrame !== editor!.mainFrame) return;
      if (!selection) {
        rmSync(studioReady, { force: true });
        await call("studio.focus", {});
        return;
      }
      const { branchId, nodeId, sceneId } = selection;
      const focus = { projectId: project.projectId, branchId, nodeId, sceneId, allowPropModeling: selection.allowPropModeling === true };
      await call("studio.focus", { focus });
      const data = { projectDir: studioProject, pid: process.pid, projectId: focus.projectId, branchId, nodeId, sceneId };
      writeFileSync(studioReady + ".tmp", JSON.stringify(data), { mode: 0o600 });
      renameSync(studioReady + ".tmp", studioReady);
    });
    ipcMain.handle("app:state", async () => {
      const k = loadKeys();
      return {
        studio: !!studioProject, embedded: !!embedded, studioVisible: visible(),
        settings: { ...settings },
        keys: { ark: !!k.ark, hf: !!k.hf, mosi: !!k.mosi, arkTail: k.ark ? k.ark.slice(-4) : null, mosiTail: k.mosi ? k.mosi.slice(-4) : null },
        project: project ? { projectId: project.projectId, dir: project.dir, title: project.title } : null,
        platform: process.platform,
        version: app.getVersion(),
      };
    });
    ipcMain.handle("project:new", async (_e, { title, brief }: { title: string; brief?: string }) => {
      const r = await openProject(uniqueDir(title), { title: title.trim() || "Untitled", brief });
      await pushKeys();
      return r;
    });
    ipcMain.handle("project:open", async (_e, { dir }: { dir?: string } = {}) => {
      let target = dir;
      if (!target) {
        const r = await dialog.showOpenDialog(win!, { title: "Open a DirectorX project", defaultPath: projectsHome(), properties: ["openDirectory"], message: "Choose a .dxproj folder" });
        if (r.canceled || !r.filePaths[0]) return null;
        target = r.filePaths[0];
      }
      const r = await openProject(target);
      await pushKeys();
      return r;
    });
    ipcMain.handle("project:close", async () => {
      if (studioProject) { if (embedded) embedded.returnToLab(); else win?.close(); return; }
      referenceAnalysis?.controller.abort();
      stopTurns();
      await call("close");
      directorClient?.close();
      directorClient = null;
      archive = null;
      project = null;
      settings.lastProject = null;
      saveSettings();
      return { ok: true };
    });
    ipcMain.handle("reference-video:analyze", async (event, request:ReferenceRequest) => {
      if (!win || event.sender !== editor! || !project || request?.projectId !== project.projectId ||
        typeof request.jobId !== "string" || !/^[a-z0-9_-]{1,128}$/i.test(request.jobId) ||
        typeof request.assetHash !== "string" || !/^sha256:[0-9a-f]{64}$/.test(request.assetHash) ||
        (request.smartWhiteModel !== undefined && typeof request.smartWhiteModel !== "boolean") ||
        (request.smartWhiteModel === true && request.vision !== true) ||
        (request.dialogueMode !== undefined && !["auto","speech-en","speech-zh"].includes(request.dialogueMode)))
        throw new Error("Invalid reference video or project.");
      if (referenceAnalysis && !referenceAnalysis.controller.signal.aborted) throw new Error("Another reference analysis is running.");
      const current = {jobId:request.jobId,controller:new AbortController()};
      const vision = request.vision === true;
      const lang = settings.language;
      const selection = codexSelection();
      const conv = archive;
      const turnId = "reference-" + request.jobId;
      if (vision && (turns.has(turnId) || conv?.turnOf(turnId))) throw new Error("Reference job already exists.");
      const transcript = vision ? referenceTranscript(turnId, lang, activityPublisher(conv)) : undefined;
      referenceAnalysis = current;
      try {
        if (transcript) {
          const name = typeof request.name === "string" ? basename(request.name).replace(/[\r\n]/g, " ").slice(0, 150) : "";
          const intent = lang === "zh" ? "用 Codex 分析参考视频" : "Analyze reference video with Codex";
          announceTurn(conv, { source: "reference-video", turnId, intent: name ? intent + " · " + name : intent,
            runtime: "codex", version: null, startedAt: new Date().toISOString(), checkpointId: null });
          turns.set(turnId, current.controller);
        }
        const path = await call<string | null>("assetPath", {hash:request.assetHash});
        if (!path) throw new Error("Reference video is missing from this project.");
        await prepareMediaTools();
        current.controller.signal.throwIfAborted();
        const result = await analyzeReferenceVideo({
          onVisionActivity: transcript?.vision, language: lang, codexSelection: selection,
          file:path,request,signal:current.controller.signal,
          ffmpeg:process.env.DX_FFMPEG || "ffmpeg",ffprobe:process.env.DX_FFPROBE || "ffprobe",
          cacheDir:join(USER(),"word-alignment-models"),
          audioStore:{
            find:()=>call("reference-audio:find",{projectId:request.projectId,sourceHash:request.assetHash}),
            save:(path,durationUs,peaks)=>call("reference-audio:save",{projectId:request.projectId,sourceHash:request.assetHash,path,durationUs,peaks}),
          },
          onProgress:progress => { transcript?.phase(progress.phase); if (!event.sender.isDestroyed()) event.sender.send("reference-video:progress",progress); },
        });
        current.controller.signal.throwIfAborted();
        transcript?.finish(result);
        return result;
      } catch (error) {
        transcript?.fail(current.controller.signal.aborted);
        if (current.controller.signal.aborted) throw new Error("reference-analysis-cancelled");
        throw error;
      } finally {
        if (transcript) turns.delete(turnId);
        if (referenceAnalysis === current) referenceAnalysis = null;
      }
    });
    ipcMain.handle("reference-video:copy-prompt", (event, text: unknown) => {
      if (!win || event.sender !== editor! || event.senderFrame !== editor!.mainFrame ||
        typeof text !== "string" || !text.trim() || text.length > 8000) throw new Error("Invalid reference prompt");
      clipboard.writeText(text);
    });
    ipcMain.handle("reference-video:cancel", (event,jobId:unknown) => {
      if (win && event.sender === editor! && referenceAnalysis && referenceAnalysis.jobId === jobId)
        referenceAnalysis.controller.abort();
    });
    ipcMain.handle("project:reveal", () => project && shell.showItemInFolder(project.dir));
    // A viewer's file in Finder: the project's own copy of the asset, found by its hash.
    ipcMain.handle("asset:reveal", async (_e, { hash }: { hash: string }) => {
      if (typeof hash !== "string" || !/^sha256:[0-9a-f]{64}$/.test(hash)) return { ok: false };
      const path = await call<string | null>("assetPath", { hash }).catch(() => null);
      if (!path) return { ok: false };
      shell.showItemInFolder(path);
      return { ok: true };
    });
    ipcMain.handle("timeline:render", async (_e, { quality }: { quality?: string }) => {
      await prepareMediaTools();
      return call("renderTimeline", { quality: quality === "preview" ? "preview" : "export" });
    });
    ipcMain.handle("timeline:reveal", (_e, { file }: { file: string }) => {
      const target = project && resolveExportRevealPath(project.dir, file);
      if (!target) return { ok: false };
      shell.showItemInFolder(target);
      return { ok: true };
    });
    ipcMain.handle("core:dispatch", (_e, { command }: { command: unknown }) => call("dispatch", { command }));
    ipcMain.handle("surface:contact", (event, request: Record<string, unknown>) => {
      if (!win || event.sender !== editor!) throw new Error("surface-window-required");
      return call("surface.contact", request);
    });
    for (const method of ["cloud-search", "cloud-place", "cloud-preview", "scene-preview"]) {
      ipcMain.handle("cinemap:" + method, (event, params: Record<string, unknown>) => {
        if (!win || event.sender !== editor! || event.senderFrame !== editor!.mainFrame)
          throw new Error("cloud-stage-window-required");
        if (method === "cloud-place" && (!project || params.projectId !== project.projectId))
          throw new Error("cloud-project-changed");
        return call("cinemap." + method, params);
      });
    }
    ipcMain.handle("cinemap:catalog", () => call("cinemap.configure", { path: settings.cinemapArchive || process.env["DX_CINEMAP_ARCHIVE"] || DEFAULT_CINEMAP_ARCHIVE }));
    ipcMain.handle("cinemap:choose", async () => {
      const picked = await dialog.showOpenDialog(win!, { title: "选择 Cinemap 场景归档", properties: ["openDirectory"], defaultPath: settings.cinemapArchive || DEFAULT_CINEMAP_ARCHIVE });
      if (picked.canceled || !picked.filePaths[0]) return null;
      const catalog = await call<CinemapCatalog>("cinemap.configure", { path: picked.filePaths[0] });
      if (!catalog.error) { settings.cinemapArchive = catalog.path; saveSettings(); }
      return catalog;
    });
    ipcMain.handle("cinemap:import", (_e, request: CinemapImportRequest) => {
      if (!project || request.projectId !== project.projectId) throw new Error("cinemap-project-changed");
      return call("cinemap.import", request as unknown as Record<string, unknown>);
    });
    ipcMain.handle("core:read", (_e, { query }: { query: unknown }) => call("read", { query }));
    ipcMain.handle("terrain:prefab-mesh", (e, id: unknown) => {
      if (!win || e.sender !== editor! || e.senderFrame !== editor!.mainFrame || typeof id !== "string")
        throw new Error("terrain-invalid-prefab");
      return call("terrain.prefabMesh", { id });
    });
    ipcMain.handle("terrain:call", (e, request: { method: string; params: Record<string, unknown> }) => {
      if (!win || e.sender !== editor! || e.senderFrame !== editor!.mainFrame || !project ||
        request?.params?.projectId !== project.projectId || !["apply", "cancel"].includes(request.method))
        throw new Error("terrain-invalid-scope");
      return call(`terrain.${request.method}`, request.params);
    });
    ipcMain.handle("motion-replan:call", (e, request: { method: string; params: Record<string, unknown> }) => {
      if (!win || e.sender !== editor! || e.senderFrame !== editor!.mainFrame || !project ||
        request.params?.projectId !== project.projectId || !["start", "current", "status", "apply", "cancel", "frame"].includes(request.method))
        throw new Error("replan-invalid-scope");
      return call(`replan.${request.method}`, request.params);
    });
    wordAlignment = new WordAlignmentHost({ out: OUT, cacheDir: join(USER(), "word-alignment-models"),
      contents: editor!, projectId: () => project?.projectId,
      read: nodeId => call("read", { query: { kind: "previs.read", nodeId } }),
      assetPath: hash => call("assetPath", { hash }), prepare: prepareMediaTools });
    cleanups.push(() => wordAlignment?.cancel());
    ipcMain.handle("core:decline", (_e, { id }: { id: string }) => call("decline", { id }));
    ipcMain.handle("core:capabilities", () => call("capabilities"));
    const recordings = new Map<string, string>();
    ipcMain.handle("files:microphone", async e => {
      if (!win || e.sender !== editor! || e.senderFrame !== editor!.mainFrame) return false;
      return process.platform !== "darwin" || await systemPreferences.askForMediaAccess("microphone");
    });
    let voiceJob: { id: string; controller: AbortController } | undefined;
    cleanups.push(() => voiceJob?.controller.abort());
    ipcMain.handle("stage:cancel-voice-command", (event, id: string) => {
      if (win && event.sender === editor! && event.senderFrame === editor!.mainFrame && voiceJob?.id === id)
        voiceJob?.controller.abort();
    });
    ipcMain.handle("stage:voice-command", async (event, id: string, pcm: ArrayBuffer, language: "zh" | "en") => {
      if (!win || event.sender !== editor! || event.senderFrame !== editor!.mainFrame || !project ||
        typeof id !== "string" || !/^[a-z0-9-]{1,64}$/i.test(id) || !["zh","en"].includes(language) ||
        !(pcm instanceof ArrayBuffer) || pcm.byteLength < 1600 || pcm.byteLength % 4 || pcm.byteLength > 16 * 16_000 * 4)
        throw new Error("Invalid camera voice command");
      if (voiceJob && !voiceJob.controller.signal.aborted) throw new Error("A voice command is already being recognized");
      const job = {id, controller: new AbortController()};
      voiceJob = job;
      let dir: string | undefined;
      try {
        dir = await mkdtemp(join(app.getPath("temp"), "directorx-camera-command-"));
        const path = join(dir, "command.f32");
        await writeFile(path, Buffer.from(pcm), { mode: 0o600 });
        const lines = await transcribeReferenceSpeech({ pcm: path, language, cacheDir: join(USER(), "word-alignment-models") }, job.controller.signal);
        return lines.map(line => line.text).join(language === "zh" ? "" : " ");
      } finally {
        if (voiceJob === job) voiceJob = undefined;
        if (dir) await rm(dir, { recursive: true, force: true });
      }
    });
    ipcMain.handle("files:save-glb", async (event, request: {projectId:string;name:string;bytes:ArrayBuffer}) => {
      if (!win || event.sender!==editor! || event.senderFrame!==editor!.mainFrame || !project ||
        request.projectId!==project.projectId || typeof request.name!=="string" || !(request.bytes instanceof ArrayBuffer)) throw new Error("glb-invalid-request");
      const selected=await dialog.showSaveDialog(win,{defaultPath:glbFilename(request.name),filters:[{name:"glTF binary",extensions:["glb"]}]});
      if (selected.canceled || !selected.filePath) return null;
      if (project?.projectId!==request.projectId) throw new Error("glb-project-changed");
      return saveSceneGlb(selected.filePath,request.bytes);
    });
    ipcMain.handle("files:recording", async (e, request: { projectId: string; bytes: ArrayBuffer }) => {
      if (!win || e.sender !== editor! || e.senderFrame !== editor!.mainFrame ||
        !project || project.projectId !== request.projectId) throw new Error("recording-project-changed");
      if (!(request.bytes instanceof ArrayBuffer) || request.bytes.byteLength < 44 || request.bytes.byteLength > 64 * 1024 * 1024)
        throw new Error("invalid-recording-size");
      const bytes = Buffer.from(request.bytes);
      if (bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WAVE") throw new Error("invalid-recording-format");
      const directory = await mkdtemp(join(app.getPath("temp"), "directorx-recording-"));
      try {
        const path = join(directory, "recording.wav");
        await writeFile(path, bytes);
        if (project?.projectId !== request.projectId) throw new Error("recording-project-changed");
        const grants = await call<Array<{ grantId: string; name: string }>>("grant", { paths: [path] });
        const grant = grants[0]!;
        recordings.set(grant.grantId, directory);
        return grant;
      } catch (error) { await rm(directory, { recursive: true, force: true }); throw error; }
    });
    ipcMain.handle("files:discard-recording", async (e, { grantId }: { grantId: string }) => {
      if (!win || e.sender !== editor!) return;
      const directory = recordings.get(grantId);
      if (directory) { await rm(directory, { recursive: true, force: true }); recordings.delete(grantId); }
    });
    cleanups.push(() => { for (const directory of recordings.values()) void rm(directory, { recursive: true, force: true }); });
    ipcMain.handle("files:pick", async (_e, { kind }: { kind: "media" | "image" | "video" | "audio" }) => {
      const filters = {
        media: [{ name: "Images, video and audio", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp", "tiff", "heic", "mp4", "mov", "webm", "wav", "mp3", "m4a", "ogg", "flac"] }],
        image: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp", "tiff", "heic"] }],
        video: [{ name: "Video", extensions: ["mp4", "mov", "webm"] }],
        audio: [{ name: "Audio", extensions: ["wav", "mp3", "m4a", "ogg", "flac"] }],
      }[kind];
      const r = await dialog.showOpenDialog(win!, { properties: ["openFile", "multiSelections"], filters });
      if (r.canceled) return [];
      return call("grant", { paths: r.filePaths });
    });
    // Files the person dropped on the window: the preload resolved their paths from the drop itself.
    ipcMain.handle("files:grant", (_e, { paths }: { paths: string[] }) => call("grant", { paths: paths.filter((p) => typeof p === "string" && p.startsWith("/")) }));
    ipcMain.handle("settings:set", async (_e, partial: Partial<Settings>) => {
      const selecting = partial.codexModel !== undefined || partial.codexReasoningEffort !== undefined;
      if (selecting) {
        const selection = codexSelection({ ...settings, ...partial });
        if (selection.model !== null || selection.reasoningEffort !== null) validateCodexSelection(await codexCatalog(), selection);
        if (project) await call("reference.configure", { selection });
      }
      settings = { ...settings, ...partial, recent: settings.recent };
      saveSettings();
      if (partial.modelIds) await call("modelIds", { ids: settings.modelIds });
      if (!embedded && partial.theme) nativeTheme.themeSource = partial.theme;
      return settings;
    });
    ipcMain.handle("keys:set", async (_e, k: { ark?: string | null; hf?: string | null; mosi?: string | null }) => {
      const cur = storedKeys();
      const next: Keys = { ...cur };
      if (k.ark !== undefined) next.ark = k.ark || undefined;
      if (k.hf !== undefined) next.hf = k.hf || undefined;
      if (k.mosi !== undefined) next.mosi = k.mosi || undefined;
      saveKeys(next);
      return pushKeys();
    });
    // The voices on the person's Moss API account; the core holds the key, the renderer only sees names and ids.
    ipcMain.handle("provider:voices", () => call("voices"));
    ipcMain.handle("director:codex-models", (_e, { refresh } = {}) => codexCatalog(refresh === true));
    ipcMain.handle("director:runtimes", (_e, { refresh }: { refresh?: boolean } = {}) => runtimes(!!refresh));
    ipcMain.handle("director:start", (_e, { intent, runtime, context, origin }: { intent: string; runtime?: RuntimeId; context?: unknown; origin?: TurnOrigin }) => startTurn(intent, runtime, context, origin));
    // The Director's conversations: the active one and the history; a new one, one restored, renamed or deleted.
    // Nothing changes conversations while a turn runs.
    const busy = () => turns.size > 0;
    ipcMain.handle("director:conversation", () => archive?.state() ?? null);
    ipcMain.handle("director:new", () => (busy() ? { error: "busy" } : (archive?.startNew() ?? null)));
    ipcMain.handle("director:restore", (_e, { id }: { id: string }) => (busy() ? { error: "busy" } : (archive?.restore(String(id)) ?? null)));
    ipcMain.handle("director:branch", (_e, { turnId }: { turnId: string }) => (busy() ? { error: "busy" } : (archive?.branch(String(turnId)) ?? null)));
    ipcMain.handle("director:switch-head", (_e, { messageId }: { messageId: string }) => (busy() ? { error: "busy" } : (archive?.switchMessageHead(String(messageId)) ?? null)));
    ipcMain.handle("director:queue", () => archive?.queue() ?? []);
    ipcMain.handle("director:queue:replace", (_e, { items }: { items: DirectorQueueItem[] }) => archive?.replaceQueue(Array.isArray(items) ? items : []) ?? []);
    ipcMain.handle("director:rename", (_e, { id, title }: { id: string; title: string }) => archive?.rename(String(id), String(title ?? "")) ?? null);
    ipcMain.handle("director:delete", (_e, { id }: { id: string }) => (busy() ? { error: "busy" } : (archive?.remove(String(id)) ?? null)));
    ipcMain.handle("director:stop", (_e, { turnId }: { turnId: string }) => {
      turns.get(turnId)?.abort();
      return { ok: true };
    });
  }

  function menu(): void {
    const isMac = process.platform === "darwin";
    const sendMenu = (channel: string) => () => send("menu", channel);
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        ...(isMac
          ? [
              {
                label: app.name,
                submenu: [
                  { role: "about" as const },
                  { type: "separator" as const },
                  { label: "Settings…", accelerator: "CmdOrCtrl+,", click: sendMenu("settings") },
                  { type: "separator" as const },
                  { role: "services" as const },
                  { type: "separator" as const },
                  { role: "hide" as const },
                  { role: "hideOthers" as const },
                  { role: "unhide" as const },
                  { type: "separator" as const },
                  { role: "quit" as const },
                ],
              },
            ]
          : []),
        {
          label: "File",
          submenu: [
            { label: "New Project…", accelerator: "CmdOrCtrl+N", click: sendMenu("project:new") },
            { label: "Open Project…", accelerator: "CmdOrCtrl+O", click: sendMenu("project:open") },
            { label: "Import Media…", accelerator: "CmdOrCtrl+I", click: sendMenu("files:import") },
            { type: "separator" },
            { label: "Show Project in Finder", click: () => project && shell.showItemInFolder(project.dir) },
            { label: "Close Project", click: sendMenu("project:close") },
          ],
        },
        // Undo and redo go to the renderer: in a text field they undo typing, on the canvas they move HEAD.
        {
          label: "Edit",
          submenu: [
            { label: "Undo", accelerator: "CmdOrCtrl+Z", click: sendMenu("edit:undo") },
            { label: "Redo", accelerator: "Shift+CmdOrCtrl+Z", click: sendMenu("edit:redo") },
            { type: "separator" },
            { role: "cut" },
            { role: "copy" },
            { role: "paste" },
            { role: "pasteAndMatchStyle" },
            { role: "selectAll" },
          ],
        },
        { label: "View", submenu: [{ role: "reload" }, { role: "toggleDevTools" }, { type: "separator" }, { role: "togglefullscreen" }] },
        { role: "windowMenu" },
      ]),
    );
  }

  /** A project folder named on a command line (npm run start -- <dir>.dxproj). */
  function namedProject(argv: string[], cwd = process.cwd()): string | null {
    const named = argv.slice(1).find((a) => a.endsWith(".dxproj") && existsSync(join(resolve(cwd, a), "project.json")));
    return named ? resolve(cwd, named) : null;
  }

  /** Open a project and show it in the window (at launch, or when DirectorX is launched again with a project). */
  async function showProject(dir: string): Promise<void> {
    try {
      const managed = studioProject === dir;
      let create: {title: string} | undefined;
      if (managed && !existsSync(join(dir, "project.json"))) {
        if (existsSync(dir) && readdirSync(dir).length) throw new Error("The selected project folder contains unrelated files.");
        mkdirSync(dirname(dir), { recursive: true });
        create = { title: basename(dir, ".dxproj") };
      }
      const r = await openProject(dir, create);
      if (managed && !r.view.nodes.some(node => node.type === "scene.program")) {
        const def = getNodeDef("scene.program")!;
        const result = await personCommand("graph.patch", { impactId: newId(), patches: [{
          operation: "add", targetId: newId(), data: { nodeType: def.id, version: def.version, position: {x:0,y:0}, title: "3D 导演台" },
        }] });
        if (!result.ok) throw new Error(JSON.stringify(result.error));
        r.view = await call<CanvasView>("read", { query: { kind: "canvas.view" } });
      }
      await pushKeys();
      const push = () => send("project:opened", r);
      if (editor?.isLoading()) editor!.once("did-finish-load", push);
      else push();
    } catch (err) {
      console.error("[main] could not open", basename(dir), err);
      if (embedded) throw err;
    }
  }

  async function start() {
    if (disposed || closing) throw new Error("Stage closed");
    configureEditorWindow();
    const partition = editor!.session;
    loadSettings();
    if (!embedded) nativeTheme.themeSource = settings.theme;
    // The main editor may request mouse lock and audio-only capture. No camera or child-frame access.
    const editorUrl = DEV_URL ?? pathToFileURL(join(OUT, "renderer", "index.html")).href;
    const allowsPointerLock = (wc: Electron.WebContents | null, permission: string, details: { isMainFrame: boolean; requestingUrl?: string }) =>
      allowViewportPointerLock({ permission, mainWindow: visible() && wc === editor, mainFrame: details.isMainFrame,
        requestingUrl: details.requestingUrl, contentsUrl: wc?.getURL() ?? "", editorUrl });
    const allowsAudio = (wc: Electron.WebContents | null, permission: string, details: { isMainFrame: boolean; requestingUrl?: string }, mediaTypes: string[]) =>
      allowStageMicrophone({ permission, mainWindow: visible() && wc === editor, mainFrame: details.isMainFrame,
        requestingUrl: details.requestingUrl, contentsUrl: wc?.getURL() ?? "", editorUrl, mediaTypes });
    partition.setPermissionCheckHandler((wc, permission, _origin, details) =>
      allowsPointerLock(wc, permission, details) || allowsAudio(wc, permission, details, details.mediaType ? [details.mediaType] : []));
    partition.setPermissionRequestHandler((wc, permission, done, details) =>
      done(allowsPointerLock(wc, permission, details) || allowsAudio(wc, permission, details, "mediaTypes" in details ? details.mediaTypes ?? [] : [])));
    // Content-addressed media for the renderer: dx-asset://asset/<sha256 hex>. Only project assets, by hash.
    partition.protocol.handle("dx-asset", async (req) => {
      const hex = new URL(req.url).pathname.replace(/^\//, "");
      if (!/^[0-9a-f]{64}$/.test(hex)) return new Response("bad asset", { status: 400 });
      const path = await call<string | null>("assetPath", { hash: `sha256:${hex}` }).catch(() => null);
      if (!path) return new Response("missing", { status: 404 });
      // Served by range, so a clip or a sound can be scrubbed to any point.
      return fileResponse(path, req.headers.get("range")).catch(() => new Response("missing", { status: 404 }));
    });
    cleanups.push(() => {
      partition.protocol.unhandle("dx-asset");
      partition.setPermissionCheckHandler(null);
      partition.setPermissionRequestHandler(null);
    });
    await startCore();
    if (closing || disposed) throw new Error("Stage closed");
    previsRenderer = new PrevisRenderHost(OUT, call, prepareMediaTools, embedded ? partition : undefined);
    registerIpc();
    if (!embedded) menu();
    if (DEV_URL) await editor!.loadURL(DEV_URL);
    else await editor!.loadFile(join(OUT, "renderer", "index.html"));
    if (closing || disposed) throw new Error("Stage closed");
    if (app.isPackaged) void prepareMediaTools().catch(() => {});
    const reopen = studioProject ?? namedProject(process.argv) ?? (settings.lastProject && existsSync(join(settings.lastProject, "project.json")) ? settings.lastProject : null);
    if (reopen) await showProject(reopen);
    else await pushKeys().catch(() => undefined);
  }

  async function close() {
    if (closing || disposed) return;
    closing = true;
    stopTurns();
    referenceAnalysis?.controller.abort();
    previsRenderer?.cancelAll();
    for (const child of timelineWindows) if (!child.isDestroyed()) child.destroy();
    for (const cleanup of cleanups.splice(0)) cleanup();
    directorClient?.close();
    if (core) {
      const child = core;
      const timeout = setTimeout(() => child.kill(), 3500);
      try { await call("close"); } catch {} finally { clearTimeout(timeout); child.kill(); }
    }
    disposed = true;
    if (studioReady) rmSync(studioReady, { force: true });
    editor = undefined;
    win = null;
  }

  function setVisible(show: boolean) {
    if (!editor || editor.isDestroyed()) return;
    editor.send(show ? "studio:shown" : "studio:hidden");
    for (const child of timelineWindows) if (!child.isDestroyed()) {
      if (show) child.showInactive(); else child.hide();
    }
  }

  return { start, close, setVisible, revisit(argv: string[], cwd: string) {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    const dir = studioProject ? null : namedProject(argv, cwd);
    if (dir) void showProject(dir);
  } };
}

/** Standalone CLI / original DirectorX application, outside the SkillsStudio host. */
export function launchStandalone() {
  protocol.registerSchemesAsPrivileged([{ scheme: "dx-asset", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);
  app.commandLine.appendSwitch("force_high_performance_gpu");
  app.setName("DirectorX");
  if (process.env.DX_USER_DATA) app.setPath("userData", process.env.DX_USER_DATA);
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }
  const runtime = createEditorRuntime();
  app.on("second-instance", (_event, argv, cwd) => runtime.revisit(argv, cwd));
  app.whenReady().then(async () => {
    const dir = process.env.DX_RUNTIME_DIR;
    if (studioProjectArgument(process.argv) && dir) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      rmSync(join(dir, "studio.ready"), { force: true });
    }
    await runtime.start();
  });
  app.on("window-all-closed", () => { void runtime.close().finally(() => app.quit()); });
}
