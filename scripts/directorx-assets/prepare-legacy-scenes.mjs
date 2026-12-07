// Create portable, data-only templates using the verified worker of an existing DirectorX installation.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { Worker } from "node:worker_threads";
import { gzipSync } from "node:zlib";

const [archive, target] = process.argv.slice(2);
if (!archive || !target) throw new Error("Usage: node scripts/directorx-assets/prepare-legacy-scenes.mjs <raw archive folder> <output folder>");
const vendor = resolve(dirname(fileURLToPath(import.meta.url)), "../../vendor/directorx");
const requireVendor = createRequire(join(vendor, "package.json"));
const scratch = mkdtempSync(join(tmpdir(), "directorx-legacy-scenes-"));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const ids = ["meadow", "coast", "river_valley", "lake_island", "desert_oasis", "snow_foothills",
  "farm_plain", "city_base", "rural_terraced_valley", "city_roman_city", "city_tokyo_shitamachi"];
function convert(code, input) {
  return new Promise((resolveScene, reject) => {
    const worker = new Worker(code, { eval: true, workerData: input, execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 2048 } });
    const timer = setTimeout(() => finish(new Error("Scene conversion timed out")), 300_000);
    function finish(error, result) {
      clearTimeout(timer); void worker.terminate();
      if (error) reject(error); else resolveScene(result);
    }
    worker.once("error", finish);
    worker.once("exit", code => { clearTimeout(timer); reject(new Error("Converter exited " + code)); });
    worker.on("message", message => {
      if (message.type === "result") finish(null, message.result);
      if (message.type === "error") finish(new Error(message.message));
    });
  });
}
try {
  const util = join(scratch, "reader.cjs");
  await requireVendor("esbuild").build({ stdin: { resolveDir: vendor, loader: "ts", contents:
    'export { legacyWorkerCode } from "./apps/desktop/src/main/cinemap/legacy-runtime"; export { readRawCatalog } from "./apps/desktop/src/main/cinemap/raw-catalog";' },
    outfile: util, bundle: true, platform: "node", format: "cjs" });
  const { legacyWorkerCode, readRawCatalog } = requireVendor(util), code = legacyWorkerCode();
  if (!code) throw new Error("A compatible installed DirectorX converter is required");
  const archiveRoot = resolve(archive), catalog = readRawCatalog(archiveRoot);
  const meshes = new Map(), rows = [], geometryRoot = join(scratch, "geometry");
  function pack(file, raw) {
    const bytes = gzipSync(raw, { level: 6 });
    mkdirSync(dirname(join(target, file)), { recursive: true });
    writeFileSync(join(target, file), bytes);
    return { file, sha256: sha(bytes), bytes: bytes.length, rawBytes: raw.length };
  }
  for (const templateId of ids) {
    const entry = catalog.entries.find(row => row.id === templateId);
    if (!entry?.importable) throw new Error("Missing source: " + templateId);
    const { scene, warnings, stats } = await convert(code, { archiveRoot, templateId, geometryRoot, sceneId: templateId });
    // The converter allocates fresh IDs for its one camera, shot, and two lights. Give them stable export IDs.
    const camera = scene.cameras[0];
    camera.id = "overview";
    scene.shots[0].id = "establishing";
    scene.shots[0].cameraId = camera.id;
    scene.lights.forEach((light, i) => { light.id = "light-" + (i + 1); });
    const descriptors = [];
    for (const hash of [...new Set(scene.meshAssets.map(asset => asset.hash))].sort()) {
      if (!/^sha256:[a-f0-9]{64}$/.test(hash)) throw new Error("Invalid geometry hash");
      if (!meshes.has(hash)) {
        const hex = hash.slice(7), raw = readFileSync(join(geometryRoot, hex.slice(0, 2), hex + ".json"));
        if (sha(raw) !== hex) throw new Error("Corrupt mesh " + hash);
        meshes.set(hash, { hash, ...pack("meshes/" + hex + ".json.gz", raw) });
      }
      descriptors.push(meshes.get(hash));
    }
    const payload = { format: "moss.cinemap-bundled-scene/1", templateId, scene, warnings, meshes: descriptors };
    const file = pack("scenes/" + templateId + ".json.gz", Buffer.from(JSON.stringify(payload)));
    rows.push({ entry: { ...entry, source: "builtin" }, scene: file, ...stats });
    console.log(templateId, stats);
  }
  writeFileSync(join(target, "index.json"), JSON.stringify({ format: "moss.cinemap-bundle-index/1", entries: rows }));
} finally { rmSync(scratch, { recursive: true, force: true }); }
