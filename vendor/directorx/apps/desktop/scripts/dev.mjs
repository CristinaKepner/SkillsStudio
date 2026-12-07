#!/usr/bin/env node
/**
 * Development: esbuild watches main, preload, the core host, the MCP server and the CLI; Vite serves the
 * renderer with hot reload; Electron loads it from DX_RENDERER_URL. Restart this script after changing
 * main or the core host (the renderer reloads by itself).
 * Usage: npm run dev   (from the repo root or apps/desktop)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const watcher = spawn(process.execPath, [join(app, "scripts/build.mjs"), "--watch"], { cwd: app, stdio: "inherit" });

const { createServer } = await import("vite");
const server = await createServer({ configFile: join(app, "vite.config.ts") });
await server.listen();
const url = server.resolvedUrls?.local[0] ?? "http://localhost:5173/";
console.log(`[dev] renderer at ${url}`);

// Give esbuild a moment to write the first bundles.
await new Promise((r) => setTimeout(r, 1500));
const electron = require("electron");
const child = spawn(electron, [app], { cwd: app, stdio: "inherit", env: { ...process.env, DX_RENDERER_URL: url } });

const stop = async () => {
  watcher.kill();
  await server.close();
  process.exit(0);
};
child.on("exit", () => void stop());
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    child.kill();
    void stop();
  });
}
