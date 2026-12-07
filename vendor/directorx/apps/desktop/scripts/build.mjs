#!/usr/bin/env node
/**
 * Build everything the app runs into apps/desktop/out/:
 *   main.cjs        Electron main (window, menu, the typed bridge, keychain, Director turns)
 *   preload.cjs     the renderer's only door: a typed contextBridge API (no raw ipcRenderer)
 *   core-host.cjs   the utility process: the core (single writer), executor and agent socket
 *   mcp-server.mjs  the canvas tools over MCP (spawned by Claude Code / Codex, or added by hand)
 *   cli.mjs         dx, from the terminal
 *   renderer/       the React canvas (Vite)
 * Usage: node scripts/build.mjs [--watch] [--no-renderer]
 * DX_BUILD_OUT puts the build somewhere else (r44): a copy to test with while a DirectorX runs from out/, whose Director
 * turns start the MCP server from there.
 */
import { execFileSync } from "node:child_process";
import { build, context } from "esbuild";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(app, "../..");
const out = process.env.DX_BUILD_OUT ?? join(app, "out");
const watch = process.argv.includes("--watch");
const skipRenderer = process.argv.includes("--no-renderer");
mkdirSync(out, { recursive: true });
// Native ONNX inference runs in an isolated worker. Stage its runtime for both local and packaged builds.
const nativeRequire = createRequire(join(app, "package.json"));
function nativePackageRoot(name) {
  let directory = dirname(nativeRequire.resolve(name));
  while (directory !== dirname(directory)) {
    const manifest = join(directory, "package.json");
    if (existsSync(manifest) && JSON.parse(readFileSync(manifest, "utf8")).name === name) return directory;
    directory = dirname(directory);
  }
  throw new Error(`Cannot locate native runtime package ${name}`);
}
for (const name of ["onnxruntime-node", "onnxruntime-common"]) {
  const source = nativePackageRoot(name), destination = join(out, "node_modules", name);
  rmSync(destination, { recursive: true, force: true });
  mkdirSync(destination, { recursive: true });
  for (const part of ["package.json", "dist", "bin", "README.md", "LICENSE"])
    if (existsSync(join(source, part))) cpSync(join(source, part), join(destination, part), { recursive: true });
  cpSync(join(app, "licenses/onnxruntime-LICENSE.txt"), join(destination, "LICENSE"));
}
cpSync(join(app, "licenses/onnxruntime-ThirdPartyNotices.txt"), join(out, "node_modules/onnxruntime-node/ThirdPartyNotices.txt"));
for (const target of ["darwin/arm64", "darwin/x64", "win32/x64"])
  if (!existsSync(join(out, "node_modules/onnxruntime-node/bin/napi-v6", target, "onnxruntime_binding.node")))
    throw new Error(`Missing ONNX CPU runtime for ${target}; preserve the supported desktop targets when updating it.`);
// Preconverted scenes are data resources, independent of the optional developer archive.
// DX_BUILD_OUT also stages this folder for the packaged application.
const cinemapAssets = join(app, "assets/cinemap");
if (existsSync(cinemapAssets)) {
  const destination = resolve(out, "cinemap");
  if (dirname(destination) !== resolve(out)) throw new Error("Cinemap output must be inside the build directory");
  rmSync(destination, { recursive: true, force: true });
  cpSync(cinemapAssets, destination, { recursive: true });
}

cpSync(join(root, "packages/previs/skills/reference-film-staging"), join(out, "skills/reference-film-staging"), { recursive: true });
cpSync(join(app, "src/renderer/previs/assets/l2-mannequin.glb"), join(out, "l2-mannequin.glb"));
mkdirSync(join(out, "licenses"), { recursive: true });
cpSync(join(nativePackageRoot("three-mesh-bvh"), "LICENSE"), join(out, "licenses", "three-mesh-bvh-LICENSE.txt"));
cpSync(join(app, "THIRD_PARTY_NOTICES.md"), join(out, "licenses", "DirectorX-notices.md"));
for (const name of ["big-shoulders", "instrument-sans", "jetbrains-mono"])
  cpSync(join(root, "node_modules", "@fontsource-variable", name, "LICENSE"), join(out, "licenses", name + "-OFL.txt"));
