import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { newId, PROTOCOL, type ActorContext, type CanvasView, type CommandResult } from "@dx/contracts";
import { detectRuntimes, runtimeFor, runTurn, summarizeCanvas, type ActivityEvent, type AgentContextLike, type RuntimeId } from "@dx/director";
import { LocalGateway, MemoryCredentials } from "@dx/gateway";
import { Core, CoreClient, CoreHost, listRuntimes } from "@dx/local-core";
import { runScenarios, SCENARIOS, writeIndex } from "./scenarios";
import { runTools } from "./tools";
import { parseRoadCommand, roadHelp, runRoadCommand } from "./roads";

/**
 * dx: DirectorX from the terminal (the MVP's terminal invocation).
 *
 *   dx runtimes                          which agent runtimes are installed
 *   dx serve <project.dxproj> [--create "Title"]
 *                                        open a project headless (keys from ARK_API_KEY, HF_TOKEN)
 *   dx status [--project <dir>]          the canvas as the Director sees it
 *   dx agent "<request>" [--runtime claude-code|codex] [--project <dir>] [--model <id>]
 *                                        one Director turn, printed as it runs
 *   dx mcp-config [--project <dir>]      how to give your own Claude Code or Codex the canvas tools
 *   dx demo [<dir>] [--title "…"]        a sample project to look at (two views of a tea tin, a three-view,
 *                                        words, light, camera and a Seedance shot, wired); nothing runs
 *   dx scenarios list | run [<id> …] [--root <dir>] [--skip-images] [--price-only] [--max-yuan <n>]
 *                                        live creative workflows on the MOSS models and Seedance, one project
 *                                        each (keys from MOSS_API_KEY, HF_TOKEN and ARK_API_KEY); --price-only
 *                                        builds and prices them, running nothing; --max-yuan caps the session
 */

const HERE = fileURLToPath(new URL(".", import.meta.url));
const MCP_SCRIPT = join(HERE, "mcp-server.mjs");
const terrainWorkerFile = join(HERE, "terrain-worker.cjs");

