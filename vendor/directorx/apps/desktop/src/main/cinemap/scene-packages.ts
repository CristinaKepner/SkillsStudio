import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { unzipSync } from "fflate";
import packages from "./cloud-scenes.json";
import scenes from "./qz-scenes.json";
import { prepareQzScene } from "./qz-scene";
import { readScenePackage, readSceneModel, readSceneThumbnail } from "./cloud-store";
import { prepareBundledScene, type CinemapBundledInput } from "./bundled";
import type { CinemapEntry, CinemapProgress } from "../../shared/cinemap";

const originals = new Map(packages.map(row => [row.id, row]));
const catalog = new Map(scenes.map(row => [row.id, row]));
export const cloudSceneEntries: CinemapEntry[] = scenes.map(row => {
  const editable = originals.get(row.id);
  return {
    id: row.id, name: editable?.name ?? row.name, nameEn: editable?.nameEn ?? row.nameEn,
    kind: editable?.kind ?? row.kind, description: row.description,
    scope: row.scope, limitations: row.limitations, libraryOrigin: "cloud", source: "builtin",
    importable: true, reason: null, sourceObjects: editable?.objects ?? row.objects,
  };
});

export async function scenePreview(id: string): Promise<string | null> {
  const row = catalog.get(id);
  return row ? readSceneThumbnail(row.preview) : null;
}

export async function prepareCloudScene(input: Omit<CinemapBundledInput,"bundleRoot">, progress: (p: CinemapProgress) => void) {
  const row = catalog.get(input.templateId);
  if (!row) throw new Error("Unknown cloud scene");
  progress({ stage: "reading", message: "正在读取云端场景…", templateId: row.id });
  const template = originals.get(row.id) ?? row.package;
  if (!template) {
    if (!row.model) throw new Error("Missing cloud scene model");
    const prepared = await prepareQzScene(await readSceneModel(row.model), input, row, progress);
    if (row.limitations) prepared.warnings.push(row.limitations);
    return prepared;
  }
  const archive = await readScenePackage(template);
  // Archives contain already-compressed JSON plus their one-scene index. A selected ID can never name a file path.
  let count = 0, bytes = 0;
  const members = unzipSync(archive, { filter: entry => {
    bytes += entry.originalSize;
    if (++count > 2050 || bytes > 90 * 1024 * 1024 || entry.compression !== 0 ||
      !(entry.name === "index.json" || entry.name === "scenes/" + row.id + ".json.gz" || /^meshes\/[a-f0-9]{64}\.json\.gz$/.test(entry.name)))
      throw new Error("Invalid scene package member");
    return true;
  } });
  const root = await mkdtemp(join(tmpdir(), "skillsstudio-scene-"));
  try {
    for (const [name, data] of Object.entries(members)) {
      const target = join(root, name);
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      await writeFile(target, data, { flag: "wx", mode: 0o600 });
    }
    return await prepareBundledScene({...input, bundleRoot: root}, progress);
  } finally { await rm(root, { recursive: true, force: true }); }
}
