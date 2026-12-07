import * as path from "node:path";

type PathApi = Pick<typeof path, "resolve" | "relative" | "isAbsolute" | "sep">;

/** Reveal only files and folders inside the open project's exports directory. */
export function resolveExportRevealPath(projectDir: string, file: unknown, paths: PathApi = path): string | null {
  if (typeof file !== "string" || !file) return null;
  const exportsDir = paths.resolve(projectDir, "exports");
  const target = paths.resolve(file);
  const relative = paths.relative(exportsDir, target);
  if (!relative || relative === ".." || relative.startsWith(`..${paths.sep}`) || paths.isAbsolute(relative)) return null;
  return target;
}
