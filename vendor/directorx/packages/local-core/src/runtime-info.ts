import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Where an open project advertises its agent socket, for `dx mcp` and outside agents to find it. */
export interface RuntimeInfo {
  projectId: string;
  projectDir: string;
  title: string;
  socketPath: string;
  /** For outside agents (`dx mcp-config`): the catalog's integration role. */
  integrationToken: string;
  /** For Director turns started from the terminal (`dx agent`). The file is 0600: your account only. */
  directorToken: string;
  pid: number;
  startedAt: string;
}

export function runtimeDir(): string {
  return process.env["DX_RUNTIME_DIR"] ?? join(homedir(), ".directorx", "runtime");
}

export function listRuntimes(): RuntimeInfo[] {
  try {
    return readdirSync(runtimeDir())
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(join(runtimeDir(), f), "utf8")) as RuntimeInfo)
      .filter((r) => isAlive(r.pid));
  } catch {
    return [];
  }
}

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}
