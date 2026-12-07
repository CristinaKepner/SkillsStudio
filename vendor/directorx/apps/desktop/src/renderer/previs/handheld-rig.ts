import * as THREE from "three";
import type { CameraFocus, ViewPose } from "@dx/previs";
import { pathGroundContact, placementTargets } from "./placement-surface";

export type HandheldStyle = "tripod" | "gimbal" | "steadicam" | "handheld" | "run" | "drone" | "fpv";
export interface HandheldRigSettings {
  style: HandheldStyle;
  speed: number;
  shake: number;
  height: number;
  /** Incremented for an operator height command, unchanged for in-flight readouts. */
  heightRevision?: number;
  follow?: boolean;
}
export const HANDHELD_SPEED_RANGES: Record<HandheldStyle, readonly [number, number]> = {
  tripod: [0, 0], gimbal: [.3, 3], steadicam: [.3, 2.5], handheld: [.3, 3],
  run: [1.5, 5.5], drone: [1, 25], fpv: [4, 35],
};
const initial: Record<HandheldStyle, [number, number]> = {
  tripod: [0, 0], gimbal: [1.2, 0], steadicam: [1, .25], handheld: [1.3, .4],
  run: [3.2, .65], drone: [6, .08], fpv: [14, .3],
};
export function handheldRigPreset(style: HandheldStyle): HandheldRigSettings {
  const [speed, shake] = initial[style];
  return { style, speed, shake, height: 1.65 };
}
export function airborne(style: HandheldStyle) { return style === "drone" || style === "fpv"; }

const styles = {
  tripod:    { lag: 0,    sway: 0,    stride: 0,     frequency: 0 },
  gimbal:    { lag: .035, sway: .012, stride: .004,  frequency: 1.45 },
  steadicam: { lag: .22,  sway: .025, stride: .008,  frequency: .90 },
  handheld:  { lag: .01,  sway: .054, stride: .024,  frequency: 1.80 },
  run:       { lag: .02,  sway: .075, stride: .095,  frequency: 2.65 },
  drone:     { lag: .30,  sway: .008, stride: .002,  frequency: .65 },
  fpv:       { lag: .055, sway: .016, stride: .018,  frequency: 2.1 },
};

type Ground = number | Pick<HandheldSurfaces, "ground" | "highest">;
function heightAt(ground: Ground, x: number, z: number) {
  return typeof ground === "number" ? ground : ground.ground(x, z);
}

/** The monitor camera carries the operator motion; navigation never integrates its own shake. */
export class HandheldRig {
  readonly camera = new THREE.PerspectiveCamera();
  private target = new THREE.Vector3();
  private filtered = new THREE.Vector3();
  private filteredTarget = new THREE.Vector3();
  private position = new THREE.Vector3();
  private lastRaw = new THREE.Vector3();
  private lastSubject = new THREE.Vector3();
  private subjectId?: string;
  private roll = 0;
  private lastHeading = 0;
  private phase = 0;
  private motion = 0;
  private initialized = false;
  private heightRevision?: number;
  private airborne = false;
  private nearMin = new THREE.Vector2();
  private nearMax = new THREE.Vector2();
  private nearPoint = new THREE.Vector3();
  private right = new THREE.Vector3();
  private up = new THREE.Vector3();

  reset() {
    this.initialized = false;
    this.heightRevision = undefined;
    this.airborne = false;
    this.subjectId = undefined;
    this.phase = 0;
    this.roll = 0;
    this.motion = 0;
  }

