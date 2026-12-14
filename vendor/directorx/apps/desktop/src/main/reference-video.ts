import { execFile } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type {
  ReferenceAnalysis,
  ReferenceProgress,
  ReferenceRequest,
  ReferenceShot,
} from "../shared/reference-video";
import { extractReferenceAudio, type ReferenceAudioStore } from "./reference-audio";
import { detectReferenceFaces } from "./reference-faces";
import { extractReferenceDialogue } from "./reference-dialogue";
import { referenceFrameTimeUs } from "./reference-frame-time";
import { enrichReferenceShots, type VisionActivity } from "./reference-vision";

const run = promisify(execFile);
const SEC = 1_000_000;
const maxShots = 240;
const inputOptions = ["-protocol_whitelist", "file,pipe"];
type Metadata = Pick<ReferenceAnalysis, "width" | "height" | "fps" | "durationUs">;

async function probe(file: string, ffprobe: string, signal: AbortSignal): Promise<Metadata & { pictureStartUs: number }> {
  const { stdout } = await run(
    ffprobe,
    [
      "-v",
      "error",
      ...inputOptions,
      "-select_streams",
      "v:0",
      "-show_streams",
      "-show_format",
      "-of",
      "json",
      file,
    ],
    { signal, timeout: 30_000, windowsHide: true },
  );
  const metadata = JSON.parse(stdout);
  const video = metadata.streams?.[0];
  const durationUs = Math.round(
    Number(Number(video?.duration) > 0 ? video.duration : metadata.format?.duration) * SEC,
  );
  if (!video || !video.width || !video.height || !Number.isSafeInteger(durationUs) || durationUs <= 0)
    throw new Error("Cannot read a playable video stream or its duration.");
  const [n, d] = String(video.avg_frame_rate).split("/").map(Number);
  const rate = Number(n) / Number(d);
  const rotated = video.side_data_list?.some(
    (s: { rotation?: number }) => Math.abs(Number(s.rotation)) % 180 === 90,
  );
  // With -copyts -start_at_zero, FFmpeg offsets by the container start. The reference clock uses
  // the first displayed video frame, which can be later when an audio stream starts first.
  const origin = Number(video.start_time) - Number(metadata.format?.start_time);
  return {
    pictureStartUs: Number.isFinite(origin) ? Math.round(origin * SEC) : 0,
    durationUs,
    fps: Number.isFinite(rate) && rate > 0 ? rate : 30,
    width: rotated ? video.height : video.width,
    height: rotated ? video.width : video.height,
  };
}

interface Cut {
  at: number;
  score: number;
}
export function shotBoundaries(candidates: Cut[], durationUs: number): number[] {
  // A flash or single-frame insert often produces two adjoining peaks. Keep the stronger candidate.
  const kept: Cut[] = [];
  for (const c of candidates) {
    if (c.at < 220_000 || c.at > durationUs - 220_000) continue;
    const previous = kept.at(-1);
    if (previous && c.at - previous.at < 220_000) {
      if (c.score > previous.score) kept[kept.length - 1] = c;
    } else kept.push(c);
  }
  if (kept.length >= maxShots)
    throw new Error("More than 240 shots detected. Trim the reference into shorter clips.");
  return [0, ...kept.map((c) => c.at), durationUs];
}

