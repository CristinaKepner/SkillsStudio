import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { chmod, lstat, open, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import gpl from "./media-tools-GPL-3.0.txt" with { type: "text" };

const run = promisify(execFile);
const release = "8.1.3-2";
const project = "https://github.com/jellyfin/jellyfin-ffmpeg";
type ToolName = "ffmpeg" | "ffprobe";
const toolNames: ToolName[] = ["ffmpeg", "ffprobe"];
interface Distribution {
  suffix: string;
  mirror: string;
  bytes: number;
  sha256: string;
  binaries: Record<ToolName, string>;
}

// Release asset SHA-256 values from Jellyfin. File hashes cover the two regular
// executables extracted and checked from each of those same immutable archives.
const distributions: Readonly<Record<string, Distribution>> = {
  "darwin-arm64": {
    suffix: "macarm64-gpl.tar.xz", mirror: "macos/8.x/8.1.3-2/arm64", bytes: 32904768,
    sha256: "d898cc819e7c4e9219d6410ddbdaada0838f14bec6ff89e283639915394cb43f",
    binaries: { ffmpeg: "e953803964c1281b3821aedca2fb0e486c61aef107f950d3ffc24f632d994677", ffprobe: "521743b80d71cbbac90ffe18ce356430478d0dc1393c7cd6e92f35457b51bb92" },
  },
  "darwin-x64": {
    suffix: "mac64-gpl.tar.xz", mirror: "macos/8.x/8.1.3-2/x86_64", bytes: 38099916,
    sha256: "d394180f1155f84857544a48a99869f5741ccc50c5a1f73d2797429a2b326448",
    binaries: { ffmpeg: "bd74c78f153044e53b529071453f7c1e9f62abf28f2e8f3bdba3e6cc60ec7dc6", ffprobe: "83001cd73554e4da7b7141cb51143ee8251853788c801202d23dbf432861b39f" },
  },
  "win32-x64": {
    suffix: "win64-clang-gpl.zip", mirror: "windows/8.x/8.1.3-2/win64", bytes: 68466554,
    sha256: "b65dd5011a80b5abec08bd559489cf188217238c8e38b5bf553504c974f5694d",
    binaries: { ffmpeg: "90a67fc4bf07bbf4a996d890bd94ba09f38550abacb3b425c3bb0b7ba9933421", ffprobe: "4af976137fae454a33c67f32b297621ed921f4ae418754e14bf6c53b5e99105c" },
  },
};

async function downloadArchive(url: string, file: string, distribution: Distribution): Promise<void> {
  const controller = new AbortController();
  const connectTimer = setTimeout(() => controller.abort(), 12_000);
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10 * 60_000)]);
  try {
    const response = await fetch(url, { signal, credentials: "omit" });
    clearTimeout(connectTimer);
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    const output = await open(file, "wx", 0o600);
    const hash = createHash("sha256");
    const idleTimer = setTimeout(() => controller.abort(), 30_000);
    let bytes = 0;
    try {
      const reader = response.body.getReader();
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        idleTimer.refresh();
        bytes += chunk.value.byteLength;
        if (bytes > distribution.bytes) throw new Error("Media tool archive exceeds its pinned size");
        hash.update(chunk.value);
        await output.writeFile(chunk.value);
      }
      if (bytes !== distribution.bytes || hash.digest("hex") !== distribution.sha256)
        throw new Error("Media tool archive checksum mismatch");
    } finally { clearTimeout(idleTimer); await output.close(); }
  } finally { clearTimeout(connectTimer); controller.abort(); }
}

/** The caller owns the empty private staging directory and atomically publishes it after an execution check. */
export async function downloadMediaTools(destDir: string): Promise<void> {
  const distribution = distributions[`${process.platform}-${process.arch}`];
  if (!distribution) throw new Error(`No FFmpeg download for ${process.platform}/${process.arch}`);
  if (!(await lstat(destDir)).isDirectory() || (await readdir(destDir)).length)
    throw new Error("FFmpeg download requires an empty staging directory");
  const name = `jellyfin-ffmpeg_${release}_portable_${distribution.suffix}`;
  const archive = join(destDir, name);
  const urls = [`${project}/releases/download/v${release}/${name}`,
    `https://repo.jellyfin.org/files/ffmpeg/${distribution.mirror}/${name}`];
  const errors: string[] = [];
  for (const url of urls) {
    try { await downloadArchive(url, archive, distribution); break; }
    catch (error) {
      await unlink(archive).catch((e: NodeJS.ErrnoException) => { if (e.code !== "ENOENT") throw e; });
      errors.push(`${new URL(url).hostname}: ${error instanceof Error ? error.message : error}`);
      if (errors.length === urls.length) throw new Error(`FFmpeg download failed (${errors.join(", ")})`);
    }
  }

  const windows = process.platform === "win32";
  const names = toolNames.map(tool => tool + (windows ? ".exe" : ""));
  const tar = windows ? join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "/usr/bin/tar";
  const options = { windowsHide: true, timeout: 120_000, maxBuffer: 64 * 1024, encoding: "utf8" } as const;
  const { stdout } = await run(tar, ["-tvf", archive], options);
  const rows = stdout.trim().split(/\r?\n/);
  if (rows.length !== names.length || !names.every(n => rows.filter(r => r.startsWith("-") && r.endsWith(" " + n)).length === 1))
    throw new Error("Unexpected file or link in the FFmpeg distribution");
  await run(tar, ["-xf", archive, "-C", destDir, "--", ...names], options);
  await unlink(archive);
  for (const [i, tool] of toolNames.entries()) {
    const path = join(destDir, names[i]!);
    if (!(await lstat(path)).isFile()) throw new Error(`Expected a regular ${tool} executable`);
    const hash = createHash("sha256");
    for await (const data of createReadStream(path)) hash.update(data);
    if (hash.digest("hex") !== distribution.binaries[tool]) throw new Error(`${tool} checksum mismatch`);
    await chmod(path, 0o700);
  }
  await writeFile(join(destDir, "COPYING.GPLv3"), gpl, { flag: "wx" });
  await writeFile(join(destDir, "SOURCE.txt"), [
    `Jellyfin-FFmpeg ${release} (FFmpeg and FFprobe), GPL version 3 or later.`,
    "Copyright the FFmpeg developers and contributors. Includes the x264 encoder.",
    `Distribution: ${urls[0]}`, `SHA-256: ${distribution.sha256}`,
    `Source and build recipes: ${project}/tree/v${release}`, "x264 source: https://code.videolan.org/videolan/x264", "",
  ].join("\n"), { flag: "wx" });
}