  update(input: THREE.PerspectiveCamera, aim: THREE.Vector3, settings: HandheldRigSettings,
    ground: Ground, seconds: number, fov?: number, subject?: { id: string; point: THREE.Vector3 }) {
    const { style, height, shake } = settings, profile = styles[style];
    const dt = THREE.MathUtils.clamp(seconds, 0, .1);
    // Maintain an operator-controlled offset from a moving subject. Re-selecting another
    // subject begins a new tracking offset at the current position.
    if (settings.follow && subject) {
      if (this.subjectId === subject.id) {
        const delta = this.position.copy(subject.point).sub(this.lastSubject);
        input.position.add(delta); aim.add(delta);
      }
      this.lastSubject.copy(subject.point);
      this.subjectId = subject.id;
    } else this.subjectId = undefined;

    const groundY = heightAt(ground, input.position.x, input.position.z);
    const flying = airborne(style), revision = settings.heightRevision ?? 0;
    // Flying preserves world altitude between commands. Turning the height dial always
    // commands an absolute distance above the ground currently under the operator.
    const y = flying && this.airborne && this.heightRevision === revision
      ? Math.max(groundY, input.position.y) : groundY + Math.max(0, height);
    const dy = y - input.position.y;
    input.position.y = y; aim.y += dy;
    this.heightRevision = revision;
    this.airborne = flying;
    this.position.copy(input.position);
    this.target.copy(subject?.point ?? aim);
    const speed = this.initialized && dt > 0 ? this.position.distanceTo(this.lastRaw) / dt : 0;
    const heading = Math.atan2(this.target.x - this.position.x, this.target.z - this.position.z);
    const turn = THREE.MathUtils.euclideanModulo(heading - this.lastHeading + Math.PI, 2 * Math.PI) - Math.PI;
    const sideTravel = (this.position.x - this.lastRaw.x) * -Math.cos(heading) +
      (this.position.z - this.lastRaw.z) * Math.sin(heading);
    const bank = style === "fpv" ? 1 : style === "drone" ? .25 : style === "steadicam" || style === "run" ? .08 : 0;
    const desiredRoll = this.initialized && dt > 0 && bank
      ? THREE.MathUtils.clamp((-turn * 13 - sideTravel * 2.5) / dt, -40, 40) * bank : 0;
    this.roll = THREE.MathUtils.lerp(this.roll, desiredRoll, -Math.expm1(-dt / .22));
    this.lastHeading = heading;
    this.lastRaw.copy(this.position);
    const blend = this.initialized && profile.lag ? -Math.expm1(-dt / profile.lag) : 1;
    this.filtered.lerp(this.position, blend);
    this.filteredTarget.lerp(this.target, blend);
    this.motion = THREE.MathUtils.lerp(this.motion, Math.min(1, speed / Math.max(.1, settings.speed)), -Math.expm1(-dt / .12));
    this.phase += dt * (profile.frequency * Math.PI * 2);
    this.initialized = true;

    this.camera.copy(input, false);
    this.camera.position.copy(this.filtered);
    this.target.copy(this.filteredTarget);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.target);
    this.right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this.up.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const distance = Math.max(.1, this.target.distanceTo(this.camera.position));
    const pulse = this.phase, gain = THREE.MathUtils.clamp(shake, 0, 1);
    const shift = gain * profile.stride * this.motion * Math.sin(2 * pulse);
    const sway = gain * profile.sway;
    this.camera.position.addScaledVector(this.up, shift).addScaledVector(this.right, .32 * sway * Math.sin(.73 * pulse));
    this.target.addScaledVector(this.right, distance * sway * (.16 * Math.sin(pulse) + .06 * Math.sin(1.67 * pulse)));
    this.target.addScaledVector(this.up, distance * (sway * .14 * Math.sin(1.31 * pulse) + .25 * shift));
    this.camera.lookAt(this.target);
    if (Math.abs(this.roll) > .001) this.camera.rotateZ(THREE.MathUtils.degToRad(this.roll));
    this.camera.fov = fov ?? input.fov;
    // A take has one near plane even if the free editor camera changes its depth range.
    this.camera.near = .05;
    this.camera.far = Math.max(input.far, 2 * Math.abs(this.camera.position.y - groundY) + 1);
    this.camera.updateProjectionMatrix();
    this.clearGround(ground);
    this.camera.updateMatrixWorld();
    return y - groundY;
  }

  private clearGround(ground: Ground) {
    const camera = this.camera, margin = .001;
    camera.getViewBounds(camera.near, this.nearMin, this.nearMax);
    const left = this.nearMin.x, right = this.nearMax.x, bottom = this.nearMin.y, top = this.nearMax.y;
    const radius = Math.hypot(camera.near, Math.max(-left,right), Math.max(-bottom,top));
    if (camera.position.y - radius > (typeof ground === "number" ? ground : ground.highest) + margin) return;
    let lift = heightAt(ground, camera.position.x, camera.position.z) + margin - camera.position.y;
    // Test the photographed pose after smoothing, shake and banking. The whole near
    // plane must clear a slope even when its centre is still above that slope.
    for (let row = 0; row < 3; row++) {
      for (let column = 0; column < 3; column++) {
        const point = this.nearPoint.set(left + (right-left)*column/2, bottom + (top-bottom)*row/2, -camera.near)
          .applyQuaternion(camera.quaternion).add(camera.position);
        lift = Math.max(lift, heightAt(ground, point.x, point.z) + margin - point.y);
      }
    }
    if (lift > 0) { camera.position.y += lift; this.target.y += lift; }
  }

  pose(): ViewPose {
    const c = this.camera;
    return { ...(Math.abs(this.roll) > .001 ? {rollDeg: this.roll} : {}), position: c.position.toArray(), target: this.target.toArray(), near: c.near, far: c.far, aspect: c.aspect, fov: c.fov };
  }
}

