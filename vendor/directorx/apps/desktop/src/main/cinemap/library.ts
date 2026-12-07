import { cloudSceneEntries } from "./scene-packages";
import type { CinemapCatalog, CinemapEntry } from "../../shared/cinemap";
import { readCinemapCatalog } from "./archive";
import { readBundledCatalog } from "./bundled";

/** Built-ins remain usable when an optional external archive is missing. */
export function readSceneLibrary(archiveRoot: string | null, bundledRoot: string): CinemapCatalog {
  const archive = readCinemapCatalog(archiveRoot);
  let builtins: CinemapEntry[] = [], builtinError: string | null = null;
  try { builtins = readBundledCatalog(bundledRoot); if (!builtins.length) builtinError = "内置场景资源缺失，请重新构建或安装应用。"; }
  catch { builtinError = "内置场景资源无法读取，请重新构建或安装应用。"; }
  builtins = [...builtins, ...cloudSceneEntries.filter(remote => !builtins.some(local => local.id === remote.id))];
  return { ...archive, builtinError, entries: [...builtins,
    ...archive.entries.map(entry => ({ ...entry, source: "archive" as const }))] };
}
