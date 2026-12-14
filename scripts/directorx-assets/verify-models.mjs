// Verify every released model with the exact decoder, validation and size limits used by the app.
// Run after preparing the release and installing vendor/directorx dependencies.
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const release = process.argv[2];
if (!release) throw new Error("Usage: node scripts/directorx-assets/verify-models.mjs <prepared release directory>");
const vendor = resolve(dirname(fileURLToPath(import.meta.url)), "../../vendor/directorx");
const requireVendor = createRequire(join(vendor, "package.json"));
const temp = await mkdtemp(join(tmpdir(), "directorx-mesh-verify-"));
try {
  const bundle = join(temp, "decoder.cjs");
  await requireVendor("esbuild").build({
    absWorkingDir: vendor, entryPoints: ["apps/desktop/src/main/cinemap/cloud-placement.ts"], bundle: true,
    platform: "node", format: "cjs", outfile: bundle,
  });
  const { decodeCloudMesh } = requireVendor(bundle);
  const { entries } = JSON.parse(await readFile(join(release, "index.json"), "utf8"));
  const counts = {}, decoded = new Map(), failures = [];
  let largest = { bytes: 0 };
  for (const entry of entries) {
    if (!decoded.has(entry.file)) {
      try {
        const { mesh, size } = await decodeCloudMesh(entry, await readFile(join(release, entry.file)));
        const bytes = Buffer.byteLength(JSON.stringify(mesh));
        if (bytes > 32 * 1024 * 1024 || !size.every(n => Number.isFinite(n) && n > 0)) throw new Error("Invalid project mesh size");
        const result = { id: entry.id, bytes, triangles: mesh.indices.length / 3 };
        if (bytes > largest.bytes) largest = result;
        decoded.set(entry.file, result);
      } catch (error) { decoded.set(entry.file, { error: error.message }); }
    }
    const result = decoded.get(entry.file);
    if (result.error) failures.push({ id: entry.id, error: result.error });
    else counts[entry.kind] = (counts[entry.kind] ?? 0) + 1;
  }
  console.log(JSON.stringify({ entries: entries.length, uniqueMeshes: decoded.size, counts, largest, failures }, null, 2));
  if (failures.length) process.exitCode = 1;
} finally { await rm(temp, { recursive: true, force: true }); }
