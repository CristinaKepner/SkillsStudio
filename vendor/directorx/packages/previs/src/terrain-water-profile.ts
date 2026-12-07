import type { TerrainStroke } from "./terrain-edit";
import type { Vec3 } from "./types";

/** DirectorX bed profiles. Widths are in metres; bank and depth are fractions of the brush radius. */
export const waterProfiles = {
  lake:            { zh: "湖",       en: "Lake",            width: 32, color: "#76adbd", depth: .14, bank: .33, rim: 0,   flowing: false },
  pond:            { zh: "池塘",     en: "Pond",            width: 14, color: "#8cae9c", depth: .11, bank: .34, rim: 0,   flowing: false },
  stream:          { zh: "小溪",     en: "Stream",          width:  4, color: "#96bfc4", depth: .17, bank: .38, rim: 0,   flowing: true  },
  river:           { zh: "河",       en: "River",           width: 14, color: "#81a9b2", depth: .15, bank: .40, rim: 0,   flowing: true  },
  canal:           { zh: "石渠",     en: "Stone canal",     width:  5, color: "#86aeb8", depth: .24, bank: .16, rim: .04, flowing: false },
  reflecting_pool: { zh: "景观池",   en: "Reflecting pool", width: 12, color: "#83b8be", depth: .10, bank: .14, rim: .04, flowing: false },
  lagoon:          { zh: "潟湖",     en: "Lagoon",          width: 36, color: "#94c7c1", depth: .08, bank: .42, rim: .04, flowing: false },
  oasis:           { zh: "绿洲",     en: "Oasis",           width: 16, color: "#84bfba", depth: .13, bank: .38, rim: .03, flowing: false },
  crater_lake:     { zh: "火山口湖", en: "Crater lake",     width: 56, color: "#719ba5", depth: .24, bank: .36, rim: .11, flowing: false },
  spring:          { zh: "泉眼",     en: "Spring",          width:  8, color: "#9ac8bc", depth: .13, bank: .32, rim: .065,flowing: false },
} as const;
export type WaterProfile = keyof typeof waterProfiles;
export function isWaterProfile(id: unknown): id is WaterProfile {
  return typeof id === "string" && Object.hasOwn(waterProfiles, id);
}

export function drawableWaterArea(points: readonly Vec3[]): boolean {
  const first = points[0];
  if (!first || points.length < 3) return false;
  const second = points.find(p => Math.hypot(p[0] - first[0], p[2] - first[2]) > .05);
  if (!second) return false;
  const dx = second[0] - first[0], dz = second[2] - first[2];
  return points.some(p => Math.abs(dx * (p[2] - first[2]) - dz * (p[0] - first[0])) > .005);
}

type WaterContact = { signedDistance: number; contactHeight: number };
/** A negative distance means inside the swept disc or the explicitly closed outline. */
export function createWaterFootprint(stroke: Pick<TerrainStroke, "points" | "diameter" | "waterArea">) {
  const first = stroke.points[0]!;
  const ends = stroke.waterArea ? [...stroke.points.slice(1), first] : stroke.points.slice(1);
  const segments = ends.map((b, i) => {
    const a = stroke.points[i]!, dx = b[0] - a[0], dz = b[2] - a[2];
    return { a, b, dx, dz, len2: dx * dx + dz * dz };
  }).filter(s => s.len2 > 1e-12);
  return (x: number, z: number): WaterContact => {
    let closest = (x-first[0]) ** 2 + (z-first[2]) ** 2, contactHeight = first[1], inside = false;
    for (const { a, b, dx, dz, len2 } of segments) {
      const px = x-a[0], pz = z-a[2];
      if (stroke.waterArea && (a[2] > z) !== (b[2] > z) && px < pz * dx / dz) inside = !inside;
      const t = Math.max(0, Math.min(1, (px*dx + pz*dz)/len2));
      const dist2 = (px - t*dx)**2 + (pz - t*dz)**2;
      if (dist2 < closest) { closest = dist2; contactHeight = a[1] + t * (b[1] - a[1]); }
    }
    const d = Math.sqrt(closest);
    return { signedDistance: stroke.waterArea ? (inside ? -d : d) : d - stroke.diameter/2, contactHeight };
  };
}

export function waterElevation(stroke: TerrainStroke, contact: WaterContact) {
  const first = stroke.points[0]![1];
  const level = stroke.targetHeight ?? (stroke.waterProfile ? first - Math.min(.15, stroke.diameter * .01) : first + .1);
  return stroke.waterProfile && waterProfiles[stroke.waterProfile].flowing && !stroke.waterArea
    ? level + contact.contactHeight - first : level;
}

export function carvedWaterBed(stroke: TerrainStroke, contact: WaterContact, source: number) {
  if (!stroke.waterProfile || contact.signedDistance >= 0) return source;
  const profile = waterProfiles[stroke.waterProfile], radius = stroke.diameter / 2;
  const bankWidth = Math.max(.35, radius * profile.bank);
  const inner = Math.min(1, -contact.signedDistance / bankWidth);
  const blend = inner * inner * (3 - 2 * inner);
  const bottom = Math.min(source, waterElevation(stroke, contact) - Math.max(.18, radius * profile.depth));
  const rim = radius * profile.rim * Math.sin(Math.PI * Math.min(1, inner * 3)) ** 2;
  return source + ((bottom - source)*blend + rim) * stroke.strength;
}
