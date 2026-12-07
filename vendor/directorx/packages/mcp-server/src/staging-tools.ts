import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { createCamera, createPropObject, listMotionAssets } from "@dx/previs";
import { read, scope, wrap, write } from "./previs-registration";
import type { PrevisTools } from "./previs-tools";
import type { CapabilityDescriptor } from "./capabilities";

const id = z.string().trim().min(1).max(128),
  name = z.string().trim().min(1).max(256),
  time = z.int().min(0).max(86_400_000_000);
const vec = z.tuple([z.number(), z.number(), z.number()]);
const region = z.strictObject({
  id,
  name,
  description: z.string().max(4000),
  vertices: z
    .array(z.tuple([z.number(), z.number()]))
    .min(3)
    .max(256),
  minY: z.number(),
  maxY: z.number(),
});
const task = z.strictObject({
  id,
  title: name,
  description: z.string().max(4000),
  regionId: id.optional(),
  objectIds: z.array(id),
  shotIds: z.array(id),
});
const plan = z.strictObject({
  goal: z.string().max(4000),
  shotArrangement: z.string().max(4000),
  regionId: id.optional(),
  beats: z.array(z.strictObject({ id, text: z.string().max(2000), timeUs: time, regionId: id.optional() })),
});
export const cameraFocusSchema = z.strictObject({
  mode: z.enum(["off", "center", "distance", "subject"]),
  distanceM: z.number().positive(),
  fStop: z.number().positive(),
  subjectId: id.optional(),
});
const camera = z
  .strictObject({
    name,
    position: vec,
    target: vec,
    fov: z.number(),
    near: z.number().positive(),
    far: z.number().positive(),
    followObjectId: id.nullable(),
    focus: cameraFocusSchema.nullable(),
    motion: z.strictObject({
      type: z.enum(["fixed", "dolly", "truck", "orbit", "keyframes"]),
      startUs: time,
      endUs: time,
      from: vec.optional(),
      to: vec.optional(),
      center: vec.optional(),
      radius: z.number().optional(),
      startAngle: z.number().optional(),
      endAngle: z.number().optional(),
      keyframes: z
        .array(
          z.strictObject({
            timeUs: time,
            position: vec,
            target: vec,
            fov: z.number().optional(),
            rollDeg: z.number().min(-180).max(180).optional(),
            focus: cameraFocusSchema.optional(),
            ease: z.enum(["linear", "smooth", "hold"]).optional(),
          }),
        )
        .max(4096)
        .optional(),
    }),
  })
  .partial();
const edits = { ...scope, dryRun: z.boolean().optional() };
const stagingNames = [
  "previs_stage_catalog",
  "previs_place_prop",
  "previs_camera_edit",
  "previs_region_edit",
  "previs_stage_plan",
];
export const STAGING_CAPABILITY: CapabilityDescriptor = {
  id: "previs.staging",
  kind: "canvas",
  title: "Stage cameras, props, regions and scene plans",
  description:
    "Browse cloud stage objects and motion clips, place props, set camera optics and movement, define regions, story beats and scene tasks.",
  tools: stagingNames,
  readOnly: false,
  requiresPaidApproval: false,
  resultKinds: ["library", "scene", "receipt"],
};