async function detectCuts(
  file: string,
  ffmpeg: string,
  durationUs: number,
  signal: AbortSignal,
  progress: (fraction: number) => void,
) {
  const candidates: Cut[] = [];
  const args = [
    "-nostdin",
    "-nostats",
    "-hide_banner",
    "-loglevel",
    "info",
    ...inputOptions,
    "-i",
    file,
    "-map",
    "0:v:0",
    "-an",
    "-sn",
    "-dn",
    "-vf",
    "setpts=PTS-STARTPTS,scale=256:-2,scdet=t=4",
    "-progress",
    "pipe:1",
    "-f",
    "null",
    "-",
  ];
  const subprocess = run(ffmpeg, args, {
    signal,
    timeout: 30 * 60_000,
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
  });
  const stdout = createInterface({ input: subprocess.child.stdout! });
  const stderr = createInterface({ input: subprocess.child.stderr! });
  stdout.on("line", (line) => {
    if (line.startsWith("out_time_us=")) {
      const value = Number(line.slice("out_time_us=".length));
      if (Number.isFinite(value)) progress(Math.max(0, Math.min(1, value / durationUs)));
    }
  });
  stderr.on("line", (line) => {
    const match = /lavfi\.scd\.score:\s*([\d.]+),\s*lavfi\.scd\.time:\s*([\d.]+)/.exec(line);
    if (match) candidates.push({ at: Math.round(Number(match[2]) * SEC), score: Number(match[1]) });
  });
  try {
    await subprocess;
  } finally {
    stdout.close();
    stderr.close();
  }
  return shotBoundaries(candidates, durationUs);
}

function summarizeColor(rgb: Buffer) {
  const sum = [0, 0, 0];
  let count = 0;
  for (let i = 0; i + 2 < rgb.length; i += 3) {
    if (Math.max(rgb[i]!, rgb[i + 1]!, rgb[i + 2]!) < 12) continue;
    for (let channel = 0; channel < 3; channel++) sum[channel]! += rgb[i + channel]!;
    count++;
  }
  const channels = sum.map((s) => Math.round(s / Math.max(1, count)));
  const [r, g, b] = channels as [number, number, number];
  return {
    color: "#" + channels.map((c) => c.toString(16).padStart(2, "0")).join(""),
    brightness: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255,
  };
}

async function representativeFrame(
  file: string,
  dir: string,
  index: number,
  ffmpeg: string,
  signal: AbortSignal,
  startUs: number,
  endUs: number,
  pictureStartUs: number,
) {
  const keyframeUs = Math.floor(startUs + (endUs - startUs) * 0.5);
  const output = join(dir, `shot-${index}.jpg`);
  async function extract(timeUs: number) {
    const { stdout, stderr } = await run(
      ffmpeg,
      [
        "-nostdin",
        "-v",
        "info",
        "-copyts",
        "-start_at_zero",
        "-y",
        ...inputOptions,
        "-ss",
        String((timeUs + pictureStartUs) / SEC),
        "-i",
        file,
        "-map",
        "0:v:0",
        "-frames:v",
        "1",
        "-vf",
        "showinfo,scale=640:640:force_original_aspect_ratio=decrease,setsar=1",
        "-q:v",
        "4",
        output,
        "-map",
        "0:v:0",
        "-frames:v",
        "1",
        "-vf",
        "scale=24:16",
        "-pix_fmt",
        "rgb24",
        "-f",
        "rawvideo",
        "pipe:1",
      ],
      { signal, encoding: "buffer", windowsHide: true, timeout: 30_000 },
    );
    const decodedUs = referenceFrameTimeUs(stderr.toString(), pictureStartUs);
    if (!stdout.length || decodedUs === undefined || decodedUs < startUs || decodedUs >= endUs) return null;
    const jpeg = await readFile(output);
    if (!jpeg.length) return null;
    return {
      startUs,
      endUs,
      keyframeUs: decodedUs,
      thumbnail: "data:image/jpeg;base64," + jpeg.toString("base64"),
      people: [],
      ...summarizeColor(stdout),
    } satisfies ReferenceShot;
  }
  const shot = (await extract(keyframeUs)) ?? (await extract(startUs));
  if (!shot) throw new Error(`Could not decode representative image for shot ${index + 1}.`);
  return { shot, path: output };
}

