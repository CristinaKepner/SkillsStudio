import manifest from "../assets/props/manifest.json";
import { validateStageMesh, type StageMeshData } from "./mesh-assets";
import { createObject } from "./defaults";
import type { SceneDocument, StageObject, Vec3 } from "./types";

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

// Older documents store these ten IDs directly. Only their dimensions and credits ship with the application.
const assets: PropAsset[] = manifest.assets.map(asset => ({
  id: asset.id, name: asset.name, nameEn: asset.nameEn, size: [...asset.size] as Vec3, source: "local",
  sourceUrl: asset.sourceUrl, attribution: asset.attribution, license: asset.sourceLicense, licenseUrl: manifest.licenseUrl,
}));
const legacyMeshes = new Map<string, StageMeshData>();
export const getPropAsset = (id: string | undefined) => id ? assets.find(asset => asset.id === id) : undefined;
export const listPropAssets = (): PropAsset[] => assets.map(asset => ({ ...asset, size: [...asset.size] }));
export const getPropMesh = (id: string | undefined) => id ? legacyMeshes.get(id) : undefined;
export const legacyPropIds = (scene?: SceneDocument): string[] => [...new Set(scene?.objects.flatMap(o =>
  o.assetId && getPropAsset(o.assetId) ? [o.assetId] : []))];

/** Install only known prop IDs from checked asset data. Each process owns its own small immutable mesh cache. */
export function installLegacyPropMesh(id: string, mesh: StageMeshData) {
  if (!getPropAsset(id)) throw new Error("Unknown legacy prop ID");
  validateStageMesh(mesh);
  legacyMeshes.set(id, mesh);
}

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
