import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chmod, mkdir, mkdtemp, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import {
  isMediaExecutable, managedMediaToolsDir, mediaToolCandidates, mediaToolFile, userMediaToolsDir, type MediaTool,
} from "@dx/local-core";

const run = promisify(execFile);
const tools = ["ffmpeg", "ffprobe"] as const;
type ToolPaths = Record<MediaTool, string>;
type Result = ToolPaths & { provisioned: boolean };
interface Options {
  provision: (emptyTempDir: string) => Promise<void>;
  userToolsDir?: string;
  env?: NodeJS.ProcessEnv;
}
const pending = new Map<string, Promise<Result>>();

async function verifyTool(name: MediaTool, file: string): Promise<void> {
  const options = { encoding: "utf8", timeout: 8_000, maxBuffer: 2 * 1024 * 1024, windowsHide: true } as const;
  const { stdout } = await run(file, ["-version"], options);
  // Some releases use a Git tag, e.g. "ffprobe version n4.4.1".
  const version = /^(ffmpeg|ffprobe) version n?(\d+)(?:\.(\d+))?(?=[.\s+-]|$)/im.exec(stdout);
  if (!version || version[1] !== name || Number(version[2]) < 4 || (Number(version[2]) === 4 && Number(version[3] ?? 0) < 4))
    throw new Error(`${file} requires ${name} 4.4 or newer`);
  if (name === "ffmpeg") {
    const encoders = await run(file, ["-hide_banner", "-encoders"], options);
    if (!/^\s*V\S{5}\s+libx264\s/m.test(encoders.stdout)) throw new Error(`${file} has no libx264 encoder`);
  }
}

async function existingTool(name: MediaTool, env: NodeJS.ProcessEnv, userDir: string): Promise<string | undefined> {
  for (const file of mediaToolCandidates(name, env, userDir)) {
    if (!isMediaExecutable(file)) continue;
    try {
      await verifyTool(name, file);
      return file;
    } catch {
      // A stale override, an older PATH tool or a mismatched architecture cannot be used for export.
    }
  }
}

async function verifyPair(dir: string): Promise<ToolPaths> {
  const pair = { ffmpeg: join(dir, mediaToolFile("ffmpeg")), ffprobe: join(dir, mediaToolFile("ffprobe")) };
  for (const name of tools) await verifyTool(name, pair[name]);
  return pair;
}

/** The installer and a separately launched app can overlap. The OS releases the SQLite lock on process exit. */
async function takeInstallLock(managed: string): Promise<DatabaseSync> {
  const db = new DatabaseSync(join(managed, ".setup-lock.sqlite"));
  const deadline = Date.now() + 15 * 60_000;
  try {
    db.exec("PRAGMA busy_timeout = 0");
    for (;;) {
      try { db.exec("BEGIN IMMEDIATE"); return db; }
      catch (error) {
        if ((error as { errcode?: number }).errcode !== 5) throw error; // SQLITE_BUSY
        if (Date.now() >= deadline) throw new Error("Timed out waiting for another media tool installation");
        await delay(250);
      }
    }
  } catch (error) {
    db.close();
    throw error;
  }
}

async function installPair(managed: string, provision: Options["provision"]): Promise<Result> {
  // The lock covers all writers. A crashed download can safely be discarded before retrying.
  for (const entry of await readdir(managed, { withFileTypes: true })) {
    if (entry.isDirectory() && /^\.prepare-[a-z0-9]{6}$/i.test(entry.name)) {
      await rm(join(managed, entry.name), { recursive: true, force: true });
    }
  }
  const stage = await mkdtemp(join(managed, ".prepare-"));
  const directory = randomUUID();
  const target = join(managed, directory);
  const marker = join(managed, "." + directory + ".json");
  let moved = false;
  let published = false;
  try {
    await provision(stage);
    for (const name of tools) await chmod(join(stage, mediaToolFile(name)), 0o700);
    await verifyPair(stage);

    await rename(stage, target);
    moved = true;
    await writeFile(marker, JSON.stringify({ directory }), { flag: "wx", mode: 0o600 });
    await rename(marker, join(managed, "current.json"));
    published = true;
    return { ffmpeg: join(target, mediaToolFile("ffmpeg")), ffprobe: join(target, mediaToolFile("ffprobe")), provisioned: true };
  } finally {
    // A concurrent reader may already be running the previous version. Only discard our own unpublished files.
    if (!published) {
      await rm(moved ? target : stage, { recursive: true, force: true });
      await rm(marker, { force: true });
    }
  }
}

async function setup(userDir: string, env: NodeJS.ProcessEnv, provision: Options["provision"]): Promise<Result> {
  const activeAtStart = managedMediaToolsDir(userDir);
  const [ffmpeg, ffprobe] = await Promise.all(tools.map(name => existingTool(name, env, userDir)));
  if (ffmpeg && ffprobe) return { ffmpeg, ffprobe, provisioned: false };

  const managed = join(userDir, "managed");
  await mkdir(managed, { recursive: true, mode: 0o700 });
  const lock = await takeInstallLock(managed);
  try {
    const active = managedMediaToolsDir(userDir);
    if (active && active !== activeAtStart) {
      try { return { ...await verifyPair(active), provisioned: false }; }
      catch { /* Repair a damaged pair under the same lock. */ }
    }
    return await installPair(managed, provision);
  } finally {
    lock.close();
  }
}

/** All launchers in this process share one setup; failed attempts can be retried. */
export function ensureMediaTools({ provision, env = process.env, userToolsDir = userMediaToolsDir(env) }: Options): Promise<Result> {
  const userDir = resolve(userToolsDir);
  const current = pending.get(userDir);
  if (current) return current;
  const task = setup(userDir, env, provision).finally(() => pending.delete(userDir));
  pending.set(userDir, task);
  return task;
}
