import { requestStageMedia, stageMediaReply } from "./stage-media-service";
import { requestStageView, stageViewReply, validateStageView } from "./stage-view-service";
import { existsSync } from "node:fs";
/**
 * The utility process that runs the local core: its operations and the SQLite writer.
 * It owns one project: the core, its executor and the agent socket. Main talks to it over the utility
 * process's private port; every command from that port is the person's (the transport assigns the actor).
 */
import { DxError, newId, toFailure, type ActorContext, type ProjectionUpdate } from "@dx/contracts";
import { LocalGateway, MemoryCredentials, type CredentialKey } from "@dx/gateway";
import { join, resolve } from "node:path";
import { CoreHost, renderTimeline, type Core, type ConfirmCharacterShape, type PrevisJob, type PrevisJobUpdate } from "@dx/local-core";
import type { PreviewSample } from "@dx/previs";
import { DEFAULT_CINEMAP_ARCHIVE, readCinemapCatalog } from "./cinemap/archive";
import { placeCloudAsset } from "./cinemap/cloud-placement";
import { searchCloudAssets, readCloudPreview } from "./cinemap/cloud-store";
import { importCinemapScene } from "./cinemap/service";
import { readTerrainPrefabMesh } from "./cinemap/terrain-prefabs";
import { readSceneLibrary, searchSceneLibrary } from "./cinemap/library";
import { scenePreview } from "./cinemap/scene-packages";
import type { CinemapImportRequest } from "../shared/cinemap";
import { MotionReplanService } from "./motion-replan-service";
import { checkSurfaceContact } from "./surface-contact-service";
import { ReferenceAnalysisService } from "./reference-analysis-service";
import { WordAlignmentService } from "./word-alignment-service";
import type { WordAlignmentProgress, WordAlignmentResult } from "../shared/word-alignment";

interface Request {
  id: number;
  method: string;
  params: Record<string, unknown>;
}

type Port = { postMessage(msg: unknown): void; on(event: "message", fn: (e: { data: unknown }) => void): void };
const port = (process as unknown as { parentPort: Port }).parentPort;

