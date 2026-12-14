import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";
import { now, summarizeResult, toolName, type ActivityEvent, type RuntimeId, type TurnUsage } from "./activity";
import { contextPrompt, type DirectorContext } from "./context";
import { planPrompt, type Plan } from "@dx/contracts/plan";
import { searchPath } from "./detect";
import { DIRECTOR_POLICY, turnPrompt } from "./policy";
import { runtimeCommand } from "./launch";

import { agentEnv, codexDirectorConfig, inDirectorDirectory } from "./runtime-isolation";
export { agentEnv, codexDirectorConfig } from "./runtime-isolation";

/** Used by both project conversations and the image-only reference observer. */
export const codexReadOnlyOptions = () => [
      "--ignore-user-config", "--ignore-rules", "--strict-config",
      ...["shell_tool", "unified_exec", "apps", "plugins", "multi_agent", "multi_agent_v2", "hooks", "browser_use",
        "computer_use", "in_app_browser", "image_generation", "code_mode", "goals", "memories", "chronicle",
        "tool_suggest", "artifact", "view_image", "sleep_tool"].flatMap(feature => ["--disable", feature]),
      "-c", 'web_search="disabled"',
      "-c", "project_doc_max_bytes=0"
];

/** Local CLI adapters. Canvas actions use the single authenticated project MCP server. */
export interface McpLaunch {
  command: string;
  args: string[];
  env: Record<string, string>;
}

export interface TurnRequest {
  turnId: string;
  intent: string;
  canvasSummary: string;
  /** The conversation so far, when this turn continues one (conversation.ts, recapOf). */
  recap?: string;
  /** Structured references captured by the host at submit time. */
  context?: DirectorContext;
  plan?: Plan;
  mcp: McpLaunch;
  cwd: string;
  model?: string | null;
  reasoningEffort?: string | null;
  maxTurns?: number;
}

export interface TurnOutcome {
  ok: boolean;
  result: string;
  usage: TurnUsage | null;
}

export interface DirectorRuntime {
  readonly id: RuntimeId;
  run(req: TurnRequest, onEvent: (e: ActivityEvent) => void, signal: AbortSignal): Promise<TurnOutcome>;
}

function stop(child: ChildProcess): void {
  if (child.exitCode !== null) return;
  child.kill("SIGINT");
  setTimeout(() => child.exitCode === null && child.kill("SIGTERM"), 3_000).unref();
  setTimeout(() => child.exitCode === null && child.kill("SIGKILL"), 8_000).unref();
}

/** Run a CLI, feed each stdout JSON line to `onLine`, resolve when it exits. */
function streamJsonLines(
  bin: string,
  argsForDirectory: (cwd: string) => string[] | Promise<string[]>,
  signal: AbortSignal,
  onLine: (obj: Record<string, unknown>) => void,
  env: Record<string, string> = {},
): Promise<{ code: number | null; stderr: string }> {
  return inDirectorDirectory(async (cwd) => {
    const args = await argsForDirectory(cwd);
    signal.throwIfAborted();
    return new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
      const launch = runtimeCommand(bin, args);
      const child = spawn(launch.executable, launch.args, { cwd, env: { ...agentEnv(), PATH: searchPath(), ...env, ...launch.env }, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      let stderr = "";
      child.stderr!.on("data", (d) => (stderr = (stderr + d.toString()).slice(-4000)));
      const rl = createInterface({ input: child.stdout! });
      rl.on("line", (line) => {
        const t = line.trim();
        if (!t.startsWith("{")) return;
        try {
          onLine(JSON.parse(t) as Record<string, unknown>);
        } catch {
          /* not JSON */
        }
      });
      const onAbort = () => stop(child);
      signal.addEventListener("abort", onAbort, { once: true });
      child.on("error", (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      });
      child.on("close", (code) => {
        signal.removeEventListener("abort", onAbort);
        resolve({ code, stderr });
      });
    });
  });
}

// ─── Claude Code ───────────────────────────────────────────────────────────────────────────────────────

export class ClaudeCodeRuntime implements DirectorRuntime {
  readonly id = "claude-code" as const;
  constructor(private readonly bin: string) {}

