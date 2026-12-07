import type { PropMaterial } from "./prop-library";

/** Coverage of one mortar line in a pixel, stable across all terrain tile boundaries. */
function joint(x: number, pitch: number, width: number, pixel: number) {
  const nearest = Math.abs(x - pitch * Math.round(x / pitch));
  const half = Math.max(.001, pixel) / 2;
  return Math.max(0, Math.min(nearest + half, width / 2) - Math.max(nearest - half, -width / 2)) / (2 * half);
}
function paving(x: number, z: number, w: number, h: number, stagger: boolean, pixel: number) {
  const row = Math.floor(z / h);
  const offset = stagger && Math.abs(row % 2) === 1 ? w / 2 : 0;
  return Math.max(joint(x - offset, w, .065, pixel), joint(z, h, .065, pixel));
}
/** DirectorX approximations of selected surface appearances. Existing scene materials keep their own colour. */
export function sampleTerrainPaintColor(material: PropMaterial, x: number, z: number, sampleSize: number): readonly number[] {
  let amount: number;
  switch (material.name) {
    case "directorx-brush-pavement": amount = 1 - .48 * paving(x, z, 1.1, .65, true, sampleSize); break;
    case "directorx-brush-plaza": amount = 1 - .48 * paving(x, z, 2, 2, false, sampleSize); break;
    case "directorx-brush-bluestone": amount = 1 - .45 * paving(x, z, 1.65, .75, true, sampleSize); break;
    case "directorx-brush-asphalt": amount = 1 + .055 * Math.sin(15*x + 9*z) * Math.cos(7*x - 19*z); break;
    case "directorx-brush-salt_crust": amount = 1 - .13 * Math.abs(Math.sin(.9*x + Math.sin(z)) * Math.cos(.8*z)); break;
    case "directorx-brush-gobi":
    case "directorx-brush-tundra":
    case "directorx-brush-black_sand":
    case "directorx-brush-beach": amount = 1 + .07 * Math.cos(1.1*x + .55*z) * Math.sin(1.7*z-.4*x); break;
    default: return material.color;
  }
  return material.color.map(v => Math.min(1, v * amount));
}
