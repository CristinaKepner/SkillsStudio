import * as THREE from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { characterColors, evaluateScene, type SceneDocument, type StageObject, type TransformKeyframe, type Vec3 } from "@dx/previs";

export interface PathMark { timeUs: number; position: Vec3 }
export interface PathKeyReference { objectId: string; timeUs: number }
export function pathTimeLabel(timeUs: number): string {
  return `${(timeUs / 1e6).toFixed(3).replace(/\.?0+$/, "") || "0"} s`;
}

/** Contacts are editor-only; follow the executable route's arc-length timing. */
export function pathContactAt(object: StageObject, timeUs: number): Vec3 {
  const keys = object.keyframes.filter(key => key.position);
  if (keys[0]?.timeUs !== 0) keys.unshift({ timeUs: 0, position: object.transform.position });
  let a = keys[0]!;
  const point = (key: TransformKeyframe) => key.positionContact?.point ?? key.position!;
  if (timeUs <= a.timeUs) return [...point(a)];
  for (const b of keys.slice(1)) {
    if (timeUs >= b.timeUs) { a = b; continue; }
    let t = (timeUs - a.timeUs) / (b.timeUs - a.timeUs);
    t = b.ease === "hold" ? 0 : b.ease === "smooth" ? t * t * (3 - 2 * t) : t;
    const roots = [a.position!, ...(b.positionPath ?? []), b.position!];
    const contacts = [point(a), ...(b.positionContact?.path ?? b.positionPath ?? []), point(b)];
    const lengths = roots.slice(1).map((position, index) => Math.hypot(...position.map((value, axis) => value - roots[index]![axis]!)));
    let remaining = lengths.reduce((sum, length) => sum + length, 0) * t;
    for (let i = 0; i < lengths.length; i++) {
      const length = lengths[i]!;
      if (length > 1e-12 && remaining <= length)
        return contacts[i]!.map((value, axis) => value + (contacts[i + 1]![axis]! - value) * remaining / length) as Vec3;
      remaining -= length;
    }
    return [...point(b)];
  }
  return [...point(a)];
}

/** Sample the same route used by playback/export, including animated parents. */
export function pathVisualSamples(scene: SceneDocument, objectId: string, samples = new Map<number, ReturnType<typeof evaluateScene>>()) {
  const object = scene.objects.find(item => item.id === objectId);
  const keys = object?.keyframes.filter(key => key.position) ?? [];
  const at = (time: number): Vec3 => {
    let evaluated = samples.get(time);
    if (!evaluated) { evaluated = evaluateScene(scene, time); samples.set(time, evaluated); }
    const local = new THREE.Vector3().fromArray(pathContactAt(object!, time));
    if (object!.parentId) {
      const parent = evaluated.objects.find(item => item.id === object!.parentId);
      if (parent) local.applyMatrix4(new THREE.Matrix4().fromArray(parent.worldMatrix));
    }
    return local.toArray() as Vec3;
  };
  const marks: PathMark[] = keys.map(key => ({ timeUs: key.timeUs, position: at(key.timeUs) }));
  const segments: Vec3[][] = [];
  if (!object) return { marks, segments };
  const routeKeys = keys[0]?.timeUs ? [{ timeUs: 0, position: object.transform.position }, ...keys] : keys;
  for (let i = 1; i < routeKeys.length; i++) {
    const start = routeKeys[i - 1]!, end = routeKeys[i]!;
    // Unparented routes use the authored corners exactly, in O(points), without
    // repeated full-scene evaluation or cutting tightly spaced freehand turns.
    if (!object.parentId && !object.binding) {
      segments.push([start.positionContact?.point ?? start.position!, ...(end.positionContact?.path ?? end.positionPath ?? []), end.positionContact?.point ?? end.position!].map(point => [...point]));
      continue;
    }
    // Animated parent transforms can bend even straight local segments.
    const count = Math.min(256, Math.max(32, (end.positionPath?.length ?? 0) * 2 + 2));
    const times = new Set(Array.from({ length: count + 1 }, (_, n) => start.timeUs + (end.timeUs - start.timeUs) * n / count));
    if (end.positionPath?.length && end.ease !== "hold") {
      const points = [start.position!, ...end.positionPath, end.position!];
      const lengths = points.slice(1).map((point, index) => Math.hypot(...point.map((value, axis) => value - points[index]![axis]!)));
      const total = lengths.reduce((sum, length) => sum + length, 0);
      let distance = 0;
      for (const length of lengths) {
        distance += length;
        let t = total ? distance / total : 0;
        if (end.ease === "smooth") {
          let low = 0, high = 1;
          for (let step = 0; step < 24; step++) {
            const mid = (low + high) / 2;
            if (mid * mid * (3 - 2 * mid) < t) low = mid; else high = mid;
          }
          t = (low + high) / 2;
        }
        times.add(start.timeUs + (end.timeUs - start.timeUs) * t);
      }
    }
    segments.push([...times].sort((a, b) => a - b).map(time => at(time)));
  }
  return { marks, segments };
}

export function pathVisualObjectIds(scene: SceneDocument, selectedId: string | null, choreography: boolean): string[] {
  return scene.objects.filter(object => object.id === selectedId || (choreography && object.visible !== false && object.keyframes.some(key => key.position)))
    .map(object => object.id);
}

