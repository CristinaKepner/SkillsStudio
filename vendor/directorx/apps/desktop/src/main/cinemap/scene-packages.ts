import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { unzipSync } from "fflate";
import catalog from "./cloud-scenes.json";
import { readScenePackage } from "./cloud-store";
import { prepareBundledScene, type CinemapBundledInput } from "./bundled";
import type { CinemapEntry, CinemapProgress } from "../../shared/cinemap";

export const cloudSceneEntries: CinemapEntry[] = catalog.map(row => ({
  id: row.id, name: row.name, nameEn: row.nameEn, kind: row.kind, description: "",
  importable: true, reason: null, sourceObjects: row.objects, source: "builtin",
}));
export async function prepareCloudScene(input: Omit<CinemapBundledInput,"bundleRoot">, progress: (p: CinemapProgress) => void) {
  const row = catalog.find(item => item.id === input.templateId);
  if (!row) throw new Error("Unknown cloud scene");
  progress({ stage: "reading", message: "正在读取场景包…", templateId: row.id });
  const archive = await readScenePackage(row);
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
