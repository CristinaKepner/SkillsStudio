import { z } from "zod";
import { StageViewTarget } from "./stage-view";

export const StageMediaPick = StageViewTarget.extend({ kind: z.enum(["audio", "video", "image", "text"]) });
export type StageMediaPick = z.infer<typeof StageMediaPick>;