const PERSON: ActorContext = { kind: "person", id: "local-person", sessionId: newId() };
let host: CoreHost | null = null;
type StudioFocus = Parameters<Core["bindDirectorFocus"]>[1];
let studioFocus: StudioFocus | undefined;
function takeStudioFocus(): StudioFocus | undefined {
  const focus = studioFocus;
  if (focus?.allowPropModeling) {
    studioFocus = { ...focus, allowPropModeling: false };
    send({ type: "studio:grant-consumed" });
  }
  return focus;
}
let alignment: WordAlignmentService | null = null;
let references: ReferenceAnalysisService | undefined;
let referenceSelection: import("@dx/director").CodexSelection | undefined;
let motionReplans: MotionReplanService | null = null;
const referenceSampleRequests = new Map<string, (error?: unknown, pictures?: string[]) => void>();
function renderReferenceSamples(job: PrevisJob, samplePoses: PreviewSample[], signal: AbortSignal) {
  return new Promise<string[]>((resolve, reject) => {
    function finish(error?: unknown, pictures?: string[]) {
      referenceSampleRequests.delete(job.jobId);
      signal.removeEventListener("abort", abort);
      if (error || !pictures)
        reject(new DxError("runtime.unavailable", { reason: String(error ?? "reference-comparison-missing-frames") }));
      else resolve(pictures);
    }
    function abort() {
      send({ type: "previs:cancel", jobId: job.jobId });
      finish(signal.reason);
    }
    if (signal.aborted) { reject(signal.reason); return; }
    referenceSampleRequests.set(job.jobId, finish);
    signal.addEventListener("abort", abort, { once: true });
    try { send({ type: "previs:samples", job, samplePoses }); }
    catch (error) { finish(error); }
  });
}
const alignmentRequests = new Map<string, {
  progress(value: WordAlignmentProgress): void;
  finish(error?: unknown, result?: WordAlignmentResult): void;
}>();
// Only the private main-process port can answer a native confirmation dialog.
const shapeAnswers = new Map<string, (allow: boolean) => void>();
const confirmCharacterShape: ConfirmCharacterShape = (prompt, turnSignal) => {
  const id = newId();
  const signal = AbortSignal.any([turnSignal, AbortSignal.timeout(120_000)]);
  return new Promise(resolve => {
    const finish = (allow: boolean) => {
      shapeAnswers.delete(id);
      signal.removeEventListener("abort", abort);
      resolve(allow);
    };
    const abort = () => {
      send({ type: "shape:dismiss", id });
      finish(false);
    };
    if (signal.aborted) { resolve(false); return; }
    shapeAnswers.set(id, finish);
    signal.addEventListener("abort", abort, { once: true });
    send({ type: "shape:confirm", id, prompt });
  });
};
function alignmentService(core: Core): WordAlignmentService {
  return new WordAlignmentService(core, {
    isCurrent: candidate => host?.core === candidate,
    run: (request, progress, signal) => new Promise((resolve, reject) => {
      // The main host acknowledges only after the native process exited and released its slot.
      const abort = () => { send({ type: "alignment:cancel", jobId: request.id }); };
      const finish = (error?: unknown, result?: WordAlignmentResult) => {
        alignmentRequests.delete(request.id); signal.removeEventListener("abort", abort);
        if (error) reject(error); else resolve(result!);
      };
      if (signal.aborted) { reject(signal.reason); return; }
      alignmentRequests.set(request.id, { progress, finish });
      signal.addEventListener("abort", abort, { once: true });
      send({ type: "alignment:run", request });
    }),
  });
}
let cinemapArchiveRoot = process.env["DX_CINEMAP_ARCHIVE"] ?? DEFAULT_CINEMAP_ARCHIVE;
const cinemapBundledRoot = join(__dirname, "cinemap");
async function cinemapRpc(core: Core, actor: ActorContext, method: string, params: Record<string, unknown>): Promise<unknown> {
  if (method === "surface.contact") return checkSurfaceContact(core, actor, params, join(__dirname, "surface-contact-worker.cjs"));
  if (method === "stage.media.pick") return requestStageMedia(core, actor, PERSON, params, selection => send({ type: "stage:media", selection }));
  if (method === "stage.view") return requestStageView(core, actor, params, message => send({type:"stage:view", message}));
  if (["cinemap.import", "replan.start", "alignment.start"].includes(method))
    core.checkDirectorFocus(actor, params.branchId, params.nodeId, params.sceneId);
  if (method === "terrain.apply" || method === "terrain.cancel") {
    if (host?.core !== core || !host.terrainEdits) throw new DxError("state.stale", { reason: "terrain-project-changed" });
    return host.terrainEdits.handle(actor, method, params);
  }
  if (method.startsWith("replan.")) {
    if (host?.core !== core || !motionReplans) throw new DxError("state.stale", { reason: "replan-project-changed" });
    return motionReplans.handle(actor, method, params);
  }
  if (method === "alignment.start" || method === "alignment.status" || method === "alignment.cancel") {
    if (host?.core !== core || !alignment) throw new DxError("state.stale", { reason: "alignment-project-changed" });
    return alignment.handle(actor, method, params);
  }
  if (method.startsWith("reference.") && host?.core === core && references) return references.handle(actor, method, params);
  if (method === "cinemap.scene-preview") return scenePreview(String(params.templateId));
  if (method === "cinemap.cloud-preview") return readCloudPreview(String(params.assetId));
  if (method === "cinemap.cloud-search") return searchCloudAssets(
    typeof params.query === "string" ? params.query.slice(0, 256) : "", Number(params.offset ?? 0),
    Number(params.limit ?? 40), typeof params.kind === "string" ? params.kind : "");
  if (method === "cinemap.cloud-place") return placeCloudAsset(core, params, actor, () => host?.core === core);
  if (method === "cinemap.catalog") return searchSceneLibrary(readSceneLibrary(cinemapArchiveRoot, cinemapBundledRoot), params);
  if (method === "cinemap.import") return importCinemapScene(core, params as unknown as CinemapImportRequest, actor, {
    archiveRoot: cinemapArchiveRoot, bundledRoot: cinemapBundledRoot, workerFile: join(__dirname, "cinemap-worker.cjs"),
    isCurrent: () => host?.core === core,
    onProgress: progress => send({ type: "cinemap:progress", progress }),
  });
  throw new DxError("input.invalid", { reason: "unknown-method", method });
}
const creds = new MemoryCredentials();
// Vendor endpoints are the official ones; tests point them at local fakes.
const gateway = new LocalGateway(creds, {
  ...(process.env["DX_ARK_BASE"] ? { arkBase: process.env["DX_ARK_BASE"] } : {}),
  ...(process.env["DX_MOSS_IMAGE_BASE"] ? { mossImageBase: process.env["DX_MOSS_IMAGE_BASE"] } : {}),
  ...(process.env["DX_MOSI_BASE"] ? { mosiBase: process.env["DX_MOSI_BASE"] } : {}),
});
let pending: ReturnType<typeof setTimeout> | null = null;
let lastUpdate: ProjectionUpdate | null = null;

