import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { ReferenceDialogue, ReferenceRequest } from "../shared/reference-video";
import { parseReferenceSubtitles, type ReferenceSubtitle } from "../shared/reference-subtitles";
import { referenceAudioFilter } from "./reference-audio";
import { transcribeReferenceSpeech } from "./reference-faces";

const run = promisify(execFile);
const stepUs = 500_000;
interface Options {
  file: string;
  ffmpeg: string;
  ffprobe: string;
  durationUs: number;
  signal: AbortSignal;
  mode?: ReferenceRequest["dialogueMode"];
  cacheDir?: string;
}

const normalize = (line: string) => line.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
function similar(a: string, b: string) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > Math.max(a.length, b.length) * 0.2)
    return false;
  // Bigram overlap tolerates an OCR punctuation or character variation within a held subtitle.
  const pairs = new Set(Array.from({ length: a.length - 1 }, (_, i) => a.slice(i, i + 2)));
  let matches = 0;
  for (let i = 0; i < b.length - 1; i++) if (pairs.has(b.slice(i, i + 2))) matches++;
  return matches / Math.max(a.length - 1, b.length - 1) > 0.78;
}

export function subtitleFramesToCues(
  frames: { at: number; lines: string[] }[],
  durationUs: number,
): ReferenceSubtitle[] {
  const output: ReferenceSubtitle[] = [];
  let start = 0,
    last = -1;
  const variants = new Map<string, number>();
  let previous: string[] = [];
  function finish() {
    const text = [...variants].sort(
      ([a, ac], [b, bc]) => b.split("\n").length - a.split("\n").length || bc - ac || b.length - a.length,
    )[0]?.[0];
    if (text) output.push({ startUs: start, endUs: Math.min(last + stepUs, durationUs), text });
    variants.clear();
  }
  for (const { at, lines } of frames) {
    const cleaned = lines.map((s) => s.trim()).filter((s) => normalize(s).length >= 1);
    if (!cleaned.length) continue;
    const keys = cleaned.map(normalize);
    if (at - last > stepUs * 2 || !keys.some((a) => previous.some((b) => similar(a, b)))) {
      finish();
      start = at;
    }
    const text = cleaned.join("\n");
    variants.set(text, (variants.get(text) ?? 0) + 1);
    previous = keys;
    last = at;
  }
  finish();
  return output;
}

export async function extractReferenceDialogue({
  file,
  ffmpeg,
  ffprobe,
  durationUs,
  signal,
  mode,
  cacheDir,
}: Options): Promise<ReferenceDialogue> {
  const dir = await mkdtemp(join(tmpdir(), "directorx-reference-dialogue-"));
  const settings = { signal, encoding: "utf8", windowsHide: true, maxBuffer: 8 * 1024 * 1024 } as const;
  try {
    if (mode === "speech-en" || mode === "speech-zh") {
      if (!cacheDir) throw Error("Speech model directory unavailable");
      const pcm = join(dir, "audio.f32");
      const filter = await referenceAudioFilter(file, ffprobe, 16000, durationUs, signal);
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
          "16000",
          "-f",
          "f32le",
          pcm,
        ],
        settings,
      );
      const lines = await transcribeReferenceSpeech(
        { pcm, cacheDir, language: mode === "speech-en" ? "en" : "zh" },
        signal,
      );
      return {
        source: "speech",
        lines: lines
          .filter((c) => c.startUs < durationUs)
          .map((c) => ({ ...c, endUs: Math.min(c.endUs, durationUs) })),
      };
    }
    const meta = await run(
      ffprobe,
      [
        "-v",
        "error",
        "-protocol_whitelist",
        "file,pipe",
        "-select_streams",
        "s",
        "-show_entries",
        "stream=index,codec_name:stream_disposition=default",
        "-of",
        "json",
        file,
      ],
      settings,
    );
    const streams = JSON.parse(meta.stdout).streams as Array<{
      index: number;
      codec_name: string;
      disposition?: { default?: number };
    }>;
    const tracks = streams
      .filter((s) => ["mov_text", "subrip", "ass", "ssa", "webvtt", "text"].includes(s.codec_name))
      .sort((a, b) => (b.disposition?.default ?? 0) - (a.disposition?.default ?? 0));
    for (const track of tracks) {
      const extracted = await run(
        ffmpeg,
        [
          "-v",
          "error",
          "-nostdin",
          "-protocol_whitelist",
          "file,pipe",
          "-i",
          file,
          "-map",
          "0:" + track.index,
          "-f",
          "srt",
          "pipe:1",
        ],
        settings,
      );
      const lines = parseReferenceSubtitles(extracted.stdout)
        .filter((c) => c.startUs < durationUs)
        .map((c) => ({ ...c, endUs: Math.min(c.endUs, durationUs) }));
      if (lines.length) return { source: "embedded", lines };
    }
    if (process.platform !== "darwin") return { source: "none", lines: [] };
    const frames: { at: number; lines: string[] }[] = [];
    for (let offset = 0; offset < durationUs; offset += 60e6) {
      const batch = await mkdtemp(join(dir, "frames-"));
      try {
        await run(
          ffmpeg,
          [
            "-v",
            "error",
            "-nostdin",
            "-protocol_whitelist",
            "file,pipe",
            "-ss",
            String(offset / 1e6),
            "-i",
            file,
            "-t",
            String(Math.min(60, (durationUs - offset) / 1e6)),
            "-an",
            "-vf",
            "fps=2,crop=iw:ih*0.36:0:ih-oh,scale=1280:-2",
            "-q:v",
            "3",
            join(batch, "%07d.jpg"),
          ],
          settings,
        );
        const result = await run(join(__dirname, "reference-analysis", "subtitle-ocr"), [batch], settings);
        const words = JSON.parse(result.stdout) as string[][];
        words.forEach((lines, i) => frames.push({ at: offset + i * stepUs, lines }));
      } finally {
        await rm(batch, { recursive: true, force: true });
      }
    }
    const lines = subtitleFramesToCues(frames, durationUs);
    return { source: lines.length ? "ocr" : "none", lines };
  } catch (error) {
    signal.throwIfAborted();
    return {
      source: "none",
      lines: [],
      warning:
        "对白提取失败，可导入字幕或重新听写 / Dialogue extraction failed: " +
        (error instanceof Error ? error.message.split("\n").slice(-2).join(" ").slice(-330) : "media error"),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
