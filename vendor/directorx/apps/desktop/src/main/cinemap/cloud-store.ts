import { readPinnedOssFile as content, release, type CloudFile } from "@dx/local-core/oss-content";
import type { Vec3 } from "@dx/previs";

const indexHash = "ab6fd61bb6ae6389f05b7c669698f64a91828d2afe25f84e42411a03bda2922e";
const previewIndex = { file: "preview-indexes/19aa2a23276536e31bcc3eee484cda21fe08e719d52bec7aad0a6f74fda49309.json",
  sha256: "19aa2a23276536e31bcc3eee484cda21fe08e719d52bec7aad0a6f74fda49309", bytes: 333598 };
export interface CloudEntry extends CloudFile {
  id: string; name: string; nameEn?: string; aliases?: string[]; category: string; kind: string;
  sizeMeters?: Vec3; boundsMeters?: [Vec3,Vec3]; meshSha256?: string; preview?: CloudFile; description?: string;
}
function validatedFile(item: CloudFile, directory: string, suffix: string, maxBytes: number): Promise<Buffer> {
  if (!/^[a-f0-9]{64}$/.test(item.sha256) || item.file !== directory + "/" + item.sha256 + suffix ||
      !Number.isSafeInteger(item.bytes) || item.bytes <= 0 || item.bytes > maxBytes) throw new Error("Invalid cloud file descriptor");
  return content(item);
}
export function readScenePackage(item: CloudFile): Promise<Buffer> {
  return validatedFile(item, "scene-packages", ".zip", 90 * 1024 * 1024);
}
export function readSceneModel(item: CloudFile): Promise<Buffer> {
  return validatedFile(item, "scene-models", ".glb", 160 * 1024 * 1024);
}
export async function readSceneThumbnail(item: CloudFile): Promise<string> {
  const jpeg = item.file.endsWith(".jpg");
  const image = await validatedFile(item, "scene-previews", jpeg ? ".jpg" : ".webp", 4 * 1024 * 1024);
  return "data:image/" + (jpeg ? "jpeg" : "webp") + ";base64," + image.toString("base64");
}
export function readTerrainPrefabFile(sha256: string, bytes: number): Promise<Buffer> {
  return validatedFile({ file: "terrain-prefabs/" + sha256 + ".json.gz", sha256, bytes },
    "terrain-prefabs", ".json.gz", 16 * 1024 * 1024);
}
let listing:Promise<Map<string,CloudEntry>> | undefined;
function catalog() {
  listing ??= content({file:"index.json",sha256:indexHash,bytes:1837440}).then(buffer=>{
    const manifest = JSON.parse(buffer.toString("utf8"));
    if (manifest.format !== "directorx.cinemap-library/1" || manifest.release !== release || !Array.isArray(manifest.entries)) throw new Error("Invalid Cinemap release");
    const result = new Map<string,CloudEntry>();
    for (const item of manifest.entries as CloudEntry[]) {
      if (!/^[a-f0-9]{64}$/.test(item.sha256) || item.file !== "blobs/"+item.sha256+(item.kind==="terrain"?".json.gz":".glb") ||
          !Number.isSafeInteger(item.bytes) || item.bytes < 1 || item.bytes > 128*1024*1024 || result.has(item.id)) throw new Error("Invalid Cinemap asset");
      result.set(item.id,item);
    }
    return result;
  }).catch(err=>{listing=undefined;throw err;});
  return listing;
}
type PreviewIndex = { format: string; sourceIndexSha256: string; entries: Record<string, [string, number]> };
let previewListing: Promise<Map<string, CloudFile>> | undefined;
function previewCatalog() {
  previewListing ??= Promise.all([catalog(), content(previewIndex)]).then(([assets, buffer]) => {
    const data: PreviewIndex = JSON.parse(buffer.toString("utf8"));
    if (data.format !== "directorx.cinemap-previews/1" || data.sourceIndexSha256 !== indexHash ||
        !data.entries || Object.keys(data.entries).length !== assets.size) throw new Error("Invalid Cinemap preview release");
    const previews = new Map<string, CloudFile>();
    for (const id of assets.keys()) {
      const item = data.entries[id];
      if (!Array.isArray(item) || item.length !== 2 || !/^[a-f0-9]{64}$/.test(item[0]) ||
          !Number.isSafeInteger(item[1]) || item[1] < 1 || item[1] > 4 * 1024 * 1024)
        throw new Error("Invalid Cinemap object preview");
      previews.set(id, { file: "previews/" + item[0] + ".webp", sha256: item[0], bytes: item[1] });
    }
    return previews;
  }).catch(err => { previewListing = undefined; throw err; });
  return previewListing;
}
export async function searchCloudAssets(query="",offset=0,limit=40,kind="") {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const entries = [...(await catalog()).values()].filter(row => {
    if (kind && row.kind !== kind) return false;
    const text = [row.id,row.name,row.nameEn,row.category,...(row.aliases ?? [])].join(" ").toLowerCase();
    return words.every(word=>text.includes(word));
  });
  const start = Number.isSafeInteger(offset) ? Math.max(0,offset) : 0;
  const count = Number.isSafeInteger(limit) ? Math.max(1,Math.min(100,limit)) : 40;
  const page = entries.slice(start, start + count);
  // An older offline installation can still browse its verified base catalog.
  const previews = page.length ? await previewCatalog().catch(() => undefined) : undefined;
  return { total: entries.length, entries: previews ? page.map(row => ({ ...row, preview: previews.get(row.id)! })) : page };
}
export async function readCloudAsset(id:string) {
  const entry = (await catalog()).get(id);
  if (!entry) throw new Error("云资产不存在 / Unknown cloud asset ID");
  return {entry,bytes:await content(entry)};
}

export async function readCloudPreview(id:string):Promise<string|null> {
  const entry = (await catalog()).get(id);
  if (!entry) throw new Error("云资产不存在 / Unknown cloud asset ID");
  // Older caches may contain only the original card image.
  const preview = (await previewCatalog().catch(err => { if (!entry.preview) throw err; }))?.get(id) ?? entry.preview;
  if (!preview) return null;
  const match = /^previews\/([a-f0-9]{64})\.(webp|jpg)$/.exec(preview.file);
  if (!match || match[1] !== preview.sha256 || !Number.isSafeInteger(preview.bytes) ||
      preview.bytes <= 0 || preview.bytes > 4*1024*1024) throw new Error("Invalid Cinemap preview");
  const image = await content(preview);
  return "data:image/" + (match[2] === "jpg" ? "jpeg" : "webp") + ";base64," + image.toString("base64");
}