cpSync(join(nativePackageRoot("three"), "LICENSE"), join(out, "licenses", "three-LICENSE.txt"));
const referenceAssets = join(out, "reference-analysis");
cpSync(join(app, "assets/reference-analysis"), referenceAssets, { recursive: true });
if (process.platform === "darwin") {
  execFileSync("xcrun", ["clang", "-fobjc-arc", "-O2", "-arch", "arm64", "-arch", "x86_64", "-mmacosx-version-min=12.0",
    "-framework", "Foundation", "-framework", "Vision", "-framework", "CoreGraphics",
    join(app, "src/main/reference-ocr.m"), "-o", join(referenceAssets, "subtitle-ocr")]);
}
const esm = { format: "esm", banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } };
const common = { bundle: true, loader: { ".md": "text" }, platform: "node", target: "node22", sourcemap: true, logLevel: "warning", legalComments: "none" };

const targets = [
  { entryPoints: [join(root, "packages/cli/src/index.ts")], outfile: join(out, "cli.mjs"), ...esm },
  { entryPoints: [join(root, "packages/mcp-server/src/bin.ts")], outfile: join(out, "mcp-server.mjs"), ...esm },
];
if (existsSync(join(app, "src/main/main.ts"))) {
  targets.push(
    { entryPoints: [join(app, "src/main/main.ts")], outfile: join(out, "main.cjs"), format: "cjs", external: ["electron"] },
    { entryPoints: [join(app, "src/preload/preload.ts")], outfile: join(out, "preload.cjs"), format: "cjs", external: ["electron"] },
    { entryPoints: [join(app, "src/preload/previs-render.ts")], outfile: join(out, "previs-render-preload.cjs"), format: "cjs", external: ["electron"] },
    { entryPoints: [join(app, "src/main/core-host.ts")], outfile: join(out, "core-host.cjs"), format: "cjs", external: ["electron"] },
    { entryPoints: [join(app, "src/main/media-tools-install.ts")], outfile: join(out, "media-tools-install.cjs"), format: "cjs" },
    { entryPoints: [join(app, "src/main/cinemap/worker.ts")], outfile: join(out, "cinemap-worker.cjs"), format: "cjs", external: ["electron"] },
    { entryPoints: [join(app, "src/main/terrain-worker.ts")], outfile: join(out, "terrain-worker.cjs"), format: "cjs", external: ["electron"] },
    { entryPoints: [join(app, "src/main/surface-contact-worker.ts")], outfile: join(out, "surface-contact-worker.cjs"), format: "cjs" },
    { entryPoints: [join(app, "src/main/reference-inference-worker.ts")], outfile: join(out, "reference-inference-worker.cjs"), format: "cjs", external: ["onnxruntime-node"] },
    { entryPoints: [join(app, "src/main/word-alignment-worker.ts")], outfile: join(out, "word-alignment-worker.cjs"), format: "cjs", external: ["onnxruntime-node"] },
  );
}

if (watch) {
  for (const t of targets) await (await context({ ...common, ...t })).watch();
  console.log("[build] watching main, preload, core host, mcp server and cli");
} else {
  await Promise.all(targets.map((t) => build({ ...common, ...t })));
  console.log(`[build] ${targets.length} bundles → ${out}`);
  if (!skipRenderer && existsSync(join(app, "src/renderer/index.html"))) {
    const { build: vite } = await import("vite");
    await vite({ configFile: join(app, "vite.config.ts"), logLevel: "warn", build: { outDir: join(out, "renderer") } });
    console.log(`[build] renderer → ${join(out, "renderer")}`);
  }
}
