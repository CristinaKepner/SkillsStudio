import { execFile } from "node:child_process";
import { promisify } from "node:util";
import jpeg from "jpeg-js";
import { DxError, type ReferenceCurrentCompare } from "@dx/contracts";
import { frameCount, programFrameTiming, referenceTimeAt, resolveProgramRange, sceneShotAt, type ExportSettings, type PreviewSample, type SceneDocument } from "@dx/previs";
import type { PrevisJob } from "@dx/local-core";

const run = promisify(execFile);
const inputOptions = ["-protocol_whitelist", "file,pipe"];

function sourcePicture(times: number[], timeUs: number): number {
  let start = 0, end = times.length;
  while (start < end) {
    const middle = Math.floor((start + end) / 2);
    if (times[middle]! <= timeUs) start = middle + 1;
    else end = middle;
  }
  return Math.max(0, start - 1);
}

/** Sample display order, not packet order or the source's average frame rate. */
async function pictureTimes(file: string, lastUs: number, signal: AbortSignal) {
  const { stdout } = await run(process.env.DX_FFPROBE || "ffprobe", [
    "-v", "error", ...inputOptions, "-select_streams", "v:0", "-read_intervals", `%+${lastUs / 1e6 + 2}`,
    "-show_entries", "frame=best_effort_timestamp_time", "-of", "json", file,
  ], { signal, windowsHide: true, timeout: 120000, maxBuffer: 32 * 1024 * 1024 });
  const frames = JSON.parse(stdout).frames as Array<{ best_effort_timestamp_time?: string }>;
  const times = frames.map(frame => Number(frame.best_effort_timestamp_time));
  if (!times.length || times.some((value, i) => !Number.isFinite(value) || (i > 0 && value < times[i - 1]!)))
    throw new DxError("input.invalid", { reason: "reference-frame-timestamps-unavailable" });
  return times.map(value => Math.round((value - times[0]!) * 1e6));
}

