import * as THREE from "three";
import { evaluateCamera, evaluateScene, keyedCameraOptics, type CameraFocus, type EvaluatedCamera, type SceneDocument, type StageCamera, type Vec3 } from "@dx/previs";

export type CameraEditPatch = Partial<Omit<StageCamera, "id">>;
export type CameraPose = { position: Vec3; target: Vec3; fov?: number };
export type CameraEditMode = "translate" | "rotate" | "pose";
const vector = (value: THREE.Vector3): Vec3 => [value.x, value.y, value.z];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const subtract = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const close = (a: Vec3, b: Vec3) => a.every((n, i) => Math.abs(n - b[i]!) < 1e-7);

export function cameraRotationDisabledReason(camera: StageCamera): string | null {
  if (camera.followObjectId) return "跟随机位的朝向由跟随对象决定，请先解除跟随 / Unfollow before changing camera orientation";
  if (camera.motion.type === "orbit") return "环绕机位的朝向由环绕中心决定，请在运镜属性中调整中心 / Change the orbit center in camera movement properties";
  return null;
}

/** Camera transforms have no scale or roll: forward is -Z with world-up restored. */
export function cameraPoseMatrix(pose: CameraPose): THREE.Matrix4 {
  const camera = new THREE.PerspectiveCamera();
  camera.position.fromArray(pose.position);
  camera.lookAt(new THREE.Vector3().fromArray(pose.target));
  camera.updateMatrixWorld(true);
  return camera.matrixWorld.clone();
}

export function cameraPoseFromMatrix(matrix: THREE.Matrix4, original: CameraPose): CameraPose {
  const position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
  matrix.decompose(position, rotation, scale);
  const distance = Math.max(0.001, new THREE.Vector3().fromArray(original.target).distanceTo(new THREE.Vector3().fromArray(original.position)));
  return { position: vector(position), target: vector(new THREE.Vector3(0, 0, -distance).applyQuaternion(rotation).add(position)), fov: original.fov };
}

/** A still lens uses the base setting; a recorded focus pull edits the lens at the current time. */
export function cameraFocusPatch(camera: StageCamera, timeUs: number, focus: CameraFocus): CameraEditPatch {
  const motion = camera.motion, keys = motion.keyframes;
  if (motion.type !== "keyframes" || !keys?.some(key => key.focus)) return { focus };
  const existing = keys.find(key => key.timeUs === timeUs);
  const pose = evaluateCamera(camera, timeUs);
  const key = { timeUs, position: pose.position, target: pose.target, fov: pose.fov,
    ...keyedCameraOptics(pose), ...existing, focus };
  return { motion: { ...motion, startUs: Math.min(motion.startUs, timeUs), endUs: Math.max(motion.endUs, timeUs),
    keyframes: [...keys.filter(k => k !== existing), key].sort((a, b) => a.timeUs - b.timeUs) } };
}

/** Move the authored rig as a whole; pose edits on a keyframed camera affect only the current key. */
export function cameraPosePatch(scene: SceneDocument, cameraId: string, timeUs: number, pose: CameraPose, mode: CameraEditMode = "pose"): CameraEditPatch {
  const original = scene.cameras.find(camera => camera.id === cameraId);
  const evaluated = evaluateScene(scene, timeUs).cameras.find(camera => camera.id === cameraId);
  if (!original || !evaluated) throw new Error("机位已不存在 / Camera no longer exists");
  if (!Number.isInteger(timeUs) || timeUs < 0 || timeUs > 86_400_000_000 ||
      ![...pose.position, ...pose.target, ...(pose.fov === undefined ? [] : [pose.fov])].every(Number.isFinite))
    throw new Error("无效机位姿态 / Invalid camera pose");
  if (mode !== "translate" && new THREE.Vector3().fromArray(pose.position).distanceToSquared(new THREE.Vector3().fromArray(pose.target)) < 1e-10)
    throw new Error("机位与观察目标不能重合 / Camera and target must differ");
  const next = structuredClone(original), motion = next.motion;
  // Keyframed lens edits belong to the current key, not the fallback FOV of unrelated keys.
  if (pose.fov !== undefined && motion.type !== "keyframes") next.fov = pose.fov;
  if (motion.type === "keyframes" && mode !== "translate") {
    if (original.followObjectId && !close(pose.target, evaluated.target)) throw new Error(cameraRotationDisabledReason(original)!);
    const existing = motion.keyframes?.find(key => key.timeUs === timeUs);
    motion.keyframes = [
      ...(motion.keyframes ?? []).filter(key => key.timeUs !== timeUs),
      { ...keyedCameraOptics(evaluated), ...existing, timeUs, position: [...pose.position] as Vec3, target: [...pose.target] as Vec3,
        ...(pose.fov === undefined ? {} : { fov: pose.fov }) },
    ].sort((a, b) => a.timeUs - b.timeUs);
    motion.startUs = Math.min(motion.startUs, timeUs);
    motion.endUs = Math.max(motion.endUs, timeUs);
  } else {
    const delta = subtract(pose.position, evaluated.position);
    // Materialize defaults before translation so implicit dolly/truck/orbit paths retain their shape.
    if (motion.type === "dolly" || motion.type === "truck") {
      motion.from = add(motion.from ?? original.position, delta);
      motion.to = add(motion.to ?? (motion.type === "truck" ? add(original.position, [2, 0, 0]) : add(original.position, subtract(original.target, original.position).map(n => n * 0.3) as Vec3)), delta);
    }
    if (motion.type === "orbit") motion.center = add(motion.center ?? original.target, delta);
    if (motion.keyframes) motion.keyframes = motion.keyframes.map(key => ({ ...key, position: add(key.position, delta), target: add(key.target, delta) }));
    next.position = add(original.position, delta);
    next.target = add(original.target, delta);
    const translated = evaluateScene({ ...scene, cameras: scene.cameras.map(camera => camera.id === cameraId ? next : camera) }, timeUs).cameras.find(camera => camera.id === cameraId)!;
    if (mode !== "translate" && !close(pose.target, translated.target)) {
      const blocked = cameraRotationDisabledReason(original);
      if (blocked) throw new Error(blocked);
      // Truck adds its travel offset to target; store the corresponding base target.
      next.target = motion.type === "truck" ? subtract(pose.target, subtract(translated.position, motion.from!)) : [...pose.target];
    }
  }
  // Translation ignores the requested target. Validate the resulting evaluated target, including follow overrides.
  const result = evaluateScene({ ...scene, cameras: scene.cameras.map(camera => camera.id === cameraId ? next : camera) }, timeUs).cameras.find(camera => camera.id === cameraId)!;
  if (new THREE.Vector3().fromArray(result.position).distanceToSquared(new THREE.Vector3().fromArray(result.target)) < 1e-10)
    throw new Error("机位与观察目标不能重合 / Camera and target must differ");
  return { position: next.position, target: next.target, fov: next.fov, motion: next.motion };
}

