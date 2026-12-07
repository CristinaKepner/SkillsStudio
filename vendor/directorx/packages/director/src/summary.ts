import { getNodeDef } from "@dx/contracts";

/**
 * A compact, readable view of the canvas for the first message of a turn (derive, don't restore: it is
 * rebuilt from HEAD every turn). Full detail stays one tool call away (get_canvas).
 */

export interface AgentContextLike {
  project: { title: string; brief: string };
  budget: { capYuan: number; spentYuan: number; reservedYuan: number };
  nodes: Array<{ id: string; type: string; title: string; status: string; params: Record<string, unknown>; output: { assetHash: string; mediaType: string } | null; blockedBy: string[]; group?: string }>;
  edges: Array<{ id: string; from: string; to: string }>;
  groups?: Array<{ id: string; title: string; role: string | null; by: string; members: string[] }>;
  assets: Array<{ hash: string; mediaType: string; name: string | null; width: number | null; height: number | null; seconds: number | null; origin: string }>;
  outputs?: Array<{ logicalId: string; recordId: string; nodeId: string; assetHash: string; mediaType: string; status: "current" | "superseded"; source?: Record<string, unknown> }>;
  recentSummaries: string[];
  pendingApprovals: Array<{ id: string; estimateYuan: number }>;
}

const short = (id: string) => id.slice(0, 8);

function paramLine(type: string, params: Record<string, unknown>): string {
  const def = getNodeDef(type);
  if (!def) return "";
  const shown = def.params.filter((p) => p.shown === "node").slice(0, 4);
  return shown
    .map((p) => {
      const v = params[p.name];
      if (v === "" || v === null || v === undefined) return null;
      const s = typeof v === "string" ? (v.length > 60 ? `"${v.slice(0, 57)}…"` : `"${v}"`) : Array.isArray(v) ? `[${v.length}]` : String(v);
      return `${p.name}=${s}`;
    })
    .filter(Boolean)
    .join(", ");
}

export function summarizeCanvas(ctx: AgentContextLike): string {
  const lines: string[] = [];
  lines.push(`Project: ${ctx.project.title}${ctx.project.brief && ctx.project.brief !== ctx.project.title ? ` (${ctx.project.brief.slice(0, 160)})` : ""}`);
  lines.push(`Budget: ¥${ctx.budget.spentYuan.toFixed(2)} spent of ¥${ctx.budget.capYuan.toFixed(2)}${ctx.budget.reservedYuan ? `, ¥${ctx.budget.reservedYuan.toFixed(2)} held by runs in progress` : ""}`);
  if (!ctx.nodes.length) lines.push("Nodes: none yet (an empty canvas).");
  else {
    const titleOf = new Map(ctx.nodes.map((n) => [n.id, n.title]));
    const line = (n: AgentContextLike["nodes"][number]) => {
      const ins = ctx.edges
        .filter((e) => e.to.startsWith(n.id))
        .map((e) => `${e.to.split(".")[1]} ← ${titleOf.get(e.from.split(".")[0]!) ?? short(e.from)}`);
      const out = n.output ? ` · holds ${n.output.mediaType} ${n.output.assetHash.slice(7, 15)}` : "";
      const p = paramLine(n.type, n.params);
      return `- ${n.title} [${n.type}] id=${n.id} · ${n.status}${out}${p ? ` · ${p}` : ""}${ins.length ? ` · inputs: ${ins.join("; ")}` : ""}${n.blockedBy.length ? ` · blocked by: ${n.blockedBy.join(", ")}` : ""}`;
    };
    // By group, as the person sees the canvas (r44); then what is on no group, which the Director puts in order first.
    const groups = ctx.groups ?? [];
    lines.push(`Nodes (${ctx.nodes.length}${groups.length ? `, on ${groups.length} group${groups.length === 1 ? "" : "s"}` : ""}):`);
    for (const g of groups) {
      lines.push(`## ${g.title || "(untitled)"} · ${g.role ?? "no role"} · group=${g.id} · made by ${g.by === "person" ? "the person (theirs: add to it, never take from it)" : "you"}`);
      for (const n of ctx.nodes.filter((x) => x.group === g.id)) lines.push(line(n));
    }
    const loose = ctx.nodes.filter((n) => !n.group);
    if (loose.length) {
      if (groups.length) lines.push(`## On no group (${loose.length})`);
      for (const n of loose) lines.push(line(n));
      lines.push(`Order: ${loose.length} node${loose.length === 1 ? " is" : "s are"} on no group. Put the canvas in order first: one organize_canvas call, every node on a group by its job.`);
    }
  }
  const onCanvas = new Set(ctx.nodes.map((n) => n.output?.assetHash).filter(Boolean));
  const loose = ctx.assets.filter((a) => !onCanvas.has(a.hash));
  if (loose.length) {
    lines.push(`Imported assets not on the canvas (${loose.length}):`);
    for (const a of loose.slice(0, 12))
      lines.push(`- ${a.mediaType} ${a.name ?? ""} hash=${a.hash}${a.width ? ` ${a.width}×${a.height}` : ""}${a.seconds ? ` ${a.seconds.toFixed(1)} s` : ""} (${a.origin})`);
  }
  if (ctx.pendingApprovals.length) lines.push(`Runs waiting for the person's approval: ${ctx.pendingApprovals.map((p) => `¥${p.estimateYuan.toFixed(2)}`).join(", ")}`);
  if (ctx.recentSummaries.length) lines.push(`Earlier turns: ${ctx.recentSummaries.join(" / ")}`);
  return lines.join("\n");
}
