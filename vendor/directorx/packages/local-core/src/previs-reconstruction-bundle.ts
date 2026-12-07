import { execFile } from "node:child_process";
import { createReadStream } from "node:fs";
import { copyFile, open, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
// Stored ZIP entries run synchronously and need no Node worker bootstrap.
import { Zip, ZipPassThrough } from "fflate/browser";
import { audibleDialogueSegments, buildReconstructionPrompts } from "@dx/previs";
import type { PrevisJob } from "./previs-jobs";
import { validatePng, verifyPrevisVideo } from "./previs-encode";
import { verifyPrevisAudio } from "./previs-package";
import { findFfmpeg } from "./media-tools";

const run = promisify(execFile);
interface AudioReport {
  schema: string;
  status: "available" | "partial" | "missing";
  file?: string;
  renderedClipIds: string[];
  mutedClipIds: string[];
  missing: Array<{ clipId: string; hash?: string; reason: string }>;
}

/** Stored entries stream directly to disk. H.264 and PNG are already compressed.
 * Wait for each write so large rendered movies don't accumulate in RAM. */
async function archiveFiles(dir: string, names: string[], output: string, check: () => void) {
  const handle = await open(output, "wx");
  const pending: Uint8Array[] = [];
  let complete = false,
    totalBytes = 0;
  const archive = new Zip((err, data, final) => {
    if (err) throw err;
    pending.push(data);
    complete = final;
  });
  const flush = async () => {
    for (const chunk of pending) {
      totalBytes += chunk.byteLength;
      if (totalBytes >= 0xffffffff) throw new Error("Reconstruction ZIP exceeds the 4 GiB single-file limit");
      await handle.writeFile(chunk);
    }
    pending.length = 0;
  };
  try {
    for (const name of names) {
      check();
      const entry = new ZipPassThrough(name);
      archive.add(entry);
      let nextCheck = totalBytes + 4 * 1024 * 1024;
      for await (const bytes of createReadStream(join(dir, name), { highWaterMark: 256 * 1024 })) {
        entry.push(bytes);
        await flush();
        if (totalBytes >= nextCheck) {
          check();
          nextCheck = totalBytes + 4 * 1024 * 1024;
        }
      }
      entry.push(new Uint8Array(0), true);
      await flush();
    }
    archive.end();
    await flush();
    if (!complete) throw new Error("Incomplete reconstruction ZIP");
    await handle.sync();
  } finally {
    archive.terminate();
    await handle.close();
  }
}

export async function writeReconstructionBundle(job: PrevisJob, silentVideo: string, check: () => void) {
  const dir = dirname(silentVideo);
  const destination = join(dir, "reconstruction.zip");
  const { document, srt } = buildReconstructionPrompts(job.scene, job.range, job.settings.fps);
  const report: AudioReport = JSON.parse(await readFile(join(dir, "audio-export.json"), "utf8"));
  if (
    report.schema !== "moss.previs-audio/1" ||
    !["available", "partial", "missing"].includes(report.status) ||
    !Array.isArray(report.missing) ||
    !Array.isArray(report.renderedClipIds) ||
    !Array.isArray(report.mutedClipIds) ||
    report.missing.some((m) => m.hash)
  )
    throw new Error("Incomplete audio mix for reconstruction bundle");
  const rangeStart = (document.programRange.startFrame * 1e6) / job.settings.fps;
  const rangeEnd = (document.programRange.endFrame * 1e6) / job.settings.fps;
  const audibleInRange = audibleDialogueSegments(job.scene, "program").filter(
    (segment) =>
      segment.clip.audio &&
      !segment.clip.muted &&
      segment.clip.gain > 0 &&
      segment.startUs < rangeEnd &&
      segment.startUs + segment.durationUs > rangeStart,
  );
  const expectedIds = new Set(audibleInRange.map((segment) => segment.clip.id));
  const renderedIds = new Set(report.renderedClipIds);
  const hasAudio = renderedIds.size > 0;
  if (
    renderedIds.size !== expectedIds.size ||
    [...renderedIds].some((id) => !expectedIds.has(id)) ||
    hasAudio !== (report.file === "scratch.wav") ||
    hasAudio === (report.status === "missing")
  ) {
    throw new Error("Frozen stage soundtrack does not agree with the audio render report");
  }
  const ffmpeg = findFfmpeg();
  if (!ffmpeg) throw new Error("ffmpeg-unavailable");
  const video = join(dir, "reconstruction.mp4"),
    still = join(dir, "first-frame.png");
  const args = ["-hide_banner", "-v", "error", "-nostdin", "-n"];
  const options = { windowsHide: true, timeout: 180_000, maxBuffer: 1024 * 1024 };
  check();
  if (hasAudio) {
    const mix = join(dir, "scratch.wav");
    await verifyPrevisAudio(mix, document.frameCount / document.fps);
    await run(
      ffmpeg,
      [
        ...args,
        "-i",
        silentVideo,
        "-i",
        mix,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        video,
      ],
      options,
    );
  } else {
    await copyFile(silentVideo, video);
  }
  check();
  await verifyPrevisVideo(video, { ...job.settings, frames: document.frameCount });
  await run(
    ffmpeg,
    [...args, "-i", video, "-map", "0:v:0", "-frames:v", "1", "-an", "-pix_fmt", "rgb24", "-c:v", "png", still],
    options,
  );
  const stillSize = (await stat(still)).size;
  if (stillSize > Math.max(1 << 20, job.settings.width * job.settings.height * 8))
    throw new Error("Unexpected reconstruction still size");
  validatePng(await readFile(still), job.settings.width, job.settings.height);
  await writeFile(
    join(dir, "prompts.json"),
    JSON.stringify(
      {
        ...document,
        projectId: job.projectId,
        nodeId: job.nodeId,
        sourceHead: job.head,
        media: {
          video: "reconstruction.mp4",
          firstFrame: "first-frame.png",
          width: job.settings.width,
          height: job.settings.height,
        },
        audio: {
          status: hasAudio ? "included" : "silent",
          renderedClipIds: report.renderedClipIds,
          mutedClipIds: report.mutedClipIds,
          unvoicedClips: report.missing,
        },
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  await writeFile(join(dir, "prompts.srt"), srt, { flag: "wx" });
  try {
    await archiveFiles(
      dir,
      ["reconstruction.mp4", "first-frame.png", "prompts.json", "prompts.srt"],
      destination,
      check,
    );
    check();
    return destination;
  } catch (error) {
    await rm(destination, { force: true });
    throw error;
  }
}