/** Convert screen coordinates inside the letterboxed sensor frame to a lens ray. */
export function handheldPickPoint(x: number, y: number, rect: Pick<DOMRect, "left" | "top" | "width" | "height">, aspect: number) {
  const width = Math.min(rect.width, rect.height * aspect), height = width / aspect;
  const u = (x - rect.left - (rect.width - width) / 2) / width;
  const v = (y - rect.top - (rect.height - height) / 2) / height;
  return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? new THREE.Vector2(2 * u - 1, 1 - 2 * v) : undefined;
}
function visibleHit(hit: THREE.Intersection) {
  let current: THREE.Object3D | null = hit.object;
  while (current) {
    if (!current.visible) return false;
    current = current.parent;
  }
  const material = (hit.object as THREE.Mesh).material;
  const faceMaterial = Array.isArray(material) ? material[hit.face?.materialIndex ?? 0] : material;
  return !faceMaterial || faceMaterial.visible && !(faceMaterial.transparent && faceMaterial.opacity <= 0);
}

// The projection recreates its standard floor planes and unit boxes while playing.
// Identical pristine primitives can share collision bounds across those frames.
function sameGroundGeometry(a: THREE.BufferGeometry, b: THREE.BufferGeometry) {
  if (!(a instanceof THREE.PlaneGeometry || a instanceof THREE.BoxGeometry) || a.constructor !== b.constructor) return false;
  const next = (b as typeof a).parameters as Record<string, number>;
  return Object.entries(a.parameters).every(([key, value]) => value === next[key]);
}

/** Probe actual terrain for standing height and the view's centre for a focus reading. */
export class HandheldSurfaces {
  private terrain: ReturnType<typeof placementTargets> = [];
  private groundSources: { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4; vertexVersion: number }[] = [];
  private groundMeshes: THREE.Mesh[] = [];
  highest = 0;
  private ray = new THREE.Raycaster();
  private direction = new THREE.Vector3();
  // A stationary low shot repeatedly probes the same lens footprint.
  private recentGround: THREE.Vector3[] = [];
  private groundCursor = 0;
  private nextProbe = 0;
  private centreDistance = 5;

