import { getPropAsset, getPropMesh, installLegacyPropMesh, legacyPropIds, listPropAssets, type SceneDocument, type StageMeshData } from "@dx/previs";
import { readPinnedOssFile } from "./oss-content";

import pack from "./legacy-prop-pack.json";

let loading: Promise<void> | undefined;

async function loadPack() {
  const raw = JSON.parse((await readPinnedOssFile(pack)).toString("utf8"));
  for (const asset of listPropAssets()) {
    const { positions, indices, materials, groups } = raw[asset.id];
    installLegacyPropMesh(asset.id, { format: "moss.stage-mesh/1", positions, indices, materials, groups });
  }
}

/** Legacy projects and reference layouts resolve their original geometry on first use. */
export async function readLegacyProp(id: string): Promise<StageMeshData> {
  if (!getPropAsset(id)) throw new Error("Unknown legacy prop ID");
  if (!getPropMesh(id)) {
    loading ??= loadPack().catch(error => { loading = undefined; throw error; });
    await loading;
  }
  return getPropMesh(id)!;
}

export async function prepareLegacyScene(scene?: SceneDocument) {
  const id = legacyPropIds(scene)[0];
  if (id) await readLegacyProp(id);
}
