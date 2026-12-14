import type { CanvasView } from "@dx/contracts";
import { sceneTimelineEdits, type PrevisOperation, type StageDocument } from "@dx/previs";
import { send, CommandFailed, dx } from "../bridge";
import { useStore } from "../store";
import { failureText } from "../format";

export function openStage(nodeId: string): void {
  const s = useStore.getState();
  const node = s.view?.nodes.find(
    (n) => n.id === nodeId && n.type === "scene.program",
  );
  const document = node?.params["document"] as StageDocument | undefined;
  const scene = document?.scenes[0];
  if (!scene) return;
  s.set({
    selected: nodeId,
    stageFocus: {
      nodeId,
      sceneId: scene.sceneId,
      regionId: null,
      objectIds: [],
    },
  });
}

export async function applyStage(
  view: CanvasView,
  nodeId: string,
  sceneId: string,
  expectedSceneRevision: number,
  operations: PrevisOperation[],
): Promise<boolean> {
  try {
    const scene = (view.nodes.find(node => node.id === nodeId)?.params["document"] as StageDocument | undefined)?.scenes.find(s => s.sceneId === sceneId);
    await send(view, "previs.apply", {
      nodeId,
      sceneId,
      expectedSceneRevision,
      operations: sceneTimelineEdits(scene, operations),
    });
    const next = (await dx().core.read({ kind: "canvas.view" })) as CanvasView;
    const current = useStore.getState();
    if (
      current.project?.projectId === view.projectId &&
      next.projectId === view.projectId &&
      (!current.view || current.view.cursor <= next.cursor)
    )
      current.set({ view: next });
    return true;
  } catch (error) {
    useStore
      .getState()
      .toast({
        tone: "bad",
        title:
          error instanceof CommandFailed
            ? failureText(error.failure)
            : String(error),
      });
    return false;
  }
}
