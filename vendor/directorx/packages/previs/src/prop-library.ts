import manifest from "../assets/props/manifest.json";
import meshes from "../assets/props/meshes.json";
import { createObject } from "./defaults";
import type { StageObject, Vec3 } from "./types";

export interface PropAsset {
  id: string;
  name: string;
  nameEn: string;
  size: Vec3;
  source: "local";
  sourceUrl: string;
  attribution: string;
  license: string;
  licenseUrl: string;
}

export interface PropMesh {
  /** Centered unit bounding box, Y up. Apply StageObject.size to recover metre dimensions. */
  positions: readonly number[];
  indices: readonly number[];
  materials: readonly PropMaterial[];
  groups: readonly { start: number; count: number; materialIndex: number }[];
}

/** Constant UsdPreviewSurface values. RGB is already linear, not sRGB-encoded. */
export interface PropMaterial {
  name: string;
  color: readonly number[];
  roughness: number;
  metalness: number;
  opacity: number;
  clearcoat: number;
  clearcoatRoughness: number;
  /** Small raster depth offset for authored overlays such as roads or terrain biomes. */
  depthBias?: number;
  /** Use the triangle normal on hard surfaces bordering a smoothly shaded region. */
  flatShading?: boolean;
}

const meshData: Readonly<Record<string, PropMesh & { size: number[] }>> = meshes;
const assets: PropAsset[] = manifest.assets.flatMap<PropAsset>(asset => {
  const mesh = Object.hasOwn(meshData, asset.id) ? meshData[asset.id] : undefined;
  // A partial/corrupt asset bundle must not prevent the rest of the application from starting.
  // The release test still requires all ten manifest entries to be available.
  if (!mesh || mesh.size.length !== 3 || !mesh.size.every(value => Number.isFinite(value) && value > 0) ||
    !mesh.positions.length || mesh.positions.length % 3 !== 0 || !mesh.positions.every(Number.isFinite) ||
    !mesh.indices.length || mesh.indices.length % 3 !== 0 ||
    !mesh.indices.every(index => Number.isInteger(index) && index >= 0 && index < mesh.positions.length / 3) ||
    !Array.isArray(mesh.materials) || !mesh.materials.length || !mesh.materials.every(material =>
      Array.isArray(material.color) && material.color.length === 3 &&
      [...material.color, material.roughness, material.metalness, material.opacity, material.clearcoat, material.clearcoatRoughness]
        .every(value => Number.isFinite(value) && value >= 0 && value <= 1)) ||
    !Array.isArray(mesh.groups) || !mesh.groups.length) return [];
  let covered = 0;
  for (const group of mesh.groups) {
    if (group.start !== covered || !Number.isInteger(group.count) || group.count <= 0 || group.count % 3 !== 0 ||
        !Number.isInteger(group.materialIndex) || group.materialIndex < 0 || group.materialIndex >= mesh.materials.length) return [];
    covered += group.count;
  }
  if (covered !== mesh.indices.length) return [];
  return [{
    id: asset.id,
    name: asset.name,
    nameEn: asset.nameEn,
    size: [...mesh.size] as Vec3,
    source: "local",
    sourceUrl: asset.sourceUrl,
    attribution: asset.attribution,
    license: asset.sourceLicense,
    licenseUrl: manifest.licenseUrl,
  }];
});

/** Small discovery payload for both the local library and Director tools; no mesh arrays. */
export const listPropAssets = (): PropAsset[] => assets.map(asset => ({ ...asset, size: [...asset.size] }));
export const getPropAsset = (assetId: string | undefined): PropAsset | undefined => assets.find(asset => asset.id === assetId);
export const getPropMesh = (assetId: string | undefined): PropMesh | undefined =>
  assetId && getPropAsset(assetId) ? meshData[assetId] : undefined;

/** Asset identity persists in the document; undo, duplication and animation remain standard object operations. */
export function createPropObject(assetId: string, name?: string, id?: string): StageObject {
  const asset = getPropAsset(assetId);
  if (!asset) throw new Error(`Unknown local prop: ${assetId}`);
  const object = createObject("box", name ?? asset.name, id);
  object.assetId = asset.id;
  object.size = [...asset.size];
  object.transform.position = [0, asset.size[1] / 2, 0];
  return object;
}
