import * as THREE from "three";
import { evaluateScene, type SceneDocument, type StageMeshData, type TransformKeyframe } from "@dx/previs";
import type { PathKeyReference } from "./path-visuals";
import { createPathKeyMove } from "./path-key-editing";
import { ProgramProjection } from "./projection";
import { pickPathSurface, surfaceMeshes } from "./surface-path";

export interface PathKeyDraggingContext {
  enabled: boolean;
  scene: SceneDocument;
  objectId: string | null;
  timeUs: number;
  meshes?: ReadonlyMap<string, StageMeshData>;
}
export interface PathKeyDraggingCallbacks {
  context(): PathKeyDraggingContext;
  pick(ray: THREE.Raycaster): PathKeyReference | null;
  geometry(): THREE.Object3D;
  preview(scene: SceneDocument | null, key?: PathKeyReference): void;
  begin?(): void;
  end?(): void;
  click(key: PathKeyReference): void;
  commit(key: PathKeyReference, keyframes: TransformKeyframe[], expectedScene: SceneDocument): Promise<boolean>;
  notice(text: string): void;
}
interface Gesture {
  key: PathKeyReference;
  scene: SceneDocument;
  stamp: string;
  pointerId: number;
  start: [number, number];
  size: [number, number];
  dragged: boolean;
  committing: boolean;
  projection: ProgramProjection | null;
  meshData?: ReadonlyMap<string, StageMeshData>;
  move: ReturnType<typeof createPathKeyMove> | null;
  meshes: THREE.Mesh[];
  candidate: TransformKeyframe[] | null;
  error: string | null;
}

