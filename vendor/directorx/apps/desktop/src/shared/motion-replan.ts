import type { MotionReplanRequest, MotionReplanSummary, SceneDocument } from "@dx/previs";
import type { CommandResult } from "@dx/contracts";

export interface ReplanScope {
  projectId: string; branchId: string; expectedHead: string; commandId: string;
  nodeId: string; sceneId: string; expectedSceneRevision: number;
}
export type ReplanStart = ReplanScope & { request: MotionReplanRequest };
export interface ReplanQuery { projectId: string; branchId: string; planId: string }
export interface ReplanDraft extends ReplanStart {
  planId: string; state: "preview" | "applying" | "applied" | "cancelled" | "stale";
  summary: MotionReplanSummary; scene?: SceneDocument; receipt?: CommandResult;
}
