import * as THREE from "three";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { LIGHT_SHAPE, type StageLight, type Vec3 } from "@dx/previs";

const identity = new THREE.Quaternion();
const zAxis = new THREE.Vector3(0, 0, 1);
const worldUp = new THREE.Vector3(0, 1, 0);
let areaTexturesReady = false;

function beam(light: StageLight) {
  const direction = new THREE.Vector3().fromArray(light.target).sub(new THREE.Vector3().fromArray(light.position));
  return direction.lengthSq() > 1e-12 ? direction : direction.set(0, -1, 0);
}

function aimingRotation(direction: THREE.Vector3) {
  const normal = direction.clone().normalize();
  const up = Math.abs(normal.y) > .999999 ? zAxis : worldUp;
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), normal, up));
}

export function lightRotation(light: StageLight) {
  const orientation = aimingRotation(beam(light));
  if (light.type === "area" && light.areaRollDeg) {
    orientation.multiply(new THREE.Quaternion().setFromAxisAngle(zAxis, THREE.MathUtils.degToRad(light.areaRollDeg)));
  }
  return orientation;
}

// The cone rim follows a straight path from the beam axis to the emitter plane.
// This keeps even a 179-degree cone compact and its rim draggable at wide angles.
export const CONE_GUIDE_SPAN = 2;
export function coneGuide(angle: number) {
  const slope = Math.tan(THREE.MathUtils.degToRad(angle / 2));
  const depth = CONE_GUIDE_SPAN / (1 + slope);
  return { depth, radius: depth * slope };
}
export type LightSizePatch = Partial<Pick<StageLight, "coneAngleDeg" | "areaWidth" | "areaHeight">>;

export type LightPosePatch = Partial<Pick<StageLight, "position" | "target" | "areaRollDeg">>;

export function rotateLight(light: StageLight, delta: THREE.Quaternion): LightPosePatch | null {
  if (delta.angleTo(identity) < 1e-7) return null;
  const direction = beam(light).applyQuaternion(delta);
  const target: Vec3 = direction.clone().add(new THREE.Vector3().fromArray(light.position)).toArray();
  const changed = target.some((v, i) => Math.abs(v - light.target[i]!) > 1e-7);
  if (light.type === "area") {
    // Aim takes two degrees of freedom. Store the remaining twist so rectangular panels can roll.
    const local = aimingRotation(direction).invert().multiply(lightRotation(light).premultiply(delta));
    const roll = THREE.MathUtils.euclideanModulo(THREE.MathUtils.radToDeg(2 * Math.atan2(local.z, local.w)) + 180, 360) - 180;
    if (Math.abs(THREE.MathUtils.euclideanModulo(roll - (light.areaRollDeg ?? 0) + 180, 360) - 180) > 1e-6)
      return { target, areaRollDeg: roll };
  }
  return changed ? { target } : null;
}

export function applyLightPose(emitter: THREE.Light, light: StageLight) {
  emitter.position.fromArray(light.position);
  if (emitter instanceof THREE.SpotLight || emitter instanceof THREE.DirectionalLight) {
    emitter.target.position.fromArray(light.target);
    if (emitter instanceof THREE.SpotLight && emitter.target.position.distanceToSquared(emitter.position) < 1e-12) {
      emitter.target.position.copy(emitter.position);
      emitter.target.position.y -= 1;
    }
  } else if (emitter instanceof THREE.RectAreaLight) emitter.quaternion.copy(lightRotation(light));
}

export function createStageEmitter(light: StageLight) {
  const color = new THREE.Color(light.color), intensity = light.intensity;
  switch (light.type) {
    case "ambient": return new THREE.AmbientLight(color, intensity);
    case "directional": return new THREE.DirectionalLight(color, intensity);
    case "point": return new THREE.PointLight(color, intensity);
    case "spot": return new THREE.SpotLight(color, intensity, 0,
      THREE.MathUtils.degToRad((light.coneAngleDeg ?? LIGHT_SHAPE.coneAngleDeg.default) / 2), light.penumbra ?? LIGHT_SHAPE.penumbra.default);
    case "area":
      if (!areaTexturesReady) { RectAreaLightUniformsLib.init(); areaTexturesReady = true; }
      return new THREE.RectAreaLight(color, intensity, light.areaWidth ?? LIGHT_SHAPE.areaWidth.default, light.areaHeight ?? LIGHT_SHAPE.areaHeight.default);
  }
}