/** A press edits time; a drag previews one surface-safe, undoable position edit. */
export class PathKeyDragging {
  private gesture: Gesture | null = null;
  private pending = false;
  private disposed = false;
  private swallowedPointer: number | null = null;
  private swallowClick = false;
  private resizeObserver: ResizeObserver | null = null;
  constructor(private canvas: HTMLCanvasElement, private camera: THREE.PerspectiveCamera,
    private callbacks: PathKeyDraggingCallbacks) {
    canvas.addEventListener("pointerdown", this.down, true);
    canvas.addEventListener("pointermove", this.move, true);
    canvas.addEventListener("pointerup", this.up, true);
    canvas.addEventListener("pointercancel", this.pointerCancel, true);
    canvas.addEventListener("lostpointercapture", this.lostCapture, true);
    window.addEventListener("pointerdown", this.otherButton, true);
    window.addEventListener("pointerup", this.residualUp, true);
    window.addEventListener("click", this.compatibilityClick, true);
    window.addEventListener("dblclick", this.compatibilityClick, true);
    window.addEventListener("keydown", this.key, true);
    window.addEventListener("blur", this.cancel);
    window.addEventListener("resize", this.cancel);
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => {
        const g = this.gesture, rect = canvas.getBoundingClientRect();
        if (g && (g.size[0] !== rect.width || g.size[1] !== rect.height)) this.cancel();
      });
      this.resizeObserver.observe(canvas);
    }
  }
  get active(): boolean { return !!this.gesture || this.pending; }
  private identity(context: PathKeyDraggingContext): string {
    return JSON.stringify([context.enabled, context.scene.sceneId, context.scene.revision, context.objectId, context.timeUs]);
  }
  private consume(event: Event) { event.preventDefault(); event.stopImmediatePropagation(); }
  private ray(event: PointerEvent): THREE.Raycaster | null {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const ray = new THREE.Raycaster(); this.camera.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1,
      1 - (event.clientY - rect.top) / rect.height * 2), this.camera);
    return ray;
  }
  /** Also called by a path-time label's pointerdown. Capture moves onto the canvas. */
  begin = (key: PathKeyReference, event: PointerEvent): void => {
    const context = this.callbacks.context();
    if (this.disposed || this.active || !context.enabled || key.objectId !== context.objectId ||
      event.button !== 0 || (event.buttons & 6)) return;
    this.consume(event); this.canvas.focus({ preventScroll: true });
    const rect = this.canvas.getBoundingClientRect();
    this.swallowedPointer = null; this.swallowClick = true;
    this.gesture = { key: { ...key }, scene: context.scene, stamp: this.identity(context), pointerId: event.pointerId,
      start: [event.clientX, event.clientY], size: [rect.width, rect.height], dragged: false, committing: false,
      projection: null, meshData: context.meshes, move: null, meshes: [], candidate: null, error: null };
    this.callbacks.begin?.();
    try { this.canvas.setPointerCapture(event.pointerId); }
    catch { this.cancel(); }
  };
  private down = (event: PointerEvent) => {
    if (event.button !== 0 || (event.buttons & 6)) return;
    if (this.active) {
      this.swallowedPointer = event.pointerId; this.swallowClick = true; this.consume(event); return;
    }
    if (!this.callbacks.context().enabled) return;
    const ray = this.ray(event), key = ray && this.callbacks.pick(ray);
    if (key) this.begin(key, event);
  };
  private otherButton = (event: PointerEvent) => {
    // Do not intercept the right/middle press: normal navigation begins immediately.
    if (event.button !== 0) { this.cancel(); return; }
    if (!this.active) { this.swallowClick = false; this.swallowedPointer = null; }
  };
  private updateCandidate(event: PointerEvent, g: Gesture): void {
    g.candidate = null; g.error = null;
    try {
      if (!g.move) {
        g.move = createPathKeyMove(g.scene, g.key.objectId, g.key.timeUs, g.meshData);
        // Live preview replaces projection instances. A private frozen projection
        // keeps picking/clearance geometry valid throughout this gesture.
        g.projection = new ProgramProjection();
        g.projection.setMeshes(g.meshData, g.scene);
        g.projection.update(evaluateScene(g.scene, g.key.timeUs));
        g.projection.scene.updateMatrixWorld(true);
        g.meshes = surfaceMeshes(g.projection.scene, g.move.movingIds);
      }
      const ray = this.ray(event), surface = ray && pickPathSurface(ray, g.meshes);
      if (!surface || !surface.point.every(Number.isFinite)) throw new Error("请将定位点拖到场景表面 / Drag the keypoint onto a scene surface");
      g.candidate = g.move.move(surface, g.meshes).keyframes;
      this.callbacks.preview({ ...g.scene, objects: g.scene.objects.map(object => object.id === g.key.objectId
        ? { ...object, keyframes: g.candidate! } : object) }, g.key);
    } catch (error) {
      g.error = String((error as Error).message ?? error);
      this.callbacks.preview(null, g.key);
    }
  }
  private move = (event: PointerEvent) => {
    const g = this.gesture;
    if (!g || g.committing || event.pointerId !== g.pointerId) return;
    if (event.buttons & 6) { this.cancel(); return; }
    this.consume(event); this.sync();
    if (this.gesture !== g) return;
    if (!(event.buttons & 1)) { this.cancel(); return; }
    g.dragged ||= Math.hypot(event.clientX - g.start[0], event.clientY - g.start[1]) > 4;
    if (g.dragged) this.updateCandidate(event, g);
  };
  private up = (event: PointerEvent) => {
    const g = this.gesture;
    if (!g || g.committing || event.pointerId !== g.pointerId || event.button !== 0) return;
    this.consume(event); this.sync();
    if (this.gesture !== g) { this.swallowedPointer = null; return; }
    if (event.buttons & 6) { this.cancel(); this.swallowedPointer = null; return; }
    g.dragged ||= Math.hypot(event.clientX - g.start[0], event.clientY - g.start[1]) > 4;
    if (!g.dragged) { this.finish(g); this.callbacks.click(g.key); return; }
    // Always validate the release ray; never commit an earlier valid hover point.
    this.updateCandidate(event, g);
    if (!g.candidate) {
      const error = g.error; this.finish(g);
      if (error) this.callbacks.notice(error);
      return;
    }
    g.committing = true; this.pending = true; this.release(g.pointerId);
    void this.commit(g);
  };
  private async commit(g: Gesture): Promise<void> {
    try { await this.callbacks.commit(g.key, g.candidate!, g.scene); }
    catch (error) {
      if (!this.disposed && this.identity(this.callbacks.context()) === g.stamp)
        this.callbacks.notice(String((error as Error).message ?? error));
    } finally {
      this.pending = false;
      if (this.gesture === g) this.finish(g);
      else if (!this.disposed && !this.gesture) {
        // A successful write can echo a revision before its promise resolves;
        // sync then drops its stale draft while the main renderer is still locked.
        this.callbacks.preview(null, g.key); this.callbacks.end?.();
      }
    }
  }
  private release(pointerId: number): void {
    if (this.canvas.hasPointerCapture(pointerId)) this.canvas.releasePointerCapture(pointerId);
  }
  private finish(g: Gesture, restoreControls = true): void {
    if (this.gesture !== g) return;
    this.gesture = null; this.release(g.pointerId);
    g.projection?.dispose();
    this.callbacks.preview(null, g.key);
    if (restoreControls) this.callbacks.end?.();
  }
  cancel = (): void => {
    const g = this.gesture; if (!g) return;
    if (!g.committing) this.swallowedPointer = g.pointerId;
    // Retain the navigation/gizmo lock until an already-issued write settles.
    this.finish(g, !g.committing || this.disposed);
  };
  private pointerCancel = (event: PointerEvent) => {
    if (event.pointerId === this.gesture?.pointerId) { this.consume(event); this.cancel(); }
  };
  private lostCapture = (event: PointerEvent) => {
    if (event.pointerId === this.gesture?.pointerId && !this.gesture.committing) this.cancel();
  };
  private residualUp = (event: PointerEvent) => {
    if (event.button === 0 && event.pointerId === this.swallowedPointer) {
      this.swallowedPointer = null; this.consume(event);
    }
  };
  private compatibilityClick = (event: MouseEvent) => {
    if (this.swallowClick && event.button === 0 && event.detail > 0) this.consume(event);
  };
  private key = (event: KeyboardEvent) => {
    if (this.gesture && (event.key === "Escape" || event.code === "Escape")) { this.consume(event); this.cancel(); }
  };
  /** Called from the viewport tick, including while a commit is pending. */
  sync(): void {
    if (this.gesture && this.identity(this.callbacks.context()) !== this.gesture.stamp) this.cancel();
  }
  dispose(): void {
    this.disposed = true; this.cancel(); this.resizeObserver?.disconnect();
    this.canvas.removeEventListener("pointerdown", this.down, true);
    this.canvas.removeEventListener("pointermove", this.move, true);
    this.canvas.removeEventListener("pointerup", this.up, true);
    this.canvas.removeEventListener("pointercancel", this.pointerCancel, true);
    this.canvas.removeEventListener("lostpointercapture", this.lostCapture, true);
    window.removeEventListener("pointerdown", this.otherButton, true);
    window.removeEventListener("pointerup", this.residualUp, true);
    window.removeEventListener("click", this.compatibilityClick, true);
    window.removeEventListener("dblclick", this.compatibilityClick, true);
    window.removeEventListener("keydown", this.key, true);
    window.removeEventListener("blur", this.cancel);
    window.removeEventListener("resize", this.cancel);
  }
}
