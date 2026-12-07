import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const missingConverter = "此旧归档需要已安装的兼容版本 DirectorX。也可以使用已转换的导演台场景包。";
// The converter is read from a known local installation and stays on the person's computer.
// Both hashes are packaged DirectorX workers for the archived November 2026 file format.
const trusted = new Set([
  "3707a950a6a85416147638082b5327c39eec205ae3ffabf47752f0fc5c97005b",
  "66da405ef31024b4d5b81573ec704a018860601a84d474e9d7136a5669f441e5",
]);
let verified: string | null = null;

export function legacyWorkerCode(): string | null {
  if (verified) return verified;
  const home = homedir();
  const roots = [process.env.DIRECTORX_LEGACY_APP];
  if (process.platform === "darwin") roots.push(join(home, "Desktop", "DirectorX.app"), "/Applications/DirectorX.app", join(home, "Applications", "DirectorX.app"));
  if (process.platform === "win32") {
    if (process.env.LOCALAPPDATA) roots.push(join(process.env.LOCALAPPDATA, "Programs", "DirectorX"));
    if (process.env.ProgramFiles) roots.push(join(process.env.ProgramFiles, "DirectorX"));
  }
  for (const root of roots) {
    if (!root) continue;
    const resources = root.endsWith(".app") ? join(root, "Contents", "Resources") : join(root, "resources");
    const path = join(resources, "app", "out", "cinemap-worker.cjs");
    try {
      const stat = statSync(path);
      if (!stat.isFile() || stat.size < 1 || stat.size > 24 * 1024 * 1024) continue;
      const bytes = readFileSync(path);
      if (trusted.has(createHash("sha256").update(bytes).digest("hex"))) {
        verified = bytes.toString("utf8");
        return verified;
      }
    } catch { /* Try the next installed location. */ }
  }
  return null;
}
