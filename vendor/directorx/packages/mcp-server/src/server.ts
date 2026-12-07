import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { GROUP_ROLE_INFO, GROUP_ROLES, NODE_DEFS, SWATCH_IDS, newId, toFailure } from "@dx/contracts";
import { PlanError, type PlanInput, type Plan } from "@dx/contracts/plan";
import { describeFailure, DirectorTools, ToolError, type CoreLike } from "./tools";
import { LoopGuard, LoopGuardError } from "./loop-guard";
import { DirectorPlanRuntime, type PlanTransitionInput } from "./plan-tools";
import { registerPrevisTools, type PrevisFocus } from "./previs-tools";
import { CAPABILITY_DESCRIPTORS, CAPABILITY_KINDS, DEFAULT_CAPABILITY_SEARCH_LIMIT, MAX_CAPABILITY_SEARCH_LIMIT, capabilityById, searchCapabilities } from "./capabilities";

/**
 * The MCP surface of the operation suite (Reel 07.11 "Interop: MCP server over the operation suite",
 * brought forward from P1 for the MVP's agent runtime). Every tool is a typed operation the canvas also
 * uses; there is no second, private API for agents.
 */

const INSTRUCTIONS = `DirectorX canvas tools. Read the canvas with get_canvas and the node catalogue with list_node_types; resolve every explicit live node, asset or group reference with resolve_context_reference before changing it. Then change the canvas with build_graph (one atomic step; every new node on a group), set_params, connect and the other tools; put a canvas with nodes on no group in order with organize_canvas. For a multi-step request, create_plan once, keep its stable work item ids, and advance only the current frontier with transition_plan_item; do not invent completion without an output or an explicit blocked state. Runs cost the person money: estimate_run, then request_run; only the person approves. Finish each turn with write_summary.`;

// What each group role holds, for the tools' descriptions.
const ROLES = GROUP_ROLES.map((r) => `${r} (${GROUP_ROLE_INFO[r].holds})`).join("; ");

// Retired types (the old linked segment) still play where they are, but are never added.
const NODE_TYPES = NODE_DEFS.filter((d) => !d.retired).map((d) => d.id) as [string, ...string[]];

const outputRefSchema = z.object({
  id: z.string().min(1),
  kind: z.string().min(1),
  locator: z.string().min(1),
  label: z.string().optional(),
  compositionId: z.string().min(1).optional(),
  resourceId: z.string().min(1).optional(),
  versionId: z.string().min(1).optional(),
  role: z.string().min(1).optional(),
  source: z.object({
    turnId: z.string().min(1).optional(),
    workItemId: z.string().min(1).optional(),
    toolCallId: z.string().min(1).optional(),
    providerTaskId: z.string().min(1).optional(),
  }).partial().optional(),
});

type Content = { content: Array<{ type: "text"; text: string }>; structuredContent?: { data: unknown }; isError?: boolean };

// Compact: a large canvas is read every turn, and every character counts against the agent's context.
function textResult(value: unknown): Content {
  return { content: [{ type: "text", text: JSON.stringify(value) }] };
}

function result(value: unknown): Content {
  return { ...textResult(value), structuredContent: { data: value } };
}

const agentResultOutput = { data: z.record(z.string(), z.unknown()) };

async function guard(fn: () => Promise<unknown> | unknown): Promise<Content> {
  try {
    return result(await fn());
  } catch (err) {
    if (err instanceof PlanError) return { ...textResult({ ok: false, error: { code: err.code, message: err.message, ...err.details } }), isError: true };
    const f = err instanceof ToolError || err instanceof LoopGuardError ? err.failure : toFailure(err);
    return { ...textResult(describeFailure(f)), isError: true };
  }
}

async function guardTool(loop: LoopGuard, name: string, args: unknown, fn: () => Promise<unknown> | unknown, readOnly = false): Promise<Content> {
  return guard(() => {
    loop.check(name, args, readOnly);
    return fn();
  });
}

