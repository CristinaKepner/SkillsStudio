import { BrowserWindow, type IpcMainInvokeEvent, type Session } from "electron";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { dialogueSegments, legacyPropIds, resolveProgramRange, type PreviewSample, type StageMeshData } from "@dx/previs";
import { PrevisEncoder, validatePng, type PrevisJob } from "@dx/local-core";
import type { AudioExportMissing, AudioExportReport, AudioExportSource } from "../renderer/previs/audio-export";
import { proxyExportReport, requiredProxyMeshes, type ProxyExportReport, type ProxyExportMissing } from "./previs-proxy";

type CoreCall = <T = unknown>(
  method: string,
  params: Record<string, unknown>,
) => Promise<T>;
interface Samples {
  poses: PreviewSample[];
  pictures: string[];
  resolve(pictures: string[]): void;
  reject(error: unknown): void;
}
interface Worker {
  meshes: Array<[string, StageMeshData]>;
  job: PrevisJob;
  dir: string;
  file: string;
  window: BrowserWindow;
  senderId: number;
  encoder?: PrevisEncoder;
  samples?: Samples;
  frames: number;
  received: number;
  audioSources: AudioExportSource[];
  audioMissing: AudioExportMissing[];
  audioReceived: boolean;
  proxyReport?: ProxyExportReport;
  started: boolean;
  finishing: boolean;
  ended: boolean;
  watchdog: ReturnType<typeof setTimeout>;
}

/** Local hidden windows own fixed-size Program canvases. They cannot access the regular app bridge. */
export class PrevisRenderHost {
  private readonly workers = new Map<number, Worker>();
  private readonly pending = new Set<string>();
  private readonly cancelled = new Set<string>();
  constructor(
    private readonly out: string,
    private readonly call: CoreCall,
    private readonly prepareMediaTools: () => Promise<void>,
    private readonly session?: Session,
  ) {}

