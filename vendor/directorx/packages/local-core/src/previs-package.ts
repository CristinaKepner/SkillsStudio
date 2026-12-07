import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, open, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { prepareLegacyScene } from "./legacy-props";
import { buildStructuredExport, resolveProgramRange } from "@dx/previs";
import type { Core } from "./core";
import type { PrevisJob } from "./previs-jobs";

/** Validate the actual PCM output, not merely an audio filename or a decoder's nominal duration. */
export async function verifyPrevisAudio(file: string, durationSeconds: number): Promise<void> {
  const handle = await open(file, "r");
  try {
    const size = (await handle.stat()).size;
    const header = Buffer.alloc(12); await handle.read(header, 0, 12, 0);
    if (header.toString("ascii", 0, 4) !== "RIFF" || header.toString("ascii", 8, 12) !== "WAVE" || header.readUInt32LE(4) + 8 !== size)
      throw new Error("previs-audio-invalid-riff");
    let position = 12, format = false, frames = -1;
    while (position + 8 <= size) {
      const chunk = Buffer.alloc(8); await handle.read(chunk, 0, 8, position);
      const bytes = chunk.readUInt32LE(4), id = chunk.toString("ascii", 0, 4);
      if (position + 8 + bytes > size) throw new Error("previs-audio-truncated");
      if (id === "fmt ") {
        if (bytes < 16) throw new Error("previs-audio-invalid-format");
        const fmt = Buffer.alloc(16); await handle.read(fmt, 0, 16, position + 8);
        format = fmt.readUInt16LE(0) === 1 && fmt.readUInt16LE(2) === 2 && fmt.readUInt32LE(4) === 48_000
          && fmt.readUInt32LE(8) === 192_000 && fmt.readUInt16LE(12) === 4 && fmt.readUInt16LE(14) === 16;
      } else if (id === "data") frames = bytes / 4;
      position += 8 + bytes + (bytes % 2);
    }
    if (!format || frames !== Math.round(durationSeconds * 48_000)) throw new Error("previs-audio-format-or-duration-mismatch");
  } finally { await handle.close(); }
}

export interface PrevisPackageReport {
  schema: "moss.previs.package-report/1";
  media: {
    proxy_video: { status: "available" | "missing"; path: string | null };
    scratch_audio: { status: "available" | "partial" | "missing"; path: string | null };
  };
  local_edit: { status: string; path: string | null; baseline_head: string | null; baseline_revision: number | null };
  missing: Array<{ field: string; status: string; reason: string; objectId?: string; clipId?: string; hash?: string; path?: string }>;
}

export interface PrevisProxyReport {
  schema: "moss.previs-proxy/1";
  status: "available" | "missing";
  file?: string;
  reason?: "scene-mesh-unavailable";
  missing: Array<{ assetId: string; hash: string; reason: string }>;
}

/** Only a scoped renderer report can explain an intentionally omitted proxy. Other failures remain fatal. */
export async function readPrevisProxyReport(proxyFile: string, job: PrevisJob): Promise<PrevisProxyReport> {
  let text: string;
  try { text = await readFile(join(dirname(proxyFile), "proxy-export.json"), "utf8"); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { schema: "moss.previs-proxy/1", status: "available", file: "whitebox.mp4", missing: [] };
    throw error;
  }
  const value = JSON.parse(text) as Partial<PrevisProxyReport>;
  if (value.schema !== "moss.previs-proxy/1" || !["available", "missing"].includes(value.status ?? "") || !Array.isArray(value.missing))
    throw new Error("previs-proxy-report-invalid");
  if (value.status === "available") {
    if (value.missing.length) throw new Error("previs-proxy-report-invalid");
    return { schema: value.schema, status: "available", file: "whitebox.mp4", missing: [] };
  }
  if (value.reason !== "scene-mesh-unavailable" || !value.missing.length
    || value.missing.length > (job.scene.meshAssets?.length ?? 0)
    || new Set(value.missing.map(item => item.assetId)).size !== value.missing.length
    || value.missing.some(item => !job.scene.meshAssets?.some(asset => asset.id === item.assetId && asset.hash === item.hash)
      || typeof item.reason !== "string" || item.reason.length > 500)) throw new Error("previs-proxy-report-outside-job-scope");
  return { schema: value.schema, status: "missing", reason: value.reason,
    missing: value.missing.map(item => ({ assetId: item.assetId, hash: item.hash, reason: item.reason })) };
}

