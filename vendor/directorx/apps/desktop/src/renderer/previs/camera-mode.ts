import { evaluateScene, keyedCameraOptics, type CameraKeyframe, type SceneDocument, type StageCamera } from "@dx/previs";
import { cameraPosePatch, type CameraEditPatch, type CameraPose } from "./camera-editing";

export function cameraModeEditable(camera: StageCamera): boolean {
  return !camera.followObjectId && (camera.motion.type === "fixed" || camera.motion.type === "keyframes");
}
export function cameraModeDisabledReason(camera: StageCamera): string | null {
  return cameraModeEditable(camera) ? null : "先转换为可编辑关键帧，按项目帧率保留已有运镜；跟随机位同时解除跟随。";
}

/** Explicit conversion: sample the existing rig, including followed world transforms, before releasing constraints. */
export function bakeCameraMotionPatch(scene: SceneDocument, cameraId: string, timeUs = 0): Omit<CameraEditPatch, "followObjectId"> & { followObjectId: null } {
  const camera = scene.cameras.find(item => item.id === cameraId);
  if (!camera) throw new Error("机位已不存在");
  if (cameraModeEditable(camera) && camera.motion.type === "keyframes") return { followObjectId: null, motion: structuredClone(camera.motion) };
  const events = new Set<number>([0, timeUs, camera.motion.startUs, camera.motion.endUs,
    ...(camera.motion.keyframes ?? []).map(key => key.timeUs)]);
  // A followed object may itself be parented or bound; collect every source animation boundary.
  if (camera.followObjectId) {
    for (const object of scene.objects) {
      for (const key of object.keyframes) events.add(key.timeUs);
      for (const key of object.poseKeyframes ?? []) events.add(key.timeUs);
      for (const curve of object.jointCurves ?? []) for (const key of curve.keys) events.add(key.timeUs);
      if (object.action) { events.add(object.action.inUs); events.add(object.action.outUs); }
    }
    for (const shot of scene.shots) { events.add(shot.inUs); events.add(shot.outUs); }
  }
  const endUs = Math.max(...events), fps = scene.exportSettings.fps;
  const count = Math.ceil(endUs * fps / 1e6);
  if (count > 2047) throw new Error("现有运镜过长，按项目帧率转换将超过 2048 个关键帧；请先缩短运镜范围。");
  for (let frame = 0; frame <= count; frame++) events.add(Math.min(endUs, Math.round(frame * 1e6 / fps)));
  if (events.size > 2048) throw new Error("转换将超过每机位 2048 个关键帧的上限，请先缩短运镜范围。");
  const keyframes = [...events].sort((a, b) => a - b).map(timeUs => {
    const pose = evaluateScene(scene, timeUs).cameras.find(item => item.id === cameraId)!;
    return { timeUs, position: pose.position, target: pose.target, fov: pose.fov, ...keyedCameraOptics(pose), ease: "linear" as const };
  });
  return { followObjectId: null, motion: { type: "keyframes", startUs: 0, endUs, keyframes } };
}

/** Fixed cameras edit their base pose. Animated cameras edit only this playhead's key. */
export function cameraModePosePatch(scene: SceneDocument, cameraId: string, timeUs: number, pose: CameraPose, addKey = false): CameraEditPatch {
  const camera = scene.cameras.find(item => item.id === cameraId);
  if (!camera) throw new Error("机位已不存在");
  const reason = cameraModeDisabledReason(camera);
  if (reason) throw new Error(reason);
  const patch = cameraPosePatch(scene, cameraId, timeUs, pose);
  if (camera.motion.type === "fixed" && addKey) {
    const zero = evaluateScene(scene, 0).cameras.find(item => item.id === cameraId)!;
    const keyframes: CameraKeyframe[] = timeUs > 0 ? [{ timeUs: 0, position: zero.position, target: zero.target, fov: zero.fov }] : [];
    keyframes.push({ timeUs, position: [...pose.position], target: [...pose.target], fov: pose.fov ?? camera.fov });
    patch.motion = { type: "keyframes", startUs: 0, endUs: Math.max(camera.motion.endUs, timeUs), keyframes };
  } else if (camera.motion.type === "keyframes" && !(camera.motion.keyframes?.length) && timeUs > 0) {
    const zero = evaluateScene(scene, 0).cameras.find(item => item.id === cameraId)!;
    patch.motion!.keyframes!.unshift({ timeUs: 0, position: zero.position, target: zero.target, fov: zero.fov });
    patch.motion!.startUs = 0;
  }
  if ((patch.motion?.keyframes?.length ?? 0) > 2048) throw new Error("每机位最多支持 2048 个关键帧，请先删除部分关键帧。");
  return patch;
}