  private registerWorkerIpc(window: BrowserWindow) {
    const ipc = window.webContents.ipc;
    ipc.handle("previs-render:ready", (event) => {
      const worker = this.worker(event);
      if (worker.started) throw new Error("render-already-started");
      worker.started = true;
      const { job } = worker;
      worker.window.webContents.send("previs-render:start", {
        meshes: worker.meshes,
        scene: {
          ...job.scene, exportSettings: job.settings,
          ...(job.shotId && {
            shots: job.scene.shots.filter(shot => shot.id === job.shotId),
            whiteModelShots: job.scene.whiteModelShots?.filter(plan => plan.shotId === job.shotId),
          }),
        },
        width: job.settings.width,
        height: job.settings.height,
        startFrame: job.kind === "preview" ? (job.frame ?? 0) : resolveProgramRange(job.scene, job.range, job.settings.fps).startFrame,
        frameCount: worker.frames,
        ...(worker.samples ? { samples: worker.samples.poses } : {}),
        ...(job.kind === "export" ? {
          format: job.format ?? "video",
          endFrame: resolveProgramRange(job.scene, job.range, job.settings.fps).endFrame,
          audioSources: worker.audioSources,
          audioMissing: worker.audioMissing,
          skipProxy: worker.proxyReport?.status === "missing",
        } : {}),
        ...(job.kind === "preview" && !worker.samples
          ? {
              preview: {
                ...(job.timeUs === undefined
                  ? { frame: job.frame ?? 0 }
                  : { timeUs: job.timeUs }),
                ...(job.cameraId ? { cameraId: job.cameraId } : {}),
              },
            }
          : {}),
      });
    });
    ipc.handle(
      "previs-render:frame",
      async (event, payload: { index: number; png: string }) => {
        const worker = this.worker(event);
        try {
          if (
            !worker.started ||
            worker.finishing ||
            worker.ended ||
            payload.index !== worker.received ||
            worker.received >= worker.frames
          )
            throw new Error("invalid-render-frame");
          if (worker.samples) {
            const prefix = "data:image/jpeg;base64,";
            if (typeof payload.png !== "string" || !payload.png.startsWith(prefix)
              || payload.png.length > worker.job.settings.width * worker.job.settings.height * 8 + 100_000)
              throw new Error("invalid-sample-image");
            worker.samples.pictures.push(payload.png.slice(prefix.length));
            worker.received++;
            worker.watchdog.refresh();
            return;
          }
          if (
            typeof payload.png !== "string" ||
            !payload.png.startsWith("data:image/png;base64,") ||
            payload.png.length >
              worker.job.settings.width * worker.job.settings.height * 12 +
                100_000
          )
            throw new Error("invalid-render-payload");
          const bytes = Buffer.from(payload.png.slice(22), "base64");
          validatePng(
            bytes,
            worker.job.settings.width,
            worker.job.settings.height,
          );
          if (worker.encoder) await worker.encoder.frame(payload.index, bytes);
          else await writeFile(worker.file, bytes, { flag: "wx" });
          if (worker.ended) return;
          worker.received++;
          worker.watchdog.refresh();
          if (
            worker.received %
              Math.max(1, Math.round(worker.job.settings.fps / 2)) ===
              0 ||
            worker.received === worker.frames
          )
            await this.call("previs.progress", {
              projectId: worker.job.projectId,
              jobId: worker.job.jobId,
              update: {
                state: "rendering",
                progress: (worker.audioReceived ? .1 : 0) + (worker.received / worker.frames) * (worker.audioReceived ? .85 : .95),
              },
            });
        } catch (error) {
          void this.fail(worker, error);
          throw error;
        }
      },
    );
    ipc.handle("previs-render:audio", async (event, payload: { wav?: ArrayBuffer; report: AudioExportReport }) => {
      const worker = this.worker(event);
      try {
        if (!worker.started || worker.finishing || worker.ended || worker.audioReceived
          || worker.job.kind !== "export" || !["audio", "package", "reconstruction-bundle"].includes(worker.job.format ?? "video"))
          throw new Error("invalid-audio-render-state");
        const range = resolveProgramRange(worker.job.scene, worker.job.range, worker.job.settings.fps);
        const samples = Math.round((range.endFrame - range.startFrame) / worker.job.settings.fps * 48_000);
        if (!payload.report || payload.report.schema !== "moss.previs-audio/1"
          || !["available", "partial", "missing"].includes(payload.report.status)
          || JSON.stringify(payload.report).length > 1_000_000) throw new Error("invalid-audio-render-report");
        if (payload.wav !== undefined) {
          if (!(payload.wav instanceof ArrayBuffer) || samples > 48_000 * 600 || payload.wav.byteLength !== 44 + samples * 4)
            throw new Error("invalid-audio-render-payload");
          const bytes = Buffer.from(payload.wav);
          if (bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WAVE"
            || bytes.readUInt16LE(20) !== 1 || bytes.readUInt16LE(22) !== 2 || bytes.readUInt32LE(24) !== 48_000
            || bytes.readUInt16LE(34) !== 16 || bytes.readUInt32LE(40) !== samples * 4)
            throw new Error("invalid-audio-render-wav");
          await writeFile(join(worker.dir, "scratch.wav"), bytes, { flag: "wx" });
        } else if (worker.job.format === "audio") throw new Error("audio-export-empty");
        await writeFile(join(worker.dir, "audio-export.json"), JSON.stringify(payload.report, null, 2) + "\n", { flag: "wx" });
        worker.audioReceived = true;
        worker.audioSources = [];
        // Offline HRTF can take longer than an individual video frame. Once audio is done,
        // restore the ordinary frame watchdog rather than weakening video failure detection.
        clearTimeout(worker.watchdog);
        worker.watchdog = setTimeout(() => { void this.fail(worker, new Error("render-timeout")); }, 120_000);
        await this.call("previs.progress", { projectId: worker.job.projectId, jobId: worker.job.jobId,
          update: { state: "rendering", progress: worker.job.format === "audio" ? .95 : .1 } });
      } catch (error) { void this.fail(worker, error); throw error; }
    });
    ipc.handle(
      "previs-render:done",
      async (event, payload: { error?: string }) => {
        const worker = this.worker(event);
        if (worker.ended || worker.finishing) return;
        if (payload.error) {
          void this.fail(worker, new Error(payload.error));
          return;
        }
        worker.finishing = true;
        try {
          if (worker.received !== worker.frames)
            throw new Error("incomplete-render");
          if (worker.samples) {
            worker.ended = true;
            worker.samples.resolve(worker.samples.pictures);
            return;
          }
          if (["audio", "package", "reconstruction-bundle"].includes(worker.job.format ?? "video") && !worker.audioReceived)
            throw new Error("incomplete-audio-render");
          await worker.encoder?.finish();
          if (worker.ended) return;
          await this.call("previs.complete", {
            projectId: worker.job.projectId,
            jobId: worker.job.jobId,
            file: worker.file,
          });
          worker.ended = true;
        } catch (error) {
          if (!worker.ended) {
            worker.ended = true;
            if (worker.samples) worker.samples.reject(error);
            else await this.report(worker.job, "failed", String(error));
          }
        } finally {
          // Finish the IPC response before destroying its renderer.
          setImmediate(() => {
            void this.cleanup(worker);
          });
        }
      },
    );
  }

  private worker(event: IpcMainInvokeEvent): Worker {
    if (event.senderFrame !== event.sender.mainFrame) throw new Error("unknown-render-frame");
    const worker = this.workers.get(event.sender.id);
    if (!worker) throw new Error("unknown-render-worker");
    return worker;
  }

