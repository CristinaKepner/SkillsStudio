import type { StageLight } from "./types";

/** Full cone angle in degrees, edge softness as a fraction, panel dimensions in metres. */
export const LIGHT_SHAPE = {
  coneAngleDeg: { min: 1, max: 179, default: 45 },
  penumbra: { min: 0, max: 1, default: .25 },
  areaWidth: { min: .05, max: 100, default: 2 },
  areaHeight: { min: .05, max: 100, default: 1 },
  areaRollDeg: { min: -180, max: 180, default: 0 },
} as const;

export function canAimLight(type: StageLight["type"]) {
  return type === "directional" || type === "spot" || type === "area";
}

/** Include effective settings in evaluated frames and structured exports, even for minimal tool requests. */
export function withLightShape(light: StageLight): StageLight {
  if (light.type === "spot") return { ...light,
    coneAngleDeg: light.coneAngleDeg ?? LIGHT_SHAPE.coneAngleDeg.default,
    penumbra: light.penumbra ?? LIGHT_SHAPE.penumbra.default };
  if (light.type === "area") return { ...light,
    areaWidth: light.areaWidth ?? LIGHT_SHAPE.areaWidth.default, areaHeight: light.areaHeight ?? LIGHT_SHAPE.areaHeight.default,
    areaRollDeg: light.areaRollDeg ?? LIGHT_SHAPE.areaRollDeg.default };
  return light;
}
