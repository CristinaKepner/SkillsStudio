import * as THREE from "three";
import { LIGHT_SHAPE, type StageLight } from "@dx/previs";
import { coneGuide, CONE_GUIDE_SPAN, lightRotation, type LightSizePatch } from "./stage-lights";

const points = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const;

function localPoint(light: StageLight, x: number, y: number) {
  if (light.type === "spot") {
    const { radius, depth } = coneGuide(light.coneAngleDeg ?? LIGHT_SHAPE.coneAngleDeg.default);
    return new THREE.Vector3(x * radius, y * radius, -depth);
  }
  return new THREE.Vector3(x * (light.areaWidth ?? LIGHT_SHAPE.areaWidth.default) / 2,
    y * (light.areaHeight ?? LIGHT_SHAPE.areaHeight.default) / 2, 0);
}

/** Map pointer displacement to the original handle's axes, including perspective and lamp roll. */
export function lightResizeGesture(light: StageLight, x: number, y: number, camera: THREE.PerspectiveCamera, width: number, height: number) {
  camera.updateMatrixWorld();
  const orientation = lightRotation(light), view = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const anchor = localPoint(light, x, y).applyQuaternion(orientation).add(new THREE.Vector3(...light.position));
  const clip = new THREE.Vector4(anchor.x, anchor.y, anchor.z, 1).applyMatrix4(view);
  const axis = (ax: number, ay: number, az: number) => {
    const dir = new THREE.Vector3(ax, ay, az).applyQuaternion(orientation);
    return new THREE.Vector4(dir.x, dir.y, dir.z, 0).applyMatrix4(view);
  };
  const spot = light.type === "spot";
  const u = spot ? axis(x, y, 1) : axis(x, 0, 0), v = axis(0, y, 0);
  const pixelsPerMetre = height * camera.projectionMatrix.elements[5]! / (2 * clip.w);
  return (dx: number, dy: number): LightSizePatch => {
    const qx = clip.x / clip.w + 2 * dx / width, qy = clip.y / clip.w - 2 * dy / height;
    // In homogeneous coordinates screen(q) = (clip.xy + axis.xy * t) / (clip.w + axis.w * t).
    const screenAxis = (a: THREE.Vector4) => new THREE.Vector2(
      (a.x - qx * a.w) * width / (2 * clip.w), -(a.y - qy * a.w) * height / (2 * clip.w));
    const a = screenAxis(u), b = screenAxis(v), det = a.cross(b), delta = new THREE.Vector2(dx, dy);
    const along = (d: THREE.Vector2) => d.length() > pixelsPerMetre * .12
      ? delta.dot(d) / d.lengthSq() : -dy / pixelsPerMetre;
    let du = 0, dv = 0;
    if (!spot && x && y && Math.abs(det) > .12 * Math.max(a.length(), b.length()) * pixelsPerMetre) {
      du = delta.cross(b) / det;
      dv = a.cross(delta) / det;
    } else if (spot || (x && (!y || a.lengthSq() >= b.lengthSq()))) du = along(a);
    else dv = along(b);
    const patch: LightSizePatch = {};
    const set = (key: keyof LightSizePatch, value: number, digits: number) => {
      const old = light[key] ?? LIGHT_SHAPE[key].default;
      if (Math.abs(value - old) < 1e-8) return;
      const next = THREE.MathUtils.clamp(Number(value.toFixed(digits)), LIGHT_SHAPE[key].min, LIGHT_SHAPE[key].max);
      if (Number.isFinite(next) && next !== old) patch[key] = next;
    };
    if (spot) {
      const radius = THREE.MathUtils.clamp(coneGuide(light.coneAngleDeg ?? LIGHT_SHAPE.coneAngleDeg.default).radius + du, 0, CONE_GUIDE_SPAN);
      set("coneAngleDeg", THREE.MathUtils.radToDeg(2 * Math.atan2(radius, CONE_GUIDE_SPAN - radius)), 1);
    } else {
      if (du) set("areaWidth", (light.areaWidth ?? LIGHT_SHAPE.areaWidth.default) + 2 * du, 2);
      if (dv) set("areaHeight", (light.areaHeight ?? LIGHT_SHAPE.areaHeight.default) + 2 * dv, 2);
    }
    return patch;
  };
}

interface Hooks {
  scope(): string | null;
  selected(): StageLight | undefined;
  language(): string;
  dragging(active: boolean): void;
  preview(light: StageLight): void;
  restore(id: string): void;
  commit(id: string, patch: LightSizePatch): Promise<boolean | void>;
  notice(text: string): void;
}
interface Drag {
  button: HTMLButtonElement;
  pointer: number;
  startX: number;
  startY: number;
  scope: string;
  light: StageLight;
  resize: ReturnType<typeof lightResizeGesture>;
  patch: LightSizePatch;
  moved: boolean;
}

