import { MAX_STAGE_OBJECT_KEYS, REFERENCE_GESTURE_ASSETS, REFERENCE_JOINT_LANDMARKS } from "@dx/previs";
import { z } from "zod";

const id = z.string().trim().min(1).max(128);
const name = z.string().trim().min(1).max(256);
const time = z.int().min(0).max(86_400_000_000);
const normal = z.number().min(0).max(1);
const hash = z.string().regex(/^sha256:[a-f0-9]{64}$/);
export const ReferenceAnalysisScope = z.strictObject({
  projectId: z.uuid(),
  branchId: z.uuid(),
  nodeId: z.uuid(),
  sceneId: id,
});
export const ReferenceAnalysisStart = ReferenceAnalysisScope.extend({
  jobId: z.uuid(),
  assetHash: hash,
  name: name.optional(),
  dialogueMode: z.enum(["auto", "speech-en", "speech-zh"]).optional(),
  attachAudio: z.boolean().optional(),
  vision: z.boolean().optional(),
  smartWhiteModel: z.boolean().optional(),
});
export const ReferenceAnalysisQuery = ReferenceAnalysisScope.extend({ jobId: z.uuid() });
export const ReferenceRenderCompare = ReferenceAnalysisQuery.extend({
  frames: z.array(z.int().min(0).max(216000)).min(1).max(8),
});
export const ReferenceCurrentCompare = ReferenceAnalysisScope.extend({
  expectedHead: z.uuid().optional(),
  expectedSceneRevision: z.int().nonnegative(),
  frames: z.array(z.int().min(0).max(216000)).min(1).max(8).optional(),
  timesUs: z.array(time).min(1).max(8).optional(),
}).refine(input => (input.frames === undefined) !== (input.timesUs === undefined), {
  message: "Specify either program frames or scene times",
});
export type ReferenceCurrentCompare = z.infer<typeof ReferenceCurrentCompare>;
const screenPoint = z.strictObject({ x: z.number(), y: z.number(), depthM: z.number().positive().optional() });
const screenHeight = z.number().positive().max(10);
const cameraVector = z.tuple([z.number(), z.number(), z.number()]);
const referenceMotionSample = z.strictObject({
  timeUs: time,
  visible: z.boolean().optional(),
  facingDeg: z.number().optional(),
  gesture: z.strictObject({ assetId: z.enum(REFERENCE_GESTURE_ASSETS), phase: normal }).optional(),
  root: screenPoint.extend({ height: screenHeight.optional(), position: cameraVector.optional(), floorY: z.number().optional(),
    airborne: z.strictObject({ footY: normal, groundY: normal }).optional(),
  }).optional(),
  joints: z.array(screenPoint.extend({ id: z.enum(REFERENCE_JOINT_LANDMARKS) })).max(REFERENCE_JOINT_LANDMARKS.length).optional(),
});
const referenceCameraKey = z.strictObject({
  timeUs: time, position: cameraVector, target: cameraVector, fov: z.number().min(5).max(150).optional(),
  ease: z.enum(["linear", "smooth", "hold"]).optional(),
});
const setVector = z.tuple([z.number(), z.number(), z.number()]);
const dimension = z.number().gt(.0001);
const setSize = z.tuple([dimension, dimension, dimension]);
export const ReferenceSetObjectInput = z.strictObject({
  key: id, parent: id.optional(), name, kind: z.enum(["group", "box", "sphere", "cylinder"]),
  position: setVector.optional(), rotation: setVector.optional(), size: setSize.optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(), visible: z.boolean().optional(),
  keys: z.array(z.strictObject({
    timeUs: time, position: setVector.optional(), rotation: setVector.optional(), scale: setSize.optional(),
    visible: z.boolean().optional(), ease: z.enum(["linear", "smooth", "hold"]).optional(),
  })).max(2046).optional(),
});
const referencePrompt = z.strictObject({ startUs: time, endUs: time, text: z.string().trim().min(1).max(2000) });
export const ReferenceReconstruction = z.strictObject({
  name,
  smartWhiteModel: z.boolean().optional(),
  source: z.strictObject({
    assetHash: hash,
    name,
    width: z.int().positive(),
    height: z.int().positive(),
    fps: z.number().positive(),
    durationUs: time.positive(),
  }),
  shots: z
    .array(
      z.strictObject({
        startUs: time,
        endUs: time,
        name,
        framing: z.enum(["wide", "medium", "close"]),
        cameraKeys: z.array(referenceCameraKey).min(1).max(2048).optional(),
        movement: z.enum(["fixed", "push", "pull", "truckLeft", "truckRight", "panLeft", "panRight"]),
        setting: z.enum(["interior", "exterior", "unspecified"]),
        actors: z
          .array(
            z.strictObject({
              name,
              x: normal,
              color: z.string().regex(/^#[0-9a-f]{6}$/i).optional().describe(
                "Omit to use the stage character palette. A user-requested color is a preference. Neutral or similar colors are reassigned. Reuse the actor name across shots and tiers.",
              ),
              y: normal.optional(),
              height: screenHeight.optional(),
              posture: z.enum(["standing", "seated"]).optional(),
              postureKeys: z.array(z.strictObject({ timeUs: time, posture: z.enum(["standing", "seated"]) })).max(16).optional(),
              whiteModel: z.strictObject({
                tier: z.enum(["L0", "L1", "L2"]),
                reason: z.string().trim().min(1).max(500),
                locomotion: z.enum(["walk", "run", "other"]).optional(),
                prompt: z.string().trim().min(1).max(400).optional(),
                samples: z.array(referenceMotionSample).max(MAX_STAGE_OBJECT_KEYS).optional(),
              }).optional(),
            }),
          )
          .max(32),
        setObjects: z.array(ReferenceSetObjectInput).max(512).optional(),
        props: z
          .array(
            z.strictObject({
              kind: z.enum(["chair", "table", "sofa", "cabinet", "bookcase", "lamp", "box"]),
              name,
              x: normal,
              depth: z.enum(["foreground", "middle", "background"]),
            }),
          )
          .max(32)
          .optional(),
        prompts: z.array(referencePrompt).max(16).optional(),
        color: z
          .string()
          .regex(/^#[a-f0-9]{6}$/i)
          .optional(),
        notes: z.string().max(2000).optional(),
      }),
    )
    .min(1)
    .max(128),
  cues: z
    .array(
      z.strictObject({
        startUs: time,
        endUs: time,
        text: z.string().trim().min(1).max(2000),
        speaker: name.optional(),
      }),
    )
    .max(2048)
    .optional(),
  audio: z.strictObject({ hash, durationUs: time.positive(), peaks: z.array(normal).max(256) }).optional(),
});
