import { ipcMain, utilityProcess, type BrowserWindow } from "electron";
import { join } from "node:path";
import { readdir, unlink } from "node:fs/promises";
import type { StageDocument } from "@dx/previs";
import type { WordAlignmentRequest, WordAlignmentResult, WordAlignmentProgress } from "../shared/word-alignment";
import type { AlignmentWorkerInput } from "./word-alignment-worker";

export class WordAlignmentHost {
  private active: { id: string; cancel(): void } | null = null;
  constructor(private readonly options: { out: string; cacheDir: string; window(): BrowserWindow | null; projectId(): string | undefined;
    read(nodeId: string): Promise<{ document: StageDocument }>; assetPath(hash: string): Promise<string | null>; prepare(): Promise<void> }) {
    const authorized = (event: Electron.IpcMainInvokeEvent) => {
      const window = options.window();
      return window && event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame;
    };
    ipcMain.handle("word-alignment:cancel", (event, request: { id: string } | undefined) => { if (authorized(event) && request && this.active?.id === request.id) this.cancel(); });
    ipcMain.handle("word-alignment:run", (event, request: WordAlignmentRequest) => {
      if (!authorized(event)) return Promise.reject(new Error("alignment-project-changed"));
      return this.run(request, progress => { if (!event.sender.isDestroyed()) event.sender.send("word-alignment:progress", progress); });
    });
  }
  /** The private core port and UI share one worker slot; neither can cancel another job by accident. */
  async run(request: WordAlignmentRequest, onProgress: (progress: WordAlignmentProgress) => void): Promise<WordAlignmentResult> {
      const options = this.options;
      if (!request || typeof request.id !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(request.id) ||
        [request.nodeId, request.sceneId, request.clipId, request.projectId].some(v => typeof v !== "string" || v.length > 128) ||
        options.projectId() !== request.projectId) throw new Error("alignment-project-changed");
      if (this.active) throw new Error("请等待当前对齐完成 / An alignment is already running");
      // Reserve the job before awaits, so cancellation also covers media preparation.
      let cancelled = false, cancelWorker: (() => void) | undefined;
      let cancelPreparation!: (reason: Error) => void;
      const aborted = new Promise<never>((_resolve, reject) => { cancelPreparation = reject; });
      this.active = { id: request.id, cancel: () => {
        cancelled = true; cancelPreparation(new Error("对齐已取消 / Alignment cancelled")); cancelWorker?.();
      } };
      try {
        const { document } = await Promise.race([options.read(request.nodeId), aborted]);
        const clip = document.scenes.find(s => s.sceneId === request.sceneId)?.dialogue?.find(c => c.id === request.clipId);
        if (!clip?.audio || !clip.wordAlignmentEnabled) throw new Error("请先保存对白、开启词级对齐并导入音频 / Save and enable a recorded dialogue first");
        if (clip.durationUs > 30_000_000 || clip.text.length > 512) throw new Error("请拆分为 30 秒、512 字符以内的对白 / Split into clips up to 30 seconds and 512 characters");
        const audioPath = await Promise.race([options.assetPath(clip.audio.hash), aborted]);
        if (!audioPath) throw new Error("audio-asset-missing");
        await Promise.race([options.prepare(), aborted]);
        if (cancelled || options.projectId() !== request.projectId) throw new Error("对齐已取消 / Alignment cancelled");
        const input: AlignmentWorkerInput = { id: request.id, clip, audioPath, ffmpeg: process.env.DX_FFMPEG!, cacheDir: options.cacheDir };
        return await new Promise((resolve, reject) => {
          // ONNX native inference cannot safely be terminated inside Electron's main process.
          // A utility process contains native failures and can be cancelled without killing the UI.
          const worker = utilityProcess.fork(join(options.out, "word-alignment-worker.cjs"), [], {
            serviceName: "DirectorX word alignment", stdio: "ignore",
          });
          let settled = false, spawned = false, completion: { error?: Error; result?: WordAlignmentResult } | undefined;
          const finish = (error?: Error, result?: WordAlignmentResult) => {
            if (settled) return; settled = true; clearTimeout(timeout);
            completion = { error, result };
            // Await process exit before releasing the slot/removing open download files (Windows).
            if (spawned) worker.kill();
          };
          const timeout = setTimeout(() => finish(new Error("对齐超时，请缩短对白后重试 / Alignment timed out")), 15 * 60_000);
          cancelWorker = () => finish(new Error("对齐已取消 / Alignment cancelled"));
          worker.on("spawn", () => { spawned = true; if (settled) worker.kill(); else worker.postMessage(input); });
          worker.on("exit", code => {
            clearTimeout(timeout); settled = true;
            if (!completion) reject(new Error("alignment-worker-exited:" + code));
            else if (completion.error) reject(completion.error);
            else resolve(completion.result!);
          });
          worker.on("message", message => {
            if (settled) return;
            if (message.progress) { if (!cancelled) onProgress(message.progress); return; }
            if (options.projectId() !== request.projectId) { finish(new Error("alignment-project-changed")); return; }
            finish(message.error ? new Error(message.error) : undefined, { alignment: message.alignment });
          });
        });
      } finally {
        if (this.active?.id === request.id) this.active = null;
        for (const file of await readdir(options.cacheDir, { recursive: true }).catch(() => []))
          if (file.endsWith("." + request.id + ".tmp")) await unlink(join(options.cacheDir, file)).catch(() => {});
      }
  }
  cancel(id?: string) { if (!id || this.active?.id === id) this.active?.cancel(); }
}
