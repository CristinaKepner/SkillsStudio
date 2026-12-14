import { prepareCloudScene } from "./scene-packages";
import { parentPort, workerData } from "node:worker_threads";
import type { SceneDocument } from "@dx/previs";
import { prepareBundledScene } from "./bundled";
import type { CinemapProgress } from "../../shared/cinemap";

export interface CinemapWorkerInput { cloud?: boolean; archiveRoot: string; bundleRoot?: string; templateId: string; geometryRoot: string; sceneId: string }
export interface CinemapPreparedScene { scene: SceneDocument; warnings: string[]; stats: { objects: number; meshes: number } }

export function prepareCinemapScene(input: CinemapWorkerInput, progress: (value: CinemapProgress) => void): Promise<CinemapPreparedScene> {
  if (input.cloud) return prepareCloudScene(input, progress);
  return prepareBundledScene({ ...input, bundleRoot: input.bundleRoot || input.archiveRoot }, progress);
}

if (parentPort && workerData) {
  void prepareCinemapScene(workerData as CinemapWorkerInput, progress => parentPort!.postMessage({ type: "progress", progress }))
    .then(result => parentPort!.postMessage({ type: "result", result }), error => parentPort!.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) }));
}