  sample(job: PrevisJob, poses: PreviewSample[]): Promise<string[]> {
    return new Promise((resolve, reject) => {
      void this.start(job, "", { poses, pictures: [], resolve, reject }).catch(reject);
    });
  }

  async start(job: PrevisJob, projectDir: string, samples?: Samples): Promise<void> {
    if (
      this.pending.has(job.jobId) ||
      [...this.workers.values()].some((w) => w.job.jobId === job.jobId)
    )
      return;
    this.pending.add(job.jobId);
    let worker: Worker | undefined;
    let dir: string | undefined;
    let window: BrowserWindow | undefined;
    let encoder: PrevisEncoder | undefined;
    try {
      if (this.cancelled.has(job.jobId)) throw new Error("export-cancelled");
      const meshes: Array<[string, StageMeshData]> = [];
      if (job.format !== "audio") {
        for (const assetId of legacyPropIds(job.scene)) {
          const mesh = await this.call<StageMeshData>("read", { query: { kind: "previs.legacy-prop", projectId: job.projectId, assetId } });
          meshes.push([assetId, mesh]);
        }
      }
      const byHash = new Map<string, StageMeshData>();
      const missingMeshes: ProxyExportMissing[] = [];
      const meshAssets = job.format === "audio" ? [] :
        (job.format === "package" || job.format === "reconstruction-bundle") ? requiredProxyMeshes(job.scene) : job.scene.meshAssets ?? [];
      for (const asset of meshAssets) {
        if (this.cancelled.has(job.jobId)) throw new Error("export-cancelled");
        try {
          let mesh = byHash.get(asset.hash);
          if (!mesh) {
            const result = await this.call<{ hash: string; mesh: StageMeshData }>("read", {
              query: { kind: "previs.mesh", projectId: job.projectId, hash: asset.hash },
            });
            if (result.hash !== asset.hash) throw new Error("scene-model-identity-mismatch");
            mesh = result.mesh;
            byHash.set(asset.hash, mesh);
          }
          meshes.push([asset.id, mesh]);
        } catch (error) {
          if (job.format !== "package") throw error;
          missingMeshes.push({ assetId: asset.id, hash: asset.hash, reason: "mesh-unavailable" });
        }
      }
      const proxyReport = job.format === "package" ? proxyExportReport(missingMeshes) : undefined;
      if (job.kind === "export" && proxyReport?.status !== "missing") await this.prepareMediaTools();
      if (!samples) {
        const root = resolve(projectDir, "exports", ".previs");
        await mkdir(root, { recursive: true });
        dir = await mkdtemp(join(root, "job-"));
        if (!resolve(dir).startsWith(root + sep)) throw new Error("unsafe-render-directory");
      }
      if (proxyReport && dir) await writeFile(join(dir, "proxy-export.json"), JSON.stringify(proxyReport, null, 2) + "\n", { flag: "wx" });
      if (this.cancelled.has(job.jobId)) throw new Error("export-cancelled");
      const range = job.kind === "export" ? resolveProgramRange(job.scene, job.range, job.settings.fps) : undefined;
      const audioSources: AudioExportSource[] = [], audioMissing: AudioExportMissing[] = [];
      if ((job.format === "audio" || job.format === "package" || job.format === "reconstruction-bundle") && range) {
        const startUs = range.startFrame * 1e6 / job.settings.fps, endUs = range.endFrame * 1e6 / job.settings.fps;
        if (endUs - startUs > 600_000_000) throw new Error("Audio export requires a range of at most 10 minutes");
        const clips = dialogueSegments(job.scene, "program").filter(segment => segment.startUs < endUs
          && segment.startUs + segment.durationUs > startUs && !segment.clip.muted && segment.clip.gain > 0).map(segment => segment.clip);
        let sourceBytes = 0;
        for (const hash of new Set(clips.flatMap(clip => clip.audio ? [clip.audio.hash] : []))) {
          if (this.cancelled.has(job.jobId)) throw new Error("export-cancelled");
          try {
            const result = await this.call<{ hash: string; data: string }>("previs.audio", { projectId: job.projectId, jobId: job.jobId, hash });
            if (result.hash !== hash || typeof result.data !== "string" || result.data.length > Math.ceil(200 * 1024 * 1024 / 3) * 4)
              throw new Error("audio-source-invalid");
            const bytes = new Uint8Array(Buffer.from(result.data, "base64"));
            sourceBytes += bytes.byteLength;
            if (sourceBytes > 400 * 1024 * 1024) throw new Error("Audio sources exceed the 400 MB export memory limit");
            audioSources.push({ hash, bytes });
          } catch (error) {
            if (job.format !== "package") throw error;
            for (const clip of clips.filter(clip => clip.audio?.hash === hash))
              audioMissing.push({ clipId: clip.id, hash, reason: "audio-unavailable" });
          }
        }
      }
      const frames = samples?.poses.length ?? (job.format === "audio" || proxyReport?.status === "missing" ? 0 : range ? range.endFrame - range.startFrame : 1);
      const file = dir ? join(
        dir,
        job.kind === "preview" ? "frame.png" : job.format === "audio" ? "scratch.wav" : "whitebox.mp4",
      ) : "";
      if (job.kind === "export" && job.format !== "audio" && proxyReport?.status !== "missing")
        encoder = new PrevisEncoder(file, { ...job.settings, frames });
      window = new BrowserWindow({
        show: false,
        width: job.settings.width,
        height: job.settings.height,
        webPreferences: {
          preload: join(this.out, "previs-render-preload.cjs"),
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
          backgroundThrottling: false,
          ...(this.session ? { session: this.session } : { partition: `previs-${job.jobId}` }),
        },
      });
      const watchdog = setTimeout(() => {
        if (worker) void this.fail(worker, new Error("render-timeout"));
      }, job.format === "audio" || job.format === "package" || job.format === "reconstruction-bundle" ? 600_000 : 120_000);
      worker = {
        meshes,
        job,
        dir: dir ?? "",
        file,
        window,
        senderId: window.webContents.id,
        encoder,
        samples,
        frames,
        received: 0,
        audioSources,
        audioMissing,
        audioReceived: false,
        proxyReport,
        started: false,
        finishing: false,
        ended: false,
        watchdog,
      };
      this.workers.set(window.webContents.id, worker);
      this.registerWorkerIpc(window);
      window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      window.webContents.on("will-navigate", (event) => event.preventDefault());
      if (!this.session) window.webContents.session.setPermissionRequestHandler(
        (_wc, _permission, done) => done(false),
      );
      window.webContents.on("render-process-gone", (_event, details) => {
        if (worker && !worker.ended)
          void this.fail(worker, new Error(`render-process-${details.reason}`));
      });
      if (!samples) await this.report(job, "rendering");
      if (worker.ended || this.cancelled.has(job.jobId)) return;
      await window.loadFile(join(this.out, "renderer", "previs-render.html"));
    } catch (error) {
      if (worker) await this.fail(worker, error);
      else {
        encoder?.cancel();
        await encoder?.closed();
        if (window && !window.isDestroyed()) window.destroy();
        if (dir)
          await rm(dir, {
            recursive: true,
            force: true,
            maxRetries: 4,
            retryDelay: 100,
          }).catch(() => undefined);
        if (samples) samples.reject(error);
        else await this.report(
          job,
          this.cancelled.has(job.jobId) ? "cancelled" : "failed",
          String(error),
        );
      }
    } finally {
      this.pending.delete(job.jobId);
      this.cancelled.delete(job.jobId);
    }
  }

