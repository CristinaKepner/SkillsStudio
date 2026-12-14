import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import pins from "./raw-template-pins.json";
import { archiveBytes, archivePath, readArchiveManifest } from "./raw-catalog";

const rawInputs = new Set(["city-plan", "original-scene-snapshot", "original-ground", "original-local-recipe"]);
const templates: Record<string, string> = pins.templates;

function fingerprint(root: string, paths: string[]): string {
  const hash = createHash("sha256");
  let bytes = 0;
  for (const file of [...new Set(paths)].sort()) {
    const data = archiveBytes(root, file, 160 * 1024 * 1024);
    bytes += data.length;
    if (bytes > 256 * 1024 * 1024) throw new Error("cinemap-fingerprint-budget");
    hash.update(file + "\0" + createHash("sha256").update(data).digest("hex") + "\n");
  }
  return hash.digest("hex");
}

/** Common model inventory plus selected template's complete inputs; never replace custom edits with an OSS preset. */
export function matchesOriginalModels(root: string): boolean {
  try {
    const models = readdirSync(archivePath(root, "shared/models")).filter(name => name.endsWith(".glb"));
    if (models.length !== 503 || models.some(name => !/^[a-f0-9]{64}\.glb$/.test(name))) return false;
    return fingerprint(root, ["catalog/models.json", "reports/model-downloads.json",
      ...models.map(name => "shared/models/" + name)]) === pins.common;
  } catch { return false; }
}
export function matchesOriginalTemplate(root: string, id: string): boolean {
  if (!Object.hasOwn(templates, id)) return false;
  try {
    const manifest = readArchiveManifest(root, id);
    const files = [`scenes/${id}/manifest.json`];
    for (const source of manifest.sources) if (source.file && rawInputs.has(source.role)) files.push(source.file);
    if (manifest.ground?.file) files.push(manifest.ground.file);
    return fingerprint(root, files) === templates[id];
  } catch { return false; }
}
