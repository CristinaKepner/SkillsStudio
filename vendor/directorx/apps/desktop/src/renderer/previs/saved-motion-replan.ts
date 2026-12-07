import type { CanvasView } from "@dx/contracts";
import type { SceneDocument } from "@dx/previs";
import type { ReplanDraft } from "../../shared/motion-replan";

export type SavedMotionReplan = ReplanDraft & { originalScene: SceneDocument; eventId: string; opened: boolean };
let saved: SavedMotionReplan | null = null;
const listeners = new Set<() => void>();
export const savedMotionReplan = () => saved;
export const subscribeSavedMotionReplan = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const publish = () => { for (const listener of listeners) listener(); };
export function rememberMotionReplan(review: SavedMotionReplan) { saved = review; publish(); }
export function openSavedMotionReplan(planId: string) { if (saved?.planId === planId) { saved = { ...saved, opened: true }; publish(); } }
export function closeSavedMotionReplan() { if (saved?.opened) { saved = { ...saved, opened: false }; publish(); } }
export function savedMotionReplanMatches(review: SavedMotionReplan, view: Pick<CanvasView, "projectId" | "branchId" | "head">, nodeId: string, sceneId: string) {
  return review.projectId === view.projectId && review.branchId === view.branchId && review.expectedHead === view.head && review.nodeId === nodeId && review.sceneId === sceneId;
}
/** An undo, another edit, or navigation ends the comparison; returning never reopens it. */
export function invalidateSavedMotionReplan(view: Pick<CanvasView, "projectId" | "branchId" | "head"> | null, nodeId?: string, sceneId?: string) {
  if (saved && (!view || !savedMotionReplanMatches(saved, view, nodeId ?? "", sceneId ?? ""))) { saved = null; publish(); }
}