/** Pickable camera bodies are editor-only. Their frusta never enter ProgramProjection or exports. */
export class CameraMarkers {
  readonly group = new THREE.Group();
  readonly instances = new Map<string, THREE.Group>();
  private rigs = new Map<string, { root: THREE.Group; body: THREE.Group; camera: THREE.PerspectiveCamera; frustum: THREE.CameraHelper }>();
  private inspectedId: string | null = null;
  /** A rig being looked through remains authored, but cannot cover or intercept its own view. */
  setInspected(id: string | null) {
    this.inspectedId = id;
    for (const [cameraId, rig] of this.rigs) {
      rig.root.visible = rig.frustum.visible = cameraId !== id;
    }
  }
  update(cameras: EvaluatedCamera[], aspect: number, selectedId: string | null) {
    for (const [id, rig] of this.rigs) if (!cameras.some(camera => camera.id === id)) {
      this.disposeRig(rig); this.rigs.delete(id); this.instances.delete(id);
    }
    for (const definition of cameras) {
      let rig = this.rigs.get(definition.id);
      if (!rig) {
        const root = new THREE.Group(), body = new THREE.Group(), camera = new THREE.PerspectiveCamera();
        const material = new THREE.MeshBasicMaterial({ color: 0x5c6267, depthTest: false });
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.32), material);
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.16, 12), material);
        lens.rotation.x = Math.PI / 2; lens.position.z = -0.22;
        body.add(box, lens); root.add(body);
        root.traverse(object => { object.userData.cameraId = definition.id; object.renderOrder = 1000; });
        const frustum = new THREE.CameraHelper(camera);
        this.group.add(root, frustum);
        rig = { root, body, camera, frustum };
        this.rigs.set(definition.id, rig); this.instances.set(definition.id, root);
      }
      rig.root.position.fromArray(definition.position);
      rig.root.visible = rig.frustum.visible = definition.id !== this.inspectedId;
      cameraPoseMatrix(definition).decompose(rig.root.position, rig.root.quaternion, rig.root.scale);
      rig.root.updateMatrixWorld(true);
      const selected = definition.id === selectedId;
      rig.body.traverse(object => { if (object instanceof THREE.Mesh) object.material.color.setHex(selected ? 0x28bdd4 : 0x5c6267); });
      rig.camera.fov = definition.fov; rig.camera.aspect = aspect;
      rig.camera.near = Math.min(0.08, definition.near); rig.camera.far = 0.8;
      rig.camera.position.copy(rig.root.position); rig.camera.quaternion.copy(rig.root.quaternion);
      rig.camera.updateProjectionMatrix(); rig.camera.updateMatrixWorld(true);
      const color = new THREE.Color(selected ? 0x28bdd4 : 0x899197), neutral = new THREE.Color(0x899197);
      rig.frustum.setColors(color, color, neutral, neutral, neutral);
      rig.frustum.update();
    }
  }
  updatePickScale(view: THREE.PerspectiveCamera, height: number) {
    for (const [id, rig] of this.rigs) {
      const distance = view.position.distanceTo(rig.root.position);
      const metersPerPixel = 2 * Math.tan(THREE.MathUtils.degToRad(view.fov) / 2) * distance / Math.max(1, height);
      rig.body.scale.setScalar(Math.max(1, Math.min(8, metersPerPixel * 28 / 0.42)));
      // Deselecting the rig while still inside it must not reveal its lens around the viewport.
      rig.root.visible = rig.frustum.visible = id !== this.inspectedId && distance > 0.45 * rig.body.scale.x + view.near;
      rig.root.updateMatrixWorld(true);
    }
  }
  private disposeRig(rig: { root: THREE.Group; frustum: THREE.CameraHelper }) {
    const materials = new Set<THREE.Material>();
    rig.root.traverse(object => { if (object instanceof THREE.Mesh) { object.geometry.dispose(); materials.add(object.material); } });
    materials.forEach(material => material.dispose());
    rig.root.removeFromParent(); rig.frustum.removeFromParent(); rig.frustum.dispose();
  }
  dispose() { this.rigs.forEach(rig => this.disposeRig(rig)); this.rigs.clear(); this.instances.clear(); this.group.removeFromParent(); }
}
