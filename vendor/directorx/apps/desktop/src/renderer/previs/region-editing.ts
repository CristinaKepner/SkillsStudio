import * as THREE from "three";
import { validateRegion, type Region, type Vec2 } from "@dx/previs";

type Bounds = Pick<Region, "vertices" | "minY" | "maxY">;
type Handle = { kind: "vertex" | "edge" | "minY" | "maxY"; index: number; button: HTMLButtonElement };
interface State {
  sceneId: string;
  revision: number;
  clean: boolean;
  draft: Vec2[] | null;
  region: Region | null;
}
interface Hooks {
  state(): State;
  draft(points: Vec2[]): void;
  commit(id: string, bounds: Bounds): void;
  dragging(active: boolean): void;
  notice(message: string): void;
}
interface Drag {
  handle: Handle;
  pointer: number;
  source: State;
  bounds: Bounds;
  preview: Bounds;
  plane: THREE.Plane;
  start: THREE.Vector3;
  x: number;
  y: number;
  heightAxis: Vec2;
  moved: boolean;
}
const cloneBounds = (b: Bounds): Bounds => ({ minY: b.minY, maxY: b.maxY, vertices: b.vertices.map(v => [...v]) });
const snap = (value: number, grid: boolean) => Math.round(value * (grid ? 10 : 100)) / (grid ? 10 : 100);

/** Screen-sized editing handles; only pointer release can submit a persistent region edit. */
export class RegionEditing {
  private layer = document.createElement("div");
  private svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  private outline = document.createElementNS("http://www.w3.org/2000/svg", "path");
  private ghost = document.createElement("span");
  private handles: Handle[] = [];
  private signature = "";
  private rendered = "";
  private drag: Drag | null = null;
  private ray = new THREE.Raycaster();

  constructor(
    private host: HTMLElement,
    private canvas: HTMLCanvasElement,
    private camera: THREE.PerspectiveCamera,
    private hooks: Hooks,
  ) {
    this.layer.className = "stage-region-controls";
    this.layer.dataset.testid = "stage-region-controls";
    this.svg.classList.add("stage-region-outline");
    this.svg.setAttribute("aria-hidden", "true");
    this.svg.append(this.outline);
    this.ghost.className = "stage-region-cursor";
    this.ghost.hidden = true;
    this.layer.append(this.svg, this.ghost);
    host.append(this.layer);
    canvas.addEventListener("pointermove", this.hover);
    canvas.addEventListener("pointerdown", this.leave);
    canvas.addEventListener("pointerleave", this.leave);
    window.addEventListener("blur", this.cancel);
    window.addEventListener("keydown", this.escape);
    document.addEventListener("visibilitychange", this.visibility);
  }

  get dragging() { return this.drag !== null; }

  private screen(point: THREE.Vector3): [number, number, boolean] {
    const p = point.clone().project(this.camera);
    return [(p.x + 1) * this.host.clientWidth / 2, (1 - p.y) * this.host.clientHeight / 2, Number.isFinite(p.x) && Number.isFinite(p.y) && p.z >= -1 && p.z <= 1];
  }

  private atPointer(x: number, y: number, plane: THREE.Plane) {
    const rect = this.canvas.getBoundingClientRect();
    this.camera.updateMatrixWorld(true);
    this.ray.setFromCamera(new THREE.Vector2((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1), this.camera);
    return this.ray.ray.intersectPlane(plane, new THREE.Vector3());
  }

  private center(b: Bounds, y: number) {
    const xs = b.vertices.map(v => v[0]), zs = b.vertices.map(v => v[1]);
    return new THREE.Vector3((Math.min(...xs) + Math.max(...xs)) / 2, y, (Math.min(...zs) + Math.max(...zs)) / 2);
  }

  private handlePoint(h: Handle, b: Bounds) {
    if (h.kind === "minY" || h.kind === "maxY") return this.center(b, b[h.kind]);
    const a = b.vertices[h.index]!;
    if (h.kind === "vertex") return new THREE.Vector3(a[0], b.minY, a[1]);
    const z = b.vertices[(h.index + 1) % b.vertices.length]!;
    return new THREE.Vector3((a[0] + z[0]) / 2, (b.minY + b.maxY) / 2, (a[1] + z[1]) / 2);
  }

  private begin(event: PointerEvent, handle: Handle) {
    if (event.button !== 0) return;
    const state = this.hooks.state();
    if (state.clean || (!state.draft && !state.region)) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds = state.draft ? { vertices: state.draft, minY: 0, maxY: 0 } : state.region!;
    const origin = this.handlePoint(handle, bounds);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -origin.y);
    const start = this.atPointer(event.clientX, event.clientY, plane);
    if (!start && (handle.kind === "vertex" || handle.kind === "edge")) {
      this.hooks.notice("请从俯视或斜视拖动边界 / Use a top or angled view to edit the outline");
      return;
    }
    const base = this.screen(origin), upper = this.screen(origin.clone().add(new THREE.Vector3(0, 1, 0)));
    let heightAxis: Vec2 = [upper[0] - base[0], upper[1] - base[1]];
    // In top view the Y axis projects to a point. Screen-up still raises the selected face.
    if (Math.hypot(...heightAxis) < 12) {
      const metresPerPixel = 2 * this.camera.position.distanceTo(origin) * Math.tan(this.camera.fov * Math.PI / 360) / this.host.clientHeight;
      heightAxis = [0, -1 / Math.max(0.001, metresPerPixel)];
    }
    this.drag = {
      handle, pointer: event.pointerId, source: structuredClone(state), bounds: cloneBounds(bounds), preview: cloneBounds(bounds),
      plane, start: start ?? origin, x: event.clientX, y: event.clientY, heightAxis, moved: false,
    };
    handle.button.focus({ preventScroll: true });
    handle.button.setPointerCapture(event.pointerId);
    this.hooks.dragging(true);
    this.ghost.hidden = true;
  }