export function registerStagingTools(server: McpServer, tools: PrevisTools) {
  server.registerTool(
    "previs_stage_catalog",
    {
      title: "Browse cloud objects or motion clips",
      description: "For props, search the cloud object library and use previs_place_cloud_asset with the returned ID. Motion IDs are used for character animation.",
      inputSchema: { library: z.enum(["props", "motions"]), query: z.string().trim().max(150).optional(),
        offset: z.int().nonnegative().optional(), limit: z.int().min(1).max(100).optional() },
      annotations: read,
    },
    ({ library, query, offset = 0, limit }) =>
      wrap(async () => {
        if (library === "props") {
          const page = await tools.cloudAssets({ query, offset, limit }) as { total: number; entries: unknown[] };
          return { library, total: page.total, entries: page.entries };
        }
        const keyword = query?.toLocaleLowerCase() ?? "";
        const matches = listMotionAssets().filter(item =>
          [item.id, item.name, item.nameZh].some(label => label?.toLocaleLowerCase().includes(keyword)));
        return { library, total: matches.length, entries: matches.slice(offset, limit ? offset + limit : undefined) };
      }),
  );
  server.registerTool(
    "previs_place_prop",
    {
      title: "Replay a legacy Sand3D prop placement",
      description:
        "Compatibility for saved workflows that already contain a Sand3D ID. For new props, use previs_cloud_assets and previs_place_cloud_asset.",
      inputSchema: { ...edits, assetId: id, objectId: id, name: name.optional(), position: vec.optional() },
      annotations: write,
    },
    ({ assetId, objectId, name, position, ...args }) =>
      wrap(() => {
        const object = createPropObject(assetId, name, objectId);
        if (position) object.transform.position = position;
        return tools.write("previs.apply", { ...args, operations: [{ op: "object.add", object }] });
      }),
  );
  server.registerTool(
    "previs_camera_edit",
    {
      title: "Add, adjust or remove a camera",
      description:
        "For a new camera choose an ID, position, target and optional lens settings. Keyed, orbit, truck and dolly use the native camera motion types. FOV and camera focus use the stage's existing units.",
      inputSchema: {
        ...edits,
        operation: z.discriminatedUnion("op", [
          z.strictObject({
            op: z.literal("camera.add"),
            cameraId: id,
            name,
            position: vec.optional(),
            target: vec.optional(),
          }),
          z.strictObject({ op: z.literal("camera.update"), cameraId: id, patch: camera }),
          z.strictObject({ op: z.literal("camera.delete"), cameraId: id }),
        ]),
      },
      annotations: write,
    },
    ({ operation, ...args }) =>
      wrap(() => {
        if (operation.op !== "camera.add") return tools.write("previs.apply", { ...args, operations: [operation] });
        const camera = createCamera(operation.name, operation.cameraId);
        if (operation.position) camera.position = operation.position;
        if (operation.target) camera.target = operation.target;
        return tools.write("previs.apply", { ...args, operations: [{ op: "camera.add", camera }] });
      }),
  );
  server.registerTool(
    "previs_region_edit",
    {
      title: "Draw, change, duplicate or delete a stage region",
      description:
        "Use an X/Z polygon in world metres with vertical bounds minY and maxY. Region IDs can be attached to shots and tasks.",
      inputSchema: {
        ...edits,
        operation: z.discriminatedUnion("op", [
          z.strictObject({ op: z.literal("region.add"), region }),
          z.strictObject({ op: z.literal("region.update"), regionId: id, patch: region.omit({ id: true }).partial() }),
          z.strictObject({ op: z.literal("region.duplicate"), regionId: id, newId: id }),
          z.strictObject({ op: z.literal("region.delete"), regionId: id }),
        ]),
      },
      annotations: write,
    },
    ({ operation, ...args }) => wrap(() => tools.write("previs.apply", { ...args, operations: [operation] })),
  );
  server.registerTool(
    "previs_stage_plan",
    {
      title: "Set scene goals, story beats or production tasks",
      inputSchema: {
        ...edits,
        operation: z.discriminatedUnion("op", [
          z.strictObject({ op: z.literal("planning.set"), planning: plan }),
          z.strictObject({ op: z.literal("task.add"), task }),
          z.strictObject({ op: z.literal("task.update"), taskId: id, patch: task.omit({ id: true }).partial() }),
          z.strictObject({ op: z.literal("task.delete"), taskId: id }),
        ]),
      },
      annotations: write,
    },
    ({ operation, ...args }) => wrap(() => tools.write("previs.apply", { ...args, operations: [operation] })),
  );
}
