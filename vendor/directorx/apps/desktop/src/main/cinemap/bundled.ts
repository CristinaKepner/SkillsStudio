import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { StageMeshStore } from "@dx/local-core";
import { isStageMeshHash, STAGE_MESH_MAX_BYTES, validateStage, validateStageMesh, type SceneDocument, type StageMeshData } from "@dx/previs";
import type { CinemapEntry, CinemapProgress } from "../../shared/cinemap";
import type { CinemapPreparedScene } from "./worker";

export const CINEMAP_BUNDLE_INDEX_FORMAT = "moss.cinemap-bundle-index/1";
export const CINEMAP_BUNDLE_SCENE_FORMAT = "moss.cinemap-bundled-scene/1";
const INDEX_MAX_BYTES = 1024 * 1024;
const SCENE_MAX_BYTES = 16 * 1024 * 1024;
const ID = /^[a-z0-9][a-z0-9_-]{0,127}$/;
const SHA = /^[a-f0-9]{64}$/;

export interface CinemapBundleFile { file: string; sha256: string; bytes: number; rawBytes: number }
export interface CinemapBundleEntry {
  entry: CinemapEntry;
  scene: CinemapBundleFile;
  objects: number;
  meshes: number;
}
export interface CinemapBundleIndex { format: typeof CINEMAP_BUNDLE_INDEX_FORMAT; entries: CinemapBundleEntry[] }
export interface CinemapBundledScene {
  format: typeof CINEMAP_BUNDLE_SCENE_FORMAT;
  templateId: string;
  scene: SceneDocument;
  warnings: string[];
  meshes: Array<CinemapBundleFile & { hash: string }>;
}
export interface CinemapBundledInput { bundleRoot: string; templateId: string; geometryRoot: string; sceneId: string }

