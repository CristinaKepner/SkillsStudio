import type { Vec3 } from "./types";

/** Local analytic reliefs, measured in brush radii. Profiles add to the existing ground. */
function bell(x: number, z: number, offsetX: number, offsetZ: number, width: number, depth: number) {
  return Math.exp(-(((x - offsetX) / width) ** 2) - ((z - offsetZ) / depth) ** 2);
}
function cone(x: number, z: number, center: number) {
  const r = Math.hypot(x - center, z - .24 * center);
  return .20 * Math.max(0, 1 - r / .27) - .075 * Math.exp(-((r / .07) ** 2));
}
const profiles = {
  drumlins(x: number, z: number) {
    return .19 * bell(x, z, -.30, -.36, .36, .13) + .27 * bell(x, z, .15, -.02, .43, .16)
      + .19 * bell(x, z, -.18, .33, .38, .13);
  },
  esker(x: number, z: number) {
    const center = .24 * Math.sin(4 * x);
    return .30 * bell(x, z, 0, center, .78, .15);
  },
  cuesta(x: number, z: number) {
    const side = z + .22 * x;
    return .34 * bell(x, side, 0, 0, .72, side < 0 ? .12 : .42);
  },
  graben(x: number, z: number) {
    const cross = Math.abs(z - .16 * Math.sin(x * 3));
    return -.23 * Math.exp(-((cross / .32) ** 4) - (x / .80) ** 4);
  },
  caldera(x: number, z: number) {
    const r = Math.hypot(x, z);
    return .24 * Math.exp(-(((r - .55) / .17) ** 2)) - .19 * Math.exp(-((r / .42) ** 4));
  },
  crater_lake(x: number, z: number) {
    const r = Math.hypot(x, z / .88);
    const floor = -.24 * Math.exp(-((r / .64) ** 4));
    return floor + .11 * Math.exp(-(((r - .74) / .135) ** 2));
  },
  spring(x: number, z: number) {
    const r = Math.hypot(x / .78, z);
    const pool = -.13 * Math.exp(-((r / .56) ** 4));
    const bank = .065 * Math.exp(-(((r - .67) / .15) ** 2));
    return pool + bank + .10 * bell(x, z, -.27, -.61, .19, .17);
  },
  frost_mounds(x: number, z: number) {
    return .22 * bell(x, z, -.28, .18, .24, .25) + .18 * bell(x, z, .27, .27, .18, .19)
      + .15 * bell(x, z, .11, -.34, .19, .20) + .10 * bell(x, z, -.44, -.35, .14, .14);
  },
  buttes(x: number, z: number) {
    const r = Math.hypot(x * .91 + z * .19, z * 1.1) * (1 + .07 * Math.cos(3 * Math.atan2(z, x)));
    const wall = Math.max(0, Math.min(1, (.40 - r) / .105));
    return .13 * Math.exp(-((r / .64) ** 2)) + .37 * wall * wall * (3 - 2 * wall);
  },
  cinder_cones(x: number, z: number) {
    return cone(x, z, -.48) + cone(x, z, 0) + cone(x, z, .48);
  },
  shield_volcano(x: number, z: number) {
    const r = Math.hypot(x, z);
    return .32 * Math.exp(-((r / .58) ** 2)) - .065 * Math.exp(-((r / .10) ** 2));
  },
};
export type TerrainLandform = keyof typeof profiles;
export function isTerrainLandform(value: unknown): value is TerrainLandform {
  return typeof value === "string" && Object.hasOwn(profiles, value);
}
/** Water diameter scales with the imprint and default water elevation with the brush radius. */
export const terrainLakeSettings = {
  caldera: { footprint: .49, waterline: -.054 },
  crater_lake: { footprint: .77, waterline: -.042 },
  spring: { footprint: .70, waterline: -.035 },
};
export function lakeSettingsFor(id: TerrainLandform | undefined) {
  return id && Object.hasOwn(terrainLakeSettings, id) ? terrainLakeSettings[id as keyof typeof terrainLakeSettings] : undefined;
}
/** The smooth outer boundary keeps a stamp tangent to untouched neighbouring tiles. */
export function terrainLandformRelief(id: TerrainLandform, x: number, z: number) {
  const t = Math.max(0, Math.min(1, (1 - Math.hypot(x, z)) / .22));
  return profiles[id](x, z) * t * t * (3 - 2 * t);
}

/** Resample the gesture by distance so input-event frequency cannot change the imprint. */
export function createLandformBrush(id: TerrainLandform, points: readonly Vec3[], radius: number) {
  const anchors = new Map<string, { x: number; z: number; cos: number; sin: number }[]>();
  const add = (x: number, z: number, cos: number, sin: number) => {
    const key = Math.floor(x / radius) + ":" + Math.floor(z / radius);
    const bucket = anchors.get(key) ?? [];
    bucket.push({ x, z, cos, sin });
    anchors.set(key, bucket);
  };
  const first = points[0]!;
  const segments = points.slice(1).map((b, i) => {
    const a = points[i]!, dx = b[0] - a[0], dz = b[2] - a[2];
    return { a, dx, dz, length: Math.hypot(dx, dz) };
  }).filter(segment => segment.length > .00001);
  const last = segments.at(-1);
  if (!last) add(first[0], first[2], 1, 0);
  else {
    const total = segments.reduce((sum, s) => sum + s.length, 0);
    const step = Math.max(radius * .95, total / 255);
    let travelled = 0, next = 0;
    for (const s of segments) {
      while (next <= travelled + s.length) {
        const t = (next - travelled) / s.length;
        add(s.a[0] + t * s.dx, s.a[2] + t * s.dz, s.dx / s.length, s.dz / s.length);
        next += step;
      }
      travelled += s.length;
    }
    if (total - (next - step) > step * .35) {
      const end = points.at(-1)!;
      add(end[0], end[2], last.dx / last.length, last.dz / last.length);
    }
  }
  return (x: number, z: number) => {
    const col = Math.floor(x / radius), row = Math.floor(z / radius);
    let crest = 0, trough = 0;
    for (let j = row - 1; j <= row + 1; j++) for (let i = col - 1; i <= col + 1; i++) {
      const nearby = anchors.get(i + ":" + j);
      if (!nearby) continue;
      for (const a of nearby) {
        const dx = (x - a.x) / radius, dz = (z - a.z) / radius;
        if (dx * dx + dz * dz >= 1) continue;
        const relief = terrainLandformRelief(id, dx * a.cos + dz * a.sin, dz * a.cos - dx * a.sin);
        crest = Math.max(crest, relief);
        trough = Math.min(trough, relief);
      }
    }
    return radius * (crest + trough);
  };
}
