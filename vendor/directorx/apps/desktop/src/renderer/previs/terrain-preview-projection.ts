import type * as THREE from "three";
import { evaluateScene, shorelineMeshes, type SceneDocument, type StageMeshData } from "@dx/previs";
import { ProgramProjection } from "./projection";
import type { TerrainPreviewPatch } from "./terrain-preview-data";

/** Display an uncommitted terrain patch with the viewport's normal lights and materials. */
export class TerrainPreviewProjection {
  private draft: ProgramProjection | null = null;
  private hiddenIds: readonly string[] = [];
  private maskedMeshes = new Set<THREE.Object3D>();

  constructor(private readonly base: ProgramProjection) {}

  show(scene: SceneDocument, meshes: ReadonlyMap<string, StageMeshData> | undefined, patch: TerrainPreviewPatch) {
    if (patch.objects.length === 0 && patch.hidden.length === 0) {
      this.clear();
      return;
    }
    const draft = this.draft ??= new ProgramProjection();
    const assets = new Map(patch.meshes);
    for (const object of patch.objects) {
      const assetId = object.assetId;
      if (assetId && !assets.has(assetId)) {
        const existing = meshes?.get(assetId);
        if (existing) assets.set(assetId, existing);
      }
    }
    try {
      if (meshes && patch.objects.some(o => o.assetId?.startsWith("cinemap-terrain-terrain-"))) {
        const hidden = new Set(patch.hidden);
        const context = { ...scene, objects: [...scene.objects.filter(o => !hidden.has(o.id)), ...patch.objects] };
        const corrected = shorelineMeshes(context, new Map([...meshes, ...assets]), new Set(assets.keys()));
        for (const id of assets.keys()) assets.set(id, corrected.get(id)!);
      }
      draft.setMeshes(assets);
      draft.update(evaluateScene({
        ...scene, objects: patch.objects, lights: [], cameras: [],
        environment: { ...scene.environment, groundVisible: false },
      }, 0));
      if (!draft.scene.parent) this.base.scene.add(draft.scene);
      this.hiddenIds = patch.hidden;
      this.refresh();
    } catch (error) {
      this.clear();
      throw error;
    }
  }

  /** Committed projection updates may replace previously masked mesh instances. */
  refresh() {
    this.restoreMeshes();
    for (const id of this.hiddenIds) {
      const root = this.base.instances.get(id);
      // Keep the committed root and its geometry available for subsequent brush raycasts.
      root?.traverse(child => {
        if (child !== root && (child as THREE.Mesh).isMesh && child.visible) {
          this.maskedMeshes.add(child);
          child.visible = false;
        }
      });
    }
  }

  private restoreMeshes() {
    for (const mesh of this.maskedMeshes) mesh.visible = true;
    this.maskedMeshes.clear();
  }

  clear() {
    this.restoreMeshes();
    this.hiddenIds = [];
    if (this.draft) {
      this.draft.scene.removeFromParent();
      this.draft.dispose();
      this.draft = null;
    }
  }
}
