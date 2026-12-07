import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { getTerrainPrefab, STAGE_MESH_MAX_BYTES, validateStageMesh, type StageMeshData } from "@dx/previs";

/** IDs resolve only to the known geometry of the fixed, offline catalog. */
export function readTerrainPrefabMesh(bundleRoot: string, id: string): StageMeshData {
  const prefab = getTerrainPrefab(id);
  if (!prefab) throw new Error("terrain-prefab-unknown");
  const bytes = gunzipSync(readFileSync(join(bundleRoot, "prefabs", prefab.hash.slice(7) + ".json.gz")),
    { maxOutputLength: STAGE_MESH_MAX_BYTES });
  if ("sha256:" + createHash("sha256").update(bytes).digest("hex") !== prefab.hash)
    throw new Error("terrain-prefab-mesh-hash");
  const mesh: unknown = JSON.parse(bytes.toString("utf8"));
  validateStageMesh(mesh);
  return mesh;
}