export function createMcpServer(core: CoreLike, initialPlan?: Plan, previsFocus?: PrevisFocus): McpServer {
  const tools = new DirectorTools(core);
  const loop = new LoopGuard();
  const plan = new DirectorPlanRuntime(initialPlan);
  const server = new McpServer({ name: "directorx", version: "0.1.0" }, { instructions: INSTRUCTIONS });
  registerPrevisTools(server, core, previsFocus);
  const read = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
  const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

  server.registerTool(
    "list_capabilities",
    {
      title: "List agent capabilities",
      description: "Discover stable capability contracts before choosing a tool. This is metadata, not an alternate execution API.",
      outputSchema: agentResultOutput,
      inputSchema: { kind: z.enum(CAPABILITY_KINDS).optional() },
      annotations: read,
    },
    (args) => guardTool(loop, "list_capabilities", args, () => ({ capabilities: CAPABILITY_DESCRIPTORS.filter((capability) => !args.kind || capability.kind === args.kind) }), true),
  );

  server.registerTool(
    "search_capabilities",
    {
      title: "Search agent capabilities",
      description: "Search the same registry as list_capabilities/get_capability by id, title, description or tool names. Every whitespace-separated term must match (case-insensitive). Filter by kind, sort by capability id ascending, then apply limit; total is the count before limit. Empty or unmatched queries return an explanation, not fallback capabilities. Metadata only: neither tool execution nor provider readiness.",
      outputSchema: agentResultOutput,
      inputSchema: {
        query: z.string().max(500).describe("Whitespace-separated keywords; all terms must match. Use list_capabilities to browse without keywords."),
        kind: z.enum(CAPABILITY_KINDS).optional(),
        limit: z.number().int().min(1).max(MAX_CAPABILITY_SEARCH_LIMIT).optional().describe(`Maximum results (default ${DEFAULT_CAPABILITY_SEARCH_LIMIT}); capability ids determine ordering.`),
      },
      annotations: read,
    },
    (args) => guardTool(loop, "search_capabilities", args, () => searchCapabilities(args), true),
  );

  server.registerTool(
    "get_capability",
    {
      title: "Read one capability contract",
      description: "Read the tools, approval boundary and result kinds for one stable capability id.",
      outputSchema: agentResultOutput,
      inputSchema: { capabilityId: z.string().min(1).max(120) },
      annotations: read,
    },
    (args) => guardTool(loop, "get_capability", args, () => {
      const capability = capabilityById(String(args.capabilityId));
      if (!capability) {
        throw new ToolError({
          code: "not.found",
          messageKey: "error.not-found",
          retryable: false,
          actionKeys: [],
          correlationId: newId(),
          details: { capabilityId: String(args.capabilityId) },
        });
      }
      return { capability };
    }, true),
  );

  server.registerTool(
    "create_plan",
    {
      title: "Create a turn plan",
      description: "Create the one structured execution plan for this turn. Use stable logical output ids, explicit stages and dependencies. The plan is not a substitute for canvas reads or paid-run approval.",
      outputSchema: agentResultOutput,
      inputSchema: {
        planId: z.string().min(1).max(120).optional(),
        items: z.array(z.object({
          id: z.string().min(1).max(120).optional(),
          kind: z.string().min(1).max(80),
          title: z.string().max(200).optional(),
          stage: z.number().int().min(0),
          dependsOn: z.array(z.string().min(1)).optional(),
          maxAttempts: z.number().int().min(1).max(5).optional(),
          requiresApproval: z.boolean().optional(),
        })).min(1).max(40),
      },
      annotations: write,
    },
    (args) => guardTool(loop, "create_plan", args, () => {
      const input = args as PlanInput & { planId?: string };
      return { plan: plan.create({ id: input.planId, items: input.items }) };
    }),
  );

  server.registerTool(
    "get_plan",
    {
      title: "Read the turn plan",
      description: "Read the current structured turn plan, its frontier, stable work item ids and runtime state. Read before a transition when another operation may have advanced the revision.",
      outputSchema: agentResultOutput,
      inputSchema: {},
      annotations: read,
    },
    () => guardTool(loop, "get_plan", {}, () => ({ plan: plan.read() }), true),
  );

  server.registerTool(
    "transition_plan_item",
    {
      title: "Advance a plan item",
      description: "Advance exactly one stable work item with the plan revision returned by get_plan. Pass a fresh requestId so transport retries can replay safely. Use succeed only with real output references, fail with a structured failure, and request approval or interrupt explicitly.",
      outputSchema: agentResultOutput,
      inputSchema: {
        workItemId: z.string().min(1).optional(),
        expectedRevision: z.number().int().min(0),
        action: z.enum(["start", "succeed", "fail", "skip", "block", "retry", "unblock", "request_interrupt", "acknowledge_interrupt", "resume", "request_approval", "approve", "reject", "request_review", "approve_review"]),
        kind: z.enum(["plan", "result"]).optional(),
        reason: z.string().max(500).optional(),
        requestId: z.string().max(120).optional(),
        outputRefs: z.array(outputRefSchema).max(40).optional(),
        failure: z.object({ code: z.string().min(1), message: z.string().min(1), retryable: z.boolean() }).optional(),
      },
      annotations: write,
    },
    (args) => guardTool(loop, "transition_plan_item", args, async () => {
      const input = args as PlanTransitionInput;
      if (input.action === "succeed") await tools.validateOutputReferences(input.outputRefs ?? []);
      return { plan: plan.transition(input) };
    }),
  );

  server.registerTool(
    "resolve_context_reference",
    {
      title: "Resolve an exact context reference",
      description: "Resolve one exact live node, asset or group id supplied by the host. Stale references fail; never substitute a title or prefix.",
      outputSchema: { data: z.record(z.string(), z.unknown()) },
      inputSchema: { kind: z.enum(["node", "asset", "group"]), id: z.string().min(1) },
      annotations: read,
    },
    (args) => guardTool(loop, "resolve_context_reference", args, () => tools.resolveContextReference(args as { kind: "node" | "asset" | "group"; id: string }), true),
  );

  server.registerTool(
    "resolve_node_reference",
    {
      title: "Resolve a live node reference",
      description: "Resolve one exact node id supplied by the host. Stale references fail; do not substitute a title, prefix or another node.",
      outputSchema: { data: z.object({ head: z.string(), reference: z.record(z.string(), z.unknown()) }) },
      inputSchema: { nodeId: z.string().min(1) },
      annotations: read,
    },
    (args) => guardTool(loop, "resolve_node_reference", args, () => tools.resolveNodeReference(args as { nodeId: string }), true),
  );

  server.registerTool(
    "get_canvas",
    {
      title: "Read the canvas",
      description: "The project at its current head: nodes (id, type, title, status, parameters, held asset), wires, imported assets, budget, runs waiting for approval and earlier turn summaries.",
      inputSchema: {},
      annotations: read,
    },
    () => guardTool(loop, "get_canvas", {}, () => tools.getCanvas(), true),
  );

  server.registerTool(
    "list_node_types",
    {
      title: "List node types",
      description: "Every node type you can add: its purpose, typed inputs (required or not, single or many), its output, its parameters with defaults and allowed values, and whether running it costs money.",
      inputSchema: {},
      annotations: read,
    },
    () => guardTool(loop, "list_node_types", {}, () => tools.listNodeTypes(), true),
  );

  server.registerTool(
    "build_graph",
    {
      title: "Add nodes and wires",
      description:
        "Add nodes and connect them in one atomic step (the person can undo it as one). Give each new node a short ref; connections use refs of new nodes or ids of existing ones. The input port is chosen by type unless you name it: name it whenever inputs share a type (gen.i2v keyframe vs last_frame; ref.threeview front, side and back, one picture of one view each). Put every new node on a group: a new group (ref, title, role) or one on the canvas (group: its id), one group per job. The board places everything: groups by role in bands (what many shots share, then the scenes in story order, then the edit), each group's nodes left to right as their wires run; groups in the way move aside. A segment (edit.clip) goes on the edit group by itself, and a node left off every group joins the one group the nodes it is wired to sit on. Nodes on no group yet that you list on a group move onto it.",
      inputSchema: {
        nodes: z
          .array(
            z.object({
              ref: z.string().min(1).max(40).describe("Your short name for the new node, used in connections, e.g. 'tin_front'"),
              type: z.enum(NODE_TYPES),
              params: z.record(z.string(), z.unknown()).optional().describe("Parameter values; anything left out keeps its default"),
              title: z.string().max(80).optional().describe("A label in the person's language"),
              x: z.number().optional().describe("Only for a node on no group: where it goes. Grouped nodes are placed by the board"),
              y: z.number().optional(),
            }),
          )
          .max(40)
          .optional(),
        connections: z
          .array(
            z.object({
              from: z.string().min(1).describe("ref of a new node, or id of an existing node (whole, or its first 8 characters or more)"),
              to: z.string().min(1).describe("ref of a new node, or id of an existing node (whole, or its first 8 characters or more)"),
              port: z.string().optional().describe("Input name on the target node, when several inputs share a type (e.g. ref.threeview: front, side or back)"),
            }),
          )
          .max(80)
          .optional(),
        groups: z
          .array(
            z.object({
              ref: z.string().min(1).max(40).optional().describe("A new group: your short name for it"),
              group: z.string().min(1).optional().describe("Or a group on the canvas (its id from get_canvas) that the new nodes join"),
              title: z.string().max(80).optional().describe("A new group's name on the canvas, in the person's language, e.g. '角色 · 林小满' or '第2场 · 茶馆'"),
              role: z.enum(GROUP_ROLES).optional().describe(`What a new group is for, which decides where it goes: ${ROLES}`),
              color: z.enum(SWATCH_IDS).optional().describe("Leave it out: the board colours groups by role"),
              nodes: z.array(z.string().min(1)).min(1).max(40).describe("refs of new nodes, or ids of nodes on no group yet, that sit on it; a node on one group only"),
            }),
          )
          .max(16)
          .optional(),
      },
      annotations: write,
    },
    (args) => guardTool(loop, "build_graph", args, () => tools.buildGraph(args)),
  );

  server.registerTool(
    "organize_canvas",
    {
      title: "Put the canvas in order",
      description:
        `Lay the canvas out in groups, in one step the person can undo: list each group (a new one by ref with a title and role, or one on the canvas by its id) and the ids of the nodes that belong on it. Your groups are laid out afresh; a group the person made keeps its own layout, name and colour, takes the nodes on no group you list for it, and moves as a whole. Never move a node off the person's group. Groups and nodes you leave out stay where they are. Use it when the canvas has nodes on no group (get_canvas lists them) or the person asks for order. Roles: ${ROLES}.`,
      inputSchema: {
        groups: z
          .array(
            z.object({
              ref: z.string().min(1).max(40).optional().describe("A new group: your short name for it"),
              group: z.string().min(1).optional().describe("Or a group on the canvas, by its id"),
              title: z.string().max(80).optional().describe("A name in the person's language"),
              role: z.enum(GROUP_ROLES).optional().describe("What it is for; a new group needs one"),
              color: z.enum(SWATCH_IDS).optional(),
              nodes: z.array(z.string().min(1)).max(100).describe("ids of the nodes on it"),
            }),
          )
          .min(1)
          .max(40),
      },
      annotations: write,
    },
    (args) => guardTool(loop, "organize_canvas", args, () => tools.organizeCanvas(args)),
  );

  server.registerTool(
    "set_params",
    {
      title: "Set parameters",
      description: "Change parameters on one existing node. Each change is validated against the node type's allowed values.",
      inputSchema: { nodeId: z.string().min(1), params: z.record(z.string(), z.unknown()) },
      annotations: write,
    },
    (args) => guardTool(loop, "set_params", args, () => tools.setParams(args)),
  );

  server.registerTool(
    "connect",
    {
      title: "Connect two nodes",
      description: "Wire an existing node's output into another node. The input port is chosen by type unless named; name it when several inputs share a type (gen.i2v keyframe or last_frame; ref.threeview front, side or back).",
      inputSchema: { from: z.string().min(1), to: z.string().min(1), port: z.string().optional() },
      annotations: write,
    },
    (args) => guardTool(loop, "connect", args, () => tools.connect(args)),
  );

  server.registerTool(
    "disconnect",
    { title: "Remove wires", description: "Remove wires by their edge ids (from get_canvas).", inputSchema: { edgeIds: z.array(z.string()).min(1).max(50) }, annotations: write },
    (args) => guardTool(loop, "disconnect", args, () => tools.disconnect(args)),
  );

  server.registerTool(
    "remove_nodes",
    {
      title: "Remove nodes",
      description: "Remove nodes and their wires. Only remove what you added or what the person asked you to remove.",
      inputSchema: { nodeIds: z.array(z.string()).min(1).max(50) },
      annotations: { ...write, destructiveHint: true },
    },
    (args) => guardTool(loop, "remove_nodes", args, () => tools.removeNodes(args)),
  );

  server.registerTool(
    "update_nodes",
    {
      title: "Move or rename nodes",
      description: "Rename existing nodes, or set positions (x and y together) of nodes on no group. To put nodes in order, use organize_canvas instead.",
      inputSchema: { nodes: z.array(z.object({ nodeId: z.string(), x: z.number().optional(), y: z.number().optional(), title: z.string().max(80).optional() })).min(1).max(50) },
      annotations: write,
    },
    (args) => guardTool(loop, "update_nodes", args, () => tools.updateNodes(args)),
  );

  server.registerTool(
    "use_asset",
    {
      title: "Put an imported asset in a node",
      description: "Make an asset node (asset.image, asset.video, asset.audio) hold an asset the person already imported (hash from get_canvas). You cannot import files.",
      inputSchema: { nodeId: z.string(), assetHash: z.string().regex(/^sha256:[0-9a-f]{64}$/) },
      annotations: write,
    },
    (args) => guardTool(loop, "use_asset", args, () => tools.useAsset(args)),
  );

  server.registerTool(
    "check_reading",
    {
      title: "Check how lines will be read",
      description:
        "Before voicing: where a voice may misread a line (a Line node, a voice-over's line or a dialogue's script: special place names, surnames, words read by meaning, uncommon characters, numbers, brands and abbreviations, long unbroken phrases, bad marks), with marks to choose from; the delivery marks the line carries; and the exact text each speech model will be sent. Fix readings with mark_line (kind reading) or with rules in a Reading guide node (ref.reading) wired into the voice-over or dialogue. Readings are tone-numbered pinyin (重庆 → chong2 qing4; 5 for the neutral tone: dong1 xi5; r for erhua) or words to say instead (GitHub → Git Hub). Free.",
      inputSchema: {
        nodeId: z.string().optional().describe("A ref.line node (with the reading guides of what it is wired into), or a gen.tts or gen.dialogue node: its own and wired lines, with its wired reading guides"),
        text: z.string().max(6000).optional().describe("Or any text, checked without a guide"),
      },
      annotations: read,
    },
    (args) => guardTool(loop, "check_reading", args, () => tools.checkReading(args), true),
  );

  server.registerTool(
    "mark_line",
    {
      title: "Mark how a line is delivered",
      description:
        "Put delivery and reading marks on a line by the words they go on; the line is not retyped. The marks go into a Line node (ref.line), given or wired into the voice-over or dialogue, or into the speech node's own text; never into a Text node, whose words are also prompts (move spoken words into a Line node first). Kinds: stress (louder, a little longer, a breath before), light (softer, quicker), long (the last syllable drawn out; value 1.2–3, default 1.8), together (said in one breath: breaks inside are closed, commas included), slow and fast (the pace; value 0.5–0.95 and 1.05–1.6, defaults 0.8 and 1.25; a whole line marked slow or fast is voiced at that pace), pause (after the words; value in seconds, default 0.4), reading (read the words as tone-numbered pinyin or other words, in read), clear (takes every mark off the words). Mark what the person asks for, or the few places a line clearly needs; not every line. Delivery marks are made on the take: a marked line is voiced twice and heard back, and a dialogue with them is voiced line by line. Free; nothing runs.",
      inputSchema: {
        nodeId: z.string().describe("A ref.line node, or a gen.tts or gen.dialogue node (the marks go into the Line nodes wired into it or its own text)"),
        marks: z
          .array(
            z.object({
              kind: z.enum(["stress", "light", "long", "together", "slow", "fast", "pause", "reading", "clear"]),
              text: z.string().min(1).max(200).describe("The words as written in the line, marks left out; for a pause, the words it comes after"),
              occurrence: z.number().int().min(1).max(50).optional().describe("Which time the words appear in the line (1 = the first)"),
              value: z.number().min(0.1).max(10).optional().describe("long: how long the last syllable is held; slow and fast: the pace; pause: seconds"),
              read: z.string().max(200).optional().describe("For reading: tone-numbered pinyin (chong2 qing4) or the words to say"),
            }),
          )
          .min(1)
          .max(40),
      },
      annotations: write,
    },
    (args) => guardTool(loop, "mark_line", args, () => tools.markLine(args)),
  );

  server.registerTool(
    "estimate_run",
    {
      title: "Price a run",
      description: "Plan and price running a generate node (and any stale generate nodes upstream of it). Returns a quote with the price and what will be sent. Nothing runs.",
      inputSchema: { nodeId: z.string(), newTake: z.boolean().optional().describe("Run again even if the output is current: a new take") },
      annotations: read,
    },
    (args) => guardTool(loop, "estimate_run", args, () => tools.estimateRun(args), true),
  );

  server.registerTool(
    "request_run",
    {
      title: "Ask the person to approve a run",
      description: "Send a quote to the person for approval. Only the person can approve spending; you cannot start a run.",
      inputSchema: { quoteId: z.string(), reason: z.string().min(1).max(300).describe("One line: why this run, in the person's language"), workItemId: z.string().min(1).max(120).optional().describe("Stable plan work item this run fulfills") },
      annotations: write,
    },
    (args) => guardTool(loop, "request_run", args, () => tools.requestRun(args)),
  );

  server.registerTool(
    "write_summary",
    {
      title: "Summarize the turn",
      description: "One line on what you did and what the person can do next, in the person's language. Call it once, at the end of every turn.",
      inputSchema: { oneLine: z.string().min(1).max(500), details: z.string().max(4000).optional() },
      annotations: write,
    },
    (args) => guardTool(loop, "write_summary", args, () => tools.writeSummary(args)),
  );

  return server;
}