function flag(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

function gatewayFromEnv(): LocalGateway {
  const env = process.env;
  return new LocalGateway(new MemoryCredentials({ ark: env["ARK_API_KEY"], hf: env["HF_TOKEN"], mosi: env["MOSS_API_KEY"] }), {
    ...(env["DX_ARK_BASE"] ? { arkBase: env["DX_ARK_BASE"] } : {}),
    ...(env["DX_MOSS_IMAGE_BASE"] ? { mossImageBase: env["DX_MOSS_IMAGE_BASE"] } : {}),
    ...(env["DX_MOSI_BASE"] ? { mosiBase: env["DX_MOSI_BASE"] } : {}),
  });
}

function inheritedAuthority(): boolean {
  return ["DX_SOCKET", "DX_TOKEN", "DX_TURN", "DX_PREVIS_FOCUS", "DX_PLAN"].some(key => process.env[key] !== undefined);
}

function sameProject(left: string, right: string): boolean {
  try { return relative(realpathSync(left), realpathSync(right)) === ""; }
  catch { return false; }
}

async function connect(projectDir?: string, actor: "director" | "integration" = "director", turnId?: string) {
  const env = process.env;
  const dir = projectDir ?? env["DX_PROJECT"];
  const clientId = env["DX_CLIENT"] || "dx-cli";
  const openClient = (socket: string, token: string) => CoreClient.connect(socket, token, clientId, env["DX_TURN"] || turnId);
  if (inheritedAuthority()) {
    const socket = env["DX_SOCKET"], token = env["DX_TOKEN"];
    if (!socket || !token) throw new Error("Incomplete scoped DirectorX connection");
    if (dir && !listRuntimes().some(r => r.socketPath === socket && sameProject(r.projectDir, dir)))
      throw new Error("DirectorX connection belongs to another project");
    return { client: await openClient(socket, token), host: null, socket, token, dir: dir ? resolve(dir) : process.cwd() };
  }
  const open = listRuntimes().filter(r => !dir || sameProject(r.projectDir, dir));
  if (open.length === 1) {
    const r = open[0]!;
    const token = actor === "integration" ? r.integrationToken : r.directorToken;
    return { client: await openClient(r.socketPath, token), host: null, socket: r.socketPath, token, dir: resolve(r.projectDir) };
  }
  if (!dir) throw new Error(open.length ? `${open.length} projects are open; pass --project <dir>` : "No project is open. Pass --project <dir> or open one in DirectorX.");
  const host = await CoreHost.start({ dir: resolve(dir), gateway: gatewayFromEnv(), owner: "dx-cli", terrainWorkerFile });
  try {
    return { client: await openClient(host.socketPath, host.tokens[actor]), host, socket: host.socketPath, token: host.tokens[actor], dir: resolve(dir) };
  } catch (error) {
    await host.stop();
    throw error;
  }
}

/** The repository's sample pictures: two views of a tea tin made with MOSS-Image for the designs. */
function samplesDir(): string {
  for (let dir = HERE; dir !== dirname(dir); dir = dirname(dir)) {
    const src = join(dir, "designs", "exports", "mvp", "src");
    if (existsSync(join(src, "tin-front.png"))) return src;
  }
  throw new Error("the sample pictures (designs/exports/mvp/src) were not found; run dx from the repository");
}

function demoImages(): { front: string; side: string } {
  const src = samplesDir();
  return { front: join(src, "tin-front.png"), side: join(src, "tin-side.png") };
}

/** A project to look at: every node is added by the person's own operations, as one undo step per call. */
async function makeDemo(dir: string, title: string): Promise<CanvasView> {
  const person: ActorContext = { kind: "person", id: "local-person", sessionId: newId() };
  const core = Core.create(dir, { gateway: gatewayFromEnv(), title, brief: "一条 5 秒的产品镜头：绿色的茉莉花茶罐在木桌上缓缓转动" });
  const send = async <V>(operation: string, payload: Record<string, unknown>): Promise<V> => {
    const v = core.view();
    const r = await core.dispatch({ protocol: PROTOCOL, commandId: newId(), projectId: v.projectId, branchId: v.branchId, expectedHead: v.head, operation, payload }, person);
    if (!r.ok) throw new Error(`${operation}: ${r.error.code} ${JSON.stringify(r.error.details)}`);
    return r.value as V;
  };
  try {
    const pics = demoImages();
    const front = await send<{ assetHash: string }>("asset.import", { fileGrantId: core.registerFileGrant(pics.front) });
    const side = await send<{ assetHash: string }>("asset.import", { fileGrantId: core.registerFileGrant(pics.side) });
    const id = { front: newId(), side: newId(), three: newId(), words: newId(), light: newId(), camera: newId(), shot: newId() };
    const add = (targetId: string, nodeType: string, x: number, y: number, title: string, extra: Record<string, unknown> = {}) => ({
      operation: "add",
      targetId,
      data: { nodeType, version: "1.0.0", position: { x, y }, title, ...extra },
    });
    const wire = (source: string, target: string, targetPort?: string) => ({ operation: "connect", targetId: newId(), data: { source, target, ...(targetPort ? { targetPort } : {}) } });
    await send("graph.patch", {
      impactId: newId(),
      patches: [
        add(id.front, "asset.image", 40, 40, "茶罐 · 正面", { output: front.assetHash }),
        add(id.side, "asset.image", 40, 300, "茶罐 · 侧面", { output: side.assetHash }),
        add(id.three, "ref.threeview", 340, 40, "三视图 · 茉莉花茶罐", { parameters: { kind: "product", name: "茉莉花茶罐", words: "绿色罐身，金色罐盖" } }),
        add(id.words, "asset.text", 340, 300, "提示词", { parameters: { text: "一罐绿色的茉莉花茶放在旧木桌上，金色罐盖，几朵白色茉莉花散落在旁边，罐子缓缓转动，清新安静的氛围。" } }),
        add(id.light, "ctl.lighting", 340, 470, "清晨窗光", { parameters: { key: "window", temperature: 4300, softness: 0.7 } }),
        add(id.camera, "ctl.camera", 340, 630, "缓慢推近", { parameters: { move: "push_in", speed: "slow", lens: 50 } }),
        add(id.shot, "gen.t2v", 680, 230, "主镜头 · 茶罐转动", { parameters: { model: "seedance-2.0-fast", resolution: "720p", duration: 5, ratio: "16:9", audio: true } }),
        wire(id.front, id.three, "front"),
        wire(id.side, id.three, "side"),
        wire(id.three, id.shot, "subject"),
        wire(id.words, id.shot, "prompt"),
        wire(id.light, id.shot, "light"),
        wire(id.camera, id.shot, "camera"),
      ],
    });
    return core.view();
  } finally {
    core.close();
  }
}

function print(e: ActivityEvent): void {
  const t = new Date(e.at).toLocaleTimeString();
  switch (e.kind) {
    case "start":
      console.log(`\x1b[2m${t}\x1b[0m \x1b[34mDirector\x1b[0m started on ${e.runtime}${e.model ? ` (${e.model})` : ""}`);
      break;
    case "text":
      console.log(`\x1b[2m${t}\x1b[0m ${e.text}`);
      break;
    case "tool":
      console.log(`\x1b[2m${t}\x1b[0m \x1b[34m→ ${e.tool}\x1b[0m ${JSON.stringify(e.input ?? {}).slice(0, 200)}`);
      break;
    case "tool_result":
      console.log(`\x1b[2m${t}\x1b[0m   ${e.ok ? "\x1b[32m✓\x1b[0m" : "\x1b[31m✗\x1b[0m"} ${e.summary}`);
      break;
    case "error":
      console.log(`\x1b[2m${t}\x1b[0m \x1b[31m${e.message}\x1b[0m`);
      break;
    case "done":
      console.log(`\x1b[2m${t}\x1b[0m done${e.usage?.costUsd ? ` · $${e.usage.costUsd.toFixed(3)} on your ${"account"}` : ""}`);
      break;
  }
}

async function main(): Promise<number> {
  const [cmd, ...argv] = process.argv.slice(2);
  if (inheritedAuthority() && (cmd === "serve" || cmd === "demo" || (cmd === "scenarios" && ["run", "report"].includes(argv[0] ?? ""))))
    throw new Error("This command opens or writes a separate project. Run it from your own terminal.");
  switch (cmd) {
    case "tools": return runTools(argv, MCP_SCRIPT);
    case "runtimes": {
      for (const r of await detectRuntimes()) console.log(`${r.available ? "✓" : "✗"} ${r.label.padEnd(12)} ${r.version ?? ""} ${r.path ?? ""} ${r.note ?? ""}`);
      return 0;
    }
    case "serve": {
      const dir = argv.find((a) => !a.startsWith("--"));
      if (!dir) throw new Error("usage: dx serve <project.dxproj> [--create \"Title\"]");
      const title = flag(argv, "--create");
      const host = await CoreHost.start({ dir: resolve(dir), gateway: gatewayFromEnv(), owner: "dx-serve", terrainWorkerFile, ...(title ? { create: { title } } : {}) });
      console.log(`Serving ${host.core.view().title} (${host.core.dir})\nAgent socket: ${host.socketPath}\nPress Ctrl+C to stop.`);
      await new Promise<void>((done) => process.once("SIGINT", () => done()));
      await host.stop();
      return 0;
    }
    case "terrain": {
      const [group, ...args] = argv;
      if (group !== "road") throw new Error(roadHelp);
      if (!args.length || args.includes("--help")) {
        console.log(roadHelp);
        return 0;
      }
      const command = parseRoadCommand(args);
      const { client, host } = await connect(command.project, "integration");
      try {
        console.log(JSON.stringify(await runRoadCommand(client, command), null, 2));
      } finally {
        client.close();
        await host?.stop();
      }
      return 0;
    }
    case "status": {
      const { client, host } = await connect(flag(argv, "--project"));
      try {
        console.log(summarizeCanvas((await client.read({ kind: "agent.context" })) as AgentContextLike));
      } finally {
        client.close();
        await host?.stop();
      }
      return 0;
    }
    case "agent": {
      const intent = argv.filter((a, i) => !a.startsWith("--") && !(i > 0 && argv[i - 1]!.startsWith("--"))).join(" ").trim();
      if (!intent) throw new Error('usage: dx agent "<request>" [--runtime claude-code|codex] [--project <dir>]');
      const runtimes = await detectRuntimes();
      const wanted = flag(argv, "--runtime") as RuntimeId | undefined;
      const info = wanted ? runtimes.find((r) => r.id === wanted) : runtimes.find((r) => r.available);
      if (!info?.available || !info.path) throw new Error(wanted ? `${wanted} is not available: ${info?.note ?? ""}` : "Neither Claude Code nor Codex is installed.");
      const turnId = process.env["DX_TURN"] || newId();
      const { client, host, socket, token, dir } = await connect(flag(argv, "--project"), "director", turnId);
      const abort = new AbortController();
      const stop = () => abort.abort();
      process.once("SIGINT", stop);
      try {
        const send = async (operation: string, payload: Record<string, unknown>) => {
          const v = (await client.read({ kind: "canvas.view" })) as CanvasView;
          return client.dispatch({ protocol: PROTOCOL, commandId: newId(), projectId: v.projectId, branchId: v.branchId, expectedHead: v.head, operation, payload }) as Promise<CommandResult>;
        };
        const outcome = await runTurn(
          runtimeFor(info.id, info.path),
          intent,
          {
            readContext: async () => (await client.read({ kind: "agent.context" })) as AgentContextLike,
            summaryCount: async () => ((await client.read({ kind: "canvas.view" })) as CanvasView).summaries.length,
            writeSummary: async (oneLine, fullText) => {
              const v = (await client.read({ kind: "canvas.view" })) as CanvasView;
              await send("summary.write", { phase: "director", sourceHead: v.head, oneLine, fullText });
            },
            mcp: () => {
              const env: Record<string, string> = { DX_SOCKET: socket, DX_TOKEN: token, DX_TURN: turnId, DX_CLIENT: process.env["DX_CLIENT"] || info.id };
              for (const key of ["DX_PREVIS_FOCUS", "DX_PLAN", "ELECTRON_RUN_AS_NODE"] as const)
                if (process.env[key]) env[key] = process.env[key]!;
              return { command: process.execPath, args: [MCP_SCRIPT, "--socket", socket], env };
            },
          },
          print,
          abort.signal,
          { turnId, cwd: dir, model: flag(argv, "--model") ?? null },
        );
        return outcome.ok ? 0 : 1;
      } finally {
        process.removeListener("SIGINT", stop);
        client.close();
        await host?.stop();
      }
    }
    case "mcp-config": {
      const dir = flag(argv, "--project");
      const args = [MCP_SCRIPT, ...(dir ? ["--project", resolve(dir)] : [])];
      console.log(`# Claude Code\nclaude mcp add directorx -- ${process.execPath} ${args.join(" ")}\n`);
      console.log(`# Codex (~/.codex/config.toml)\n[mcp_servers.directorx]\ncommand = "${process.execPath}"\nargs = [${args.map((a) => `"${a}"`).join(", ")}]\n`);
      console.log("The server connects to the project that is open in DirectorX (or `dx serve`).");
      return 0;
    }
    case "demo": {
      const title = flag(argv, "--title") ?? "茉莉花茶 · 秋季上新";
      const given = argv.find((a, i) => !a.startsWith("--") && !(i > 0 && argv[i - 1]!.startsWith("--")));
      let dir = given ? resolve(given) : join(homedir(), "DirectorX", `${title.replace(/[/\\:*?"<>|]/g, " ").trim()}.dxproj`);
      for (let n = 2; !given && existsSync(dir); n++) dir = dir.replace(/( \d+)?\.dxproj$/, ` ${n}.dxproj`);
      mkdirSync(dirname(dir), { recursive: true });
      const v = await makeDemo(dir, title);
      const shot = v.nodes.find((n) => n.type === "gen.t2v");
      console.log(`Made ${dir}\n${v.nodes.length} nodes, ${v.edges.length} wires. ${shot?.price ? `The shot would cost about ¥${(shot.price.estimate.micros / 1e6).toFixed(2)}; nothing has run.` : ""}\nOpen it: npm run start -- "${dir}"`);
      return 0;
    }
    case "scenarios": {
      const sub = argv[0];
      if (sub === "list" || !sub) {
        for (const s of SCENARIOS) console.log(`${s.id}  ${s.title}\n    ${s.en}\n    checks: ${s.checks}`);
        return 0;
      }
      if (sub !== "run" && sub !== "report") throw new Error("usage: dx scenarios list | run [<id> …] [--root <dir>] [--skip-images] [--resume] [--price-only] [--max-yuan <n>] | report [--root <dir>]");
      const rootFlag = flag(argv, "--root");
      const only = argv.slice(1).filter((a, i, all) => /^\d{2}$/.test(a) && all[i - 1] !== "--root" && all[i - 1] !== "--max-yuan");
      const priceOnly = argv.includes("--price-only");
      const maxYuan = flag(argv, "--max-yuan") !== undefined ? Number(flag(argv, "--max-yuan")) : undefined;
      if (maxYuan !== undefined && !(maxYuan >= 0)) throw new Error("--max-yuan takes a number of yuan");
      const root = resolve(rootFlag ?? join(homedir(), "DirectorX", `Scenarios ${new Date().toISOString().slice(0, 10)}`));
      if (sub === "report") {
        console.log(writeIndex(root));
        return 0;
      }
      if (!priceOnly && !process.env["MOSS_API_KEY"]) throw new Error("set MOSS_API_KEY (and HF_TOKEN for a larger MOSS-Image quota)");
      const reports = await runScenarios({ root, samples: samplesDir(), gateway: gatewayFromEnv(), only, skipImages: argv.includes("--skip-images"), resume: argv.includes("--resume"), priceOnly, ...(maxYuan !== undefined ? { maxYuan } : {}) });
      const spent = reports.reduce((n, r) => n + r.spentYuan, 0);
      const priced = reports.reduce((n, r) => n + (r.estimateYuan ?? 0), 0);
      console.log(`\n${reports.length} scenarios in ${root}  ·  priced ¥${priced.toFixed(2)}  ·  spent ¥${spent.toFixed(4)}  ·  report: ${join(root, "README.md")}`);
      return 0;
    }
    default:
      console.log(`dx · DirectorX from the terminal

  dx runtimes                       which agent runtimes are installed
  dx serve <project.dxproj> [--create "Title"]
  dx status [--project <dir>]
  dx tools list | describe | call --help
  dx terrain road list | scenes | draw --help
  dx agent "<request>" [--runtime claude-code|codex] [--project <dir>] [--model <id>]
  dx mcp-config [--project <dir>]
  dx demo [<dir>] [--title "…"]
  dx scenarios list | run [<id> …] [--root <dir>] [--skip-images] [--resume] [--price-only] [--max-yuan <n>] | report [--root <dir>]`);
      return cmd ? 1 : 0;
  }
}

main().then(
  (code) => { process.stdout.write("", () => process.exit(code)); },
  (err) => {
    console.error(`dx: ${err instanceof Error ? err.message : JSON.stringify(err)}`);
    process.exit(1);
  },
);
