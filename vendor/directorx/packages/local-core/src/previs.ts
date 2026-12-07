import { DxError, newId, ReferenceReconstruction, type OperationPayload } from "@dx/contracts";
import type { ContentState } from "@dx/domain";
import {
  applyStageOperations,
  createReferenceScene,
  sceneFromEdition,
  PrevisError,
  validateStage,
  type PrevisOperation,
  type SceneDocument,
  type StageDocument,
} from "@dx/previs";
import type { HandlerResult } from "./handlers";
import type { StageMeshStore } from "./stage-meshes";
import { prepareMeshEdit } from "./modeling-mesh";

/** All transports use this read and the same validator. No title or prefix fallback. */
export function stageAt(state: ContentState, nodeId: string): StageDocument {
  const node = state.nodes[nodeId];
  if (!node || node.type !== "scene.program")
    throw new DxError("not.found", { reason: "previs-node", nodeId });
  const document = node.params["document"];
  try {
    validateStage(document);
  } catch (error) {
    throw previsFailure(error);
  }
  return document as StageDocument;
}

export function sceneAt(
  document: StageDocument,
  sceneId: string,
  expectedRevision?: number,
): SceneDocument {
  const scene = document.scenes.find((s) => s.sceneId === sceneId);
  if (!scene)
    throw new DxError("not.found", { reason: "previs-scene", sceneId });
  if (expectedRevision !== undefined && scene.revision !== expectedRevision)
    throw new DxError("state.stale", {
      reason: "scene-revision",
      sceneId,
      revision: scene.revision,
      expectedSceneRevision: expectedRevision,
    });
  return scene;
}

export function previsFailure(error: unknown): DxError {
  return error instanceof DxError
    ? error
    : new DxError("input.invalid", {
        ...(error instanceof PrevisError ? error.details : {}),
        reason: "previs-validation",
        message: error instanceof Error ? error.message : String(error),
      });
}

export function handlePrevisApply(
  state: ContentState,
  p: OperationPayload<"previs.apply">,
  meshStore: StageMeshStore,
  assetType: (hash: string) => string | undefined,
): { content: HandlerResult | null; document: StageDocument; pendingMesh?: ReturnType<StageMeshStore["prepare"]> } {
  const document = stageAt(state, p.nodeId);
  const scene = sceneAt(document, p.sceneId, p.expectedSceneRevision);
  if (p.taskId && !scene.tasks.some((t) => t.id === p.taskId))
    throw new DxError("not.found", {
      reason: "previs-task",
      sceneId: p.sceneId,
      taskId: p.taskId,
    });
  let next: StageDocument;
  let pendingMesh: ReturnType<StageMeshStore["prepare"]> | undefined;
  try {
    let operations = p.operations as PrevisOperation[];
    const creation = p.operations.find(operation => operation.op === "reference.reconstruct" || operation.op === "multicam.createScene");
    if (creation) {
      if (p.operations.length !== 1) throw new DxError("input.invalid", { reason: "create-scene-separately" });
      let built: SceneDocument;
      if (creation.op === "reference.reconstruct") {
        const plan = ReferenceReconstruction.parse(creation.plan);
        if (assetType(plan.source.assetHash) !== "video" || (plan.audio && assetType(plan.audio.hash) !== "audio"))
          throw new DxError("not.found", { reason: "reference-project-media-required" });
        built = createReferenceScene(plan.source, plan.shots, plan.name, plan.cues, plan.audio,
          { smartWhiteModel: plan.smartWhiteModel });
      } else {
        const edition = scene.multicamEditions?.find(e => e.id === creation.editionId);
        if (!edition) throw new DxError("not.found", { reason: "multicam-edition", editionId: creation.editionId });
        built = sceneFromEdition(scene, edition);
      }
      operations = [{ op: "scene.import", mode: "append", scene: built }];
    }
    if (p.operations.some(operation => operation.op === "mesh.edit")) {
      if (p.operations.length !== 1) throw new DxError("input.invalid", { reason: "submit-mesh-edit-alone" });
      const result = prepareMeshEdit(scene, meshStore, p.operations[0]!);
      pendingMesh = result.prepared;
      operations = result.operations;
    }
    next = applyStageOperations(
      document,
      p.sceneId,
      operations,
    );
    // A dialogue attachment must refer to audio the project owns. Archived scenes may
    // contain offline media, so inspecting or moving an existing clip still works.
    for (const operation of operations) {
      const audio = operation.op === "dialogue.add" ? operation.clip.audio : operation.op === "dialogue.update" ? operation.patch.audio : undefined;
      if (!audio) continue;
      const previous = operation.op === "dialogue.update" && scene.dialogue?.find(c => c.id === operation.clipId)?.audio;
      if ((!previous || previous.hash !== audio.hash) && assetType(audio.hash) !== "audio")
        throw new DxError("asset.missing", { reason: "dialogue-project-audio-required", hash: audio.hash });
    }
  } catch (error) {
    throw previsFailure(error);
  }
  return {
    document: next,
    pendingMesh,
    content: p.dryRun
      ? null
      : {
          events: [
            {
              type: "ParamSet",
              payload: {
                nodeId: p.nodeId,
                path: "document",
                value: next,
                impactId: newId(),
              },
            },
          ],
          checkpoint: { reason: "command", label: "Edit 3D stage" },
        },
  };
}
