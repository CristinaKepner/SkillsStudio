/**
 * The Director's activity stream (CT-04, "agent activity stream and controls"): what the person sees while
 * a turn runs. Presentation only; the record is the event log, which the tools write through the core.
 */
export type RuntimeId = "claude-code" | "codex";

export type StructuredToolResult = {
  kind: "plan" | "quote" | "approval" | "canvas" | "types" | "failure";
  data: Record<string, unknown>;
};

export type ActivityEvent =
  | { kind: "start"; turnId: string; runtime: RuntimeId; model: string | null; reasoningEffort?: string | null; at: string }
  | { kind: "text"; turnId: string; text: string; at: string }
  | { kind: "thinking"; turnId: string; text: string; at: string }
  | { kind: "tool"; turnId: string; callId: string; tool: string; input: unknown; at: string }
  | { kind: "tool_result"; turnId: string; callId: string; ok: boolean; summary: string; note?: StepNote; plan?: unknown; structured?: StructuredToolResult; at: string }
  | { kind: "done"; turnId: string; result: string; usage: TurnUsage | null; at: string }
  | { kind: "error"; turnId: string; message: string; at: string };

export interface TurnUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  /** What the runtime reports it cost on the person's own account (not DirectorX credits). */
  costUsd: number | null;
  durationMs: number | null;
  turns: number | null;
}

export const now = (): string => new Date().toISOString();

/** Strip the MCP prefix a runtime adds: mcp__directorx__build_graph → build_graph. */
export function toolName(raw: string): string {
  return raw.replace(/^mcp__directorx__/, "").replace(/^directorx[.:/]/, "");
}

/**
 * What a tool did, as a message key with values, so the interface can say it in the person's language
 * (FE-01); `summary` carries the same line in English for logs and the terminal.
 */
export interface StepNote {
  key: "error" | "blocked" | "built" | "changed" | "removed" | "updated" | "upToDate" | "waiting" | "quote" | "canvas" | "types" | "items" | "done" | "fields" | "plan";
  vars: Record<string, string | number>;
}

const NOTE_EN: Record<StepNote["key"], string> = {
  error: "{code} · {reason}",
  blocked: "blocked · {reasons}",
  built: "{nodes} node(s) · {wires} wire(s)",
  changed: "changed {params}",
  removed: "{n} removed",
  updated: "{n} updated",
  upToDate: "up to date · ¥0",
  waiting: "waiting for your approval · {price}",
  quote: "{price} · max {max}",
  canvas: "{n} node(s) on the canvas",
  types: "{n} node type(s)",
  items: "{n} item(s)",
  done: "done",
  fields: "{fields}",
  plan: "plan · {ready} ready · {pending} pending",
};

export function noteText(n: StepNote): string {
  return NOTE_EN[n.key].replace(/\{(\w+)\}/g, (_, k: string) => String(n.vars[k] ?? "")).replace(/ · $/, "");
}

/** One readable line for a tool result. */
export function summarizeResult(content: unknown): { ok: boolean; summary: string; note?: StepNote; plan?: unknown; structured?: StructuredToolResult } {
  let text = "";
  if (typeof content === "string") text = content;
  else if (Array.isArray(content)) text = content.map((c) => (typeof c === "object" && c && "text" in c ? String((c as { text: unknown }).text) : "")).join(" ");
  else if (content && typeof content === "object" && "text" in content) text = String((content as { text: unknown }).text);
  const ok = !/^(error|failed)|"ok":\s*false/i.test(text.trim());
  const json = parseObject(text);
  if (json) {
    const note = describe(json);
    const plan = json["plan"] && typeof json["plan"] === "object" ? json["plan"] : undefined;
    const structured = structuredResult(json, plan);
    return { ok, summary: noteText(note).slice(0, 240), note, ...(plan ? { plan } : {}), ...(structured ? { structured } : {}) };
  }
  const firstLine = text.split("\n").find((l) => l.trim()) ?? "";
  return { ok, summary: firstLine.slice(0, 240) };
}

