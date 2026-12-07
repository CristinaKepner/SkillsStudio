import { dx } from "../bridge";
import { getTerrainPrefab, terrainPrefabObject, terrainObjectKind, type SceneDocument, type StageMeshData, type TerrainStroke } from "@dx/previs";
import { constructionPreview, type TerrainPreviewPatch, type TerrainPreviewReply, type TerrainPreviewRequest } from "./terrain-preview-data";

interface PreviewDisplay {
  present(patch: TerrainPreviewPatch): void;
  clear(): void;
  error?(message: string): void;
}

function createPreviewWorker(): Worker {
  return new Worker(new URL("./terrain-preview-worker.ts", import.meta.url), { type: "module" });
}

function sourceMeshes(scene: SceneDocument, meshes: ReadonlyMap<string, StageMeshData>, stroke: TerrainStroke) {
  const selected = new Map<string, StageMeshData>();
  for (const object of scene.objects) {
    if (!object.assetId || selected.has(object.assetId)) continue;
    const source = stroke.mode === "scatter" && object.id === stroke.sourceObjectId;
    if (!source && !terrainObjectKind(scene, object)) continue;
    const mesh = meshes.get(object.assetId);
    if (mesh) selected.set(object.assetId, mesh);
  }
  return selected;
}

/** Previews complete strokes against a fixed scene snapshot; persistence belongs to the brush release. */
export class TerrainPreviewSession {
  private worker: Worker | null = null;
  private scope: string | null = null;
  private seed?: number;
  private nextId = 0;
  private pendingId: number | null = null;
  private latest: TerrainStroke | null = null;
  private visible = false;
  private hasDetailedPath = false;
  private lastPathSample = -Infinity;
  private disposed = false;

  private readonly companionMeshes = new Map<string, Promise<StageMeshData>>();
  private prefab?: { id: string; mesh: Promise<StageMeshData> };

  constructor(private display: PreviewDisplay, private createWorker = createPreviewWorker,
    private loadPrefab = (id: string) => dx().terrain.prefabMesh(id)) {}

  /** A stamp uses the same immutable mesh and placement as the committed object. */
  private async previewPrefab(stroke: TerrainStroke, request: number): Promise<void> {
    const prefab = stroke.prefabId && getTerrainPrefab(stroke.prefabId);
    const point = stroke.points[0];
    if (!prefab || !point) return;
    if (this.prefab?.id !== prefab.id) this.prefab = { id: prefab.id, mesh: this.loadPrefab(prefab.id) };
    const entry = this.prefab;
    try {
      const mesh = await entry.mesh;
      if (this.nextId !== request) return;
      const object = terrainPrefabObject(prefab, point, "terrain-preview-object", "terrain-preview-mesh");
      this.visible = true;
      this.display.present({ objects: [object], meshes: new Map([[object.assetId!, mesh]]), hidden: [] });
    } catch (error) {
      if (this.prefab === entry) this.prefab = undefined;
      if (this.nextId === request) this.workerFailed(String(error));
    }
  }

