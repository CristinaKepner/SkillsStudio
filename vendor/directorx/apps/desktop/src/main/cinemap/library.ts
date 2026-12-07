import { cloudSceneEntries } from "./scene-packages";
import type { CinemapCatalog, CinemapEntry } from "../../shared/cinemap";
import { readCinemapCatalog } from "./archive";
import { readBundledCatalog } from "./bundled";

/** A configured personal archive remains distinct even when it shares an original template ID. */
export function readSceneLibrary(archiveRoot: string | null, bundledRoot: string): CinemapCatalog {
  const archive = readCinemapCatalog(archiveRoot);
  let builtins: CinemapEntry[] = [], builtinError: string | null = null;
  try { builtins = readBundledCatalog(bundledRoot); }
  catch { builtinError = "内置场景索引无法读取。"; }
  const ids = new Set(cloudSceneEntries.map(row => row.id));
  return { ...archive, builtinError, entries: [...cloudSceneEntries, ...builtins.filter(row => !ids.has(row.id)),
    ...archive.entries.map(entry => ({ ...entry, source: "archive" as const }))] };
}

export function searchSceneLibrary(catalog: CinemapCatalog, params: Record<string, unknown>) {
  if (!Object.keys(params).length) return catalog;
  const words = String(params.query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const entries = catalog.entries.filter(row => {
    if (params.library === "cloud" && row.libraryOrigin !== "cloud" ||
        params.library === "archive" && row.source !== "archive") return false;
    const terms = [row.id, row.name, row.nameEn, row.kind, row.description, row.scope].join(" ").toLowerCase();
    return words.every(word => terms.includes(word));
  });
  const start = Math.max(0, Number(params.offset) || 0);
  const limit = Math.max(1, Math.min(100, Number(params.limit) || 40));
  return { ...catalog, total: entries.length, entries: entries.slice(start, start + limit) };
}
