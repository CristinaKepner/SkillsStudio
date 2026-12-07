#!/usr/bin/env node
/**
 * Check that a package starts: open the packaged app with a throwaway profile and projects folder, wait for its home
 * screen, close it; then run the Director's tools (out/mcp-server.mjs) with the packaged app as Node, as a Director
 * turn does, and expect their answer that no project is open.
 * Usage: node scripts/smoke.mjs [the app's executable]
 *   Without a path: the unpacked app that `npm run package` left in release/dist/ for this machine.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron } from "playwright-core";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(app, "release/dist");
const unpacked = {
  darwin: join(dist, process.arch === "arm64" ? "mac-arm64" : "mac", "DirectorX.app/Contents/MacOS/DirectorX"),
  win32: join(dist, process.arch === "arm64" ? "win-arm64-unpacked" : "win-unpacked", "DirectorX.exe"),
};
const exe = process.argv[2] ?? unpacked[process.platform];
if (!exe || !existsSync(exe)) {
  console.error(`[smoke] no packaged app at ${exe ?? dist}: run npm run package first`);
  process.exit(1);
}
const out = process.platform === "darwin" ? join(dirname(exe), "../Resources/app/out") : join(dirname(exe), "resources/app/out");

const home = mkdtempSync(join(tmpdir(), "dx-smoke-"));
const env = {
  ...process.env,
  DX_USER_DATA: join(home, "profile"),
  DX_PROJECTS_HOME: join(home, "projects"),
  DX_RUNTIME_DIR: join(home, "runtime"),
  ARK_API_KEY: "",
  HF_TOKEN: "",
  MOSS_API_KEY: "",
};
try {
  const electronApp = await _electron.launch({ executablePath: exe, env, timeout: 60_000 });
  const errors = [];
  try {
    const page = await electronApp.firstWindow();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.locator(".home-card").waitFor({ timeout: 30_000 });
    console.log(`[smoke] ${exe}: the home screen opened`);
  } finally {
    await electronApp.close();
  }
  assert.deepEqual(errors, [], "no script errors in the window");

  const tools = spawnSync(exe, [join(out, "mcp-server.mjs"), "--project", join(home, "none")], {
    env: { ...env, ELECTRON_RUN_AS_NODE: "1" },
    encoding: "utf8",
    timeout: 30_000,
  });
  assert.equal(tools.status, 2, `the Director's tools exit with 2 when no project is open (got ${tools.status}: ${tools.stderr})`);
  assert.match(tools.stderr, /no open project found/);
  console.log("[smoke] the Director's tools start with the packaged app as Node");
} finally {
  rmSync(home, { recursive: true, force: true });
}
