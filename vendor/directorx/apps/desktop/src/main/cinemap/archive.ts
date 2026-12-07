import { existsSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { archiveEntry, readArchiveManifest, readRawCatalog } from "./raw-catalog";
import { matchesOriginalModels, matchesOriginalTemplate } from "./raw-fingerprint";
import { legacyWorkerCode, missingConverter } from "./legacy-runtime";
import { getBundledEntry, readBundledCatalog } from "./bundled";
import type { CinemapCatalog } from "../../shared/cinemap";

export const DEFAULT_CINEMAP_ARCHIVE = "";

export function isRawArchive(root: string): boolean {
  return existsSync(join(root, "catalog", "templates.json"));
}

export function localArchiveEntry(root: string, id: string) {
  return isRawArchive(root) ? archiveEntry(root, readArchiveManifest(root, id)) : getBundledEntry(root, id);
}

/** Portable scene libraries contain normalized DirectorX documents and content-addressed meshes. */
export function readCinemapCatalog(path: string | null): CinemapCatalog {
  if (!path) return { path: null, entries: [], error: null };
  try {
    const root = realpathSync(path);
    if (isRawArchive(root)) {
      const catalog = readRawCatalog(root);
      if (catalog.error || legacyWorkerCode()) return catalog;
      const originalModels = matchesOriginalModels(root);
      return { ...catalog, entries: catalog.entries.map(entry => entry.importable && !(originalModels && matchesOriginalTemplate(root, entry.id))
        ? { ...entry, importable: false, reason: missingConverter } : entry) };
    }
    if (!existsSync(join(root, "index.json"))) throw new Error("index.json missing");
    const entries = readBundledCatalog(root).map(entry => ({ ...entry, source: "archive" as const }));
    return { path: root, entries, error: null };
  } catch { return { path, entries: [], error: "请选择含 index.json 的导演台场景包，或含 catalog/templates.json 的旧归档目录。" }; }
}
