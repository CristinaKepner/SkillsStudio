import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import type { CinemapCatalog, CinemapEntry } from "../../shared/cinemap";
/** Templates whose placement rules are supported by the fixed offline converters. */
const CINEMAP_INTERIOR_IDS: readonly string[] = [
  "in_room_classroom", "in_room_office", "in_room_meeting", "in_room_living", "in_room_bedroom", "in_room_cafe",
];
const CINEMAP_CITY_IDS: readonly string[] = [
  "city_shanghai", "city_american_small_town", "city_tokyo_shitamachi",
];



type RecordValue = Record<string, any>;
export interface ArchiveManifest extends RecordValue {
  id: string; name: string; kind: string;
  sources: Array<{ role: string; file?: string; sha256?: string }>;
}
export function archivePath(root: string, file: string): string {
  if (typeof file !== "string" || !file || isAbsolute(file)) throw new Error("cinemap-invalid-relative-path");
  const base = realpathSync(root), target = realpathSync(resolve(base, file));
  const local = relative(base, target);
  if (local === ".." || local.startsWith("../") || local.startsWith("..\\") || isAbsolute(local)) throw new Error("cinemap-path-outside-archive");
  return target;
}
export function archiveBytes(root: string, file: string, maxBytes = 64 * 1024 * 1024, expectedSha256?: string): Buffer {
  const path = archivePath(root, file), stat = statSync(path);
  if (!stat.isFile() || stat.size < 1 || stat.size > maxBytes) throw new Error("cinemap-invalid-file-size");
  const bytes = readFileSync(path);
  if (expectedSha256 && (!/^[a-f0-9]{64}$/.test(expectedSha256) || createHash("sha256").update(bytes).digest("hex") !== expectedSha256)) throw new Error("cinemap-source-hash-mismatch");
  return bytes;
}
export function archiveJson(root: string, file: string, maxBytes = 32 * 1024 * 1024, sha?: string): any {
  return JSON.parse(archiveBytes(root, file, maxBytes, sha).toString("utf8"));
}
export function readArchiveManifest(root: string, id: string): ArchiveManifest {
  if (!/^[a-z0-9][a-z0-9_-]{0,127}$/.test(id)) throw new Error("cinemap-invalid-template-id");
  const manifest = archiveJson(root, `scenes/${id}/manifest.json`, 4 * 1024 * 1024);
  if (!manifest || manifest.id !== id || manifest.schemaVersion !== 1 || !Array.isArray(manifest.sources)) throw new Error("cinemap-invalid-manifest");
  return manifest as ArchiveManifest;
}
function snapshotRestriction(root: string, snapshot: { file: string; sha256?: string }, groundFile: string): string | null {
  const source = archiveJson(root, snapshot.file, 48 * 1024 * 1024, snapshot.sha256), world = source.data ?? source;
  if (!Array.isArray(world.objects)) return "原始场景对象数据无效";
  if (world.objects.some((row: RecordValue) => row.baseMode || row.lift)) return "此场景的贴底或抬升规则尚未接入";
  const packed = archiveBytes(root, groundFile, 48 * 1024 * 1024);
  const raw = packed[0] === 0x1f && packed[1] === 0x8b ? gunzipSync(packed, { maxOutputLength: 128 * 1024 * 1024 }) : packed;
  if (raw.length < 8 || raw.toString("ascii", 0, 4) !== "GRD1") return "原始地形格式尚未支持";
  const headerLength = raw.readUInt32LE(4);
  if (headerLength > 4 * 1024 * 1024 || headerLength + 8 > raw.length) return "原始地形数据无效";
  const header = JSON.parse(raw.toString("utf8", 8, 8 + headerLength));
  const scatter = header.scatter ?? header.items ?? [];
  if (!Array.isArray(scatter)) return "原始散布数据无效";
  if (scatter.some((row: RecordValue) => String(row.kit ?? row.kind ?? "").startsWith("proc:"))) return "此场景的地形散布构件尚未接入";
  return null;
}
export function archiveEntry(root: string, manifest: ArchiveManifest): CinemapEntry {
  const snapshot = manifest.sources.find(source => source.role === "original-scene-snapshot");
  const originalGround = manifest.sources.find(source => source.role === "original-ground");
  let reason: string | null = null;
  if (manifest.resources?.unresolvedRefs?.length) reason = "部分原始模型尚未归档";
  else if (CINEMAP_INTERIOR_IDS.includes(manifest.id) && manifest.kind === "interior") {
    const recipe = manifest.sources.find(source => source.role === "original-local-recipe");
    if (!recipe?.file) reason = "室内场景配方缺失";
    else if (recipe.file !== `scenes/${manifest.id}/local-recipe.json`) reason = "室内场景配方路径不匹配";
    else { try {
      const value = archiveJson(root, recipe.file, 4 * 1024 * 1024, recipe.sha256);
      if (value?.schemaVersion !== 1 || value.id !== manifest.id || value.type !== "room" || !value.rawDefinition?.room) reason = "室内场景配方身份或格式不匹配";
    } catch { reason = "室内场景配方无法读取"; } }
  } else if (CINEMAP_CITY_IDS.includes(manifest.id) && manifest.kind === "city") {
    const plans = manifest.sources.filter(source => source.role === "city-plan");
    if (!manifest.ground?.file || !plans.length || plans.some(plan => !plan.file)) reason = "城市地形或建筑布局缺失";
    else if (manifest.resources?.terrainProceduralKinds?.length) reason = "此场景的地形散布构件尚未接入";
    else { try { archivePath(root, manifest.ground.file); for (const plan of plans) archivePath(root, plan.file!); } catch { reason = "城市布局文件无法读取"; } }
  } else if (snapshot?.file && originalGround?.file && manifest.originalGroundFormat === "GRD1") {
    try { reason = snapshotRestriction(root, { file: snapshot.file, sha256: snapshot.sha256 }, originalGround.file); }
    catch { reason = "原始场景或地形文件缺失"; }
  } else if (manifest.kind === "landscape" && manifest.ground?.file) {
    if (manifest.resources?.terrainProceduralKinds?.length) reason = "此场景的地形散布构件尚未接入";
    else if ((manifest.groundContents?.cityGroups ?? 0) > 0) reason = "此场景的城市布置尚未接入";
    else { try { archivePath(root, manifest.ground.file); } catch { reason = "地形文件缺失"; } }
  } else if (manifest.originalGroundFormat === "WGS1") reason = "仅有地形配方，缺少对应的完整高度数据";
  else if (manifest.kind === "city") reason = "此城市模板的布局转换尚未接入";
  else reason = "此模板尚未具备完整场景导入数据";
  return {
    id: manifest.id, name: String(manifest.name ?? manifest.id), nameEn: String(manifest.rawTemplate?.name ?? manifest.name ?? manifest.id),
    kind: String(manifest.kind), description: String(manifest.rawTemplate?.desc_zh ?? manifest.rawTemplate?.desc ?? ""),
    importable: reason === null, reason, source: "archive",
    sourceObjects: typeof manifest.snapshotStats?.objects === "number" ? manifest.snapshotStats.objects :
      typeof manifest.groundContents?.props === "number" ? manifest.groundContents.props + (manifest.groundContents.scatterItems ?? 0) : null,
  };
}
export function readRawCatalog(path: string | null): CinemapCatalog {
  if (!path || !existsSync(path)) return { path, entries: [], error: "请选择已下载的 Cinemap 场景归档文件夹" };
  try {
    const root = realpathSync(path), templates = archiveJson(root, "catalog/templates.json", 4 * 1024 * 1024);
    const rows = Array.isArray(templates) ? templates : templates.templates;
    if (!Array.isArray(rows) || rows.length > 2048) throw new Error("cinemap-invalid-catalog");
    const entries: CinemapEntry[] = rows.map((row: RecordValue) => {
      try { return archiveEntry(root, readArchiveManifest(root, row.id)); }
      catch { return { id: String(row.id), name: String(row.name_zh ?? row.name ?? row.id), nameEn: String(row.name ?? row.id), kind: String(row.kind ?? ""), description: "", importable: false, reason: "场景清单缺失或无法读取", sourceObjects: null }; }
    });
    return { path: root, entries, error: null };
  } catch (error) { return { path, entries: [], error: `无法读取场景归档：${error instanceof Error ? error.message : String(error)}` }; }
}
