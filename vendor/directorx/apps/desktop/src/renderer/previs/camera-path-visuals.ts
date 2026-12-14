import * as THREE from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { evaluateScene, type EvaluatedCamera, type SceneDocument, type Vec3 } from "@dx/previs";
import { pathTimeLabel } from "./path-visuals";

export interface CameraPathMark { timeUs: number; position: Vec3; target: Vec3 }

/** Authored endpoints are never dropped; curved procedural routes have a bounded sampling budget. */
export function cameraPathSamples(scene: SceneDocument, cameraId: string): { positions: Vec3[]; marks: CameraPathMark[] } {
  const camera = scene.cameras.find(item => item.id === cameraId);
  if (!camera) return { positions: [], marks: [] };
  const motion = camera.motion;
  // A recording can have thousands of samples. At the authored times these are the exact camera poses.
  if (motion.type === "keyframes" && motion.keyframes?.length && !camera.followObjectId) {
    return { positions: motion.keyframes.map(key => key.position), marks: motion.keyframes };
  }
  const keyTimes = motion.type === "keyframes" && motion.keyframes?.length
    ? motion.keyframes.map(key => key.timeUs)
    : motion.type === "fixed" ? [0] : [motion.startUs, motion.endUs];
  const markTimes = [...new Set(keyTimes)].sort((a, b) => a - b);
  const samples = new Map<number, EvaluatedCamera>();
  // Only follow cameras need object evaluation. Unrelated rigs and actors cannot change this route.
  const sampleScene = { ...scene, cameras: [camera], objects: camera.followObjectId ? scene.objects : [] };
  const at = (timeUs: number) => {
    let sample = samples.get(timeUs);
    if (!sample) { sample = evaluateScene(sampleScene, timeUs).cameras[0]!; samples.set(timeUs, sample); }
    return sample;
  };
  let routeTimes = markTimes;
  if (motion.type === "orbit") {
    const center = motion.center ?? camera.target;
    const start = motion.startAngle ?? Math.atan2(camera.position[0] - center[0], camera.position[2] - center[2]);
    const angle = Math.abs((motion.endAngle ?? Math.PI) - start);
    const steps = Math.min(256, Math.max(24, Math.ceil(angle * 24)));
    routeTimes = [...new Set(Array.from({ length: steps + 1 }, (_, i) =>
      Math.round(motion.startUs + (motion.endUs - motion.startUs) * i / steps)))];
  }
  return {
    positions: routeTimes.map(timeUs => [...at(timeUs).position] as Vec3),
    marks: markTimes.map(timeUs => ({ timeUs, position: [...at(timeUs).position] as Vec3, target: [...at(timeUs).target] as Vec3 })),
  };
}

type CameraRoute = { cameraId: string; name: string; marks: CameraPathMark[]; middle: CameraPathMark[] };
type Glyph = { marker: THREE.Group; arrow: THREE.Group; label: HTMLDivElement };
const MAX_GLYPHS = 8;

// Sample the whole take before filling shorter intervals. A capped overlay can then show both ends
// of a long route even when the first few seconds alone contain hundreds of distinct frames.
function midpointOrder(marks: CameraPathMark[]) {
  const middle: CameraPathMark[] = [];
  const ranges: [number, number][] = [[0, marks.length - 1]];
  for (const [first, last] of ranges) {
    if (last - first < 2) continue;
    const mid = Math.floor((first + last) / 2);
    middle.push(marks[mid]!);
    ranges.push([first, mid], [mid, last]);
  }
  return middle;
}

