import { z } from "zod";

const id = z.string().min(1).max(128);
export const StageViewTarget = z.strictObject({ projectId: z.uuid(), branchId: z.uuid(), nodeId: z.uuid(), sceneId: id });
export const StageViewAction = z.discriminatedUnion("action", [
  z.strictObject({ action:z.enum(["open","status","play","pause","reveal","stop_recording","handheld_start","handheld_stop","handheld_review","handheld_draft"]) }),
  z.strictObject({ action:z.literal("history"), direction:z.enum(["undo","redo"]), expectedHead:z.uuid() }),
  z.strictObject({ action: z.literal("seek"), timeUs: z.int().min(0).max(86400000000) }),
  z.strictObject({ action: z.literal("view"), mode: z.enum(["free", "film", "top"]) }),
  z.strictObject({ action: z.literal("select"), objectId: id }),
  z.strictObject({ action: z.literal("frame"), objectIds: z.array(id).min(1).max(64).optional() }),
  // SkillsStudio's world overview opens the stage on one place (scene) of the experiment.
  z.strictObject({ action: z.literal("scene"), to: id }),
  z.strictObject({ action: z.literal("panel"), panel: z.enum(["production","library","terrain","objects","characters","motions","assets","cameras","regions","lights","environment"]) }),
  z.strictObject({ action: z.literal("timeline"), collapsed: z.boolean().optional(), zoom: z.number().min(1).max(8).optional(),
    onlySelected: z.boolean().optional(), expandedObjects: z.array(id).max(256).optional() }),
  z.strictObject({ action: z.literal("record_dialogue"), clipId: id }),
  z.strictObject({ action: z.literal("glb"), geometry: z.enum(["terrain","scene"]), water: z.boolean(), dressing: z.boolean() }),
  z.strictObject({ action: z.literal("multicam_candidates"), cameraIds: z.array(id).min(2).max(16) }),
]);
export const StageViewRequest = StageViewTarget.extend({ control: StageViewAction });
export type StageViewRequest = z.infer<typeof StageViewRequest>;
export type StageViewAction = z.infer<typeof StageViewAction>;
export interface StageViewMessage { id: string; request: StageViewRequest; deadline: number; revision:number }
export interface StageViewReply { id: string; value?: unknown; reason?: string }
