import { execFile } from "node:child_process";
import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { ReferenceAudio } from "../shared/reference-video";

const run = promisify(execFile);
const rate = 24_000;
const audioLimit = 200 * 1024 * 1024;
export interface ReferenceAudioStore {
  find(): Promise<ReferenceAudio | null>;
  save(path: string, durationUs: number, peaks: number[]): Promise<ReferenceAudio>;
}

async function waveform(path: string, signal: AbortSignal) {
  const file = await open(path, "r");
  const header = Buffer.alloc(4096);
  let dataStart = -1,
    dataBytes = 0;
  try {
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    for (let offset = 12; offset + 8 <= bytesRead; ) {
      const size = header.readUInt32LE(offset + 4);
      if (header.toString("ascii", offset, offset + 4) === "data") {
        dataStart = offset + 8;
        dataBytes = size;
        break;
      }
      offset += 8 + size + (size % 2);
    }
  } finally {
    await file.close();
  }
  if (dataStart < 0 || dataBytes < 2) throw Error("Decoded audio contains no PCM.");
  const samples = Math.floor(dataBytes / 2),
    peaks: number[] = Array(256).fill(0);
  const chunkSize = 64 * 1024;
  let first = 0;
  for await (const bytes of createReadStream(path, {
    start: dataStart,
    end: dataStart + dataBytes - 1,
    highWaterMark: chunkSize,
    signal,
  })) {
    const block = Buffer.from(bytes);
    for (let i = 0; i + 1 < block.length; i += 2) {
      const bin = Math.min(255, Math.floor((first++ * peaks.length) / samples));
      const amplitude = Math.abs(block.readInt16LE(i)) / 32768;
      if (amplitude > peaks[bin]!) peaks[bin] = amplitude;
    }
  }
  return {
    durationUs: Math.round((samples * 1_000_000) / rate),
    peaks: peaks.map((p) => Math.round(p * 1000) / 1000),
  };
}

export async function referenceAudioFilter(file:string,ffprobe:string,rate:number,durationUs:number,signal:AbortSignal) {
  const { stdout } = await run(
    ffprobe,
    [
      "-v",
      "error",
      "-protocol_whitelist",
      "file,pipe",
      "-show_entries",
      "stream=codec_type,start_time",
      "-of",
      "json",
      file,
    ],
    { signal, windowsHide: true, timeout: 30_000 },
  );
  const streams = JSON.parse(stdout).streams as { codec_type: string; start_time?: string }[];
  if (!streams.some((s) => s.codec_type === "audio")) throw Error("参考片没有音轨 / No audio stream.");
  const start = Number(streams.find((s) => s.codec_type === "video")?.start_time);
  const timeOrigin = Number.isFinite(start) ? start : 0;
  // Keep demuxed timestamps: pad late audio or trim early samples to make sample zero the first video frame.
  return `asetpts=PTS-(${timeOrigin})/TB,aresample=${rate}:async=1:first_pts=0,apad,atrim=duration=${durationUs / 1e6}`;
}

export async function extractReferenceAudio(options: {
  file: string;
  dir: string;
  ffmpeg: string;
  ffprobe: string;
  durationUs: number;
  signal: AbortSignal;
  store: ReferenceAudioStore;
}) {
  const { file, dir, ffmpeg, ffprobe, durationUs, signal, store } = options;
  const cached = await store.find();
  if (cached) return cached;
  if (Math.ceil((durationUs * rate) / 1_000_000) * 2 + 4096 > audioLimit)
    throw Error("原声超出项目 200 MB 音频上限，请分段导入 / Audio exceeds the project size limit.");
  const path = join(dir, "reference-dialogue.wav");
  const filter = await referenceAudioFilter(file, ffprobe, rate, durationUs, signal);
  await run(
    ffmpeg,
    [
      "-v",
      "error",
      "-nostdin",
      "-protocol_whitelist",
      "file,pipe",
      "-copyts",
      "-i",
      file,
      "-map",
      "0:a:0",
      "-af",
      filter,
      "-ac",
      "1",
      "-ar",
      String(rate),
      "-c:a",
      "pcm_s16le",
      "-map_metadata",
      "-1",
      "-fflags",
      "+bitexact",
      path,
    ],
    { signal, windowsHide: true, timeout: 20 * 60_000 },
  );
  const audio = await waveform(path, signal);
  signal.throwIfAborted();
  return store.save(path, audio.durationUs, audio.peaks);
}
