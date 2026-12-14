import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import type { RuntimeId } from "./activity";
import { runtimeCommand } from "./launch";

const run = promisify(execFile);

/**
 * Find the agent runtimes installed on this machine. Electron apps launched from the Dock do not inherit
 * the shell's PATH, so the usual install locations are searched as well.
 */

export interface RuntimeInfo {
  id: RuntimeId;
  label: string;
  path: string | null;
  version: string | null;
  available: boolean;
  note: string | null;
}

const CANDIDATES: Record<RuntimeId, { bin: string; label: string; extra: string[] }> = {
  "claude-code": {
    bin: "claude",
    label: "Claude Code",
    extra: [join(homedir(), ".local/bin/claude"), join(homedir(), ".claude/local/claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude"],
  },
  codex: {
    bin: "codex",
    label: "Codex",
    extra: ["/opt/homebrew/bin/codex", "/usr/local/bin/codex", join(homedir(), ".local/bin/codex")],
  },
};

/** App-bundled native CLIs remain available when Finder supplies only the system PATH. */
function macCodexCandidates(): string[] {
  return ["/Applications", join(homedir(), "Applications"), join(homedir(), "Desktop")].flatMap(directory =>
    ["Codex.app", "ChatGPT.app"].flatMap(name => {
      const resources = join(directory, name, "Contents", "Resources");
      return [join(resources, "codex-cli", "CodexCLI.app", "Contents", "MacOS", "codex"), join(resources, "codex")];
    }));
}

export function searchPath(): string {
  const parts = (process.env["PATH"] ?? "").split(delimiter).filter(Boolean);
  const appData = process.env["APPDATA"];
  const localAppData = process.env["LOCALAPPDATA"];
  const extra = process.platform === "win32" ? [
    ...(appData ? [join(appData, "npm")] : []),
    ...(localAppData ? [join(localAppData, "Programs", "OpenAI", "Codex", "bin"), join(localAppData, "Microsoft", "WindowsApps")] : []),
  ] : ["/opt/homebrew/bin", "/usr/local/bin", join(homedir(), ".local/bin"), "/usr/bin", "/bin"];
  return [...new Set([...parts, ...extra])].join(delimiter);
}

function windowsCandidates(dir: string, bin: string): string[] {
  const native = join(dir, `${bin}.exe`);
  const arch = process.arch;
  if (bin !== "codex" || (arch !== "x64" && arch !== "arm64")) return [native];

  // npm also puts shell and cmd shims on PATH. Resolve the native executable they wrap.
  const openai = join(dir, "node_modules", "@openai");
  const codex = join(openai, "codex");
  const optional = `codex-win32-${arch}`;
  const target = arch === "arm64" ? "aarch64-pc-windows-msvc" : "x86_64-pc-windows-msvc";
  return [
    native,
    ...[join(codex, "node_modules", "@openai", optional), join(openai, optional), codex]
      .map((root) => join(root, "vendor", target, "bin", "codex.exe")),
  ];
}

export async function detectRuntime(id: RuntimeId): Promise<RuntimeInfo> {
  const c = CANDIDATES[id];
  const override = process.env[id === "claude-code" ? "DX_CLAUDE_BIN" : "DX_CODEX_BIN"];
  const pathEnv = searchPath();
  const dirs = pathEnv.split(delimiter).filter(Boolean);
  const candidates = override && existsSync(override) ? [override] : process.platform === "win32"
    // Direct PATH executables win over the native binary hidden behind an earlier npm shim.
    ? [...dirs.map((dir) => join(dir, `${c.bin}.exe`)), ...dirs.flatMap((dir) => windowsCandidates(dir, c.bin))]
    : [...dirs.map((dir) => join(dir, c.bin)), ...c.extra,
      ...(process.platform === "darwin" && id === "codex" ? macCodexCandidates() : [])];
  let failure: RuntimeInfo | undefined;
  for (const path of new Set(candidates)) {
    if (!existsSync(path)) continue;
    try {
      const launch = runtimeCommand(path, ["--version"]);
      const { stdout } = await run(launch.executable, launch.args, { timeout: 15_000, windowsHide: true, env: { ...process.env, PATH: pathEnv, ...launch.env } });
      const version = stdout.trim().split("\n")[0]?.slice(0, 80) ?? null;
      return { id, label: c.label, path, version, available: true, note: null };
    } catch (err) {
      failure ??= { id, label: c.label, path, version: null, available: false, note: `${c.label} did not start: ${(err as Error).message.slice(0, 160)}` };
    }
  }
  return failure ?? { id, label: c.label, path: null, version: null, available: false, note: `${c.label} is not installed (looked for \`${c.bin}\`).` };
}

export async function detectRuntimes(): Promise<RuntimeInfo[]> {
  return Promise.all((["claude-code", "codex"] as RuntimeId[]).map(detectRuntime));
}
