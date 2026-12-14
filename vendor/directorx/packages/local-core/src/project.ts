import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DxError } from "@dx/contracts";

/**
 * A project is a folder (Reel 07.4, "On disk"):
 *
 *   <name>.dxproj/
 *   ├─ project.json   id, format, recipe pin: bootstrap metadata; the log is the authority
 *   ├─ events.db      SQLite: the append-only event log, snapshots, runs, the asset index
 *   ├─ assets/        content-addressed media, assets/<2 hex>/<sha256>.<ext>
 *   └─ exports/       finished files (and, from P0, their manifests)
 *
 * Credentials never live here (R-P4). A lock file keeps a second process from writing the same log.
 */

export interface ProjectFile {
  format: "directorx.project/1";
  projectId: string;
  title: string;
  createdAt: string;
  recipePin: string;
}

export function projectPaths(dir: string) {
  return {
    dir,
    file: join(dir, "project.json"),
    db: join(dir, "events.db"),
    assets: join(dir, "assets"),
    exports: join(dir, "exports"),
    lock: join(dir, ".writer.lock"),
  };
}

export function readProjectFile(dir: string): ProjectFile {
  const p = projectPaths(dir);
  if (!existsSync(p.file)) throw new DxError("not.found", { reason: "not-a-project", dir });
  const j = JSON.parse(readFileSync(p.file, "utf8")) as ProjectFile;
  if (j.format !== "directorx.project/1") throw new DxError("input.invalid", { reason: "unknown-format", format: String(j.format) });
  return j;
}

export function writeProjectFile(dir: string, f: ProjectFile): void {
  const p = projectPaths(dir);
  mkdirSync(p.assets, { recursive: true });
  mkdirSync(p.exports, { recursive: true });
  writeFileSync(p.file, JSON.stringify(f, null, 2) + "\n");
}

/** One writer per project: an exclusive lock file holding the writer's pid; stale locks are reclaimed. */
export function acquireWriterLock(dir: string, owner: string): () => void {
  const { lock } = projectPaths(dir);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(lock, "wx");
      writeFileSync(fd, JSON.stringify({ pid: process.pid, owner, at: new Date().toISOString() }));
      closeSync(fd);
      return () => rmSync(lock, { force: true });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      const holder = safeJson(lock);
      if (holder && typeof holder.pid === "number" && holder.pid !== process.pid && isAlive(holder.pid))
        throw new DxError("state.stale", { reason: "project-open-elsewhere", owner: String(holder.owner ?? ""), pid: holder.pid });
      rmSync(lock, { force: true });
    }
  }
  throw new DxError("system", { reason: "lock-failed" });
}

function safeJson(path: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}
