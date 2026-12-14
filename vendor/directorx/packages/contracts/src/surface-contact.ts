import { z } from "zod";

export const SURFACE_PROBE_PARTS = [
  "leftHand", "rightHand", "leftForearm", "rightForearm", "leftFoot", "rightFoot",
] as const;
export const SURFACE_TARGET_PARTS = [
  "body", "torso", "chest", "pelvis", "head", ...SURFACE_PROBE_PARTS,
] as const;
export type SurfaceProbePart = typeof SURFACE_PROBE_PARTS[number];
export type SurfaceTargetPart = typeof SURFACE_TARGET_PARTS[number];

export const SurfaceContactRequest = z.strictObject({
  projectId: z.uuid(),
  branchId: z.uuid(),
  nodeId: z.uuid(),
  sceneId: z.string().min(1).max(128),
  expectedSceneRevision: z.int().min(0),
  shotId: z.string().min(1).max(128).optional(),
  timesUs: z.array(z.int().min(0).max(86_400_000_000)).min(1).max(24)
    .refine(times => new Set(times).size === times.length, "Duplicate scene times"),
  actorId: z.string().min(1).max(128),
  sourcePart: z.enum(SURFACE_PROBE_PARTS),
  target: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("ground") }),
    z.strictObject({
      kind: z.literal("object"),
      objectId: z.string().min(1).max(128),
      part: z.enum(SURFACE_TARGET_PARTS).optional(),
    }),
  ]),
  toleranceM: z.number().min(0).max(.25).optional(),
});
export type SurfaceContactRequest = z.infer<typeof SurfaceContactRequest>;

type SurfacePoint = [number, number, number];
export type SurfaceContactSample =
  | { timeUs: number; status: "unavailable"; reason: "not-visible" | "missing-mesh" | "not-skinned" | "empty-surface" | "surface-too-large" }
  | { timeUs: number; status: "separated" | "near" | "intersects" | "contained"; distanceM: number;
      sourcePoint: SurfacePoint; targetPoint: SurfacePoint; targetNormal: SurfacePoint;
      targetGeometry: "skinned" | "mesh" };
export type SurfaceContactReport = Omit<SurfaceContactRequest, "timesUs" | "expectedSceneRevision" | "toleranceM"> & {
  revision: number;
  head: string;
  toleranceM: number;
  samples: SurfaceContactSample[];
};
