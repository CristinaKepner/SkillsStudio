import type { SceneDocument } from "@dx/previs";

export interface ProxyExportMissing { assetId: string; hash: string; reason: "mesh-unavailable" }
export interface ProxyExportReport {
  schema: "moss.previs-proxy/1";
  status: "available" | "missing";
  file?: "whitebox.mp4";
  reason?: "scene-mesh-unavailable";
  missing: ProxyExportMissing[];
}

/** Unused asset declarations do not prevent rendering; the package inventory still reports them. */
export function requiredProxyMeshes(scene: SceneDocument) {
  const ids = new Set(scene.objects.flatMap(object => object.assetId ? [object.assetId] : []));
  return (scene.meshAssets ?? []).filter(asset => ids.has(asset.id));
}

export function proxyExportReport(missing: ProxyExportMissing[]): ProxyExportReport {
  return missing.length
    ? { schema: "moss.previs-proxy/1", status: "missing", reason: "scene-mesh-unavailable", missing }
    : { schema: "moss.previs-proxy/1", status: "available", file: "whitebox.mp4", missing: [] };
}
