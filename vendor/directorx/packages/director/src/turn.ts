import { newId } from "@dx/contracts";
import { now, type ActivityEvent } from "./activity";
import type { DirectorContext } from "./context";
import type { Plan } from "@dx/contracts/plan";
import type { DirectorRuntime, McpLaunch, TurnOutcome } from "./runtimes";
import { summarizeCanvas, type AgentContextLike } from "./summary";

/**
 * One Director turn, a bounded planning loop: the context is derived from HEAD, the
 * runtime works through the tools, and the turn always ends with a summary in the log. Cancelling stops
 * the runtime; anything it already committed stays, and the person can undo the turn as one step.
 */

export interface TurnDeps {
  readContext(): Promise<AgentContextLike>;
  /** Summaries in the log so far (to see whether the runtime wrote one). */
  summaryCount(): Promise<number>;
  /** Write the closing summary if the runtime did not (as the Director). */
  writeSummary(oneLine: string, fullText: string): Promise<void>;
  mcp(turnId: string): McpLaunch;
}

export interface TurnOptions {
  turnId?: string;
  /** What the Director is told of the conversation so far. */
  recap?: string;
  cwd: string;
  model?: string | null;
  reasoningEffort?: string | null;
  maxTurns?: number;
  /** Structured references captured at submit time; the current canvas remains authoritative. */
  context?: DirectorContext;
  /** An unfinished or reviewable plan from the previous turn. */
  plan?: Plan;
}

export async function runTurn(
  runtime: DirectorRuntime,
  intent: string,
  deps: TurnDeps,
  onEvent: (e: ActivityEvent) => void,
  signal: AbortSignal,
  opts: TurnOptions,
): Promise<TurnOutcome & { turnId: string }> {
  const turnId = opts.turnId ?? newId();
  const before = await deps.summaryCount();
  const ctx = await deps.readContext();
  let outcome: TurnOutcome;
  try {
    outcome = await runtime.run(
      { turnId, intent, canvasSummary: summarizeCanvas(ctx), ...(opts.recap ? { recap: opts.recap } : {}), ...(opts.context ? { context: opts.context } : {}), ...(opts.plan ? { plan: opts.plan } : {}), mcp: deps.mcp(turnId), cwd: opts.cwd, model: opts.model, reasoningEffort: opts.reasoningEffort, maxTurns: opts.maxTurns },
      onEvent,
      signal,
    );
  } catch (err) {
    outcome = { ok: false, result: `The runtime could not start: ${(err as Error).message}`, usage: null };
  }
  if (!outcome.ok) onEvent({ kind: "error", turnId, message: outcome.result.slice(0, 600), at: now() });
  try {
    if ((await deps.summaryCount()) === before) {
      const line = outcome.ok ? firstLine(outcome.result) || "Finished." : signal.aborted ? "Stopped by the person." : `Stopped: ${firstLine(outcome.result)}`;
      await deps.writeSummary(line.slice(0, 300), (outcome.result || line).slice(0, 4000));
    }
  } catch {
    /* the summary is a courtesy; a closed project must not fail the turn */
  }
  onEvent({ kind: "done", turnId, result: outcome.result, usage: outcome.usage, at: now() });
  return { ...outcome, turnId };
}

function firstLine(s: string): string {
  return (s.split("\n").find((l) => l.trim()) ?? "").replace(/^#+\s*/, "").trim();
}
