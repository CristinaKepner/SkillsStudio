import { realpathSync } from "node:fs";
import { relative } from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CoreClient, listRuntimes } from "@dx/local-core/client";
import { parsePlan } from "@dx/contracts/plan";
import { createMcpServer } from "./server";
import type { PrevisFocus } from "./previs-tools";

/**
 * `mcp-server` entry. Connects to a running project's core over its socket, then serves MCP on stdio.
 *   --socket <path> + DX_TOKEN     what the app passes for its own Director turns (director token)
 *   --project <dir>                 an outside agent: find that open project's socket (integration token)
 *   (nothing)                       the only open project, if exactly one is open
 */
async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const arg = (name: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  if (argv.includes("--studio-project")) {
    const dir = arg("--studio-project"), turnId = arg("--turn");
    if (!dir || !turnId || !process.env.DX_RUNTIME_DIR) throw new Error("Studio requires an open project, a turn UUID, and its runtime directory");
    const canonical = realpathSync(dir);
    const matches = listRuntimes().filter(r => {
      try { return relative(realpathSync(r.projectDir), canonical) === ""; } catch { return false; }
    });
    if (matches.length !== 1) throw new Error("The requested Studio project is not open");
    const runtime = matches[0]!;
    // The control socket owns the turn lease. Tools only receive the scoped director connection.
    const owner = await CoreClient.connect(runtime.socketPath, runtime.integrationToken, "skillsstudio-bootstrap");
    try {
      const lease = await owner.call<{ token: string; focus: PrevisFocus }>("studio.begin", { turnId });
      const director = await CoreClient.connect(runtime.socketPath, lease.token, "skillsstudio", turnId);
      const close = () => { director.close(); owner.close(); };
      const server = createMcpServer(director, undefined, lease.focus);
      process.stdin.once("end", close);
      process.stdin.once("close", close);
      await server.connect(new StdioServerTransport());
    } catch (error) { owner.close(); throw error; }
    return;
  }
  let socket = arg("--socket") ?? process.env["DX_SOCKET"];
  let token = process.env["DX_TOKEN"];
  const dir = arg("--project") ?? process.env["DX_PROJECT"];
  const canonical = dir && realpathSync(dir);
  const matches = () => listRuntimes().filter(r => {
    if (!canonical) return true;
    try { return relative(realpathSync(r.projectDir), canonical) === ""; }
    catch { return false; }
  });
  if ((!socket && (process.env.DX_TURN || process.env.DX_PREVIS_FOCUS || process.env.DX_PLAN)) || Boolean(socket) !== Boolean(token)) throw new Error("Incomplete scoped MCP connection");
  if (socket && canonical && !matches().some(r => r.socketPath === socket)) throw new Error("MCP connection belongs to another project");
  if (!socket || !token) {
    const open = matches();
    if (open.length !== 1) {
      process.stderr.write(
        open.length === 0
          ? "directorx: no open project found. Open a project in DirectorX (or run `dx serve <project>`), then start this server again.\n"
          : `directorx: ${open.length} projects are open; pass --project <dir>:\n${open.map((r) => `  ${r.projectDir}`).join("\n")}\n`,
      );
      process.exit(2);
    }
    socket = open[0]!.socketPath;
    token = open[0]!.integrationToken;
  }
  const client = await CoreClient.connect(socket, token, process.env["DX_CLIENT"] ?? "mcp", process.env["DX_TURN"]);
  const initialPlan = process.env["DX_PLAN"] ? parsePlan(JSON.parse(process.env["DX_PLAN"]!)) : undefined;
  const focus = process.env["DX_PREVIS_FOCUS"] ? JSON.parse(process.env["DX_PREVIS_FOCUS"]!) as PrevisFocus : undefined;
  const server = createMcpServer(client, initialPlan, focus);
  await server.connect(new StdioServerTransport());
  process.stdin.on("close", () => {
    client.close();
    process.exit(0);
  });
}

main().catch((err) => {
  process.stderr.write(`directorx: ${err instanceof Error ? err.message : JSON.stringify(err)}\n`);
  process.exit(1);
});
