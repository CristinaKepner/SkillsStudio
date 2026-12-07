import { autoBlockingRoute, seatBlockingRoute, leaveBlockingSeat, type SeatMark } from "./blocking-route";
import * as THREE from "three";
import { assertPositionKeyInsertion, characterColors, evaluateScene, MAX_POSITION_PATH_POINTS, pointInPolygon, type SceneDocument, type StageMeshData, type StageObject, type TransformKeyframe, type Vec3 } from "@dx/previs";
import { assertStaticContact, assertSurfaceRouteClear, movingSurfaceIds, pickPathSurface, surfaceBodyBounds, surfaceMeshes, surfaceRoot, surfaceRoute,
  type SurfacePoint, type SurfaceRoute } from "./surface-path";

// Match the document's time horizon; the current timeline extent is not an editing limit.
export const PATH_MAX_TIME_US = 86_400_000_000;

/** Distance-based smoothing avoids making slow pointer input smoother than fast input.
 * A positive local kernel stays within the nearby stroke's convex hull (no spline overshoot).
 * Its 6 cm radius only softens hand jitter/corners; exact endpoints and the drawing plane survive. */
export function smoothDrawnPath(points: readonly Vec3[]): Vec3[] {
  if (!points.every(point => point.length === 3 && point.every(Number.isFinite)))
    throw new Error("Invalid drawn stroke / 无效手绘轨迹");
  if (points.length < 2) return points.map(point => [...point]);
  const vertices: Vec3[] = [[...points[0]!]];
  const distances = [0];
  for (const point of points.slice(1)) {
    const previous = vertices.at(-1)!;
    const distance = Math.hypot(...point.map((value, axis) => value - previous[axis]!));
    if (distance < 1e-9) continue;
    vertices.push([...point]); distances.push(distances.at(-1)! + distance);
  }
  const length = distances.at(-1)!;
  if (!length) return [[...points[0]!], [...points.at(-1)!]];
  const at = (distance: number): Vec3 => {
    let low = 0, high = distances.length - 1;
    while (low + 1 < high) {
      const middle = (low + high) >>> 1;
      if (distances[middle]! <= distance) low = middle; else high = middle;
    }
    const t = Math.max(0, Math.min(1, (distance - distances[low]!) / (distances[high]! - distances[low]!)));
    return vertices[low]!.map((value, axis) => value + (vertices[high]![axis]! - value) * t) as Vec3;
  };
  const count = Math.min(MAX_POSITION_PATH_POINTS + 1, Math.max(1, Math.ceil(length / 0.025)));
  const spacing = Math.max(0.025, length / count);
  const constantAxes = [0, 1, 2].map(axis => vertices.every(point => point[axis] === vertices[0]![axis]));
  const result: Vec3[] = [[...points[0]!]];
  for (let i = 1; i < count; i++) {
    const distance = i * spacing;
    // Taper near either endpoint instead of clamping the filter to repeated endpoint samples.
    const radius = Math.min(0.06, distance, length - distance);
    const samples = [-1, -0.5, 0, 0.5, 1].map(offset => at(distance + offset * radius));
    const weights = [1, 2, 4, 2, 1];
    result.push([0, 1, 2].map(axis => constantAxes[axis] ? vertices[0]![axis]!
      : samples.reduce((sum, point, index) => sum + point[axis]! * weights[index]!, 0) / 10) as Vec3);
  }
  result.push([...points.at(-1)!]);
  return result;
}

export const frameTime = (timeUs: number, fps: number) => Math.round(Math.round(timeUs * fps / 1e6) * 1e6 / fps);
export function nextPathTime(timeUs: number, delta: number, fps: number, minimumUs = 0): number {
  const frame = Math.round(timeUs * fps / 1e6) + delta;
  const minimum = Math.ceil(minimumUs * fps / 1e6 - 1e-6);
  return Math.round(Math.min(Math.floor(PATH_MAX_TIME_US * fps / 1e6), Math.max(minimum, frame)) * 1e6 / fps);
}
export function containingRegion(scene: SceneDocument, point: Vec3): string | null {
  return scene.regions.find(region => point[1] >= region.minY && point[1] <= region.maxY && pointInPolygon([point[0], point[2]], region.vertices))?.id ?? null;
}

