/** Data-only boundary shared by the desktop scene library and authenticated agents. */
export interface CinemapEntry {
  id: string;
  name: string;
  nameEn: string;
  kind: string;
  description: string;
  importable: boolean;
  reason: string | null;
  sourceObjects: number | null;
  libraryOrigin?: "cloud";
  /** QZ records the source geometry available in each scene. */
  scope?: string;
  limitations?: string;
  source?: "builtin" | "archive";
}
export interface CinemapCatalog {
  path: string | null;
  entries: CinemapEntry[];
  error: string | null;
  builtinError?: string | null;
}
export interface CinemapImportRequest {
  projectId: string;
  nodeId: string;
  sceneId: string;
  expectedSceneRevision: number;
  templateId: string;
  /** Omit to prefer the built-in version when the same template is also archived. */
  source?: "builtin" | "archive";
  /** Agents supply the exact observed branch/head; the UI may omit these. */
  branchId?: string;
  expectedHead?: string;
  commandId?: string;
}
export interface CinemapProgress {
  stage: "reading" | "terrain" | "objects" | "saving" | "complete" | "error";
  templateId: string;
  message: string;
  current?: number;
  total?: number;
}
export interface CinemapImportResult {
  sceneId: string;
  branchId: string;
  templateId: string;
  objects: number;
  meshes: number;
  warnings: string[];
}

export interface CloudAssetCard {
  id: string;
  name: string;
  nameEn?: string;
  category: string;
  kind: string;
  description?: string;
  preview?: { file: string; sha256: string; bytes: number };
}
export interface CloudAssetPage { total: number; entries: CloudAssetCard[] }
export interface CloudPlaceRequest {
  commandId: string;
  projectId: string;
  branchId: string;
  expectedHead: string;
  nodeId: string;
  sceneId: string;
  expectedSceneRevision: number;
  assetId: string;
  position?: [number, number, number];
  taskId?: string;
}
export interface CloudPlaceResult { branchId: string; sceneId: string; objectId: string; assetId: string }
