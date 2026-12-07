import { accessSync, constants, readFileSync, statSync } from "node:fs";
import { homedir, platform } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";

export type MediaTool = "ffmpeg" | "ffprobe";

export function mediaToolFile(name: MediaTool): string {
  return platform() === "win32" ? name + ".exe" : name;
}

export function userMediaToolsDir(env: NodeJS.ProcessEnv = process.env): string {
  const home = homedir();
  if (platform() === "darwin") return join(home, "Library", "Application Support", "DirectorX", "tools");
  if (platform() === "win32") return join(env["LOCALAPPDATA"] || join(home, "AppData", "Local"), "DirectorX", "tools");
  return join(env["XDG_DATA_HOME"] || join(home, ".local", "share"), "DirectorX", "tools");
}

export function isMediaExecutable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

/** Only fully installed pairs can be selected. Each version has its own immutable directory. */
export function managedMediaToolsDir(userDir: string): string | undefined {
  const managed = join(userDir, "managed");
  try {
    const { directory } = JSON.parse(readFileSync(join(managed, "current.json"), "utf8"));
    if (typeof directory !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(directory)) return;
    const active = join(managed, directory);
    if (isMediaExecutable(join(active, mediaToolFile("ffmpeg"))) && isMediaExecutable(join(active, mediaToolFile("ffprobe")))) return active;
  } catch {
    // A first install or interrupted marker write can be repaired at startup.
  }
}

export function mediaToolCandidates(name: MediaTool, env: NodeJS.ProcessEnv, userDir = userMediaToolsDir(env)): string[] {
  const exe = mediaToolFile(name);
  const override = env[name === "ffmpeg" ? "DX_FFMPEG" : "DX_FFPROBE"];
  const sibling = env[name === "ffmpeg" ? "DX_FFPROBE" : "DX_FFMPEG"];
  const path = env["PATH"] ?? env["Path"] ?? "";
  const dirs = [managedMediaToolsDir(userDir), ...path.split(delimiter).map(p => p.replace(/^"|"$/g, "")), userDir];
  if (platform() !== "win32") dirs.push("/opt/homebrew/bin", "/usr/local/bin", "/usr/bin");
  const candidates = [override, sibling && join(dirname(sibling), exe), ...dirs.flatMap(dir => dir ? [join(dir, exe)] : [])];
  return [...new Set(candidates.flatMap(file => file ? [resolve(file)] : []))];
}

export function findMediaTool(name: MediaTool, env: NodeJS.ProcessEnv = process.env): string | null {
  return mediaToolCandidates(name, env).find(isMediaExecutable) ?? null;
}

export const findFfprobe = (): string | null => findMediaTool("ffprobe");
export const findFfmpeg = (): string | null => findMediaTool("ffmpeg");
