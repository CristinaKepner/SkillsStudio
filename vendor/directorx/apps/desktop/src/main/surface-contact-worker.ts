import { parentPort, workerData } from "node:worker_threads";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { SceneDocument, StageMeshData } from "@dx/previs";
import type { SurfaceContactRequest } from "@dx/contracts";
import { loadL2Mannequin } from "../renderer/previs/l2-mannequin";
import { sampleSurfaceContact } from "../renderer/previs/surface-contact";

export interface SurfaceContactInput {
  scene: SceneDocument;
  request: SurfaceContactRequest;
  meshes: Map<string, StageMeshData>;
}

async function run(input: SurfaceContactInput) {
  await loadL2Mannequin(async () => Uint8Array.from(await readFile(join(__dirname, "l2-mannequin.glb"))).buffer);
  return sampleSurfaceContact(input.scene, input.request, input.meshes);
}

if (parentPort && workerData) {
  void run(workerData as SurfaceContactInput).then(
    result => parentPort!.postMessage({ result }),
    error => parentPort!.postMessage({ error: error instanceof Error ? error.message : String(error) }),
  );
}
