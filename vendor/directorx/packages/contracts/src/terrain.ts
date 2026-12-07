import { z } from "zod";
import { MAX_STAGE_PATH_POINTS, getStagePathPreset, type TerrainStroke } from "@dx/previs";

const coordinate = z.number().min(-100_000).max(100_000);
export const TerrainCancelRequest = z.strictObject({ projectId: z.uuid(), commandId: z.uuid() });
export type TerrainCancelRequest = z.infer<typeof TerrainCancelRequest>;
const editScope = TerrainCancelRequest.extend({
  branchId: z.uuid(), expectedHead: z.uuid(), nodeId: z.uuid(),
  sceneId: z.string().min(1).max(128), expectedSceneRevision: z.int().nonnegative(),
});
export const RoadPresetsRequest = z.strictObject({});
export const RoadDrawRequest = editScope.extend({
  presetId: z.string().max(128).refine(id => getStagePathPreset(id)?.kind === "road", "Unknown road preset"),
  points: z.array(z.tuple([coordinate, coordinate, coordinate])).min(2).max(MAX_STAGE_PATH_POINTS),
  width: z.number().min(.5).max(64).optional(),
  fitRoadbed: z.boolean().optional(), openWalls: z.boolean().optional(), roadOffset: z.number().min(-12).max(60).optional(),
});
export type RoadDrawRequest = z.infer<typeof RoadDrawRequest>;

/** Exact snapshot scope: a stroke never silently rebases onto a changed scene. */
export const TerrainApplyRequest = editScope.extend({ stroke: z.unknown() });
export type TerrainApplyRequest = z.infer<typeof editScope> & { stroke: TerrainStroke };
export interface TerrainApplyResult {
  changed: boolean; sceneId: string; branchId: string; head: string;
  objects: number; meshes: number; warnings: string[]; sceneRevision: number; roadObjectId?: string; createdObjectIds?: string[];
}
export interface TerrainCancelResult { cancelled: boolean; state: "unknown" | "running" | "committing" | "complete" | "cancelled" | "failed" }

export type TerrainEditScope = z.infer<typeof editScope>;
const point = z.tuple([coordinate, coordinate, coordinate]);
const points = z.array(point).min(1).max(512);
const id = z.string().min(1).max(128);
const diameter = z.number().min(.5).max(160);
const seed = z.int().min(0).max(0xffffffff).optional();
const brush = { points, diameter, falloff: z.number().min(0).max(1).optional(), seed };
const scattering = { density: z.number().min(0).max(1).optional(), spacing: z.number().min(.25).max(100).optional(), variation: z.number().min(0).max(1).optional() };
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/).optional();
const height = z.number().min(-10000).max(10000);
export const TerrainCatalogRequest = z.strictObject({
  category: z.enum(["starter", "construction", "terrain", "landform", "surface", "paving", "water", "vegetation"]).optional(),
  search: z.string().max(128).optional(), offset: z.int().nonnegative().optional(), limit: z.int().min(1).max(100).optional(),
});
export const TerrainInspectRequest = z.strictObject({
  projectId: z.uuid(), branchId: z.uuid(), nodeId: z.uuid(), sceneId: id,
  samples: z.array(z.tuple([coordinate, coordinate])).max(64).optional(),
  objectId: id.optional().describe("Return detailed world-space controls or a mesh material palette for this object."),
});
export const NativeTerrainRequest = editScope.extend({
  brush: z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("create"), size: z.number().min(8).max(512), starter: id.optional(), relief: z.number().min(0).max(60).optional(), seed }),
    z.strictObject({ action: z.literal("sculpt"), ...brush,
      mode: z.enum(["raise","lower","smooth","flatten","level","plateau","ramp","ridge","terrace","cliff","noise","slope"]),
      height: height.optional(), stepHeight: z.number().min(.05).max(100).optional(), area: z.boolean().optional() }),
    z.strictObject({ action: z.literal("preset"), ...brush, diameter: diameter.optional(), presetId: id,
      asModel: z.boolean().optional(), area: z.boolean().optional(), companions: z.boolean().optional(),
      color, waterlineOffset: height.optional(), ...scattering }),
    z.strictObject({ action: z.literal("water"), ...brush, area: z.boolean().optional(), height, color, companions: z.boolean().optional() }),
    z.strictObject({ action: z.literal("eraseWater"), ...brush, area: z.boolean().optional() }),
    z.strictObject({ action: z.literal("paintMaterial"), ...brush, objectId: id, materialIndex: z.int().nonnegative(), companions: z.boolean().optional() }),
    z.strictObject({ action: z.literal("scatter"), ...brush, sourceObjectId: id, ...scattering }),
    z.strictObject({ action: z.literal("eraseScatter"), ...brush, sourceObjectId: id.optional() }),
  ]),
});
export const NativeConstructionRequest = editScope.extend({
  path: z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("wall"), presetId: id, points: z.array(point).min(2).max(MAX_STAGE_PATH_POINTS),
      width: z.number().min(.1).max(5).optional(), height: z.number().min(.2).max(12).optional(), openWalls: z.boolean().optional() }),
    z.strictObject({ action: z.literal("extend"), objectId: id, end: z.enum(["start","end"]),
      points: z.array(point).min(1).max(MAX_STAGE_PATH_POINTS-2).describe("New contacts in order travelling away from the existing endpoint."),
      fitRoadbed: z.boolean().optional(), openWalls: z.boolean().optional(), roadOffset: z.number().min(-12).max(60).optional() }),
    z.strictObject({ action: z.literal("moveControl"), objectId: id, index: z.int().min(0).max(MAX_STAGE_PATH_POINTS-1), position: point,
      fitRoadbed: z.boolean().optional(), openWalls: z.boolean().optional() }),
    z.strictObject({ action: z.literal("segmentWidth"), objectId: id, index: z.int().min(0).max(MAX_STAGE_PATH_POINTS-2), width: z.number().min(.5).max(64),
      fitRoadbed: z.boolean().optional(), openWalls: z.boolean().optional() }),
    z.strictObject({ action: z.literal("erase"), points, diameter }),
  ]),
});
export type NativeTerrainBrush = z.infer<typeof NativeTerrainRequest>["brush"];
export type NativeConstructionPath = z.infer<typeof NativeConstructionRequest>["path"];