async function pictures(file: string, indices: number[], width: number, height: number, signal: AbortSignal) {
  const ids = [...new Set(indices)].sort((left, right) => left - right);
  const select = ids.map(id => `eq(n\\,${id})`).join("+");
  const filter = [
    `select=${select}`, `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
    `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`, "setsar=1",
  ].join(",");
  const frameSize = width * height * 4;
  const { stdout } = await run(process.env.DX_FFMPEG || "ffmpeg", [
    "-v", "error", "-nostdin", ...inputOptions, "-i", file, "-map", "0:v:0", "-an",
    "-vf", filter, "-vsync", "0", "-frames:v", String(ids.length), "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1",
  ], { encoding: "buffer", signal, windowsHide: true, timeout: 120000, maxBuffer: frameSize * ids.length + 65536 });
  if (stdout.length !== frameSize * ids.length)
    throw new DxError("input.invalid", { reason: "reference-frame-missing" });
  return new Map(ids.map((id, i) => [id, stdout.subarray(i * frameSize, (i + 1) * frameSize)]));
}

export function referenceCompareSize(settings: ExportSettings): ExportSettings {
  const scale = Math.min(1, 640 / Math.max(settings.width, settings.height));
  return { ...settings, width: Math.max(2, 2 * Math.round(settings.width * scale / 2)),
    height: Math.max(2, 2 * Math.round(settings.height * scale / 2)) };
}

type TimedSample = { sceneTimeUs: number; sourceTimeUs: number };
export interface CurrentFrameSample extends TimedSample {
  programFrame?: number;
  shotId?: string;
  pose: PreviewSample;
}
function linkedTime(scene: SceneDocument, timeUs: number, shotId?: string) {
  const sourceTimeUs = referenceTimeAt(scene, timeUs, shotId);
  if (sourceTimeUs === null)
    throw new DxError("input.invalid", { reason: "reference-segment-missing", sceneTimeUs: timeUs });
  return sourceTimeUs;
}
export function planCurrentReferenceSamples(
  scene: SceneDocument, request: Pick<ReferenceCurrentCompare, "frames" | "timesUs">,
): CurrentFrameSample[] {
  if (request.frames) {
    const frames = frameCount(scene);
    return request.frames.map(programFrame => {
      if (programFrame >= frames)
        throw new DxError("input.invalid", { reason: "reference-frame-outside-program", programFrame, frames });
      const { timeUs, shot } = programFrameTiming(scene, programFrame, scene.exportSettings.fps, frames);
      return { pose: { frame: programFrame }, programFrame, shotId: shot?.id, sceneTimeUs: timeUs,
        sourceTimeUs: linkedTime(scene, timeUs, shot?.id) };
    });
  }
  return request.timesUs!.map(sceneTimeUs => {
    const shot = sceneShotAt(scene, sceneTimeUs);
    return { pose: { timeUs: sceneTimeUs, cameraId: shot?.cameraId, shotId: shot?.id },
      shotId: shot?.id, sceneTimeUs, sourceTimeUs: linkedTime(scene, sceneTimeUs, shot?.id) };
  });
}

async function comparePictures<T extends TimedSample>(
  samples: T[], sourceFile: string, render: () => Promise<Uint8Array[]>, settings: ExportSettings, signal: AbortSignal,
) {
  const { width, height } = settings;
  const source = async () => {
    const times = await pictureTimes(sourceFile, Math.max(...samples.map(s => s.sourceTimeUs)), signal);
    const rows = samples.map(s => {
      const sourceFrame = sourcePicture(times, s.sourceTimeUs);
      return { ...s, sourceFrame, sourcePictureTimeUs: times[sourceFrame]! };
    });
    return { rows, originals: await pictures(sourceFile, rows.map(s => s.sourceFrame), width, height, signal) };
  };
  const [{ rows, originals }, renders] = await Promise.all([source(), render()]);
  if (rows.length !== renders.length) throw new Error("reference-comparison-frame-count");
  return rows.map((sample, index) => {
    const original = originals.get(sample.sourceFrame)!, rendered = renders[index]!;
    const stride = width * 4, image = Buffer.alloc(2 * stride * height);
    for (let y = 0; y < height; y++) {
      original.copy(image, 2 * y * stride, y * stride, (y + 1) * stride);
      image.set(rendered.subarray(y * stride, (y + 1) * stride), (2 * y + 1) * stride);
    }
    const data = jpeg.encode({ data: image, width: width * 2, height }, 87).data.toString("base64");
    return { ...sample, data };
  });
}

export async function compareCurrentReference(
  job: PrevisJob, samples: CurrentFrameSample[], sourceFile: string,
  render: (poses: PreviewSample[]) => Promise<string[]>, signal: AbortSignal,
) {
  const rows = samples.map(({ pose: _pose, ...sample }) => sample);
  const pairs = await comparePictures(rows, sourceFile, async () => {
    const previews = await render(samples.map(sample => sample.pose));
    return previews.map(data => {
      const decoded = jpeg.decode(Buffer.from(data, "base64"), { maxResolutionInMP: 1, maxMemoryUsageInMB: 32 });
      if (decoded.width !== job.settings.width || decoded.height !== job.settings.height)
        throw new Error("reference-comparison-frame-size");
      return decoded.data;
    });
  }, job.settings, signal);
  return { revision: job.revision, head: job.head, sourceHash: job.scene.referenceVideo!.assetHash, pairs };
}

export async function compareReferenceRender(
  job: PrevisJob, frames: number[], sourceFile: string, renderFile: string, signal: AbortSignal,
) {
  const scene = job.shotId ? { ...job.scene, shots: job.scene.shots.filter(shot => shot.id === job.shotId) } : job.scene;
  const { fps } = job.settings;
  const range = resolveProgramRange(scene, job.range, fps);
  const samples = frames.map(programFrame => {
    if (programFrame < range.startFrame || programFrame >= range.endFrame)
      throw new DxError("input.invalid", { reason: "reference-frame-outside-render", programFrame, range });
    const { shot, timeUs } = programFrameTiming(scene, programFrame, fps);
    const sourceTimeUs = linkedTime(scene, timeUs, shot?.id);
    return { programFrame, renderFrame: programFrame - range.startFrame, sceneTimeUs: timeUs, sourceTimeUs };
  });
  const settings = referenceCompareSize(job.settings);
  const pairs = await comparePictures(samples, sourceFile, async () => {
    const renders = await pictures(renderFile, samples.map(s => s.renderFrame), settings.width, settings.height, signal);
    return samples.map(sample => renders.get(sample.renderFrame)!);
  }, settings, signal);
  return { jobId: job.jobId, revision: job.revision, head: job.head, sourceHash: scene.referenceVideo!.assetHash, renderHash: job.assetHash, pairs };
}