  cancel(jobId: string): void {
    if (this.pending.has(jobId)) this.cancelled.add(jobId);
    for (const worker of this.workers.values())
      if (worker.job.jobId === jobId) {
        worker.ended = true;
        worker.samples?.reject(new Error("reference-comparison-cancelled"));
        worker.encoder?.cancel();
        void this.cleanup(worker);
      }
  }
  cancelAll(): void {
    for (const id of this.pending) this.cancelled.add(id);
    for (const worker of [...this.workers.values()])
      this.cancel(worker.job.jobId);
  }

  private async report(
    job: PrevisJob,
    state: "rendering" | "failed" | "cancelled",
    error?: string,
  ): Promise<void> {
    await this.call("previs.progress", {
      projectId: job.projectId,
      jobId: job.jobId,
      update: { state, ...(error ? { error: error.slice(0, 2000) } : {}) },
    }).catch(() => undefined);
  }
  private async fail(worker: Worker, error: unknown): Promise<void> {
    if (worker.ended) return;
    worker.ended = true;
    worker.encoder?.cancel();
    if (worker.samples) worker.samples.reject(error);
    else await this.report(worker.job, "failed", String(error));
    await this.cleanup(worker);
  }
  private async cleanup(worker: Worker): Promise<void> {
    clearTimeout(worker.watchdog);
    this.workers.delete(worker.senderId);
    if (!worker.window.isDestroyed()) worker.window.destroy();
    if (worker.encoder) {
      worker.encoder.cancel();
      await worker.encoder.closed();
    }
    // This path was created and checked under this project's exports/.previs above.
    if (worker.dir) await rm(worker.dir, {
      recursive: true,
      force: true,
      maxRetries: 4,
      retryDelay: 100,
    }).catch(() => undefined);
  }
}