  setGround(roots: THREE.Object3D[]) {
    const meshes = this.groundMeshes;
    meshes.length = 0;
    for (const root of roots) {
      if (!root.visible) continue;
      // Imported terrain is one indexed mesh per tile. Avoid rebuilding thousands of
      // bounds or discarding stationary lens probes just because the film clock advanced.
      const leaf = root.children.length === 1 ? root.children[0] : root;
      if (leaf instanceof THREE.Mesh && !leaf.children.length && (leaf === root || root instanceof THREE.Group)) {
        if (leaf.visible) meshes.push(leaf);
      } else root.traverseVisible(part => { if (part instanceof THREE.Mesh) meshes.push(part); });
    }
    const vertexVersion = (mesh: THREE.Mesh) => (mesh.geometry.getAttribute("position") as THREE.BufferAttribute).version ?? 0;
    if (meshes.length === this.groundSources.length && meshes.every((mesh, i) => {
      const before = this.groundSources[i]!;
      const version = vertexVersion(mesh);
      return before.matrix.equals(mesh.matrixWorld) && before.vertexVersion === version
        && (before.geometry === mesh.geometry || (version === 0 && sameGroundGeometry(before.geometry, mesh.geometry)));
    })) {
      // Detach references to disposed projections even when their new floor has the same shape.
      for (let i = 0; i < meshes.length; i++) {
        this.terrain[i]!.mesh = meshes[i]!;
        this.groundSources[i]!.geometry = meshes[i]!.geometry;
      }
      return;
    }
    this.terrain = placementTargets(roots);
    this.groundSources = this.terrain.map(({mesh}) => ({
      geometry: mesh.geometry, matrix: mesh.matrixWorld.clone(), vertexVersion: vertexVersion(mesh),
    }));
    this.highest = this.terrain.reduce((top, target) => Math.max(top, target.bounds.max.y), 0);
    this.recentGround.length = 0;
    this.groundCursor = 0;
  }
  ground(x: number, z: number) {
    if (!this.terrain.length) return 0;
    const cached = this.recentGround.find(point => point.x === x && point.z === z);
    if (cached) return cached.y;
    this.ray.ray.origin.set(x, this.highest + 1, z);
    this.ray.ray.direction.set(0, -1, 0);
    this.ray.near = 0; this.ray.far = Infinity;
    const height = pathGroundContact(this.ray, this.terrain, false)?.y ?? 0;
    const point = this.recentGround[this.groundCursor] ??= new THREE.Vector3();
    point.set(x, height, z);
    this.groundCursor = (this.groundCursor + 1) % 16;
    return height;
  }
  pick(camera: THREE.PerspectiveCamera, point: THREE.Vector2, instances: ReadonlyMap<string, THREE.Object3D>, floor?: THREE.Mesh) {
    this.ray.setFromCamera(point, camera);
    this.ray.near = camera.near; this.ray.far = camera.far;
    const hit = this.nearest(instances, floor);
    let object: THREE.Object3D | null | undefined = hit?.object;
    while (object && !object.userData.objectId) object = object.parent;
    return object?.userData.objectId as string | undefined;
  }
  private nearest(instances: ReadonlyMap<string, THREE.Object3D>, floor?: THREE.Mesh) {
    const geometry = [...instances.values()].filter(object => object.visible);
    if (floor?.visible) geometry.push(floor);
    return this.ray.intersectObjects(geometry, true).find(visibleHit);
  }
  focus(camera: THREE.PerspectiveCamera, setting: CameraFocus | undefined, now: number,
    instances: ReadonlyMap<string, THREE.Object3D>, floor?: THREE.Mesh) {
    if (!setting || setting.mode === "off" || setting.mode === "distance") return setting;
    const subject = setting.mode === "subject" && setting.subjectId ? instances.get(setting.subjectId) : undefined;
    let distance: number;
    if (subject?.visible) {
      subject.getWorldPosition(this.direction);
      if (subject.userData.kind === "character") this.direction.y += 1;
      distance = -this.direction.applyMatrix4(camera.matrixWorldInverse).z;
    } else {
      // Ray queries are throttled independently of camera sampling. Both the displayed
      // image and the saved take use the exact same last measured focal plane.
      if (now >= this.nextProbe) {
        this.nextProbe = now + 100;
        this.ray.ray.origin.copy(camera.position);
        camera.getWorldDirection(this.ray.ray.direction);
        this.ray.near = camera.near; this.ray.far = camera.far;
        this.centreDistance = this.nearest(instances, floor)?.distance ?? camera.far;
      }
      distance = this.centreDistance;
    }
    return { mode: "distance" as const, distanceM: THREE.MathUtils.clamp(distance, .05, 100000), fStop: setting.fStop };
  }
}