function send(msg: unknown): void {
  port.postMessage(msg);
}

/** Coalesce bursts of projection updates (a run streams many); never drop the last one. */
function onUpdate(u: ProjectionUpdate): void {
  lastUpdate = u;
  if (pending) return;
  pending = setTimeout(() => {
    pending = null;
    if (lastUpdate) send({ type: "update", update: lastUpdate });
  }, 40);
}

async function handle(r: Request): Promise<unknown> {
  switch (r.method) {
    case "studio.focus": {
      const focus = r.params.focus as StudioFocus | undefined;
      if (focus && (!host || host.core.projectId !== focus.projectId)) throw new Error("studio-project-changed");
      if (studioFocus?.projectId !== focus?.projectId || studioFocus?.nodeId !== focus?.nodeId ||
          studioFocus?.sceneId !== focus?.sceneId || studioFocus?.branchId !== focus?.branchId)
        host?.rpc.revokeStudioTurns();
      studioFocus = focus;
      return { ok: true };
    }
    case "shape.reply":
      shapeAnswers.get(String(r.params.id))?.(r.params.allow === true);
      return { ok: true };
    case "stage.media.reply":
      stageMediaReply(String(r.params.id), r.params);
      return { ok: true };
    case "stage.view.validate": return validateStageView(String(r.params.id));
    case "stage.view.reply":
      stageViewReply(r.params as unknown as import("@dx/contracts").StageViewReply);
      return {ok:true};
    case "reference.vision.reply":
      references?.answerConsent(r.params.allowed === true, String(r.params.jobId));
      return {ok:true};
    case "reference.samples.reply": {
      const { jobId, error, pictures } = r.params;
      referenceSampleRequests.get(String(jobId))?.(error, pictures as string[] | undefined);
      return { ok: true };
    }
    case "alignment.progress": {
      const progress = r.params["progress"] as WordAlignmentProgress;
      alignmentRequests.get(progress.id)?.progress(progress);
      return { ok: true };
    }
    case "alignment.result":
      alignmentRequests.get(String(r.params["id"]))?.finish(r.params["error"], r.params["result"] as WordAlignmentResult);
      return { ok: true };
    case "media-tools.configure":
      process.env.DX_FFMPEG = String(r.params["ffmpeg"]);
      process.env.DX_FFPROBE = String(r.params["ffprobe"]);
      return { ok: true };
    case "terrain.prefabMesh":
      if (typeof r.params["id"] !== "string") throw new Error("terrain-invalid-prefab");
      return readTerrainPrefabMesh(r.params["id"]);
    case "cinemap.configure":
      if (typeof r.params["path"] !== "string") throw new Error("cinemap-invalid-path");
      { const catalog = readCinemapCatalog(r.params["path"]);
        if (!catalog.error) cinemapArchiveRoot = r.params["path"];
        return readSceneLibrary(r.params["path"], cinemapBundledRoot); }
    case "cinemap.catalog": return readSceneLibrary(cinemapArchiveRoot, cinemapBundledRoot);
    case "open": {
      const dir = String(r.params["dir"]);
      const create = r.params["create"] as { title: string; brief?: string } | undefined;
      const opened = (h: CoreHost) => ({ projectId: h.core.projectId, dir: h.core.dir, socketPath: h.socketPath, directorToken: h.tokens.director, view: h.core.view() });
      // The project open now, asked for again (DirectorX launched with it): it stays open as it is, its runs going on.
      if (host && !create && resolve(dir) === resolve(host.core.dir)) return opened(host);
      // The next project opens before this one closes: one that can't be opened (locked, not a project, newer) leaves
      // this one open and working.
      const next = await CoreHost.start({ dir, gateway, create, owner: "directorx-app",
        terrainWorkerFile: join(__dirname, "terrain-worker.cjs"), rpcExtension: cinemapRpc, confirmCharacterShape,
        ...(process.env.DX_STUDIO_PROJECT && resolve(dir) === resolve(process.env.DX_STUDIO_PROJECT) ? {studioFocus: takeStudioFocus} : {}) });
      await references?.close();
      references = undefined;
      await host?.terrainEdits?.close();
      await motionReplans?.close(PERSON);
      motionReplans = null;
      await alignment?.close();
      if (host) await host.stop();
      studioFocus = undefined;
      host = next;
      referenceSelection = r.params.codexSelection as typeof referenceSelection;
      references = new ReferenceAnalysisService(next.core, join(String(r.params.modelCacheDir ?? next.core.dir), "word-alignment-models"), sourceHash => {
        const params = {projectId: next.core.projectId, sourceHash};
        return {
          find: () => handle({id: 0, method: "reference-audio:find", params}) as Promise<import("../shared/reference-video").ReferenceAudio | null>,
          save: (path, durationUs, peaks) => handle({id: 0, method: "reference-audio:save", params: {...params, path, durationUs, peaks}}) as Promise<import("../shared/reference-video").ReferenceAudio>,
        };
      }, (jobId,name) => send({type:"reference:confirm",jobId,projectId:next.core.projectId,name}),
      jobId => send({type:"reference:dismiss",jobId}), renderReferenceSamples, () => referenceSelection);
      alignment = alignmentService(next.core);
      motionReplans = new MotionReplanService(next.core, { isCurrent: () => host?.core === next.core,
        onDraft: draft => send({ type: "replan:draft", draft }) });
      host.core.subscribe(onUpdate);
      host.core.onPrevisJobQueued = (job) => send({ type: "previs:render", job, dir: next.core.dir });
      host.core.onPrevisJobCancelled = (jobId) => send({ type: "previs:cancel", jobId });
      return opened(host);
    }
    case "close":
      await references?.close();
      references = undefined;
      await host?.terrainEdits?.close();
      await motionReplans?.close(PERSON);
      motionReplans = null;
      await alignment?.close();
      alignment = null;
      if (host) await host.stop();
      host = null;
      return { ok: true };
    case "reference.configure":
      referenceSelection = r.params.selection as typeof referenceSelection;
      return {};
    case "credentials": {
      for (const k of ["ark", "hf", "mosi"] as const satisfies readonly CredentialKey[]) {
        const v = r.params[k];
        creds.set(k, typeof v === "string" && v ? v : null);
      }
      gateway.setModelIds((r.params["modelIds"] as Record<string, string> | undefined) ?? {});
      host?.core.publish("commit");
      return { capabilities: gateway.capabilities().map((c) => ({ providerId: c.providerId, ready: c.ready, credential: c.credential })) };
    }
    case "modelIds":
      gateway.setModelIds((r.params["ids"] as Record<string, string>) ?? {});
      return { ok: true };
    case "capabilities":
      return gateway.capabilities().map((c) => ({ providerId: c.providerId, ready: c.ready, credential: c.credential, credentialRequired: c.credentialRequired }));
    case "voices":
      return gateway.voices();
  }
  if (!host) throw new Error("no project open");
  if (r.method === "terrain.apply" || r.method === "terrain.cancel") return cinemapRpc(host.core, PERSON, r.method, r.params);
  if (r.method.startsWith("replan.")) return cinemapRpc(host.core, PERSON, r.method, r.params);
  if (r.method === "surface.contact") return cinemapRpc(host.core, PERSON, r.method, r.params);
  if (r.method.startsWith("previs.") && r.params["projectId"] !== host.core.projectId) throw new Error("previs-project-changed");
  switch (r.method) {
    case "director.begin": {
      if (r.params.projectId !== host.core.projectId) throw new DxError("state.stale", { reason: "director-project-changed" });
      const focus = r.params.focus as Parameters<typeof host.rpc.issueDirectorTurn>[1];
      return host.rpc.issueDirectorTurn(String(r.params.turnId), focus);
    }
    case "director.end":
      host.rpc.revokeDirectorTurn(String(r.params.token));
      return { ok: true };
    case "cinemap.scene-preview":
    case "cinemap.cloud-preview":
    case "cinemap.cloud-search":
    case "cinemap.cloud-place":
    case "cinemap.import": return cinemapRpc(host.core, PERSON, r.method, r.params);
    case "previs.progress":
      return host.core.previsJobUpdate(String(r.params["jobId"]), r.params["update"] as PrevisJobUpdate);
    case "previs.complete":
      return host.core.finishPrevisJob(String(r.params["jobId"]), String(r.params["file"]));
    case "previs.audio":
      return host.core.previsAudio(String(r.params["jobId"]), String(r.params["hash"]));
    case "dispatch":
      return host.core.dispatch(r.params["command"], PERSON);
    case "read": {
      const query = r.params.query as Record<string, unknown> | undefined;
      if (query?.kind === "previs.reference-compare-current") {
        const { kind: _kind, ...args } = query;
        return cinemapRpc(host.core, PERSON, "reference.compare-current", args);
      }
      return host.core.readForClient(r.params["query"] as Parameters<typeof host.core.read>[0]);
    }
    case "grant":
      return (r.params["paths"] as string[]).map((p) => ({ grantId: host!.core.registerFileGrant(p), name: p.split("/").pop() ?? p }));
    case "decline":
      host.core.declineApproval(String(r.params["id"]));
      return { ok: true };
    case "reference-audio:find":
    case "reference-audio:save": {
      const core=host.core;
      const sourceHash=String(r.params["sourceHash"]);
      if(core.projectId!==r.params["projectId"] || !core.assetPath(sourceHash)) throw Error("reference-project-changed");
      core.db.exec("CREATE TABLE IF NOT EXISTS reference_audio_cache(source_hash TEXT PRIMARY KEY, receipt TEXT NOT NULL)");
      const row=core.db.get<{receipt:string}>("SELECT receipt FROM reference_audio_cache WHERE source_hash=?",sourceHash);
      if(row) {
        const cached=JSON.parse(row.receipt) as import("../shared/reference-video").ReferenceAudio;
        const cachedPath=core.assetPath(cached.hash);
        if(cachedPath && existsSync(cachedPath)) return cached;
      }
      if(r.method==="reference-audio:find") return null;
      const stored=await core.assets.importFile(String(r.params["path"]),"Reference dialogue.wav");
      if(host?.core!==core || core.closed) throw Error("reference-project-changed");
      if(stored.mediaType!=="audio" || stored.mime!=="audio/wav") throw Error("Expected a PCM WAV.");
      const audio={hash:stored.hash,assetHash:stored.hash,durationUs:Number(r.params["durationUs"]),mime:stored.mime,peaks:r.params["peaks"]};
      core.db.tx(()=>{
        core.registerAsset(stored,"generated",undefined,undefined,{referenceVideo:sourceHash});
        core.db.run("INSERT OR REPLACE INTO reference_audio_cache(source_hash,receipt) VALUES(?,?)",sourceHash,JSON.stringify(audio));
      });
      return audio;
    }
    case "assetPath":
      return host.core.assetPath(String(r.params["hash"]));
    case "renderTimeline":
      return renderTimeline(host.core, { quality: r.params["quality"] === "preview" ? "preview" : "export" });
    default:
      throw new Error(`unknown method ${r.method}`);
  }
}

port.on("message", (e) => {
  const r = e.data as Request;
  handle(r).then(
    (result) => send({ id: r.id, result }),
    (err) => send({ id: r.id, error: toFailure(err) }),
  );
});

process.on("uncaughtException", (err) => send({ type: "log", level: "error", message: String(err?.stack ?? err) }));
send({ type: "ready" });
