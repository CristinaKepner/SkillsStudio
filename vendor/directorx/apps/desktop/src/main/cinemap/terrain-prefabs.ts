import { createHash } from "node:crypto";
import { readTerrainPrefabFile } from "./cloud-store";
import files from "./terrain-files.json";
import { gunzipSync } from "node:zlib";
import { getTerrainPrefab, STAGE_MESH_MAX_BYTES, validateStageMesh, type StageMeshData } from "@dx/previs";

const descriptors: Readonly<Record<string, { sha256: string; bytes: number }>> = files;

/** The brush and the scene importer use the same verified on-demand geometry cache. */
export async function readTerrainPrefabMesh(id: string): Promise<StageMeshData> {
  const prefab = getTerrainPrefab(id);
  if (!prefab) throw new Error("terrain-prefab-unknown");
  const file = descriptors[prefab.hash.slice(7)];
  if (!file) throw new Error("terrain-prefab-unavailable");
  const bytes = gunzipSync(await readTerrainPrefabFile(file.sha256, file.bytes),
    { maxOutputLength: STAGE_MESH_MAX_BYTES });
  if ("sha256:" + createHash("sha256").update(bytes).digest("hex") !== prefab.hash)
    throw new Error("terrain-prefab-mesh-hash");
  const mesh: unknown = JSON.parse(bytes.toString("utf8"));
  validateStageMesh(mesh);
  return mesh;
}