  private move = (event: PointerEvent) => {
    const d = this.drag;
    if (!d || d.pointer !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    if (!(event.buttons & 1)) { this.cancel(); return; }
    d.moved ||= Math.hypot(event.clientX - d.x, event.clientY - d.y) > 2;
    if (!d.moved) return;
    const b = cloneBounds(d.bounds), { kind, index } = d.handle;
    if (kind === "minY" || kind === "maxY") {
      const [ax, ay] = d.heightAxis;
      const delta = ((event.clientX - d.x) * ax + (event.clientY - d.y) * ay) / (ax * ax + ay * ay);
      b[kind] = snap(d.bounds[kind] + delta, event.shiftKey);
    } else {
      const point = this.atPointer(event.clientX, event.clientY, d.plane);
      if (!point) return;
      const dx = point.x - d.start.x, dz = point.z - d.start.z;
      if (kind === "vertex") {
        b.vertices[index] = [snap(b.vertices[index]![0] + dx, event.shiftKey), snap(b.vertices[index]![1] + dz, event.shiftKey)];
      } else {
        const a = b.vertices[index]!, next = (index + 1) % b.vertices.length, z = b.vertices[next]!;
        const normal = new THREE.Vector2(-(z[1] - a[1]), z[0] - a[0]).normalize();
        const distance = dx * normal.x + dz * normal.y;
        for (const i of [index, next]) b.vertices[i] = [snap(b.vertices[i]![0] + normal.x * distance, event.shiftKey), snap(b.vertices[i]![1] + normal.y * distance, event.shiftKey)];
      }
    }
    d.preview = b;
    this.update();
  };

  private finish = (event: PointerEvent) => {
    const d = this.drag;
    if (!d || d.pointer !== event.pointerId || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.cancel();
    if (!d.moved || JSON.stringify(d.bounds) === JSON.stringify(d.preview)) return;
    const state = this.hooks.state();
    if (!this.matches(d, state)) {
      this.hooks.notice("场次或区域已改变，请重试 / Scene or region changed; try the edit again");
      return;
    }
    if (d.source.draft) this.hooks.draft(d.preview.vertices);
    else {
      try { validateRegion({ ...d.source.region!, ...d.preview }); }
      catch {
        this.hooks.notice("边界无效：顶点不能重合或自交，顶部须高于底部。已恢复原范围。 / Invalid region; original bounds restored");
        return;
      }
      this.hooks.commit(d.source.region!.id, d.preview);
    }
  };

  private matches(d: Drag, state: State) {
    return !state.clean && state.sceneId === d.source.sceneId && state.revision === d.source.revision &&
      JSON.stringify(state.draft) === JSON.stringify(d.source.draft) && JSON.stringify(state.region) === JSON.stringify(d.source.region);
  }

  cancel = () => {
    const d = this.drag;
    this.drag = null;
    if (d) {
      if (d.handle.button.hasPointerCapture(d.pointer)) d.handle.button.releasePointerCapture(d.pointer);
      this.hooks.dragging(false);
    }
  };
  private escape = (event: KeyboardEvent) => {
    if (event.key === "Escape" && this.drag) { this.cancel(); event.preventDefault(); }
  };
  private visibility = () => { if (document.hidden) this.cancel(); };
  private leave = () => { this.ghost.hidden = true; };
  private hover = (event: PointerEvent) => {
    const state = this.hooks.state();
    if (!state.draft || state.clean || this.drag || event.buttons) { this.leave(); return; }
    const p = this.atPointer(event.clientX, event.clientY, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
    if (!p) { this.leave(); return; }
    const rect = this.host.getBoundingClientRect();
    this.ghost.hidden = false;
    this.ghost.style.left = `${event.clientX - rect.left}px`;
    this.ghost.style.top = `${event.clientY - rect.top}px`;
    this.ghost.textContent = `${snap(p.x, false)}, ${snap(p.z, false)} m`;
  };

  private createHandle(kind: Handle["kind"], index: number) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `stage-region-handle ${kind}`;
    button.dataset.testid = kind === "minY" ? "stage-region-min-height" : kind === "maxY" ? "stage-region-max-height" : `stage-region-${kind}-${index}`;
    button.setAttribute("aria-label", kind === "vertex" ? `区域顶点 ${index + 1} / Region vertex ${index + 1}` : kind === "edge" ? `区域边 ${index + 1} / Region edge ${index + 1}` : kind === "minY" ? "区域底面 / Region bottom" : "区域顶面 / Region top");
    button.title = `${button.getAttribute("aria-label")} · 拖动调整，Shift 吸附 0.1m / Drag; Shift snaps to 0.1m`;
    const handle: Handle = { kind, index, button };
    button.addEventListener("pointerdown", event => this.begin(event, handle));
    button.addEventListener("pointermove", this.move);
    button.addEventListener("pointerup", this.finish);
    button.addEventListener("pointercancel", this.cancel);
    button.addEventListener("lostpointercapture", this.cancel);
    button.addEventListener("contextmenu", event => event.preventDefault());
    this.layer.append(button);
    this.handles.push(handle);
  }

  update() {
    const state = this.hooks.state();
    if (this.drag && !this.matches(this.drag, state)) this.cancel();
    const enabled = !state.clean && (state.draft !== null || state.region !== null);
    this.layer.hidden = !enabled;
    if (!state.draft) this.leave();
    if (!enabled) {
      this.leave();
      if (this.handles.length) {
        this.handles.forEach(h => h.button.remove());
        this.handles = [];
        this.outline.setAttribute("d", "");
      }
      this.signature = this.rendered = "";
      return;
    }
    const b = this.drag?.preview ?? (state.draft ? { vertices: state.draft, minY: 0, maxY: 0 } : state.region!);
    const signature = `${state.draft ? "draft" : state.region?.id}:${b.vertices.length}`;
    const rendered = JSON.stringify([signature, b, this.camera.matrixWorld.elements, this.camera.projectionMatrix.elements, this.host.clientWidth, this.host.clientHeight]);
    if (rendered === this.rendered) return;
    this.rendered = rendered;
    if (signature !== this.signature) {
      this.handles.forEach(h => h.button.remove());
      this.handles = [];
      for (let i = 0; i < b.vertices.length; i++) this.createHandle("vertex", i);
      if (!state.draft) {
        for (let i = 0; i < b.vertices.length; i++) this.createHandle("edge", i);
        this.createHandle("minY", 0);
        this.createHandle("maxY", 0);
      }
      this.signature = signature;
    }
    for (const h of this.handles) {
      const [x, y, visible] = this.screen(this.handlePoint(h, b));
      h.button.hidden = !visible;
      h.button.style.left = `${x + (h.kind === "minY" ? -38 : h.kind === "maxY" ? 38 : 0)}px`;
      h.button.style.top = `${y + (h.kind === "minY" ? 14 : h.kind === "maxY" ? -14 : 0)}px`;
      h.button.textContent = h.kind === "vertex" ? String(h.index + 1) : h.kind === "edge" ? "◇" : `${h.kind === "maxY" ? "顶" : "底"} ${b[h.kind]}m`;
    }
    const loops = [b.minY, ...(state.draft ? [] : [b.maxY])].map(y => b.vertices.map(([x, z]) => this.screen(new THREE.Vector3(x, y, z))));
    const paths: string[] = [];
    for (const points of loops) {
      for (let i = 0; i < points.length - (state.draft ? 1 : 0); i++) {
        const a = points[i]!, z = points[(i + 1) % points.length]!;
        if (a[2] && z[2]) paths.push(`M${a[0]},${a[1]} L${z[0]},${z[1]}`);
      }
    }
    if (!state.draft) b.vertices.forEach((_, i) => {
      const a = loops[0]![i]!, z = loops[1]![i]!;
      if (a[2] && z[2]) paths.push(`M${a[0]},${a[1]} L${z[0]},${z[1]}`);
    });
    // Attribute-only geometry comes from finite validated document coordinates and pointer ray intersections.
    this.outline.setAttribute("d", paths.join(" "));
  }

  dispose() {
    this.cancel();
    this.canvas.removeEventListener("pointermove", this.hover);
    this.canvas.removeEventListener("pointerdown", this.leave);
    this.canvas.removeEventListener("pointerleave", this.leave);
    window.removeEventListener("blur", this.cancel);
    window.removeEventListener("keydown", this.escape);
    document.removeEventListener("visibilitychange", this.visibility);
    this.layer.remove();
  }
}
