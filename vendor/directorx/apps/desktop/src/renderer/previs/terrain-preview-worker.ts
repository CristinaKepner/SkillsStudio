import type { SceneDocument, StageMeshData } from "@dx/previs";
import {
  computeTerrainPreview,
  type TerrainPreviewRequest,
  type TerrainPreviewReply,
} from "./terrain-preview-data";

let baseline: { scene: SceneDocument; meshes: ReadonlyMap<string, StageMeshData> } | undefined;

self.onmessage = ({ data }: MessageEvent<TerrainPreviewRequest>) => {
  const { id, stroke, scene, meshes } = data;
  let reply: TerrainPreviewReply;
  try {
    if (scene && meshes) baseline = { scene, meshes };
    else if (scene || meshes) throw new Error("terrain-preview-incomplete-baseline");
    if (!baseline) throw new Error("terrain-preview-missing-baseline");
    const patch = computeTerrainPreview(baseline.scene, baseline.meshes, stroke);
    reply = { id, patch };
  } catch (error) {
    reply = { id, error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(reply);
};
