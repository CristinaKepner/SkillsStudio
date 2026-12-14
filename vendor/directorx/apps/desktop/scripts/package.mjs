#!/usr/bin/env node
/**
 * Package DirectorX with electron-builder (electron-builder.yml):
 *   1. build the app into release/app/out/ (scripts/build.mjs with DX_BUILD_OUT), leaving out/ to a DirectorX that may
 *      be running from it, and drop the source maps;
 *   2. write release/app/package.json without dependencies: esbuild and Vite bundle everything the app runs, so the
 *      native ONNX dependencies are staged explicitly; electron-builder skips automatic collection (beforeBuild);
 *   3. run electron-builder on release/app/. The packages land in release/dist/, named for the build:
 *      DirectorX-<revision>+<summary>-build<YYYYMMDD>-<os>-<arch>.<ext>, the revision and summary from the branch
 *      (moss-create-app/<line>/<revision>+<summary>), the date in UTC. DX_BUILD_NAME overrides the part between.
 * Usage: node scripts/package.mjs [--mac|--win] [--arm64|--x64] [--dir]
 *   No platform: this machine's. No architecture: the ones electron-builder.yml lists. --dir: the unpacked app only,
 *   a quick check without installers.
 * Signing: with CSC_LINK (a certificate file or its base64) or CSC_NAME (a certificate in this Mac's keychain),
 * electron-builder signs the macOS app, and notarises it when APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD and APPLE_TEAM_ID
 * are set; WIN_CSC_LINK signs the Windows one. Without a certificate the macOS app is signed ad hoc (Apple silicon runs
 * no unsigned code) and the Windows one is not signed.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const stage = join(app, "release/app");
const require = createRequire(import.meta.url);

/** The build's name: the branch's <revision>+<summary> (or the branch and commit), then build and the date. */
function buildName() {
  if (process.env["DX_BUILD_NAME"]) return process.env["DX_BUILD_NAME"];
  const git = (...args) => execFileSync("git", args, { cwd: app, encoding: "utf8" }).trim();
  const branch = process.env["CI_COMMIT_REF_NAME"] || git("rev-parse", "--abbrev-ref", "HEAD");
  const last = branch.split("/").pop();
  const label = /^r\d+\+[a-z0-9-]+$/.test(last) ? last : `${last === "HEAD" ? "commit" : last.replace(/[^A-Za-z0-9.-]+/g, "-")}-${git("rev-parse", "--short", "HEAD")}`;
  return `${label}-build${new Date().toISOString().slice(0, 10).replaceAll("-", "")}`;
}
process.env["DX_BUILD_NAME"] = buildName();

const certificate = process.env["CSC_LINK"] || process.env["CSC_NAME"];
const options = {
  projectDir: app,
  publish: "never",
  config: { beforeBuild: async () => false, ...(certificate ? {} : { mac: { identity: "-", hardenedRuntime: false } }) },
};
for (const arg of process.argv.slice(2)) {
  if (["--mac", "--win", "--linux"].includes(arg)) options[arg.slice(2)] = [];
  else if (["--arm64", "--x64", "--universal", "--dir"].includes(arg)) options[arg.slice(2)] = true;
  else {
    console.error(`[package] unknown option ${arg}; use --mac, --win, --arm64, --x64, --dir`);
    process.exit(2);
  }
}

rmSync(stage, { recursive: true, force: true });
const built = spawnSync(process.execPath, [join(app, "scripts/build.mjs")], {
  cwd: app,
  stdio: "inherit",
  env: { ...process.env, DX_BUILD_OUT: join(stage, "out") },
});
if (built.status !== 0) process.exit(built.status ?? 1);
for (const f of readdirSync(join(stage, "out"), { recursive: true })) if (f.endsWith(".map")) rmSync(join(stage, "out", f));
const { name, productName, version, description, type, main } = JSON.parse(readFileSync(join(app, "package.json"), "utf8"));
writeFileSync(join(stage, "package.json"), `${JSON.stringify({ name, productName, version, description, type, main }, null, 2)}\n`);
copyFileSync(join(app, "THIRD_PARTY_NOTICES.md"), join(stage, "THIRD_PARTY_NOTICES.md"));
console.log(`[package] ${productName} ${version}, build ${process.env["DX_BUILD_NAME"]}, staged in ${stage}`);

await require("electron-builder").build(options);