  enqueue(scene: SceneDocument, meshes: ReadonlyMap<string, StageMeshData>, scope: string, stroke: TerrainStroke): void {
    if (this.disposed) return;
    const newStroke = this.scope !== scope || this.seed !== stroke.seed;
    if (newStroke) {
      this.clear();
      this.scope = scope;
      this.seed = stroke.seed;
    }
    if (stroke.mode === "place-preset") {
      void this.previewPrefab(stroke, ++this.nextId);
      return;
    }
    // A short stroke can finish before worker startup or the first terrain snapshot is transferred.
    // Show the drawn structure immediately, then switch to the worker for terrain and crossing details.
    if (stroke.mode === "draw-path" && !this.hasDetailedPath && performance.now() - this.lastPathSample >= 32) {
      this.lastPathSample = performance.now();
      try {
        const patch = constructionPreview(scene, { ...stroke, openWalls: false });
        this.display.present(patch);
        this.visible = true;
      } catch (error) {
        this.display.error?.(String(error));
      }
    }
    if (newStroke) {
      try {
        const worker = this.createWorker();
        this.worker = worker;
        worker.onmessage = async (event: MessageEvent<TerrainPreviewReply>) => {
          if (this.worker !== worker || event.data.id !== this.pendingId) return;
          if ("patch" in event.data) {
            const patch = event.data.patch;
            try {
              const missing = new Map<string, string>();
              for (const object of patch.objects) {
                if (object.terrainCompanion && object.assetId && !meshes.has(object.assetId)) missing.set(object.assetId, object.terrainCompanion);
              }
              if (missing.size) {
                await Promise.all([...missing].map(async ([assetId, id]) => {
                  let read = this.companionMeshes.get(id);
                  if (!read) {
                    if (this.companionMeshes.size >= 24) this.companionMeshes.delete(this.companionMeshes.keys().next().value!);
                    read = this.loadPrefab(id);
                    this.companionMeshes.set(id, read);
                    read.catch(() => { if (this.companionMeshes.get(id) === read) this.companionMeshes.delete(id); });
                  }
                  patch.meshes.set(assetId, await read);
                }));
                if (this.worker !== worker || this.pendingId !== event.data.id) return;
              }
              // A newer pointer sample already has a provisional mesh. Avoid flashing the older segment over it.
              if (stroke.mode !== "draw-path" || this.hasDetailedPath || !this.latest) {
                this.visible = true;
                this.display.present(patch);
              }
              this.hasDetailedPath = stroke.mode === "draw-path";
            } catch (error) {
              if (this.worker === worker) this.workerFailed(String(error));
              return;
            }
          } else {
            this.previewFailed(event.data.error);
          }
          this.pendingId = null;
          if (this.worker !== worker || !this.latest) return;
          const next = this.latest;
          this.latest = null;
          this.send(next);
        };
        worker.onerror = event => {
          if (this.worker === worker) this.workerFailed(event.message);
        };
        worker.onmessageerror = () => {
          if (this.worker === worker) this.workerFailed("Terrain preview data could not be read.");
        };
        this.send(stroke, { scene, meshes: (stroke.mode === "draw-path" && !stroke.fitRoadbed || stroke.mode === "erase-path") ? new Map() : sourceMeshes(scene, meshes, stroke) });
      } catch (error) {
        this.workerFailed(String(error));
      }
      return;
    }
    if (!this.worker) return;
    if (this.pendingId === null) this.send(stroke);
    else this.latest = { ...stroke, points: stroke.points.slice() };
  }

  private send(stroke: TerrainStroke, baseline?: Pick<TerrainPreviewRequest, "scene" | "meshes">): void {
    if (!this.worker) return;
    const id = ++this.nextId;
    this.pendingId = id;
    try {
      this.worker.postMessage({ ...baseline, id, stroke } satisfies TerrainPreviewRequest);
    } catch (error) {
      this.workerFailed(String(error));
    }
  }

  private stopWorker(): void {
    if (this.worker) {
      this.worker.onmessage = null;
      this.worker.onerror = null;
      this.worker.onmessageerror = null;
      this.worker.terminate();
      this.worker = null;
    }
    this.pendingId = null;
    this.latest = null;
  }

  private workerFailed(message: string): void {
    this.stopWorker();
    this.previewFailed(message);
  }

  private previewFailed(message: string): void {
    this.hasDetailedPath = false;
    if (this.lastPathSample === -Infinity) this.clearDisplay();
    this.display.error?.(message);
  }

  private clearDisplay(): void {
    if (!this.visible) return;
    this.visible = false;
    this.display.clear();
  }

  /** Keep the last visible geometry until the matching saved projection is ready. */
  finish(): void {
    ++this.nextId;
    this.stopWorker();
    this.scope = null;
    this.seed = undefined;
    this.hasDetailedPath = false;
    this.lastPathSample = -Infinity;
  }

  clear(): void {
    this.finish();
    this.clearDisplay();
  }

  dispose(): void {
    this.disposed = true;
    this.clear();
  }
}