async function digest(file: string): Promise<{ sha256: string; bytes: number }> {
  const hash = createHash("sha256"); let bytes = 0;
  for await (const chunk of createReadStream(file)) { hash.update(chunk); bytes += chunk.length; }
  return { sha256: hash.digest("hex"), bytes };
}

/** Writes only portable paths into a fresh staging directory. Publication is owned by the job transaction. */
export async function writeStructuredPackage(core: Core, job: PrevisJob, proxyFile: string, output: string, check: () => void, proxyReport: PrevisProxyReport = { schema: "moss.previs-proxy/1", status: "available", file: "whitebox.mp4", missing: [] }) {
  const range = resolveProgramRange(job.scene, job.range, job.settings.fps);
  await Promise.all([prepareLegacyScene(job.scene), prepareLegacyScene(job.baselineScene)]);
  const built = buildStructuredExport(job.scene, {
    namespace: `${job.projectId}:${job.nodeId}:${job.sceneId}:${job.head}`,
    ...job.settings, range,
    ...(job.baselineScene ? { baselineScene: job.baselineScene, edit: {
      startUs: Math.round(range.startFrame * 1e6 / job.settings.fps), endUs: Math.round(range.endFrame * 1e6 / job.settings.fps),
      baselineHead: job.baselineHead, currentHead: job.head, intervalSource: "export_range" as const,
    } } : {}),
    checkCancelled: check,
  });
  const manifest = JSON.parse(built.files["manifest.json"]!) as Record<string, any>;
  delete built.files["manifest.json"];
  const inventory: Array<{ path: string; sha256: string; bytes: number }> = [];
  const missing: Array<Record<string, unknown>> = built.missing.map(item => ({ ...item }));
  const target = (path: string) => {
    const result = resolve(output, path);
    if (path.includes("\\") || !result.startsWith(resolve(output) + sep)) throw new Error("unsafe-package-path");
    return result;
  };
  const add = async (path: string, source: { text: string } | { file: string }) => {
    check(); const file = target(path); await mkdir(dirname(file), { recursive: true });
    if ("text" in source) await writeFile(file, source.text, { flag: "wx" });
    else await copyFile(source.file, file);
    check(); inventory.push({ path, ...await digest(file) });
  };
  for (const [path, text] of Object.entries(built.files)) await add(path, { text });
  const resources: Array<Record<string, unknown>> = [];
  for (const resource of built.resources.audio) {
    check(); const path = core.assetPath(resource.hash);
    let checksum: { sha256: string; bytes: number };
    try {
      if (!path || core.assetInfo(resource.hash)?.mediaType !== "audio") throw new Error("audio_source_unavailable");
      checksum = await digest(path);
      if (`sha256:${checksum.sha256}` !== resource.hash) throw new Error("audio_source_hash_mismatch");
    } catch (error) {
      check(); const item = { ...resource, status: "missing", reason: error instanceof Error && error.message === "audio_source_hash_mismatch"
        ? error.message : "audio_source_unavailable" };
      resources.push(item); missing.push({ field: resource.path, ...item }); continue;
    }
    // Destination write failures must fail the job, never masquerade as missing source data.
    await add(resource.path, { file: path! });
    resources.push({ ...resource, status: "available", ...checksum });
  }
  for (const resource of built.resources.meshes) {
    try { core.stageMeshes.read(resource.hash); }
    catch {
      check(); const item = { ...resource, status: "missing", reason: "mesh_source_unavailable_or_invalid" };
      resources.push(item); missing.push({ field: resource.path, ...item }); continue;
    }
    await add(resource.path, { file: core.stageMeshes.path(resource.hash) });
    resources.push({ ...resource, status: "available" });
  }
  if (proxyReport.status === "available") await add("proxy.mp4", { file: proxyFile });
  else missing.push({ field: "proxy_video", status: "missing", reason: proxyReport.reason, missing_meshes: proxyReport.missing });
  const portableProxyReport = { ...proxyReport, ...(proxyReport.file ? { file: "proxy.mp4" } : {}) };
  await add("proxy-export.json", { text: JSON.stringify(portableProxyReport, null, 2) + "\n" });
  const reportFile = join(dirname(proxyFile), "audio-export.json");
  let audio: Record<string, unknown> = { status: "missing", reason: "audio-render-report-unavailable" };
  try { audio = JSON.parse(await readFile(reportFile, "utf8")); }
  catch { /* Older executors cannot claim an audio mix without its report. */ }
  if (audio.status === "available" || audio.status === "partial") {
    const scratch = join(dirname(proxyFile), "scratch.wav");
    await verifyPrevisAudio(scratch, (range.endFrame - range.startFrame) / job.settings.fps);
    await add("scratch_audio.wav", { file: scratch });
    audio.file = "scratch_audio.wav";
  } else missing.push({ field: "scratch_audio", reason: String(audio.reason ?? "no-renderable-audio"), status: "missing" });
  if (Array.isArray(audio.missing)) for (const item of audio.missing) missing.push({ field: "scratch_audio", ...item });
  await add("audio-export.json", { text: JSON.stringify(audio, null, 2) + "\n" });
  manifest.source.timeline_normalized_from_legacy = !!job.timelineNormalizedFromLegacy;
  manifest.data_semantics = manifest.provenance;
  manifest.provenance = { project_id: job.projectId, branch_id: job.branchId, node_id: job.nodeId, scene_id: job.sceneId,
    head: job.head, revision: job.revision, baseline_head: job.baselineHead ?? null, baseline_source: job.baselineSource ?? null };
  manifest.media = {
    proxy_video: { ...portableProxyReport, ...(proxyReport.status === "available" ? { path: "proxy.mp4", ...inventory.find(item => item.path === "proxy.mp4") } : { path: null }) },
    scratch_audio: { ...audio, ...(audio.file ? { path: "scratch_audio.wav", ...inventory.find(item => item.path === "scratch_audio.wav") } : {}) },
  };
  manifest.source_resources = manifest.resources; manifest.resources = resources; manifest.missing = missing; manifest.files = inventory;
  manifest.integrity = { algorithm: "sha256", coverage: "All payload files; manifest.json is intentionally excluded from its own digest list." };
  check(); await writeFile(target("manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
  const report: PrevisPackageReport = {
    schema: "moss.previs.package-report/1",
    media: {
      proxy_video: { status: proxyReport.status, path: proxyReport.status === "available" ? "proxy.mp4" : null },
      scratch_audio: { status: audio.status === "available" || audio.status === "partial" ? audio.status : "missing",
        path: audio.file ? "scratch_audio.wav" : null },
    },
    local_edit: { status: String(manifest.local_edit.status), path: manifest.local_edit.path ?? null,
      baseline_head: job.baselineHead ?? null, baseline_revision: job.baselineScene?.revision ?? null },
    missing: missing.map(item => ({ field: String(item.field ?? "unknown"), status: String(item.status ?? "missing"), reason: String(item.reason ?? "not_available"),
      ...(typeof item.objectId === "string" ? { objectId: item.objectId } : {}), ...(typeof item.clipId === "string" ? { clipId: item.clipId } : {}),
      ...(typeof item.hash === "string" ? { hash: item.hash } : {}), ...(typeof item.path === "string" ? { path: item.path } : {}),
    })),
  };
  return { summary: built.summary, report };
}
