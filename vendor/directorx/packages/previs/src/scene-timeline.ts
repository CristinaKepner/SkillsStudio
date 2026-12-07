import type { PrevisOperation, SceneDocument } from "./types";

/** Present old projects on one clock without changing their text, media or numeric positions. */
export function withSceneTimeline(scene: SceneDocument): SceneDocument {
  if (scene.timelineMode === "scene") return scene;
  return { ...scene, timelineMode: "scene", shots: scene.shots.map(shot => ({ ...shot, speed: 1 })),
    dialogue: scene.dialogue?.map(clip => ({ ...clip, clock: "source" })) };
}

/** Persist the clock change with the user's edit, so opening and undoing never create extra history. */
export function sceneTimelineEdits(scene: SceneDocument | undefined, operations: PrevisOperation[]): PrevisOperation[] {
  if (operations.some(op => op.op === "scene.import"))
    return operations.map(op => op.op === "scene.import" ? { ...op, scene: withSceneTimeline(op.scene) } : op);
  if (!scene || scene.timelineMode === "scene" || operations.some(op => op.op === "scene.delete" || op.op === "timeline.unify"))
    return operations;
  return [{ op: "timeline.unify" }, ...operations];
}