interface AnalysisOptions {
  file: string;
  request: ReferenceRequest;
  signal: AbortSignal;
  cacheDir?: string;
  audioStore?: ReferenceAudioStore;
  ffmpeg: string;
  ffprobe: string;
  codexSelection?: import("@dx/director").CodexSelection;
  onVisionActivity?: (activity: VisionActivity) => void;
  language?: "zh" | "en";
  onProgress: (progress: ReferenceProgress) => void;
}
export async function analyzeReferenceVideo({
  file,
  request,
  signal,
  ffmpeg,
  ffprobe,
  cacheDir,
  audioStore,
  onProgress,
  onVisionActivity,
  codexSelection,
  language,
}: AnalysisOptions): Promise<ReferenceAnalysis> {
  const update = (phase: ReferenceProgress["phase"], progress: number) =>
    onProgress({ jobId: request.jobId, phase, progress });
  update("scan", 0);
  const { pictureStartUs, ...metadata } = await probe(file, ffprobe, signal);
  const cuts = await detectCuts(file, ffmpeg, metadata.durationUs, signal, (f) => update("scan", 0.42 * f));
  const dir = await mkdtemp(join(tmpdir(), "directorx-reference-"));
  try {
    const shots: ReferenceShot[] = [];
    const paths: string[] = [];
    const warnings: string[] = [];
    for (let i = 1; i < cuts.length; i++) {
      signal.throwIfAborted();
      const frame = await representativeFrame(file, dir, i, ffmpeg, signal, cuts[i - 1]!, cuts[i]!, pictureStartUs);
      shots.push(frame.shot);
      paths.push(frame.path);
      update("frames", 0.42 + (0.38 * i) / (cuts.length - 1));
    }
    update("faces", 0.8);
    try {
      const faces = await detectReferenceFaces(paths, signal);
      faces.forEach((boxes, index) => {
        const shot = shots[index]!;
        if (!boxes.length) return;
        shot.peopleSource = "faces";
        shot.people = boxes
          .slice()
          .sort((a, b) => a.x - b.x)
          .map((face, i) => ({
            label: `Actor ${i + 1}`,
            x: Math.min(1, Math.max(0, face.x + face.w / 2)),
            y: Math.min(1, Math.max(0, face.y + face.h * 3.3)),
            height: Math.max(0.05, face.h * 6.6),
          }));
        const largest = Math.max(...shot.people.map((p) => p.height));
        shot.framing = largest > 1.55 ? "close" : largest > 0.75 ? "medium" : "wide";
      });
    } catch {
      signal.throwIfAborted();
      warnings.push("Face detection was unavailable. Actor placements can be entered manually.");
    }
    update("dialogue", 0.82);
    const dialogue = await extractReferenceDialogue({
      file,
      ffmpeg,
      ffprobe,
      durationUs: metadata.durationUs,
      signal,
      mode: request.dialogueMode,
      cacheDir,
    });
    signal.throwIfAborted();
    let visionStatus: ReferenceAnalysis["visionStatus"] = "off";
    if (request.vision === true) {
      update("vision", 0.86);
      const vision = await enrichReferenceShots({
        onActivity: onVisionActivity, codexSelection,
        language,
        smartWhiteModel: request.smartWhiteModel,
        paths,
        pictureStartUs,
        shots,
        dir,
        signal,
        ffmpeg,
        file,
        update: (f) => update("vision", 0.86 + 0.11 * f),
      });
      visionStatus = vision.status;
      if (vision.warning) warnings.push(vision.warning);
    }
    let audio: ReferenceAnalysis["audio"];
    if (request.attachAudio === true && audioStore) {
      update("audio", 0.97);
      try {
        audio = await extractReferenceAudio({
          file,
          dir,
          ffmpeg,
          ffprobe,
          durationUs: metadata.durationUs,
          signal,
          store: audioStore,
        });
      } catch (error) {
        signal.throwIfAborted();
        warnings.push(
          "未附上参考音轨 / Reference audio unavailable: " +
            (error instanceof Error ? error.message.split("\n")[0]!.slice(0, 180) : "media error"),
        );
      }
    }
    update(request.attachAudio ? "audio" : request.vision ? "vision" : "dialogue", 1);
    return {
      ...metadata,
      shots,
      dialogue,
      visionStatus,
      ...(codexSelection && (visionStatus === "complete" || visionStatus === "partial") ? { visionModel: codexSelection } : {}),
      ...(audio ? { audio } : {}),
      ...(warnings.length ? { warning: warnings.join(" ") } : {}),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