/** Continue from the final position key, even when the playhead was left at an earlier point. */
export function pathPlanningStart(scene: SceneDocument, objectId: string, currentTimeUs: number) {
  const object = scene.objects.find(item => item.id === objectId);
  if (!object) throw new Error("Object no longer exists / 对象已不存在");
  const latest = object.keyframes.filter(key => key.position).reduce<number | null>(
    (time, key) => time === null ? key.timeUs : Math.max(time, key.timeUs), null,
  );
  const anchorTimeUs = Math.max(0, Math.min(PATH_MAX_TIME_US, latest ?? frameTime(currentTimeUs, scene.exportSettings.fps)));
  const nextTimeUs = nextPathTime(anchorTimeUs, scene.exportSettings.fps, scene.exportSettings.fps,
    nextPathTime(anchorTimeUs, 1, scene.exportSettings.fps));
  return { anchorTimeUs, nextTimeUs };
}

export { assertPositionKeyInsertion } from "@dx/previs";

/** Convert a picked world-space point at its key time; preserve unrelated key channels. */
export function positionKeyframesAtWorld(scene: SceneDocument, objectId: string, timeUs: number, point: Vec3, anchorTimeUs?: number, contact?: Vec3, normal?: Vec3): TransformKeyframe[] {
  const object = scene.objects.find(item => item.id === objectId);
  if (!object) throw new Error("Object no longer exists / 对象已不存在");
  if (object.binding) throw new Error("Unbind the prop before planning its path / 请先解除道具绑定");
  if (!Number.isInteger(timeUs) || timeUs < 0 || timeUs > PATH_MAX_TIME_US || point.length !== 3 || !point.every(Number.isFinite))
    throw new Error("Invalid path point / 无效轨迹点");
  assertPositionKeyInsertion(object, timeUs);
  const evaluated = evaluateScene(scene, timeUs);
  const position = new THREE.Vector3().fromArray(point);
  const contactPosition = contact ? new THREE.Vector3().fromArray(contact) : null;
  const contactNormal = normal ? new THREE.Vector3().fromArray(normal).normalize() : null;
  if (contact && (contact.length !== 3 || !contact.every(Number.isFinite))) throw new Error("Invalid surface contact");
  if (normal && (normal.length !== 3 || !normal.every(Number.isFinite) || !contactNormal!.lengthSq())) throw new Error("Invalid surface normal");
  if (object.parentId) {
    const parent = evaluated.objects.find(item => item.id === object.parentId);
    if (!parent) throw new Error("Missing parent object");
    const inverse = new THREE.Matrix4().fromArray(parent.worldMatrix);
    contactNormal?.applyMatrix3(new THREE.Matrix3().setFromMatrix4(inverse).transpose()).normalize();
    if (Math.abs(inverse.determinant()) < 1e-10) throw new Error("Cannot plan through a zero-scale parent / 父对象缩放为零，无法规划");
    position.applyMatrix4(inverse.invert());
    contactPosition?.applyMatrix4(inverse);
  }
  const keys = structuredClone(object.keyframes);
  if (anchorTimeUs !== undefined && (!Number.isInteger(anchorTimeUs) || anchorTimeUs < 0 || anchorTimeUs > timeUs))
    throw new Error("Invalid path start time / 无效轨迹起始时间");
  if (anchorTimeUs !== undefined && anchorTimeUs < timeUs && !keys.some(key => key.position && key.timeUs === anchorTimeUs)) {
    const sampled = evaluateScene(scene, anchorTimeUs).objects.find(item => item.id === objectId)!;
    const existing = keys.find(key => key.timeUs === anchorTimeUs);
    if (existing) existing.position = [...sampled.transform.position];
    else keys.push({ timeUs: anchorTimeUs, position: [...sampled.transform.position], ease: "linear" });
  }
  const existing = keys.find(key => key.timeUs === timeUs);
  if (existing) existing.position = position.toArray() as Vec3;
  else keys.push({ timeUs, position: position.toArray() as Vec3, ease: "linear" });
  const endpoint = keys.find(key => key.timeUs === timeUs)!;
  delete endpoint.positionContact;
  if (contactPosition) endpoint.positionContact = { point: contactPosition.toArray() as Vec3,
    ...(contactNormal ? { normal: contactNormal.toArray() as Vec3 } : {}) };
  return keys.sort((a, b) => a.timeUs - b.timeUs);
}