/** Screen-sized grips attached to the actual wire outline of the selected emitter. */
export class LightSizeHandles {
  private buttons: HTMLButtonElement[];
  private drag?: Drag;
  private visible = false;
  private pending = false;
  constructor(private host: HTMLElement, private camera: THREE.PerspectiveCamera, private hooks: Hooks) {
    this.buttons = points.map(([x,y]) => {
      const button = host.ownerDocument.createElement("button");
      button.type = "button"; button.className = "stage-light-grip"; button.hidden = true;
      button.tabIndex = -1; // The same dimensions are keyboard editable in Light properties.
      button.dataset.grip = `${x},${y}`;
      button.addEventListener("pointerdown", e => this.begin(e, button, x, y));
      button.addEventListener("pointermove", this.move);
      button.addEventListener("pointerup", this.finish);
      button.addEventListener("pointercancel", this.interrupt);
      button.addEventListener("lostpointercapture", this.interrupt);
      button.addEventListener("click", e => e.stopPropagation());
      host.append(button);
      return button;
    });
    window.addEventListener("blur", this.cancel);
    window.addEventListener("keydown", this.escape, true);
    document.addEventListener("visibilitychange", this.visibility);
  }
  private begin(event: PointerEvent, button: HTMLButtonElement, x: number, y: number) {
    const light = this.hooks.selected(), scope = this.hooks.scope();
    if (this.drag || this.pending || event.button !== 0 || !scope || !light || (light.type !== "spot" && light.type !== "area")) return;
    event.preventDefault(); event.stopPropagation();
    button.setPointerCapture(event.pointerId);
    this.drag = { button, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, scope, light,
      resize: lightResizeGesture(light, x, y, this.camera, this.host.clientWidth, this.host.clientHeight), patch: {}, moved: false };
    this.hooks.dragging(true);
  }
  private preview(d: Drag, e: PointerEvent) {
    const dx = e.clientX - d.startX, dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx,dy) < 2) return;
    d.moved = true;
    d.patch = d.resize(dx,dy);
    const preview = { ...d.light, ...d.patch };
    this.hooks.preview(preview);
    d.button.dataset.size = preview.type === "spot" ? `${preview.coneAngleDeg ?? LIGHT_SHAPE.coneAngleDeg.default}°`
      : `${preview.areaWidth ?? LIGHT_SHAPE.areaWidth.default} × ${preview.areaHeight ?? LIGHT_SHAPE.areaHeight.default} m`;
  }
  private move = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    e.preventDefault(); e.stopPropagation();
    if (this.hooks.scope() !== d.scope || !(e.buttons & 1)) { this.cancel(); return; }
    this.preview(d, e);
  };
  private finish = async (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    if (this.hooks.scope() !== d.scope) { this.cancel(); return; }
    this.preview(d, e);
    this.release(d);
    if (!Object.keys(d.patch).length) return;
    this.pending = true;
    try {
      if (await this.hooks.commit(d.light.id, d.patch) === false) this.hooks.restore(d.light.id);
    } catch (err) { this.hooks.restore(d.light.id); this.hooks.notice(String(err)); }
    finally { this.pending = false; }
  };
  private release(d: Drag) {
    this.drag = undefined;
    delete d.button.dataset.size;
    if (d.button.hasPointerCapture(d.pointer)) d.button.releasePointerCapture(d.pointer);
    this.hooks.dragging(false);
  }
  private cancel = () => {
    const d = this.drag;
    if (d) { this.release(d); this.hooks.restore(d.light.id); }
  };
  private interrupt = (e: PointerEvent) => { if (this.drag?.pointer === e.pointerId) this.cancel(); };
  private escape = (e: KeyboardEvent) => {
    if (e.key === "Escape" && this.drag) { e.preventDefault(); e.stopImmediatePropagation(); this.cancel(); }
  };
  private visibility = () => { if (document.hidden) this.cancel(); };
  sync() { if (this.drag && this.drag.scope !== this.hooks.scope()) this.cancel(); }
  update() {
    const light = this.hooks.selected(), enabled = (light?.type === "spot" || light?.type === "area") && !!this.hooks.scope();
    if (!enabled) {
      if (this.visible) for (const button of this.buttons) button.hidden = true;
      this.visible = false;
      return;
    }
    this.visible = true;
    const orientation = lightRotation(light);
    const zh = this.hooks.language() === "zh";
    const width = this.host.clientWidth, height = this.host.clientHeight;
    for (const [i, button] of this.buttons.entries()) {
      const [x,y] = points[i]!;
      if (light.type === "spot" && x && y) { button.hidden = true; continue; }
      const p = localPoint(light, x, y).applyQuaternion(orientation).add(new THREE.Vector3(...light.position)).project(this.camera);
      button.hidden = !(p.z >= -1 && p.z <= 1 && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1);
      if (button.hidden) continue;
      button.style.left = `${(1 + p.x) * width / 2}px`;
      button.style.top = `${(1 - p.y) * height / 2}px`;
      const title = light.type === "spot" ? (zh ? "拖动调整光束角度" : "Drag to change beam angle")
        : x && y ? (zh ? "拖动调整灯面宽高" : "Drag to resize the panel")
        : x ? (zh ? "拖动调整灯面宽度" : "Drag to change panel width") : (zh ? "拖动调整灯面高度" : "Drag to change panel height");
      if (button.title !== title) { button.title = title; button.setAttribute("aria-label", title); }
    }
  }
  dispose() {
    this.cancel();
    window.removeEventListener("blur", this.cancel);
    window.removeEventListener("keydown", this.escape, true);
    document.removeEventListener("visibilitychange", this.visibility);
    for (const button of this.buttons) button.remove();
  }
}