/** Selected-camera route helpers. They live outside the program projection and exported frames. */
export class CameraPathVisuals {
  readonly group = new THREE.Group();
  private source: SceneDocument | null = null;
  private cameraId: string | null = null;
  private choreography = false;
  private strokes: Line2[] = [];
  private routes: CameraRoute[] = [];
  private glyphs: Glyph[] = [];
  private sphere = new THREE.SphereGeometry(1, 12, 8);
  private shaft = new THREE.CylinderGeometry(0.045, 0.045, 0.72, 8);
  private tip = new THREE.ConeGeometry(0.18, 0.28, 10);
  private color = new THREE.MeshBasicMaterial({ color: 0xd49b35, depthTest: false, depthWrite: false });
  private white = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false });
  private up = new THREE.Vector3(0, 1, 0);
  private point = new THREE.Vector3();
  private direction = new THREE.Vector3();
  private viewProjection = new THREE.Matrix4();
  private lastProjection = new THREE.Matrix4();
  private lastTime = NaN;
  private lastWidth = 0;
  private lastHeight = 0;

  constructor(private host: HTMLElement) { this.group.name = "Selected camera movement"; }

  setScene(scene: SceneDocument, cameraId: string | null, choreography = false): void {
    if (scene === this.source && cameraId === this.cameraId && choreography === this.choreography) return;
    this.clearRoutes();
    this.source = scene;
    this.cameraId = cameraId;
    this.choreography = choreography;
    for (const camera of scene.cameras) {
      if (camera.id !== cameraId && (!choreography || camera.motion.type === "fixed")) continue;
      const { positions, marks } = cameraPathSamples(scene, camera.id);
      const route = { cameraId: camera.id, name: camera.name, marks, middle: midpointOrder(marks) };
      if (camera.id === cameraId) this.routes.unshift(route);
      else this.routes.push(route);

      if (positions.length < 2) continue;
      for (const [color, width, order] of [[0xffffff, 6, 9993], [0xd49b35, 3, 9994]] as const) {
        const geometry = new LineGeometry(); geometry.setPositions(positions.flat());
        const material = new LineMaterial({ color, linewidth: width, depthTest: false, depthWrite: false });
        const stroke = new Line2(geometry, material); stroke.renderOrder = order;
        stroke.userData.cameraId = camera.id; stroke.userData.cameraPath = true;
        stroke.computeLineDistances(); this.group.add(stroke); this.strokes.push(stroke);
      }
    }
  }

  private createGlyph(): Glyph {
    const marker = new THREE.Group(), arrow = new THREE.Group();
    const outer = new THREE.Mesh(this.sphere, this.white), inner = new THREE.Mesh(this.sphere, this.color);
    outer.scale.setScalar(1.35); outer.renderOrder = 9995; inner.renderOrder = 9996;
    marker.userData.cameraPathPoint = true;
    marker.add(outer, inner);
    const shaft = new THREE.Mesh(this.shaft, this.color), tip = new THREE.Mesh(this.tip, this.color);
    shaft.position.y = 0.36; tip.position.y = 0.86;
    const shaftOutline = new THREE.Mesh(this.shaft, this.white), tipOutline = new THREE.Mesh(this.tip, this.white);
    shaftOutline.position.copy(shaft.position); tipOutline.position.copy(tip.position);
    shaftOutline.scale.set(1.5, 1, 1.5); tipOutline.scale.set(1.25, 1.02, 1.25);
    shaftOutline.renderOrder = tipOutline.renderOrder = 9996;
    shaft.renderOrder = tip.renderOrder = 9997;
    arrow.userData.cameraPathDirection = true;
    arrow.add(shaftOutline, tipOutline, shaft, tip);

    const label = this.host.ownerDocument.createElement("div");
    label.className = "stage-camera-path-time"; label.dataset.testid = "stage-camera-path-time";
    this.host.append(label);
    this.group.add(marker, arrow);
    const glyph = { marker, arrow, label };
    this.glyphs.push(glyph);
    return glyph;
  }

  private hideFrom(start: number) {
    for (let i = start; i < this.glyphs.length; i++) {
      const { marker, arrow, label } = this.glyphs[i]!;
      marker.visible = arrow.visible = false;
      label.hidden = true;
    }
  }

  update(camera: THREE.PerspectiveCamera, visible: boolean, timeUs: number): void {
    this.group.visible = visible;
    if (!visible) {
      if (Number.isFinite(this.lastTime)) this.hideFrom(0);
      this.lastTime = NaN;
      return;
    }
    const width = this.host.clientWidth, height = this.host.clientHeight;
    camera.updateMatrixWorld();
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (this.lastTime === timeUs && this.lastWidth === width && this.lastHeight === height && this.lastProjection.equals(this.viewProjection)) return;
    this.lastTime = timeUs; this.lastWidth = width; this.lastHeight = height;
    this.lastProjection.copy(this.viewProjection);
    if (!width || !height) { this.hideFrom(0); return; }

    for (const stroke of this.strokes) stroke.material.resolution.set(width, height);
    const occupied: { x: number; y: number }[] = [];
    const show = (route: CameraRoute, mark: CameraPathMark) => {
      this.point.fromArray(mark.position).applyMatrix4(camera.matrixWorldInverse);
      const unit = -2 * this.point.z / (height * camera.projectionMatrix.elements[5]!);
      this.point.applyMatrix4(camera.projectionMatrix);
      if (unit <= 0 || this.point.z < -1 || this.point.z > 1 || Math.abs(this.point.x) >= .98 || Math.abs(this.point.y) >= .98) return;
      const x = (this.point.x + 1) * width / 2, y = (1 - this.point.y) * height / 2;
      if (occupied.some(p => Math.abs(p.x - x) < (this.choreography ? 145 : 100) && Math.abs(p.y - y) < 88)) return;
      const { marker, arrow, label } = this.glyphs[occupied.length] ?? this.createGlyph();
      occupied.push({ x, y });
      marker.visible = arrow.visible = true;
      marker.position.fromArray(mark.position); arrow.position.copy(marker.position);
      marker.userData.cameraId = arrow.userData.cameraId = route.cameraId;
      marker.userData.timeUs = arrow.userData.timeUs = mark.timeUs;
      this.direction.fromArray(mark.target).sub(marker.position);
      if (this.direction.lengthSq() < 1e-12) this.direction.set(0, 0, -1);
      this.direction.normalize();
      arrow.quaternion.setFromUnitVectors(this.up, this.direction);
      marker.scale.setScalar(unit * 5); arrow.scale.set(unit * 26, unit * 48, unit * 26);
      this.direction.multiplyScalar(unit * 48).add(marker.position).project(camera);
      const above = this.direction.y < this.point.y;
      label.hidden = false;
      label.dataset.cameraId = route.cameraId; label.dataset.timeUs = String(mark.timeUs);
      label.textContent = `${pathTimeLabel(mark.timeUs)}${this.choreography ? ` · ${route.name}` : ""}`;
      label.style.left = `${x}px`;
      label.style.top = `${y + (above ? -12 : 12)}px`;
      label.style.transform = above ? "translate(-50%, -100%)" : "translateX(-50%)";
    };
    for (const route of this.routes) {
      if (occupied.length === MAX_GLYPHS) break;
      if (!route.marks.length) continue;
      const nearest = route.marks.reduce((a, b) => Math.abs(b.timeUs - timeUs) < Math.abs(a.timeUs - timeUs) ? b : a);
      show(route, nearest);
    }
    for (const route of this.routes) {
      if (!route.marks.length || occupied.length === MAX_GLYPHS) continue;
      show(route, route.marks[0]!);
      if (occupied.length < MAX_GLYPHS) show(route, route.marks[route.marks.length - 1]!);
    }
    for (const route of this.routes) {
      for (const mark of route.middle) {
        if (occupied.length === MAX_GLYPHS) break;
        show(route, mark);
      }
    }
    this.hideFrom(occupied.length);
  }

  private clearRoutes(): void {
    for (const stroke of this.strokes) { stroke.removeFromParent(); stroke.geometry.dispose(); stroke.material.dispose(); }
    this.strokes = []; this.routes = [];
    this.hideFrom(0); this.lastTime = NaN;
  }
  dispose(): void {
    this.clearRoutes();
    for (const { label } of this.glyphs) label.remove();
    this.glyphs = []; this.group.clear();
    this.sphere.dispose(); this.shaft.dispose(); this.tip.dispose(); this.color.dispose(); this.white.dispose();
    this.group.removeFromParent(); this.source = null; this.cameraId = null;
  }
}