function object(value: unknown): value is Record<string, unknown> { return value !== null && typeof value === "object" && !Array.isArray(value); }
function safePath(root: string, file: string): string {
  if (typeof file !== "string" || !file || file.includes("\\") || file.includes(":")) throw new Error("cinemap-bundle-invalid-path");
  if (isAbsolute(file) || file.split("/").some(part => !part || part === "." || part === "..")) throw new Error("cinemap-bundle-invalid-path");
  const base = realpathSync(root), target = realpathSync(resolve(base, file)), local = relative(base, target);
  if (local === ".." || local.startsWith("../") || local.startsWith("..\\") || isAbsolute(local)) throw new Error("cinemap-bundle-path-outside-root");
  return target;
}
function checkFile(value: unknown, limit: number): asserts value is CinemapBundleFile {
  if (!object(value) || typeof value.file !== "string" || !value.file.endsWith(".json.gz") || typeof value.sha256 !== "string" || !SHA.test(value.sha256) ||
    !Number.isSafeInteger(value.bytes) || (value.bytes as number) < 1 || (value.bytes as number) > limit ||
    !Number.isSafeInteger(value.rawBytes) || (value.rawBytes as number) < 1 || (value.rawBytes as number) > limit)
    throw new Error("cinemap-bundle-invalid-file");
}
function readIndex(root: string): CinemapBundleIndex {
  if (!existsSync(join(root, "index.json"))) return { format: CINEMAP_BUNDLE_INDEX_FORMAT, entries: [] };
  const path = safePath(root, "index.json"), stat = statSync(path);
  if (!stat.isFile() || stat.size < 1 || stat.size > INDEX_MAX_BYTES) throw new Error("cinemap-bundle-invalid-index-size");
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!object(value) || value.format !== CINEMAP_BUNDLE_INDEX_FORMAT || !Array.isArray(value.entries) || value.entries.length > 64)
    throw new Error("cinemap-bundle-invalid-index");
  const ids = new Set<string>();
  for (const row of value.entries) {
    if (!object(row) || !object(row.entry)) throw new Error("cinemap-bundle-invalid-entry");
    const entry = row.entry;
    if (typeof entry.id !== "string" || !ID.test(entry.id) || ids.has(entry.id)) throw new Error("cinemap-bundle-duplicate-or-invalid-id");
    ids.add(entry.id);
    for (const field of ["name", "nameEn", "kind", "description"])
      if (typeof entry[field] !== "string" || (entry[field] as string).length > 4096) throw new Error("cinemap-bundle-invalid-entry");
    if (!Number.isInteger(row.objects) || (row.objects as number) < 0 || (row.objects as number) > 4096 ||
      !Number.isInteger(row.meshes) || (row.meshes as number) < 0 || (row.meshes as number) > 2048) throw new Error("cinemap-bundle-invalid-count");
    checkFile(row.scene, SCENE_MAX_BYTES);
    const sceneStat = statSync(safePath(root, row.scene.file));
    if (!sceneStat.isFile() || sceneStat.size !== row.scene.bytes) throw new Error("cinemap-bundle-file-size-mismatch");
  }
  return value as unknown as CinemapBundleIndex;
}
function catalogEntry(row: CinemapBundleEntry): CinemapEntry {
  return { id: row.entry.id, name: row.entry.name, nameEn: row.entry.nameEn, kind: row.entry.kind, description: row.entry.description,
    importable: true, reason: null, source: "builtin", sourceObjects: row.objects };
}
/** This directory travels with the app; the source archive is never consulted at runtime. */
export function readBundledCatalog(root: string): CinemapEntry[] { return readIndex(root).entries.map(catalogEntry); }
export function getBundledEntry(root: string, id: string): CinemapEntry | null {
  const entry = readIndex(root).entries.find(row => row.entry.id === id);
  return entry ? catalogEntry(entry) : null;
}
function unpack(root: string, descriptor: CinemapBundleFile, limit: number): Buffer {
  checkFile(descriptor, limit);
  const path = safePath(root, descriptor.file), stat = statSync(path);
  if (!stat.isFile() || stat.size !== descriptor.bytes) throw new Error("cinemap-bundle-file-size-mismatch");
  const packed = readFileSync(path);
  if (createHash("sha256").update(packed).digest("hex") !== descriptor.sha256) throw new Error("cinemap-bundle-hash-mismatch");
  const raw = gunzipSync(packed, { maxOutputLength: descriptor.rawBytes });
  if (raw.length !== descriptor.rawBytes) throw new Error("cinemap-bundle-raw-size-mismatch");
  return raw;
}
export async function prepareBundledScene(input: CinemapBundledInput, progress: (p: CinemapProgress) => void): Promise<CinemapPreparedScene> {
  const update = (stage: CinemapProgress["stage"], message: string, current?: number, total?: number) => progress({ stage, message, templateId: input.templateId, current, total });
  update("reading", "读取内置场景");
  const row = readIndex(input.bundleRoot).entries.find(entry => entry.entry.id === input.templateId);
  if (!row) throw new Error("cinemap-bundle-scene-not-found");
  const data: unknown = JSON.parse(unpack(input.bundleRoot, row.scene, SCENE_MAX_BYTES).toString("utf8"));
  if (!object(data) || data.format !== CINEMAP_BUNDLE_SCENE_FORMAT || data.templateId !== input.templateId || !object(data.scene) ||
    !Array.isArray(data.meshes) || data.meshes.length > 2048 || !Array.isArray(data.warnings) || data.warnings.length > 256 ||
    data.warnings.some(value => typeof value !== "string" || value.length > 4096)) throw new Error("cinemap-bundle-invalid-scene");
  const bundle = data as unknown as CinemapBundledScene;
  const scene = structuredClone(bundle.scene);
  scene.sceneId = input.sceneId; scene.revision = 0; scene.exports = []; scene.receipts = [];
  validateStage({ schemaVersion: 1, scenes: [scene] });
  if (scene.objects.length !== row.objects || (scene.meshAssets ?? []).length !== row.meshes) throw new Error("cinemap-bundle-count-mismatch");
  const references = new Set((scene.meshAssets ?? []).map(asset => asset.hash));
  if (references.size !== bundle.meshes.length) throw new Error("cinemap-bundle-mesh-count-mismatch");
  const files = new Map<string, CinemapBundleFile>();
  let totalRawBytes = 0;
  for (const descriptor of bundle.meshes) {
    checkFile(descriptor, STAGE_MESH_MAX_BYTES);
    if (!isStageMeshHash(descriptor.hash) || !references.has(descriptor.hash) || files.has(descriptor.hash)) throw new Error("cinemap-bundle-invalid-mesh-reference");
    files.set(descriptor.hash, descriptor); totalRawBytes += descriptor.rawBytes;
  }
  if (totalRawBytes > 1024 * 1024 * 1024) throw new Error("cinemap-bundle-scene-too-large");
  const store = new StageMeshStore(input.geometryRoot);
  let complete = 0;
  update("saving", "准备场景模型", complete, files.size);
  for (const [hash, descriptor] of files) {
    const raw = unpack(input.bundleRoot, descriptor, STAGE_MESH_MAX_BYTES);
    if (`sha256:${createHash("sha256").update(raw).digest("hex")}` !== hash) throw new Error("cinemap-bundle-mesh-hash-mismatch");
    const mesh: unknown = JSON.parse(raw.toString("utf8")); validateStageMesh(mesh);
    if (store.importMesh(mesh as StageMeshData).hash !== hash) throw new Error("cinemap-bundle-mesh-not-canonical");
    complete++;
    if (complete % 8 === 0 || complete === files.size) update("saving", "准备场景模型", complete, files.size);
  }
  for (const asset of scene.meshAssets ?? []) asset.source = "Cinemap archive / " + input.templateId;
  return { scene, warnings: bundle.warnings, stats: { objects: scene.objects.length, meshes: scene.meshAssets?.length ?? 0 } };
}