/** Screen-width route strokes and DOM time labels are confined to editor helpers. */
export class PathVisuals {
  readonly group = new THREE.Group();
  private source: SceneDocument | null = null;
  private objectId: string | null = null;
  private choreography = false;
  private strokes: Line2[] = [];
  private editable = false;
  private labels: Array<{ mark: PathMark; element: HTMLDivElement | HTMLButtonElement; marker: THREE.Mesh;
    interactive: boolean; screen: { x: number; y: number } | null }> = [];
  constructor(private host: HTMLElement, private selectKey?: (key: PathKeyReference) => void,
    private pressKey?: (key: PathKeyReference, event: PointerEvent) => void) {}
  setScene(scene: SceneDocument, objectId: string | null, choreography = false) {
    if (scene === this.source && objectId === this.objectId && choreography === this.choreography) return;
    this.clear(); this.source = scene; this.objectId = objectId; this.choreography = choreography;
    const colors = characterColors(scene.objects);
    const samples = new Map<number, ReturnType<typeof evaluateScene>>();
    for (const id of pathVisualObjectIds(scene, objectId, choreography)) {
      const object = scene.objects.find(item => item.id === id)!;
      const color = colors[id] ?? object.color ?? "#397cb9";
      const { marks, segments } = pathVisualSamples(scene, id, samples);
      for (const points of segments) {
        const positions = points.flat();
        for (const [colour, width, order] of [[0xffffff, 6, 9996], [color, 3, 9997]] as const) {
          const geometry = new LineGeometry(); geometry.setPositions(positions);
          const material = new LineMaterial({ color: colour, linewidth: width, depthTest: false, depthWrite: false });
          const stroke = new Line2(geometry, material); stroke.renderOrder = order!;
          stroke.userData.objectId = id;
          stroke.computeLineDistances(); this.group.add(stroke); this.strokes.push(stroke);
        }
      }
      for (const mark of marks) {
        const marker = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false }));
        marker.userData.objectId = id;
        marker.userData.timeUs = mark.timeUs;
        marker.position.fromArray(mark.position); marker.renderOrder = 9998; this.group.add(marker);
        const interactive = !!this.selectKey && id === objectId && !object.binding;
        const element = document.createElement(interactive ? "button" : "div"); element.className = "stage-path-time";
        if (interactive) {
          const button = element as HTMLButtonElement;
          button.type = "button"; button.disabled = true;
          button.dataset.testid = "stage-path-key-label";
          button.title = "拖动调整位置；单击修改时间 / Drag to move; click to edit time";
          button.addEventListener("pointerdown", event => {
            if (this.editable && !button.hidden) this.pressKey?.({ objectId: id, timeUs: mark.timeUs }, event);
          });
          button.addEventListener("click", event => {
            event.stopPropagation();
            // Pointer gestures are owned by the shared drag controller; Enter/Space still open time editing.
            if ((!this.pressKey || event.detail === 0) && this.editable && !button.hidden)
              this.selectKey?.({ objectId: id, timeUs: mark.timeUs });
          });
        }
        element.textContent = `${choreography ? `${object.name} · ` : ""}${pathTimeLabel(mark.timeUs)}`;
        element.dataset.timeUs = String(mark.timeUs); element.dataset.objectId = id;
        element.style.borderLeft = `3px solid ${color}`;
        element.hidden = true; this.host.append(element);
        this.labels.push({ mark, element, marker, interactive, screen: null });
      }
    }
  }
  update(camera: THREE.PerspectiveCamera, visible: boolean, editable = false) {
    this.group.visible = visible;
    this.editable = visible && editable;
    const width = Math.max(1, this.host.clientWidth), height = Math.max(1, this.host.clientHeight);
    for (const stroke of this.strokes) stroke.material.resolution.set(width, height);
    camera.updateMatrixWorld();
    for (const label of this.labels) {
      const { mark, element, marker, interactive } = label;
      const point = new THREE.Vector3().fromArray(mark.position);
      const distance = point.distanceTo(camera.position);
      marker.scale.setScalar(Math.max(0.015, 5 * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * distance / height));
      point.project(camera);
      const shown = visible && point.z >= -1 && point.z <= 1 && Math.abs(point.x) < 0.98 && Math.abs(point.y) < 0.98;
      element.hidden = !shown;
      label.screen = shown ? { x: (point.x + 1) * width / 2, y: (1 - point.y) * height / 2 } : null;
      if (interactive) (element as HTMLButtonElement).disabled = !this.editable;
      if (!shown) continue;
      element.style.left = `${(point.x + 1) * width / 2}px`;
      element.style.top = `${(1 - point.y) * height / 2 + 12}px`;
    }
  }
  /** Only the selected unbound object's visible endpoints intercept scene picking. */
  pick(ray: THREE.Raycaster): PathKeyReference | null {
    if (!this.editable || !this.group.visible) return null;
    const markers = this.labels.filter(label => label.interactive && label.screen).map(label => label.marker);
    this.group.updateMatrixWorld(true);
    const hit = ray.intersectObjects(markers, false)[0];
    return hit ? { objectId: String(hit.object.userData.objectId), timeUs: Number(hit.object.userData.timeUs) } : null;
  }
  screenPoint(key: PathKeyReference): { x: number; y: number } | null {
    return this.labels.find(label => label.marker.userData.objectId === key.objectId && label.mark.timeUs === key.timeUs)?.screen ?? null;
  }
  private clear() {
    for (const stroke of this.strokes) { stroke.geometry.dispose(); stroke.material.dispose(); }
    for (const { marker, element } of this.labels) { marker.geometry.dispose(); (marker.material as THREE.Material).dispose(); element.remove(); }
    this.group.clear(); this.strokes = []; this.labels = [];
  }
  dispose() { this.clear(); this.group.removeFromParent(); this.source = null; }
}