/** One hand-drawn segment owns one endpoint key. Points include its world start and end.
 * Geometry is stored in the endpoint's parent-local frame, like ordinary object transforms. */
export function positionPathKeyframesAtWorld(scene: SceneDocument, objectId: string, timeUs: number, points: Vec3[], anchorTimeUs: number, contacts?: Vec3[], normal?: Vec3): TransformKeyframe[] {
  if (points.length < 2 || points.length > MAX_POSITION_PATH_POINTS + 2
    || !points.every(point => Array.isArray(point) && point.length === 3 && point.every(Number.isFinite))
    || !Number.isInteger(anchorTimeUs) || anchorTimeUs < 0 || anchorTimeUs >= timeUs)
    throw new Error("Invalid drawn path / 无效手绘轨迹");
  if (contacts && (contacts.length !== points.length || !contacts.every(point => point.length === 3 && point.every(Number.isFinite))))
    throw new Error("Invalid surface path contacts");
  const keys = positionKeyframesAtWorld(scene, objectId, timeUs, points.at(-1)!, anchorTimeUs, contacts?.at(-1), normal);
  if (keys.some(key => key.position && key.timeUs > anchorTimeUs && key.timeUs < timeUs))
    throw new Error("Draw the segment after its last position key / 请从最后一个走位关键帧继续绘制");
  const object = scene.objects.find(item => item.id === objectId)!;
  const inverse = object.parentId
    ? new THREE.Matrix4().fromArray(evaluateScene(scene, timeUs).objects.find(item => item.id === object.parentId)!.worldMatrix).invert()
    : null;
  const key = keys.find(item => item.timeUs === timeUs)!;
  key.positionPath = points.slice(1, -1).map(point => {
    const local = new THREE.Vector3().fromArray(point);
    if (inverse) local.applyMatrix4(inverse);
    return local.toArray() as Vec3;
  });
  if (contacts && key.positionContact) {
    const localContact = (point: Vec3) => {
      const local = new THREE.Vector3().fromArray(point); if (inverse) local.applyMatrix4(inverse); return local.toArray() as Vec3;
    };
    key.positionContact.path = contacts.slice(1, -1).map(localContact);
    const anchor = keys.find(item => item.timeUs === anchorTimeUs && item.position);
    if (anchor && !anchor.positionContact) anchor.positionContact = { point: localContact(contacts[0]!) };
  }
  return keys;
}

type State = {
  active: boolean; clean: boolean; scene: SceneDocument; objectId: string | null;
  timeUs: number; proposedTimeUs: number; navigating?: boolean;
  meshes?: ReadonlyMap<string, StageMeshData>;
};
type Callbacks = {
  state(): State; geometry(): THREE.Object3D; time(value: number, source?: "wheel"): void; commit(point: Vec3, timeUs: number, contact?: Vec3, normal?: Vec3): Promise<boolean>;
  commitPath?(points: Vec3[], timeUs: number, contacts?: Vec3[], normal?: Vec3, drawn?: boolean, seat?: SeatMark, automated?: boolean): Promise<boolean>;
  exit(): void; notice(text: string): void;
};