  args(req: TurnRequest): string[] {
    const mcpConfig = { mcpServers: { directorx: { type: "stdio", command: req.mcp.command, args: req.mcp.args, env: req.mcp.env } } };
    const a = [
      "-p",
      turnPrompt(req.intent, req.canvasSummary, req.recap, contextPrompt(req.context), planPrompt(req.plan)),
      "--output-format",
      "stream-json",
      "--verbose",
      "--restricted",
      "--strict-mcp-config",
      "--disable-slash-commands",
      "--setting-sources", "",
      "--settings", JSON.stringify({ disableAllHooks: true, enabledPlugins: {} }),
      "--tools", "",
      "--allowedTools", "mcp__directorx__*",
      "--mcp-config",
      JSON.stringify(mcpConfig),
      "--permission-mode",
      "dontAsk",
      "--system-prompt",
      DIRECTOR_POLICY,
      "--no-session-persistence",
      "--max-turns",
      String(req.maxTurns ?? 80),
    ];
    if (req.model) a.push("--model", req.model);
    return a;
  }

  async run(req: TurnRequest, onEvent: (e: ActivityEvent) => void, signal: AbortSignal): Promise<TurnOutcome> {
    let outcome: TurnOutcome | null = null;
    const t = req.turnId;
    const { code, stderr } = await streamJsonLines(this.bin, () => this.args(req), signal, (m) => {
      switch (m["type"]) {
        case "system":
          if (m["subtype"] === "init") onEvent({ kind: "start", turnId: t, runtime: this.id, model: (m["model"] as string) ?? null, at: now() });
          break;
        case "assistant": {
          const content = ((m["message"] as { content?: unknown[] })?.content ?? []) as Array<Record<string, unknown>>;
          for (const c of content) {
            if (c["type"] === "text" && String(c["text"] ?? "").trim()) onEvent({ kind: "text", turnId: t, text: String(c["text"]), at: now() });
            else if (c["type"] === "thinking" && String(c["thinking"] ?? "").trim()) onEvent({ kind: "thinking", turnId: t, text: String(c["thinking"]).slice(0, 2000), at: now() });
            else if (c["type"] === "tool_use") onEvent({ kind: "tool", turnId: t, callId: String(c["id"]), tool: toolName(String(c["name"])), input: c["input"], at: now() });
          }
          break;
        }
        case "user": {
          const content = ((m["message"] as { content?: unknown[] })?.content ?? []) as Array<Record<string, unknown>>;
          for (const c of content) {
            if (c["type"] !== "tool_result") continue;
            const r = summarizeResult(c["content"]);
            onEvent({ kind: "tool_result", turnId: t, callId: String(c["tool_use_id"]), ok: r.ok && c["is_error"] !== true, summary: r.summary, ...(r.note ? { note: r.note } : {}), ...(r.plan ? { plan: r.plan } : {}), ...(r.structured ? { structured: r.structured } : {}), at: now() });
          }
          break;
        }
        case "result": {
          const usage = (m["usage"] ?? {}) as Record<string, number>;
          outcome = {
            ok: m["is_error"] !== true && m["subtype"] === "success",
            result: String(m["result"] ?? ""),
            usage: {
              inputTokens: (usage["input_tokens"] ?? 0) + (usage["cache_creation_input_tokens"] ?? 0) + (usage["cache_read_input_tokens"] ?? 0),
              outputTokens: usage["output_tokens"] ?? null,
              costUsd: typeof m["total_cost_usd"] === "number" ? (m["total_cost_usd"] as number) : null,
              durationMs: typeof m["duration_ms"] === "number" ? (m["duration_ms"] as number) : null,
              turns: typeof m["num_turns"] === "number" ? (m["num_turns"] as number) : null,
            },
          };
          break;
        }
      }
    }, { ENABLE_CLAUDEAI_MCP_SERVERS: "false" });
    if (signal.aborted) return { ok: false, result: "Stopped.", usage: null };
    if (!outcome) return { ok: false, result: `Claude Code exited (${code}) without a result. ${stderr.trim().slice(-400)}`, usage: null };
    return outcome;
  }
}

// ─── Codex ─────────────────────────────────────────────────────────────────────────────────────────────

const tomlString = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;
const tomlArray = (xs: string[]) => `[${xs.map(tomlString).join(", ")}]`;
const tomlTable = (o: Record<string, string>) => `{${Object.entries(o).map(([k, v]) => `${k} = ${tomlString(v)}`).join(", ")}}`;

