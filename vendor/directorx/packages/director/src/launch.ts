import { extname } from "node:path";

/** Explicit JavaScript runtime wrappers need Node on Windows; do not ask a shell to interpret them. */
export function runtimeCommand(path: string, args: string[], executable = process.execPath): { executable: string; args: string[]; env: Record<string, string> } {
  if ([".js", ".mjs", ".cjs"].includes(extname(path).toLowerCase()))
    return { executable, args: [path, ...args], env: { ELECTRON_RUN_AS_NODE: "1" } };
  return { executable: path, args, env: {} };
}
