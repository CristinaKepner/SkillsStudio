import type { PropMaterial } from "./prop-library";

/** A project-owned immutable mesh. Geometry is stored outside scene snapshots. */
export interface StageMeshAsset {
  id: string;
  hash: string;
  name: string;
  source?: string;
  /** Editable terrain provenance. Old Cinemap tiles are recognized by their captured IDs. */
  terrain?: { kind: "ground" | "water"; groupId: string };
}

/** Weights sample equal XZ intervals, including both tile edges. Only painted rectangles are stored. */
export interface TerrainPaintLayer {
  material: PropMaterial;
  left: number;
  top: number;
  width: number;
  height: number;
  /** One unsigned byte per sample, row-major, encoded as base64. */
  weights: string;
}
export interface TerrainPaintMap {
  columns: number;
  rows: number;
  /** Grid origin and spacing when the surface was painted, in metres. */
  frame: [number, number, number, number];
  layers: TerrainPaintLayer[];
}

/** Centered unit bounds, Y up, like local props. StageObject.size restores metres. */
export interface StageMeshData {
  format: "moss.stage-mesh/1";
  positions: number[];
  indices: number[];
  normals?: number[];
  terrainPaint?: TerrainPaintMap;
  materials: PropMaterial[];
  groups: { start: number; count: number; materialIndex: number }[];
}

export const STAGE_MESH_MAX_BYTES = 32 * 1024 * 1024;
export const isStageMeshHash = (hash: unknown): hash is string =>
  typeof hash === "string" && /^sha256:[0-9a-f]{64}$/.test(hash);

/** Runs at ingestion and every disk read; never trust an arbitrary JSON asset. */
export function validateStageMesh(value: unknown): asserts value is StageMeshData {
  const require = (valid: unknown, reason: string): void => {
    if (!valid) throw new Error(`invalid-stage-mesh:${reason}`);
  };
  require(value && typeof value === "object" && !Array.isArray(value), "object");
  const mesh = value as StageMeshData;
  require(Object.keys(mesh).every(key => ["format", "positions", "indices", "normals", "materials", "groups", "terrainPaint"].includes(key)), "field");
  require(mesh.format === "moss.stage-mesh/1", "format");
  require(Array.isArray(mesh.positions) && mesh.positions.length >= 9 && mesh.positions.length <= 900_000 && mesh.positions.length % 3 === 0, "positions");
  require(mesh.positions.every(number => Number.isFinite(number) && Math.abs(number) <= 1), "position-value");
  const vertices = mesh.positions.length / 3;
  require(Array.isArray(mesh.indices) && mesh.indices.length >= 3 && mesh.indices.length <= 1_800_000 && mesh.indices.length % 3 === 0, "indices");
  require(mesh.indices.every(index => Number.isInteger(index) && index >= 0 && index < vertices), "index-value");
  if (mesh.normals !== undefined) {
    require(Array.isArray(mesh.normals) && mesh.normals.length === mesh.positions.length, "normals");
    require(mesh.normals.every(number => Number.isFinite(number) && Math.abs(number) <= 1.0001), "normal-value");
  }
  require(Array.isArray(mesh.materials) && mesh.materials.length > 0 && mesh.materials.length <= 128, "materials");
  const checkMaterial = (material: PropMaterial) => {
    require(material && typeof material === "object", "material");
    require(Object.keys(material).every(key => ["name", "color", "roughness", "metalness", "opacity", "clearcoat", "clearcoatRoughness", "depthBias", "flatShading"].includes(key)), "material-field");
    require(typeof material.name === "string" && material.name.length <= 256, "material-name");
    require(Array.isArray(material.color) && material.color.length === 3, "material-color");
    require([...material.color, material.roughness, material.metalness, material.opacity, material.clearcoat, material.clearcoatRoughness]
      .every(number => Number.isFinite(number) && number >= 0 && number <= 1), "material-value");
    if (material.flatShading !== undefined) require(typeof material.flatShading === "boolean", "material-flat-shading");
    if (material.depthBias !== undefined)
      require(Number.isFinite(material.depthBias) && material.depthBias >= -8 && material.depthBias <= 8, "material-depth-bias");
  }
  mesh.materials.forEach(checkMaterial);
  if (mesh.terrainPaint !== undefined) {
    const p = mesh.terrainPaint;
    const integer = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
    require(p && typeof p === "object" && Object.keys(p).every(k => ["columns", "rows", "frame", "layers"].includes(k)) &&
      integer(p.columns, 2, 2049) && integer(p.rows, 2, 2049) && Array.isArray(p.layers) &&
      p.layers.length >= 1 && p.layers.length <= 128, "paint-map");
    require(Array.isArray(p.frame) && p.frame.length === 4 && p.frame.every(Number.isFinite) &&
      p.frame[2] > 0 && p.frame[3] > 0 && p.frame[2] <= 512 && p.frame[3] <= 512, "paint-grid-frame");
    for (const layer of p.layers) {
      require(layer && typeof layer === "object" && Object.keys(layer).every(k =>
        ["material", "left", "top", "width", "height", "weights"].includes(k)), "paint-layer");
      checkMaterial(layer.material);
      require(integer(layer.left, 0, p.columns - 1) && integer(layer.top, 0, p.rows - 1) &&
        integer(layer.width, 1, p.columns - layer.left) && integer(layer.height, 1, p.rows - layer.top), "paint-rect");
      const bytes = layer.width * layer.height;
      const padding = (3 - bytes % 3) % 3;
      require(typeof layer.weights === "string" && layer.weights.length === Math.ceil(bytes / 3) * 4 &&
        /^[A-Za-z0-9+/]+={0,2}$/.test(layer.weights) &&
        layer.weights.length - layer.weights.replace(/=+$/, "").length === padding, "paint-weights");
    }
  }
  require(Array.isArray(mesh.groups) && mesh.groups.length > 0 && mesh.groups.length <= 4096, "groups");
  let covered = 0;
  for (const group of mesh.groups) {
    require(group && typeof group === "object" && Object.keys(group).every(key => ["start", "count", "materialIndex"].includes(key)), "group");
    require(group.start === covered && Number.isInteger(group.count) && group.count > 0 && group.count % 3 === 0 &&
      Number.isInteger(group.materialIndex) && group.materialIndex >= 0 && group.materialIndex < mesh.materials.length, "group-range");
    covered += group.count;
  }
  require(covered === mesh.indices.length, "group-coverage");
}
