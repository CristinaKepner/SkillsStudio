import { evaluateScene } from "@dx/previs";
import { cameraPosePatch, type CameraEditPatch } from "./camera-editing";
import { CAMERA_FOV_MAX, CAMERA_FOV_MIN, focalLengthToFov, fovToFocalLength } from "./camera-lens";
import type { CameraModeContext } from "./camera-mode";

/** Positive wheel deltas shorten the lens; Shift provides finer adjustment. */
export function wheelLensFov(fov: number, aspect: number, pixels: number, fine = false): number {
  const factor = Math.exp(-Math.max(-500, Math.min(500, pixels)) * (fine ? 0.0004 : 0.002));
  return Math.max(CAMERA_FOV_MIN, Math.min(CAMERA_FOV_MAX, focalLengthToFov(fovToFocalLength(fov, aspect) * factor, aspect)));
}

const identity = (c: CameraModeContext) => [c.scene.sceneId, c.scene.revision, c.cameraId, c.timeUs, c.enabled, c.playing].join(":");

/** A wheel burst previews immediately and writes one lens-only undo transaction. */
export class CameraLensWheel {
  private draft: { context: CameraModeContext; fov: number } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending = false;
  constructor(private callbacks: {
    context(): CameraModeContext;
    fov(): number;
    preview(fov: number | null): void;
    commit(id: string, patch: CameraEditPatch): void | Promise<boolean>;
    notice(message: string): void;
  }) {}
  get active() { return !!this.draft; }
  change(pixels: number, fine = false) {
    this.sync();
    const context = this.callbacks.context();
    if (!context.enabled || context.playing || !context.cameraId || this.pending || !Number.isFinite(pixels) || !pixels) return;
    const fov = wheelLensFov(this.draft?.fov ?? this.callbacks.fov(), context.scene.exportSettings.width / context.scene.exportSettings.height, pixels, fine);
    this.draft = { context: { ...context }, fov };
    this.callbacks.preview(fov);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; void this.finish(); }, 220);
  }
  sync() {
    if (this.draft && identity(this.draft.context) !== identity(this.callbacks.context())) this.cancel();
  }
  cancel = () => {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.draft) { this.draft = null; this.callbacks.preview(null); }
  };
  async finish() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.sync();
    const draft = this.draft;
    if (!draft || this.pending) return;
    const { context, fov } = draft;
    const pose = evaluateScene(context.scene, context.timeUs).cameras.find(c => c.id === context.cameraId);
    if (!pose || Math.abs(pose.fov - fov) < 1e-7) { this.cancel(); return; }
    this.pending = true;
    try {
      // Use the authored pose, never the user's unrecorded navigation draft.
      await this.callbacks.commit(context.cameraId!, cameraPosePatch(context.scene, context.cameraId!, context.timeUs, { ...pose, fov }));
    } catch (error) { this.callbacks.notice(String(error)); }
    finally { this.pending = false; if (this.draft === draft) this.cancel(); }
  }
  dispose() { this.cancel(); }
}