export class CodexRuntime implements DirectorRuntime {
  readonly id = "codex" as const;
  constructor(private readonly bin: string) {}

  args(req: TurnRequest, runtimeConfig: string[]): string[] {
    const a = [
      "exec",
      "--json",
      "--skip-git-repo-check",
      "--ephemeral",
      ...codexReadOnlyOptions(),
      "-c", "mcp_servers.directorx.required=true",
      ...runtimeConfig,
      "--sandbox",
      "read-only",
      "-C",
      req.cwd,
      "-c",
      `mcp_servers.directorx.command=${tomlString(req.mcp.command)}`,
      "-c",
      `mcp_servers.directorx.args=${tomlArray(req.mcp.args)}`,
      "-c",
      `mcp_servers.directorx.env=${tomlTable(req.mcp.env)}`,
      "-c",
      'approval_policy="never"',
    ];
    a.push(`${DIRECTOR_POLICY}\n\n${turnPrompt(req.intent, req.canvasSummary, req.recap, contextPrompt(req.context), planPrompt(req.plan))}`);
    return a;
  }

  async run(req: TurnRequest, onEvent: (e: ActivityEvent) => void, signal: AbortSignal): Promise<TurnOutcome> {
    const t = req.turnId;
    let lastMessage = "";
    let outcome: TurnOutcome | null = null;
    let failed: string | null = null;
    const { code, stderr } = await streamJsonLines(this.bin, async cwd => this.args({ ...req, cwd }, await codexDirectorConfig(this.bin, cwd, req.model, req.reasoningEffort)), signal, (m) => {
      const item = (m["item"] ?? {}) as Record<string, unknown>;
      switch (m["type"]) {
        case "thread.started":
          onEvent({ kind: "start", turnId: t, runtime: this.id, model: req.model ?? null, reasoningEffort: req.reasoningEffort ?? null, at: now() });
          break;
        case "item.started":
          if (item["type"] === "mcp_tool_call")
            onEvent({ kind: "tool", turnId: t, callId: String(item["id"]), tool: toolName(String(item["tool"] ?? item["name"] ?? "")), input: item["arguments"] ?? null, at: now() });
          break;
        case "item.completed":
          if (item["type"] === "agent_message") {
            lastMessage = String(item["text"] ?? "");
            if (lastMessage.trim()) onEvent({ kind: "text", turnId: t, text: lastMessage, at: now() });
          } else if (item["type"] === "reasoning" && String(item["text"] ?? "").trim()) {
            onEvent({ kind: "thinking", turnId: t, text: String(item["text"]).slice(0, 2000), at: now() });
          } else if (item["type"] === "mcp_tool_call") {
            const err = item["error"] as { message?: string } | null | undefined;
            const r = summarizeResult((item["result"] as { content?: unknown })?.content ?? item["result"] ?? "");
            onEvent({ kind: "tool_result", turnId: t, callId: String(item["id"]), ok: !err && item["status"] !== "failed" && r.ok, summary: err?.message ?? r.summary, ...(!err && r.note ? { note: r.note } : {}), ...(!err && r.plan ? { plan: r.plan } : {}), ...(!err && r.structured ? { structured: r.structured } : {}), at: now() });
          }
          break;
        case "turn.completed": {
          const u = (m["usage"] ?? {}) as Record<string, number>;
          outcome = { ok: true, result: lastMessage, usage: { inputTokens: u["input_tokens"] ?? null, outputTokens: u["output_tokens"] ?? null, costUsd: null, durationMs: null, turns: null } };
          break;
        }
        case "turn.failed":
        case "error":
          failed = String((m["error"] as { message?: string })?.message ?? m["message"] ?? "Codex failed");
          break;
      }
    });
    if (signal.aborted) return { ok: false, result: "Stopped.", usage: null };
    if (failed) return { ok: false, result: failed, usage: null };
    if (!outcome) return { ok: false, result: `Codex exited (${code}) without finishing the turn. ${stderr.trim().slice(-400)}`, usage: null };
    return outcome;
  }
}

export function runtimeFor(id: RuntimeId, bin: string): DirectorRuntime {
  return id === "claude-code" ? new ClaudeCodeRuntime(bin) : new CodexRuntime(bin);
}
