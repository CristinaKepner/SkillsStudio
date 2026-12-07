import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { JOINT_CURVE_AXES, JOINT_CURVE_LAYERS, JOINT_CURVE_MODES, MAX_STAGE_OBJECT_KEYS,
  sameJointCurve, type JointCurveOperation, type SceneDocument, type StageDocument } from "@dx/previs";
import { DxError } from "@dx/contracts";
import type { PrevisTools } from "./previs-tools";
import { read, scope, wrap, write } from "./previs-registration";

const id = z.string().min(1).max(128);
const timeUs = z.int().min(0).max(86_400_000_000);
const scalar = z.number().min(-100_000).max(100_000);
const layer = z.enum(JOINT_CURVE_LAYERS);
const channel = { jointId: id, axis: z.enum(JOINT_CURVE_AXES), layer };
const key = z.strictObject({
  timeUs,
  value: scalar,
  interpolation: z.enum(JOINT_CURVE_MODES),
  inSlope: scalar.optional(),
  outSlope: scalar.optional(),
});
const edit = z.discriminatedUnion("kind", [
  z.strictObject({ ...channel, kind: z.literal("setKey"), key, previousTimeUs: timeUs.optional() }),
  z.strictObject({ ...channel, kind: z.literal("setCurve"), keys: z.array(key).min(1).max(MAX_STAGE_OBJECT_KEYS) }),
  z.strictObject({ ...channel, kind: z.literal("deleteKey"), timeUs }),
  z.strictObject({ ...channel, kind: z.literal("deleteCurve") }),
]);

export function registerJointCurveTools(server: McpServer, tools: PrevisTools): void {
  server.registerTool("previs_joint_curves_read", {
    title: "Read joint animation curves",
    description: "Read a character's authored base and additive joint curves, stage scope and scene revision. Filter jointId or layer to keep the result compact. Use previs_rig_inspect for evaluated poses and valid bone IDs.",
    inputSchema: { nodeId: scope.nodeId, sceneId: scope.sceneId, objectId: id, jointId: id.optional(), layer: layer.optional() },
    annotations: read,
  }, args => wrap(async () => {
    const stage = await tools.read({ nodeId: args.nodeId, sceneId: args.sceneId }) as {
      projectId: string; branchId: string; head: string; scene: SceneDocument;
    };
    const actor = stage.scene.objects.find(object => object.id === args.objectId && object.kind === "character");
    if (!actor) throw new DxError("input.invalid", { reason: "pose-needs-character", objectId: args.objectId });
    return {
      projectId: stage.projectId, branchId: stage.branchId, head: stage.head,
      nodeId: args.nodeId, sceneId: stage.scene.sceneId, revision: stage.scene.revision,
      objectId: actor.id,
      curves: (actor.jointCurves ?? []).filter(curve => (!args.jointId || curve.jointId === args.jointId)
        && (!args.layer || curve.layer === args.layer)),
    };
  }));

  server.registerTool("previs_joint_curves", {
    title: "Edit per-joint animation and action corrections",
    description: "Upsert or retime one key with setKey (previousTimeUs for a move), replace a single channel with sorted setCurve keys, or use deleteKey/deleteCurve. Each channel is a bone ID, local x/y/z axis, and layer. Base values are bind-Euler offsets for authored poses; use additive for a joint-local corrective rotation over an action clip, composed after base motion and before live IK. Oversampled action clips and sibling channels remain editable. Values are unwrapped radians; cubic slopes are radians per second, with the neighboring secant used when absent. The interpolation setting leads toward the next key. Values hold at both ends; bracket a local additive change with zero keys. Scene time is integer µs. Edits form one undo point and support dryRun. Read the existing curves before replacing any full channel.",
    inputSchema: { ...scope, objectId: id, edits: z.array(edit).min(1).max(100), dryRun: z.boolean().optional() },
    annotations: write,
  }, ({ objectId, edits, ...args }) => wrap(async () => {
    const operations: JointCurveOperation[] = edits.map(edit => ({ op: "pose.curve.edit", objectId, edit }));
    const receipt = await tools.write("previs.apply", { ...args, operations });
    if (!receipt.ok) return receipt;
    const { value, ...metadata } = receipt;
    const scene = (value as { document: StageDocument }).document.scenes.find(candidate => candidate.sceneId === args.sceneId)!;
    const actor = scene.objects.find(object => object.id === objectId)!;
    return {
      ...metadata, sceneId: scene.sceneId, revision: args.dryRun ? args.expectedSceneRevision : scene.revision,
      dryRun: args.dryRun === true, objectId,
      curves: (actor.jointCurves ?? []).filter(curve => edits.some(edit => sameJointCurve(curve, edit))),
    };
  }));
}