export const CAMERA_KEY_INTERVAL_US = 1_000_000;
export function nextCameraKeyTime(scene: SceneDocument, cameraId: string, timeUs: number, intervalUs = CAMERA_KEY_INTERVAL_US): number {
  const keys = scene.cameras.find(camera => camera.id === cameraId)?.motion.keyframes ?? [];
  const fps = scene.exportSettings.fps;
  const intervalFrames = Math.max(1, Math.round((Number.isFinite(intervalUs) && intervalUs > 0 ? intervalUs : CAMERA_KEY_INTERVAL_US) * fps / 1e6));
  const last = Math.max(0, timeUs, ...keys.map(key => key.timeUs));
  const next = Math.round((Math.round(last * fps / 1e6) + intervalFrames) * 1e6 / fps);
  if (next > 86_400_000_000) throw new Error("机位关键帧时间不能超过 24 小时 / Camera key time exceeds 24 hours");
  return next;
}

export interface CameraModeContext { scene: SceneDocument; cameraId: string | null; timeUs: number; enabled: boolean; playing: boolean; keyIntervalUs?: number }
const identity = (context: CameraModeContext) => [context.scene.sceneId, context.scene.revision, context.cameraId, context.timeUs, context.enabled, context.playing].join(":");
const samePose = (a: CameraPose, b: CameraPose) => [...a.position, ...a.target, a.fov].every((value, i) => Math.abs((value ?? 0) - ([...b.position, ...b.target, b.fov][i] ?? 0)) < 1e-7);
const cameraWithoutLens = (camera: StageCamera | undefined) => camera && JSON.stringify({ ...camera, fov: undefined,
  motion: { ...camera.motion, keyframes: camera.motion.keyframes?.map(key => ({ ...key, fov: undefined })) } });