function structuredResult(json: Record<string, unknown>, plan: unknown): StructuredToolResult | undefined {
  const error = json["error"];
  if (error && typeof error === "object") return { kind: "failure", data: { error } as Record<string, unknown> };
  if (plan && typeof plan === "object") return { kind: "plan", data: { plan } };
  if (typeof json["quoteId"] === "string") return { kind: "quote", data: pick(json, ["quoteId", "estimateYuan", "maximumYuan", "expiresAt"]) };
  if (typeof json["requestId"] === "string") return { kind: "approval", data: pick(json, ["requestId", "estimateYuan", "message"]) };
  if (Array.isArray(json["nodes"])) return { kind: "canvas", data: { nodeCount: json["nodes"].length, edgeCount: Array.isArray(json["edges"]) ? json["edges"].length : 0 } };
  if (Array.isArray(json["types"])) return { kind: "types", data: { count: json["types"].length } };
  return undefined;
}

function pick(source: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
}

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(text) as unknown;
    if (Array.isArray(v)) {
      // list_node_types answers with categories, each holding its nodes.
      const nested = v.flatMap((x) => (x && typeof x === "object" && Array.isArray((x as { nodes?: unknown }).nodes) ? ((x as { nodes: unknown[] }).nodes) : []));
      return nested.length ? { types: nested } : { items: v };
    }
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const yuan = (v: unknown) => (typeof v === "number" ? `¥${v.toFixed(2)}` : "");
const count = (v: unknown) => (Array.isArray(v) ? v.length : 0);

/** Our tools answer in JSON (packages/mcp-server); say what happened in a few words. */
function describe(o: Record<string, unknown>): StepNote {
  const err = o["error"] as Record<string, unknown> | undefined;
  if (err && typeof err === "object") return { key: "error", vars: { code: String(err["code"] ?? "system"), reason: typeof err["reason"] === "string" ? err["reason"] : "" } };
  if (Array.isArray(o["blocked"])) return { key: "blocked", vars: { reasons: (o["blocked"] as Array<Record<string, unknown>>).map((b) => String(b["reason"] ?? b["code"] ?? "")).join(", ") } };
  if (o["created"] && typeof o["created"] === "object") return { key: "built", vars: { nodes: Object.keys(o["created"] as object).length, wires: Number(o["connections"] ?? 0) } };
  if (Array.isArray(o["changed"])) return { key: "changed", vars: { params: (o["changed"] as unknown[]).join(", ") } };
  if (typeof o["removed"] === "number") return { key: "removed", vars: { n: o["removed"] } };
  if (typeof o["updated"] === "number") return { key: "updated", vars: { n: o["updated"] } };
  if (o["upToDate"]) return { key: "upToDate", vars: {} };
  if (o["plan"] && typeof o["plan"] === "object") {
    const plan = o["plan"] as { frontier?: { ready?: unknown[] }; items?: unknown[] };
    const items = Array.isArray(plan.items) ? plan.items : [];
    const pending = items.filter((item) => item && typeof item === "object" && !["succeeded", "skipped"].includes(String((item as { status?: unknown }).status))).length;
    return { key: "plan", vars: { ready: Array.isArray(plan.frontier?.ready) ? plan.frontier.ready.length : 0, pending } };
  }
  if (typeof o["requestId"] === "string") return { key: "waiting", vars: { price: yuan(o["estimateYuan"]) } };
  if (typeof o["quoteId"] === "string") return { key: "quote", vars: { price: yuan(o["estimateYuan"]), max: yuan(o["maximumYuan"]) } };
  if (Array.isArray(o["nodes"])) return { key: "canvas", vars: { n: count(o["nodes"]) } };
  if (Array.isArray(o["types"])) return { key: "types", vars: { n: count(o["types"]) } };
  if (Array.isArray(o["items"])) return { key: "items", vars: { n: count(o["items"]) } };
  return o["ok"] === true ? { key: "done", vars: {} } : { key: "fields", vars: { fields: Object.keys(o).slice(0, 4).join(", ") } };
}
