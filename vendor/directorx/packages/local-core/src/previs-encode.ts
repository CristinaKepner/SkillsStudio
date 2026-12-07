import {
  execFile,
  spawn,
  type ChildProcessWithoutNullStreams,
} from "node:child_process";
import { promisify } from "node:util";
import { findFfmpeg, findFfprobe } from "./probe";

const run = promisify(execFile);
export interface EncodeSettings {
  width: number;
  height: number;
  fps: number;
  frames: number;
}

/** A bounded, sequential PNG stream. No shell, wall-clock recording or editor viewport capture. */
export class PrevisEncoder {
  private readonly process: ChildProcessWithoutNullStreams;
  private readonly exited: Promise<void>;
  private stderr = "";
  private count = 0;
  private stopped = false;
  private failure: Error | null = null;
  private readonly verification = new AbortController();

  constructor(
    readonly file: string,
    readonly settings: EncodeSettings,
    binary = findFfmpeg(),
  ) {
    if (!binary)
      throw new Error(
        "ffmpeg-unavailable: set DX_FFMPEG or install FFmpeg on PATH",
      );
    this.process = spawn(
      binary,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "image2pipe",
        "-vcodec",
        "png",
        "-framerate",
        String(settings.fps),
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-frames:v",
        String(settings.frames),
        "-movflags",
        "+faststart",
        file,
      ],
      { windowsHide: true, stdio: "pipe" },
    );
    this.process.stderr.on("data", (chunk: Buffer) => {
      this.stderr = (this.stderr + chunk.toString()).slice(-4000);
    });
    this.process.stdout.resume();
    this.process.stdin.on("error", (error) => {
      this.failure = error;
    });
    this.exited = new Promise<void>((resolve, reject) => {
      this.process.once("error", (error) => {
        this.failure = error;
        reject(error);
      });
      this.process.once("close", (code) => {
        if (code === 0 && !this.stopped) resolve();
        else {
          this.failure = new Error(
            this.stopped
              ? "export-cancelled"
              : `encode-failed (${code}): ${this.stderr}`,
          );
          reject(this.failure);
        }
      });
    });
    // A native process may fail before its next frame arrives. Keep its rejection observed until finish().
    void this.exited.catch(() => undefined);
  }

  async frame(index: number, png: Uint8Array): Promise<void> {
    if (this.stopped || this.failure)
      throw this.failure ?? new Error("export-cancelled");
    if (index !== this.count || index >= this.settings.frames)
      throw new Error("frame-order-invalid");
    validatePng(png, this.settings.width, this.settings.height);
    await new Promise<void>((resolve, reject) =>
      this.process.stdin.write(png, (error) =>
        error ? reject(error) : resolve(),
      ),
    );
    this.count++;
  }

  async finish(): Promise<void> {
    if (this.count !== this.settings.frames) {
      this.cancel();
      throw new Error("frame-count-incomplete");
    }
    if (this.stopped || this.failure)
      throw this.failure ?? new Error("export-cancelled");
    const deadline = setTimeout(() => this.cancel(), 120_000);
    deadline.unref();
    try {
      this.process.stdin.end();
      await this.exited;
      if (this.stopped) throw new Error("export-cancelled");
      await verifyPrevisVideo(
        this.file,
        this.settings,
        this.verification.signal,
      );
    } finally {
      clearTimeout(deadline);
    }
  }

  cancel(): void {
    this.stopped = true;
    this.verification.abort();
    this.process.stdin.destroy();
    this.process.kill();
  }
  async closed(): Promise<void> {
    await this.exited.catch(() => undefined);
  }
}

export function validatePng(
  bytes: Uint8Array,
  width: number,
  height: number,
): void {
  if (
    bytes.byteLength < 24 ||
    bytes.byteLength > Math.max(1 << 20, width * height * 8)
  )
    throw new Error("frame-size-invalid");
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    !data
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    data.readUInt32BE(16) !== width ||
    data.readUInt32BE(20) !== height
  )
    throw new Error("frame-format-invalid");
}

export async function verifyPrevisVideo(
  file: string,
  settings: EncodeSettings,
  signal?: AbortSignal,
): Promise<void> {
  const binary = findFfprobe();
  if (!binary)
    throw new Error(
      "ffprobe-unavailable: set DX_FFPROBE or install FFmpeg on PATH",
    );
  const { stdout } = await run(
    binary,
    [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-count_frames",
      "-show_entries",
      "stream=codec_name,width,height,nb_read_frames,avg_frame_rate,duration",
      "-of",
      "json",
      file,
    ],
    { windowsHide: true, timeout: 120_000, ...(signal ? { signal } : {}) },
  );
  const stream = (
    JSON.parse(stdout) as {
      streams?: Array<{
        codec_name: string;
        width: number;
        height: number;
        nb_read_frames: string;
        avg_frame_rate: string;
        duration: string;
      }>;
    }
  ).streams?.[0];
  const rate = stream?.avg_frame_rate.split("/").map(Number);
  const fps = rate?.length === 2 ? rate[0]! / rate[1]! : NaN;
  if (
    !stream ||
    stream.codec_name !== "h264" ||
    stream.width !== settings.width ||
    stream.height !== settings.height ||
    Number(stream.nb_read_frames) !== settings.frames ||
    Math.abs(fps - settings.fps) > 0.001 ||
    !Number.isFinite(Number(stream.duration)) ||
    Math.abs(Number(stream.duration) - settings.frames / settings.fps) > 0.001
  )
    throw new Error("encoded-video-verification-failed");
}