/** Smooth within a single plane only; averaging across a wall edge would cut into it. */
function smoothSurfaceStroke(points: readonly SurfacePoint[]): SurfacePoint[] {
  const result: SurfacePoint[] = [];
  for (let start = 0; start < points.length;) {
    const first = points[start]!, normal = new THREE.Vector3().fromArray(first.normal);
    let end = start + 1;
    while (end < points.length) {
      const next = points[end]!;
      if (next.mesh !== first.mesh || normal.dot(new THREE.Vector3().fromArray(next.normal)) < 0.9999 ||
        Math.abs(normal.dot(new THREE.Vector3().fromArray(next.point).sub(new THREE.Vector3().fromArray(first.point)))) > 0.002) break;
      end++;
    }
    const run = points.slice(start, end);
    const smoothed = smoothDrawnPath(run.map(sample => sample.point));
    // Coplanar is not necessarily filled (a frame or mesh can have a hole). Keep
    // the authored samples when filtering would move a contact off its surface.
    const supported = !(first.mesh instanceof THREE.Mesh) || smoothed.every(point => {
      const origin = new THREE.Vector3().fromArray(point).addScaledVector(normal, 0.02);
      const hit = pickPathSurface(new THREE.Raycaster(origin, normal.clone().negate(), 0, 0.04), [first.mesh as THREE.Mesh]);
      return hit !== null && hit.mesh === first.mesh && new THREE.Vector3().fromArray(hit.point).distanceTo(new THREE.Vector3().fromArray(point)) < 0.003;
    });
    for (const point of supported ? smoothed : run.map(sample => sample.point)) result.push({ ...first, point });
    start = end;
  }
  return result;
}

