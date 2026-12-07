import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  PROTOCOL,
  OperationPayloads,
  ReferenceAnalysisQuery,
  ReferenceCurrentCompare,
  ReferenceRenderCompare,
  ReferenceAnalysisStart,
  ReferenceReconstruction,
  type CommandResult,
} from "@dx/contracts";
import { LIGHT_SHAPE, STAGE_LIGHT_TYPES, evaluateAtmosphere, referenceTimeAt, type SceneDocument } from "@dx/previs";
import type { CapabilityDescriptor } from "./capabilities";
import type { CoreLike } from "./tools";
import type { PrevisTools } from "./previs-tools";
import { registerStagingTools, STAGING_CAPABILITY } from "./staging-tools";
import { read, scope, wrap, write } from "./previs-registration";

const id = z.string().trim().min(1).max(128);
const label = z.string().trim().min(1).max(256);
const color = z.string().regex(/^#[a-f0-9]{6}$/i);
const unit = z.number().min(0).max(1);
const vec = z.tuple([z.number(), z.number(), z.number()]);
const time = z.int().min(0).max(86_400_000_000);
const target = { nodeId: scope.nodeId, sceneId: scope.sceneId };
const edits = { ...scope, dryRun: z.boolean().optional() };
const atmosphere = z.strictObject({
  enabled: z.boolean(),
  hour: z.number().min(0).max(24),
  hoursPerSecond: z.number().min(0).max(24),
  weather: z.enum(["clear", "cloudy", "overcast", "rain", "storm", "snow", "fog"]),
  amount: unit,
  windSpeed: z.number().min(0).max(30),
  windHeading: z.number().min(0).max(360),
  backdrop: z.enum(["open", "hills", "city"]),
  wetness: unit.optional(),
  snowCover: unit.optional(),
  mist: unit.optional(),
});
const light = z.strictObject({
  id,
  name: label,
  type: z.enum(STAGE_LIGHT_TYPES),
  position: vec,
  target: vec,
  intensity: z.number().min(0).max(100),
  coneAngleDeg: z.number().min(LIGHT_SHAPE.coneAngleDeg.min).max(LIGHT_SHAPE.coneAngleDeg.max).optional().describe("Spotlight full cone angle, in degrees."),
  penumbra: unit.optional().describe("Spotlight edge softness, 0 for a hard edge and 1 for maximum falloff."),
  areaWidth: z.number().min(LIGHT_SHAPE.areaWidth.min).max(LIGHT_SHAPE.areaWidth.max).optional().describe("Area light width in metres."),
  areaHeight: z.number().min(LIGHT_SHAPE.areaHeight.min).max(LIGHT_SHAPE.areaHeight.max).optional().describe("Area light height in metres."),
  areaRollDeg: z.number().min(-180).max(180).optional().describe("Area light rotation in its emitting plane, in degrees."),
  color,
});
const card = z.strictObject({
  id,
  kind: z.enum(["world", "character", "place", "shot", "reference", "task"]),
  title: label,
  notes: z.string().max(4000),
  objectId: id.optional(),
  shotId: id.optional(),
  regionId: id.optional(),
  referenceHash: z
    .string()
    .regex(/^sha256:[a-f0-9]{64}$/)
    .optional(),
  relatedIds: z.array(id).optional(),
  done: z.boolean().optional(),
});
const edition = z.strictObject({
  id,
  name: label,
  style: z.enum(["balanced", "fast", "calm", "reaction"]),
  segments: z
    .array(z.strictObject({ startUs: time, endUs: time, cameraId: id }))
    .min(1)
    .max(128),
});
const productionNames = [
  "previs_production_read",
  "previs_environment_set",
  "previs_light_edit",
  "previs_production_card",
  "previs_multicam_edit",
  "previs_shot_export",
  "previs_batch_start",
  "previs_batch_status",
  "previs_batch_control",
];
const referenceNames = [
  "previs_reference_analyze",
  "previs_reference_status",
  "previs_reference_frame",
  "previs_reference_compare",
  "previs_reference_compare_current",
  "previs_reference_cancel",
  "previs_reference_reconstruct",
];
export const PRODUCTION_CAPABILITIES: CapabilityDescriptor[] = [
  STAGING_CAPABILITY,
  {
    id: "previs.production",
    kind: "canvas",
    title: "Shooting and production",
    description:
      "Inspect takes, camera sources and production cards, edit daylight and lights, save multicamera cuts and queue shot exports.",
    tools: productionNames,
    readOnly: false,
    requiresPaidApproval: false,
    resultKinds: ["scene", "batch", "job", "receipt"],
  },
  {
    id: "previs.reference",
    kind: "canvas",
    title: "Reconstruct a reference film",
    description:
      "Analyze an imported video locally, inspect its frames and dialogue and create an editable reconstruction from reviewed shots.",
    tools: referenceNames,
    readOnly: false,
    requiresPaidApproval: false,
    resultKinds: ["frame", "analysis", "scene", "receipt"],
  },
];

export function registerProductionTools(server: McpServer, tools: PrevisTools, core: CoreLike) {
  registerStagingTools(server, tools);
  server.registerTool(
    "previs_production_read",
    {
      title: "Read shooting sources, takes and production cards",
      description:
        "Read one scene's current cameras, cuts, multicam editions, production cards, finished takes, lighting or reference linkage. timeUs selects a source time for reference comparison and atmospheric evaluation.",
      inputSchema: {
        ...target,
        section: z.enum(["sources", "takes", "cards", "environment", "reference"]),
        timeUs: time.default(0),
      },
      annotations: read,
    },
    (args) =>
      wrap(async () => {
        const { scene, head, projectId, branchId } = (await tools.read(args)) as {
          scene: SceneDocument;
          head: string;
          projectId: string;
          branchId: string;
        };
        const common = {
          projectId,
          branchId,
          head,
          nodeId: args.nodeId,
          sceneId: scene.sceneId,
          revision: scene.revision,
        };
        switch (args.section) {
          case "sources":
            return { ...common, cameras: scene.cameras, shots: scene.shots, editions: scene.multicamEditions ?? [] };
          case "takes":
            return { ...common, takes: scene.exports.filter((e) => e.state === "succeeded" && e.assetHash) };
          case "cards":
            return { ...common, cards: scene.planning.cards ?? [] };
          case "environment":
            return {
              ...common,
              environment: scene.environment,
              lights: scene.lights,
              atmosphere: evaluateAtmosphere(scene.environment.atmosphere, args.timeUs) ?? null,
            };
          case "reference":
            return {
              ...common,
              reference: scene.referenceVideo ?? null,
              referenceTimeUs: referenceTimeAt(scene, args.timeUs),
            };
        }
      }),
  );
  server.registerTool(
    "previs_environment_set",
    {
      title: "Set lighting, weather and ground",
      description:
        "Update selected environment fields. When passing atmosphere, provide its full settings from previs_production_read. Omit optional wetness, snowCover or mist to follow the weather.",
      inputSchema: {
        ...edits,
        environment: z
          .strictObject({
            background: color.optional(),
            groundColor: color.optional(),
            groundVisible: z.boolean().optional(),
            groundSize: z.number().positive().optional(),
            atmosphere: atmosphere.optional(),
          })
          .refine((v) => Object.keys(v).length > 0),
      },
      annotations: write,
    },
    ({ environment, ...args }) =>
      wrap(() => tools.write("previs.apply", { ...args, operations: [{ op: "environment.set", environment }] })),
  );
  server.registerTool(
    "previs_light_edit",
    {
      title: "Add, change or remove a stage light",
      description: "Use position and target to aim directional, spot and rectangular area lights. Each committed edit is undoable.",
      inputSchema: {
        ...edits,
        operation: z.discriminatedUnion("op", [
          z.strictObject({ op: z.literal("light.add"), light }),
          z.strictObject({ op: z.literal("light.update"), lightId: id, patch: light.omit({ id: true }).partial() }),
          z.strictObject({ op: z.literal("light.delete"), lightId: id }),
        ]),
      },
      annotations: write,
    },
    ({ operation, ...args }) => wrap(() => tools.write("previs.apply", { ...args, operations: [operation] })),
  );
  server.registerTool(
    "previs_production_card",
    {
      title: "Save or remove a production card",
      description:
        "Create or replace a full text, reference, world, cast, location, shot or task card. An image uses an imported project asset hash.",
      inputSchema: {
        ...edits,
        operation: z.discriminatedUnion("op", [
          z.strictObject({ op: z.literal("production.card.put"), card }),
          z.strictObject({ op: z.literal("production.card.remove"), id }),
        ]),
      },
      annotations: write,
    },
    ({ operation, ...args }) => wrap(() => tools.write("previs.apply", { ...args, operations: [operation] })),
  );
  server.registerTool(
    "previs_multicam_edit",
    {
      title: "Save a multicamera cut or make a new scene from it",
      description:
        "Store named camera segments using scene-time microseconds, remove a stored edition, or create an editable new scene from its editionId. The original cut stays available.",
      inputSchema: {
        ...edits,
        operation: z.discriminatedUnion("op", [
          z.strictObject({ op: z.literal("multicam.store"), edition }),
          z.strictObject({ op: z.literal("multicam.remove"), editionId: id }),
          z.strictObject({ op: z.literal("multicam.createScene"), editionId: id }),
        ]),
      },
      annotations: write,
    },
    ({ operation, ...args }) => wrap(() => tools.write("previs.apply", { ...args, operations: [operation] })),
  );
  server.registerTool(
    "previs_shot_export",
    {
      title: "Export one shot to video",
      description:
        "Use the stored shot range and camera. Render jobs require the desktop renderer. Poll previs_job_status with its jobId.",
      inputSchema: { ...scope, shotId: id },
      annotations: write,
    },
    (args) => wrap(() => tools.write("previs.export", { ...args, format: "video" })),
  );
  const cmdScope = {
    projectId: scope.projectId,
    branchId: scope.branchId,
    commandId: scope.commandId,
    expectedHead: scope.expectedHead,
  };
  const batch = (
    operation: string,
    args: z.infer<z.ZodObject<typeof cmdScope>> & Record<string, unknown>,
  ): Promise<CommandResult> => {
    const { projectId, branchId, expectedHead, commandId, ...payload } = args;
    return core.dispatch({ protocol: PROTOCOL, projectId, branchId, expectedHead, commandId, operation, payload });
  };
  server.registerTool(
    "previs_batch_start",
    {
      title: "Start a shot export queue",
      description:
        "Select shots with their scene revisions. A Director turn focused on a scene can queue only its shots. Render with the desktop project open.",
      inputSchema: { ...cmdScope, ...OperationPayloads["previs.batch-start"].shape },
      annotations: write,
    },
    (args) => wrap(() => batch("previs.batch-start", args)),
  );
  server.registerTool(
    "previs_batch_status",
    {
      title: "Read the current shot export queue",
      inputSchema: { branchId: scope.branchId, nodeId: scope.nodeId },
      annotations: read,
    },
    (args) => wrap(() => core.read({ kind: "previs.batch-status", ...args })),
  );
  server.registerTool(
    "previs_batch_control",
    {
      title: "Pause, resume or end a shot export queue",
      inputSchema: { ...cmdScope, ...OperationPayloads["previs.batch-control"].shape },
      annotations: write,
    },
    (args) => wrap(() => batch("previs.batch-control", args)),
  );
  server.registerTool(
    "previs_reference_analyze",
    {
      title: "Analyze an imported reference video",
      description:
        "Run the desktop's local cut, representative frame, face and subtitle analysis. Select speech-en or speech-zh for speech transcription (model download on first use); attachAudio saves a local scratch audio asset. For optional Codex vision, pass vision:true. Set smartWhiteModel:true for same-shot actor tier decisions and denser frames. A desktop confirmation names the source before representative frames are sent to Codex. Alternatively read JPEGs with previs_reference_frame.",
      inputSchema: ReferenceAnalysisStart.shape,
      annotations: write,
    },
    (args) => wrap(() => core.call("reference.start", args)),
  );
  server.registerTool(
    "previs_reference_status",
    {
      title: "Read reference analysis progress, shots and dialogue",
      description:
        "Retrieve the source metadata, candidate shots, person detections, dialogue cues, scratch audio and warnings. Check state before using the result.",
      inputSchema: ReferenceAnalysisQuery.shape,
      annotations: read,
    },
    (args) => wrap(() => core.call("reference.status", args)),
  );
  server.registerTool(
    "previs_reference_cancel",
    { title: "Cancel a reference video analysis", inputSchema: ReferenceAnalysisQuery.shape, annotations: write },
    (args) => wrap(() => core.call("reference.cancel", args)),
  );
  server.registerTool(
    "previs_reference_frame",
    {
      title: "Inspect a representative reference frame",
      inputSchema: { ...ReferenceAnalysisQuery.shape, shotIndex: z.int().min(0).max(239) },
      annotations: read,
    },
    async (args) => {
      const result = await wrap(() =>
        core.call<{ data: string; jobId: string; keyframeUs: number }>("reference.frame", args),
      );
      if ("structuredContent" in result && !result.isError && result.structuredContent) {
        const { data, ...meta } = result.structuredContent.data as { data: string; jobId: string; keyframeUs: number };
        return {
          structuredContent: meta,
          content: [
            { type: "image", data, mimeType: "image/jpeg" },
            { type: "text", text: JSON.stringify(meta) },
          ],
        };
      }
      return result;
    },
  );
  server.registerTool(
    "previs_reference_compare",
    {
      title: "Compare reference and rendered frames",
      description: "Review 1–8 zero-based program frames in a completed native video export. Pass its jobId with original node/scene scope. Each JPEG places the linked source on the left and that exact frozen render on the right. Includes source picture indices, scene times and export revision. Re-export after editing to review new results.",
      inputSchema: ReferenceRenderCompare.shape,
      annotations: read,
    },
    async args => {
      type Review = { jobId: string; revision: number; pairs: Array<{ data: string; programFrame: number }> };
      const result = await wrap(() => core.call<Review>("reference.compare", args));
      if (result.isError || !("structuredContent" in result) || !result.structuredContent) return result;
      const { pairs, ...receipt } = result.structuredContent.data as Review;
      const metadata = { ...receipt, order: "original-left/render-right", pairs: pairs.map(({ data, ...pair }) => pair) };
      return {
        structuredContent: metadata,
        content: [
          { type: "text" as const, text: JSON.stringify(metadata) },
          ...pairs.map(pair => ({ type: "image" as const, mimeType: "image/jpeg", data: pair.data })),
        ],
      };
    },
  );
  server.registerTool(
    "previs_reference_compare_current",
    {
      title: "Compare current scene stills with the original film",
      description: "Render 1–8 exact stills from the specified current scene revision and pair each with its linked original film frame. Specify exactly one of frames (zero-based program frames at scene export FPS) or timesUs (scene microseconds). Returns JPEGs with original left and current scene right, scene times and decoded source indices. No video, canvas card or undo entry is created.",
      inputSchema: ReferenceCurrentCompare.shape,
      annotations: read,
    },
    async args => {
      type Review = { revision: number; head: string; sourceHash: string;
        pairs: Array<{ data: string; programFrame?: number; sceneTimeUs: number; sourceFrame: number }> };
      const result = await wrap(() => core.call<Review>("reference.compare-current", args));
      if (result.isError || !("structuredContent" in result) || !result.structuredContent) return result;
      const { pairs, ...receipt } = result.structuredContent.data as Review;
      const metadata = { ...receipt, order: "original-left/current-scene-right", pairs: pairs.map(({ data, ...pair }) => pair) };
      return { structuredContent: metadata, content: [
        { type: "text" as const, text: JSON.stringify(metadata) },
        ...pairs.map(pair => ({ type: "image" as const, mimeType: "image/jpeg", data: pair.data })),
      ] };
    },
  );
  server.registerTool(
    "previs_reference_reconstruct",
    {
      title: "Create an editable scene from a reviewed reference plan",
      description:
        "Append the reconstruction after the scoped scene using the same shot, blocking and dialogue builder as the reference desk. Read previs_reference_skill first. Supply reviewed shot plans, source video metadata, and optionally cues and an imported audio hash. Supply cameraKeys for compound camera motion and setObjects for editable, parented geometry with keyed transforms. Use source-time prompts and actor samples including off-frame landmarks, camera-relative facing, optionally known depth and visibility. Establish metric set geometry and actor clearance before refining gestures. After creating the scene, scan each shot with previs_collision_check, repair confirmed major intersections and rescan. Review the rendered take with previs_reference_compare. Set plan.smartWhiteModel:true to honor the reviewed per-shot per-actor tier selections; the default is L2 for each actor.",
      inputSchema: { ...edits, plan: ReferenceReconstruction },
      annotations: write,
    },
    ({ plan, ...args }) =>
      wrap(() => tools.write("previs.apply", { ...args, operations: [{ op: "reference.reconstruct", plan }] })),
  );
}