/** One undoable write per completed navigation gesture; source changes and cancellation never write. */
export class CameraModeSession {
  private gesture: { context: CameraModeContext; identity: string; pose: CameraPose } | null = null;
  private draft: { context: CameraModeContext; identity: string; pose: CameraPose } | null = null;
  private ownChange: { context: CameraModeContext; timeUs: number; camera: StageCamera; lensOnly?: boolean } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: object | null = null;
  constructor(private callbacks: {
    context(): CameraModeContext;
    pose(): CameraPose;
    restore(pose: CameraPose): void;
    commit(id: string, patch: CameraEditPatch): void | Promise<boolean>;
    keyAdded?(timeUs: number): void;
    navigating?(): boolean;
    notice(text: string): void;
  }) {}
  get busy() { return !!this.pending; }
  get active() { return !!this.gesture; }
  get preserveView() {
    const context = this.callbacks.context(), key = identity(context), own = this.ownChange;
    return this.gesture?.identity === key || this.draft?.identity === key || !!(own && context.enabled && !context.playing &&
      context.scene.sceneId === own.context.scene.sceneId && context.cameraId === own.context.cameraId &&
      (context.timeUs === own.context.timeUs || context.timeUs === own.timeUs));
  }
  get navigationAllowed() {
    const context = this.callbacks.context(), camera = context.scene.cameras.find(item => item.id === context.cameraId);
    return context.enabled && !context.playing && !!camera && cameraModeEditable(camera);
  }
  get allowed() {
    const context = this.callbacks.context(), camera = context.scene.cameras.find(item => item.id === context.cameraId);
    return context.enabled && !context.playing && !!camera && cameraModeEditable(camera) && !this.pending;
  }
  begin() {
    if (!this.allowed) return;
    this.clearTimer();
    const context = { ...this.callbacks.context() };
    this.gesture ??= { context, identity: identity(context), pose: structuredClone(this.callbacks.pose()) };
  }
  end(kind: "pointer" | "wheel") {
    if (!this.gesture) return;
    if (this.pending) return;
    this.clearTimer();
    if (kind === "wheel") this.timer = setTimeout(() => { this.timer = null; void this.finish(false); }, 220);
    else void this.finish(false);
  }
  sync() {
    const context = this.callbacks.context(), own = this.ownChange;
    if (own) {
      const sameScope = context.scene.sceneId === own.context.scene.sceneId && context.cameraId === own.context.cameraId && context.enabled && !context.playing;
      const sameTime = context.timeUs === own.context.timeUs || context.timeUs === own.timeUs;
      const original = context.scene.revision === own.context.scene.revision;
      const applied = context.scene.revision === own.context.scene.revision + 1 &&
        JSON.stringify(context.scene.cameras.find(camera => camera.id === context.cameraId)) === JSON.stringify(own.camera);
      if (sameScope && sameTime && (original || applied)) {
        for (const state of [this.gesture, this.draft]) if (state) {
          state.context = { ...context }; state.identity = identity(context);
          if (applied && own.lensOnly) state.pose.fov = evaluateScene(context.scene, context.timeUs).cameras.find(c => c.id === context.cameraId)?.fov;
        }
        if (applied && context.timeUs === own.timeUs) this.ownChange = null;
        return;
      }
      this.ownChange = null;
    }
    if (this.gesture && this.gesture.identity !== identity(context)) this.cancel();
    if (this.draft && this.draft.identity !== identity(context)) {
      const previous = this.draft.context;
      const before = previous.scene.cameras.find(camera => camera.id === previous.cameraId);
      const after = context.scene.cameras.find(camera => camera.id === context.cameraId);
      if (context.enabled && !context.playing && context.cameraId === previous.cameraId && context.scene.sceneId === previous.scene.sceneId &&
          context.timeUs === previous.timeUs && before && after && cameraWithoutLens(before) === cameraWithoutLens(after)) {
        // Inspector lens edits keep a composed, unsaved camera pose. Changing the route/playhead still resets it.
        this.draft.context = { ...context }; this.draft.identity = identity(context);
      } else this.draft = null;
    }
  }
  cancel = () => {
    this.clearTimer();
    if (this.gesture) this.callbacks.restore(this.gesture.pose);
    this.gesture = null;
  };
  private clearTimer() { if (this.timer) clearTimeout(this.timer); this.timer = null; }
  async updateLens(patch: CameraEditPatch): Promise<boolean> {
    const context = { ...this.callbacks.context() }, camera = context.scene.cameras.find(c => c.id === context.cameraId);
    if (this.pending || !camera || !context.enabled || context.playing) return false;
    const token = {}; this.pending = token;
    this.ownChange = { context, timeUs: context.timeUs, camera: { ...camera, ...patch } as StageCamera, lensOnly: true };
    const rollbackLens = () => {
      this.ownChange = null;
      const current = this.callbacks.context();
      if (current.enabled && !current.playing && current.scene.sceneId === context.scene.sceneId &&
          current.cameraId === context.cameraId && current.timeUs === context.timeUs) {
        const saved = evaluateScene(current.scene, current.timeUs).cameras.find(c => c.id === current.cameraId);
        // Restore only the failed lens before a released RMB gesture can persist its live pose.
        if (saved) this.callbacks.restore({ ...this.callbacks.pose(), fov: saved.fov });
      }
    };
    try {
      const result = await this.callbacks.commit(camera.id, patch);
      if (result === false) rollbackLens();
      return result !== false;
    } catch (error) { rollbackLens(); this.callbacks.notice(String(error)); return false; }
    finally {
      if (this.pending === token) this.pending = null;
      this.sync();
      // Releasing RMB during persistence must still finish the navigation gesture.
      if (this.gesture && !this.callbacks.navigating?.()) void this.finish(false);
    }
  }
  async addKey() {
    if (!this.allowed) {
      const camera = this.callbacks.context().scene.cameras.find(item => item.id === this.callbacks.context().cameraId);
      if (camera && !cameraModeEditable(camera)) this.callbacks.notice(cameraModeDisabledReason(camera)!);
      return;
    }
    this.begin();
    await this.finish(true);
  }
  private async finish(addKey: boolean) {
    this.clearTimer();
    const gesture = this.gesture;
    this.gesture = null;
    if (!gesture) return;
    if (gesture.identity !== identity(this.callbacks.context())) { this.callbacks.restore(gesture.pose); return; }
    const pose = structuredClone(this.callbacks.pose());
    if (!addKey && samePose(gesture.pose, pose)) return;
    const context = gesture.context, token = {};
    if (!addKey && context.scene.cameras.find(camera => camera.id === context.cameraId)?.motion.type === "keyframes") {
      // Navigating composes the next pose. Only an explicit capture changes an authored camera key.
      this.draft = { context, identity: identity(context), pose };
      return;
    }
    this.pending = token;
    try {
      const timeUs = addKey ? nextCameraKeyTime(context.scene, context.cameraId!, context.timeUs, context.keyIntervalUs) : context.timeUs;
      const patch = cameraModePosePatch(context.scene, context.cameraId!, timeUs, pose, addKey);
      const camera = context.scene.cameras.find(camera => camera.id === context.cameraId)!;
      this.ownChange = { context, timeUs, camera: { ...camera, ...patch } as StageCamera };
      if (addKey) this.draft = { context, identity: identity(context), pose };
      const result = await this.callbacks.commit(context.cameraId!, patch);
      const current = this.callbacks.context();
      if (addKey && result !== false && this.ownChange && current.enabled && !current.playing &&
          current.scene.sceneId === context.scene.sceneId && current.cameraId === context.cameraId &&
          (current.timeUs === context.timeUs || current.timeUs === timeUs)) this.callbacks.keyAdded?.(timeUs);
      if (result === false) {
        this.ownChange = null; this.draft = null;
        if (gesture.identity === identity(this.callbacks.context())) this.callbacks.restore(gesture.pose);
      }
    } catch (error) {
      this.ownChange = null; this.draft = null;
      if (gesture.identity === identity(this.callbacks.context())) this.callbacks.restore(gesture.pose);
      this.callbacks.notice(String(error));
    } finally {
      if (this.pending === token) this.pending = null;
      this.sync();
      if (this.callbacks.navigating?.() && this.navigationAllowed) this.begin();
    }
  }
  dispose() { this.cancel(); this.pending = null; this.draft = null; this.ownChange = null; }
}