/** Ephemeral surface-contact preview. Only a completed click or stroke writes project state. */
export class PathPlanning {
  readonly group = new THREE.Group();
  private marker = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color: 0xf5bd5e, depthTest: false }));
  private line = new THREE.Line(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: 0xf5bd5e, depthTest: false }));
  private label: HTMLDivElement;
  private stamp = "";
  private anchor: Vec3 | null = null;
  private anchorContact: Vec3 | null = null;
  private anchorSurface: SurfacePoint | null = null;
  private bounds: THREE.Box3 | null = null;
  private surface: SurfacePoint | null = null;
  private meshes: THREE.Mesh[] = [];
  private point: Vec3 | null = null;
  private minTime = 0;
  private pending = false;
  private expectedRevision: number | null = null;
  private confirmed: { timeUs: number; point: Vec3 } | null = null;
  private down: [number, number] | null = null;
  private stroke: SurfacePoint[] | null = null;
  private drawing = false;
  private captureId: number | null = null;
  private epoch = 0;
  private pointer: [number, number] | null = null;
  private disposed = false;
  constructor(private host: HTMLElement, private canvas: HTMLCanvasElement, private camera: THREE.PerspectiveCamera, private callbacks: Callbacks) {
    this.group.add(this.marker, this.line); this.group.visible = false;
    this.marker.renderOrder = this.line.renderOrder = 10000;
    this.label = document.createElement("div");
    this.label.className = "stage-path-cursor"; this.label.hidden = true;
    this.label.dataset.testid = "stage-path-cursor";
    host.append(this.label);
    canvas.addEventListener("pointermove", this.move);
    canvas.addEventListener("pointerdown", this.start);
    canvas.addEventListener("pointerup", this.finish);
    canvas.addEventListener("pointerleave", this.leave);
    canvas.addEventListener("pointercancel", this.leave);
    canvas.addEventListener("lostpointercapture", this.lostCapture);
    canvas.addEventListener("blur", this.leave);
    canvas.addEventListener("wheel", this.wheel, { passive: false });
    // Floating controls can own focus while the planning gesture remains active.
    window.addEventListener("keydown", this.key, { capture: true });
    window.addEventListener("blur", this.leave);
  }
  private identity(s: State) { return `${s.active}:${s.clean}:${s.scene.sceneId}:${s.scene.revision}:${s.objectId}:${s.timeUs}`; }
  private enabled() { const s = this.callbacks.state(); return s.active && !s.clean && !!s.objectId; }
  private cancelStroke() {
    this.down = null; this.stroke = null; this.drawing = false;
    const capture = this.captureId; this.captureId = null;
    // A new right-button gesture may already own this mouse pointer's capture.
    if (capture !== null && !this.callbacks.state().navigating && this.canvas.hasPointerCapture(capture)) this.canvas.releasePointerCapture(capture);
  }
  private leave = () => { this.epoch++; this.cancelStroke(); this.pointer = null; this.point = null; this.group.visible = false; this.label.hidden = true; };
  private lostCapture = (event: PointerEvent) => { if (event.pointerId === this.captureId) this.leave(); };
  private move = (event: PointerEvent) => {
    if (!this.enabled() || this.pending) return;
    if (this.captureId !== null && event.pointerId !== undefined && event.pointerId !== this.captureId) return;
    if (this.down && ((event.buttons & 6) || event.buttons === 0)) this.cancelStroke();
    if (this.down && Math.hypot(event.clientX - this.down[0], event.clientY - this.down[1]) > 4) this.drawing = true;
    this.pointer = [event.clientX, event.clientY]; this.update();
  };
  private start = (event: PointerEvent) => {
    if (this.captureId !== null && event.pointerId !== undefined && event.pointerId !== this.captureId) return;
    this.cancelStroke();
    if (!this.enabled() || event.button !== 0 || (event.buttons & 6) || this.callbacks.state().navigating || this.pending || this.expectedRevision !== null) return;
    this.canvas.focus({ preventScroll: true });
    this.pointer = [event.clientX, event.clientY]; this.update();
    if (!this.enabled() || !this.point || !this.anchor || !this.surface) return;
    this.down = [event.clientX, event.clientY];
    this.stroke = [{ ...this.surface, point: [...this.surface.point] }];
    if (event.pointerId !== undefined) {
      this.captureId = event.pointerId; this.canvas.setPointerCapture(event.pointerId);
    }
  };
  private finish = async (event: PointerEvent) => {
    if (this.captureId !== null && event.pointerId !== undefined && event.pointerId !== this.captureId) return;
    const start = this.down;
    if (event.button !== 0) return;
    if (!this.enabled() || this.pending || this.callbacks.state().navigating || (event.buttons & 6) || !start) { this.cancelStroke(); return; }
    if (Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 4) this.drawing = true;
    // Re-project at click time; stale hover coordinates are never committed after a view change.
    this.pointer = [event.clientX, event.clientY]; this.update();
    if (!this.point || !this.down) { this.cancelStroke(); return; }
    let route: SurfaceRoute, seatMark: SeatMark | undefined, automatic = false;
    let arrival = this.surface;
    try {
      if (!this.bounds || !this.surface || !this.anchor || !this.anchorContact) return;
      const state = this.callbacks.state();
      automatic = !this.drawing && event.altKey && state.scene.objects.some(o => o.id === state.objectId && o.kind === "character");
      const actor = state.scene.objects.find(o => o.id === state.objectId);
      const last = actor?.keyframes.findLast(k => k.position);
      const previousSeat = last?.blocking?.seat, localApproach = last?.positionContact?.path?.at(-1);
      let exit: SurfaceRoute | undefined;
      if (automatic && actor && previousSeat && localApproach) {
        const approach = new THREE.Vector3(...localApproach);
        if (actor.parentId) {
          const parent = evaluateScene(state.scene, last!.timeUs).objects.find(o => o.id === actor.parentId)!;
          approach.applyMatrix4(new THREE.Matrix4().fromArray(parent.worldMatrix));
        }
        exit = leaveBlockingSeat(state.scene, this.anchor, this.anchorContact, approach.toArray(), previousSeat, this.bounds, this.meshes);
      }
      const anchor = exit?.positions.at(-1) ?? this.anchor, contact = exit?.contacts.at(-1) ?? this.anchorContact;
      if (automatic && event.shiftKey) {
        const seat = seatBlockingRoute(state.scene, anchor, contact, this.surface, this.bounds, this.meshes);
        route = seat.route; seatMark = seat.seat; arrival = seat.floor;
      } else if (automatic) {
        route = autoBlockingRoute(state.scene, anchor, contact, this.surface, this.bounds, this.meshes);
      } else {
        const samples = this.drawing && this.stroke ? smoothSurfaceStroke([...this.stroke, this.surface]) : [this.surface];
        const startSurface = this.anchorSurface ? [this.anchorSurface] : [];
        route = surfaceRoute(this.anchor, this.anchorContact, [...startSurface, ...samples], this.bounds);
        assertSurfaceRouteClear(route.positions, this.bounds, this.meshes);
      }
      if (exit) {
        route.positions.unshift(...exit.positions.slice(0, -1)); route.contacts.unshift(...exit.contacts.slice(0, -1));
      }
    } catch (error) { this.cancelStroke(); this.callbacks.notice(String((error as Error).message ?? error)); return; }
    const drawn = this.drawing;
    const points = route.positions.length > 2 || drawn || automatic ? route.positions : null;
    this.cancelStroke();
    if (points && !this.callbacks.commitPath) return;
    const s = this.callbacks.state(), identity = this.identity(s), point: Vec3 = [...route.positions.at(-1)!];
    const epoch = this.epoch;
    const timeUs = Math.max(this.minTime, frameTime(s.proposedTimeUs, s.scene.exportSettings.fps));
    this.pending = true; this.group.visible = false; this.label.hidden = true;
    try {
      const success = await (points ? this.callbacks.commitPath!(points, timeUs, route.contacts, arrival?.normal, drawn, seatMark, automatic)
        : this.callbacks.commit(point, timeUs, route.contacts.at(-1), this.surface?.normal));
      const next = this.callbacks.state();
      if (this.disposed || epoch !== this.epoch || !success || !next.active || next.clean || next.scene.sceneId !== s.scene.sceneId || next.objectId !== s.objectId || next.timeUs !== s.timeUs) return;
      if (next.scene.revision !== s.scene.revision && next.scene.revision !== s.scene.revision + 1) { this.leave(); this.callbacks.exit(); return; }
      this.anchor = point;
      this.anchorContact = [...route.contacts.at(-1)!];
      this.anchorSurface = arrival ? { ...arrival, point: [...arrival.point] } : null;
      this.confirmed = { timeUs, point };
      if (timeUs >= PATH_MAX_TIME_US) { this.leave(); this.callbacks.exit(); return; }
      this.expectedRevision = next.scene.revision === s.scene.revision ? s.scene.revision + 1 : null;
      this.minTime = nextPathTime(timeUs, 1, next.scene.exportSettings.fps);
      this.stamp = this.identity(next);
      this.callbacks.time(nextPathTime(timeUs, next.scene.exportSettings.fps, next.scene.exportSettings.fps, this.minTime));
    } catch (error) { if (!this.disposed && this.identity(this.callbacks.state()) === identity) this.callbacks.notice(String(error)); }
    finally { this.pending = false; if (!this.disposed) this.update(); }
  };
  private wheel = (event: WheelEvent) => {
    if (!this.enabled()) return;
    event.preventDefault(); event.stopPropagation();
    if (this.pending || !event.deltaY) return;
    const s = this.callbacks.state();
    const time = nextPathTime(s.proposedTimeUs, Math.sign(event.deltaY) * (event.shiftKey ? 10 : 1), s.scene.exportSettings.fps, this.minTime);
    this.callbacks.time(time, "wheel");
  };
  private key = (event: KeyboardEvent) => {
    if (!this.enabled() || (event.code !== "Escape" && event.key !== "Escape")) return;
    event.preventDefault(); event.stopPropagation(); this.leave(); this.callbacks.exit();
  };
  update() {
    const s = this.callbacks.state();
    if (!this.enabled()) { this.stamp = ""; this.anchor = null; this.anchorContact = null; this.anchorSurface = null; this.bounds = null; this.expectedRevision = null; this.confirmed = null; this.leave(); return; }
    if (this.pending) return;
    const stamp = this.identity(s);
    if (stamp !== this.stamp) {
      if (this.stamp) {
        // A single expected revision may arrive just after the commit promise, when React paints it.
        // Other scene edits invalidate the preview instead of silently committing an old ray point.
        const confirmed = this.confirmed;
        const key = confirmed && s.scene.objects.find(item => item.id === s.objectId)?.keyframes.find(item => item.timeUs === confirmed.timeUs && item.position);
        const expected = confirmed && key && this.expectedRevision === s.scene.revision
          && this.stamp === this.identity({ ...s, scene: { ...s.scene, revision: s.scene.revision - 1 } });
        const position = expected && evaluateScene(s.scene, confirmed.timeUs).objects.find(item => item.id === s.objectId)?.world.position;
        if (!position || !position.every((value, index) => Math.abs(value - confirmed!.point[index]!) < 1e-6)) {
          this.leave(); this.callbacks.exit(); return;
        }
        this.expectedRevision = null;
        this.stamp = stamp;
      } else {
        this.stamp = stamp;
        const definition = s.scene.objects.find(item => item.id === s.objectId);
        if (!definition || definition.binding) { this.leave(); this.callbacks.exit(); return; }
        const color = characterColors(s.scene.objects)[definition.id] ?? definition.color ?? "#397cb9";
        this.marker.material.color.set(color);
        this.line.material.color.set(color);
        const { anchorTimeUs } = pathPlanningStart(s.scene, s.objectId!, s.timeUs);
        const object = evaluateScene(s.scene, anchorTimeUs).objects.find(item => item.id === s.objectId);
        this.anchor = object ? [...object.world.position] : null;
        this.minTime = nextPathTime(anchorTimeUs, 1, s.scene.exportSettings.fps);
        this.point = null;
        if (!object || object.binding) { this.leave(); this.callbacks.exit(); return; }
        try {
          const end = Math.max(anchorTimeUs, s.proposedTimeUs, ...s.scene.objects.flatMap(item =>
            [...item.keyframes.map(key => key.timeUs), ...(item.poseKeyframes ?? []).map(key => key.timeUs), ...(item.actionEvents ?? []).map(event => event.endUs)]));
          this.bounds = surfaceBodyBounds(s.scene, definition.id, 0, end, s.meshes);
          this.meshes = surfaceMeshes(this.callbacks.geometry(), movingSurfaceIds(s.scene, definition.id));
          const saved = definition.keyframes.find(key => key.timeUs === anchorTimeUs && key.position)?.positionContact;
          if (saved) {
            const contact = new THREE.Vector3().fromArray(saved.point);
            const normal = saved.normal ? new THREE.Vector3().fromArray(saved.normal) : null;
            if (definition.parentId) {
              const parent = evaluateScene(s.scene, anchorTimeUs).objects.find(item => item.id === definition.parentId);
              if (parent) {
                const matrix = new THREE.Matrix4().fromArray(parent.worldMatrix);
                contact.applyMatrix4(matrix); normal?.applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(matrix));
              }
            }
            this.anchorContact = contact.toArray() as Vec3;
            this.anchorSurface = normal ? { point: this.anchorContact, normal: normal.toArray() as Vec3 } : null;
          } else {
            const downward = new THREE.Raycaster(new THREE.Vector3().fromArray(this.anchor!).add(new THREE.Vector3(0, 0.05, 0)), new THREE.Vector3(0, -1, 0));
            const below = pickPathSurface(downward, this.meshes);
            if (below) assertStaticContact(s.scene, below);
            this.anchorContact = below?.point ?? [...this.anchor!];
            this.anchorSurface = below;
          }
        } catch (error) {
          this.leave(); this.callbacks.exit(); this.callbacks.notice(String((error as Error).message ?? error)); return;
        }
      }
    }
    if (s.navigating) { this.cancelStroke(); this.point = null; this.group.visible = false; this.label.hidden = true; return; }
    if (!this.anchor || !this.pointer) { this.group.visible = false; this.label.hidden = true; return; }
    const rect = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    this.camera.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2((this.pointer[0] - rect.left) / rect.width * 2 - 1, 1 - (this.pointer[1] - rect.top) / rect.height * 2), this.camera);
    // Projection instances are replaced when a scene revision is drawn.
    this.meshes = surfaceMeshes(this.callbacks.geometry(), movingSurfaceIds(s.scene, s.objectId!));
    const surface = pickPathSurface(ray, this.meshes);
    if (!surface || !surface.point.every(Number.isFinite) || !this.bounds) { this.point = null; this.group.visible = false; this.label.hidden = true; return; }
    try { assertStaticContact(s.scene, surface); }
    catch (error) {
      this.point = null; this.group.visible = false; this.label.hidden = false;
      this.label.textContent = String((error as Error).message ?? error); return;
    }
    this.surface = surface;
    this.point = surfaceRoot(surface, this.bounds);
    if (this.drawing && this.stroke) {
      const last = this.stroke.at(-1)!;
      if (Math.hypot(...surface.point.map((value, i) => value - last.point[i]!)) >= 0.025 ||
        new THREE.Vector3().fromArray(surface.normal).dot(new THREE.Vector3().fromArray(last.normal)) < 0.995) {
        if (this.stroke.length >= MAX_POSITION_PATH_POINTS + 2) {
          this.leave(); this.callbacks.notice("轨迹过长，请分成多段绘制 / Split this long stroke into several segments"); return;
        }
        this.stroke.push({ ...surface, point: [...surface.point] });
      }
    }
    this.marker.position.fromArray(surface.point).addScaledVector(new THREE.Vector3().fromArray(surface.normal), 0.003);
    this.marker.scale.setScalar(Math.max(0.5, this.camera.position.distanceTo(this.marker.position) * 0.08));
    let preview = [this.anchorContact ?? this.anchor, surface.point];
    try {
      const samples = this.drawing && this.stroke ? smoothSurfaceStroke([...this.stroke, surface]) : [surface];
      preview = surfaceRoute(this.anchor, this.anchorContact ?? this.anchor, [...(this.anchorSurface ? [this.anchorSurface] : []), ...samples], this.bounds).contacts;
    } catch { /* Keep the unsmoothed contact guide; commit explains an unsafe transition. */ }
    let attr = this.line.geometry.getAttribute("position") as THREE.BufferAttribute;
    if (attr.count < preview.length) {
      const capacity = Math.min(MAX_POSITION_PATH_POINTS + 3, 2 ** Math.ceil(Math.log2(preview.length)));
      attr = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
      // Disposing the replaced geometry also frees its renderer-side vertex buffer.
      this.line.geometry.dispose();
      this.line.geometry = new THREE.BufferGeometry().setAttribute("position", attr);
    }
    preview.forEach((point, index) => attr.setXYZ(index, ...point)); attr.needsUpdate = true;
    this.line.geometry.setDrawRange(0, preview.length);
    this.line.geometry.computeBoundingSphere();
    this.group.visible = true;
    this.label.hidden = false;
    const time = Math.max(this.minTime, frameTime(s.proposedTimeUs, s.scene.exportSettings.fps));
    this.label.textContent = `${(time / 1e6).toFixed(3)} s · ${Math.round(time * s.scene.exportSettings.fps / 1e6)} f`;
    this.label.style.left = `${Math.max(0, Math.min(this.host.clientWidth - 220, this.pointer[0] - rect.left + 14))}px`;
    this.label.style.top = `${Math.max(0, this.pointer[1] - rect.top - 30)}px`;
  }
  dispose() {
    this.disposed = true;
    this.leave();
    this.canvas.removeEventListener("pointermove", this.move);
    this.canvas.removeEventListener("pointerdown", this.start);
    this.canvas.removeEventListener("pointerup", this.finish);
    this.canvas.removeEventListener("pointerleave", this.leave);
    this.canvas.removeEventListener("pointercancel", this.leave);
    this.canvas.removeEventListener("lostpointercapture", this.lostCapture);
    this.canvas.removeEventListener("blur", this.leave);
    this.canvas.removeEventListener("wheel", this.wheel);
    window.removeEventListener("keydown", this.key, { capture: true });
    window.removeEventListener("blur", this.leave);
    this.group.removeFromParent(); this.marker.geometry.dispose(); this.marker.material.dispose();
    this.line.geometry.dispose(); this.line.material.dispose(); this.label.remove();
  }
}
