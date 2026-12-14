import type { StageMeshData, TerrainPaintLayer, TerrainPaintMap } from "./mesh-assets";
import type { TerrainBounds } from "./terrain-grid";
import type { PropMaterial } from "./prop-library";
import type { TerrainStroke } from "./terrain-edit";

type Rect = Pick<TerrainPaintLayer, "left" | "top" | "width" | "height">;
const right = (r: Rect) => r.left + r.width;
const bottom = (r: Rect) => r.top + r.height;
function combined(a: Rect, b: Rect): Rect {
  const left = Math.min(a.left, b.left), top = Math.min(a.top, b.top);
  return { left, top, width: Math.max(right(a), right(b)) - left, height: Math.max(bottom(a), bottom(b)) - top };
}

export function decodeTerrainWeights(s: string): Uint8Array {
  const native = Uint8Array as typeof Uint8Array & { fromBase64?(s: string): Uint8Array };
  if (native.fromBase64) return native.fromBase64(s);
  const decoded = atob(s), bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = decoded.charCodeAt(i);
  return bytes;
}
function encodeWeights(bytes: Uint8Array): string {
  const native = bytes as Uint8Array & { toBase64?(): string };
  if (native.toBase64) return native.toBase64();
  // Avoid exceeding the engine's argument limit for long brush paths.
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 8192)
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  return btoa(chunks.join(""));
}

function terrainMaterialKey(m: PropMaterial): string {
  return JSON.stringify([m.name, m.color, m.roughness, m.metalness, m.opacity, m.clearcoat, m.clearcoatRoughness, m.depthBias ?? 0]);
}
/** Rasterize the swept disc into a separate, higher-resolution material grid.
 * Union segment footprints before compositing, so a slow pointer does not deposit extra paint. */
export function paintTerrain(mesh: StageMeshData, bounds: TerrainBounds, stroke: TerrainStroke, area: TerrainBounds): StageMeshData | null {
  const previous = mesh.terrainPaint, material = stroke.material!;
  const signature = terrainMaterialKey(material);
  if (!previous && mesh.materials.every(m => terrainMaterialKey(m) === signature)) return null;

  const spanX = bounds.maxX - bounds.minX, spanZ = bounds.maxZ - bounds.minZ;
  if (spanX <= 0 || spanZ <= 0 || spanX > 512 || spanZ > 512) throw new Error("terrain-edit:tile-size");
  const columns = previous?.columns ?? Math.min(2048, Math.ceil(spanX * 8)) + 1;
  const rows = previous?.rows ?? Math.min(2048, Math.ceil(spanZ * 8)) + 1;
  const dx = spanX / (columns - 1), dz = spanZ / (rows - 1);
  const radius = stroke.diameter / 2;
  // Integrate the hard edge over approximately one texel. A deliberately soft
  // brush uses its specified smoothstep falloff all the way to its true radius.
  const pixelWidth = Math.max(dx, dz);
  const softWidth = radius * (stroke.falloff ?? .65);
  const width = Math.max(softWidth, pixelWidth);
  const aa = (width - softWidth) / 2;
  const col = (x: number) => (x - bounds.minX) / dx;
  const row = (z: number) => (z - bounds.minZ) / dz;
  const left = Math.max(0, Math.ceil(col(area.minX - aa))), top = Math.max(0, Math.ceil(row(area.minZ - aa)));
  const endX = Math.min(columns - 1, Math.floor(col(area.maxX + aa)));
  const endZ = Math.min(rows - 1, Math.floor(row(area.maxZ + aa)));
  if (endX < left || endZ < top) return null;
  const rect = { left, top, width: endX - left + 1, height: endZ - top + 1 };
  const coverage = new Uint8Array(rect.width * rect.height);
  const outer = radius + aa;
  let hasCoverage = false;
  for (let n = 0; n < stroke.points.length; n++) {
    const a = stroke.points[Math.max(0, n-1)]!, b = stroke.points[n]!;
    const vx = b[0] - a[0], vz = b[2] - a[2], lengthSq = vx*vx + vz*vz;
    const x0 = Math.max(left, Math.ceil(col(Math.min(a[0], b[0]) - outer)));
    const x1 = Math.min(endX, Math.floor(col(Math.max(a[0], b[0]) + outer)));
    const z0 = Math.max(top, Math.ceil(row(Math.min(a[2], b[2]) - outer)));
    const z1 = Math.min(endZ, Math.floor(row(Math.max(a[2], b[2]) + outer)));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const px = bounds.minX + x*dx - a[0], pz = bounds.minZ + z*dz - a[2];
      const t = lengthSq > 0 ? Math.max(0, Math.min(1, (px*vx + pz*vz) / lengthSq)) : 0;
      const distance = Math.hypot(px - t*vx, pz - t*vz);
      const w = Math.max(0, Math.min(1, (outer-distance)/width));
      const alpha = Math.round(255 * stroke.strength * w*w*(3-2*w));
      const i = (z-top)*rect.width + x-left;
      if (alpha > coverage[i]!) { coverage[i] = alpha; hasCoverage = true; }
    }
  }
  if (!hasCoverage) return null;

  const layers: TerrainPaintLayer[] = [];
  let changed = false, found = false;
  for (const layer of previous?.layers ?? []) {
    const selected = terrainMaterialKey(layer.material) === signature;
    found ||= selected;
    if (!selected && (right(layer) <= left || bottom(layer) <= top || layer.left > endX || layer.top > endZ)) {
      layers.push(layer);
      continue;
    }
    const box = selected ? combined(rect, layer) : layer;
    const values = new Uint8Array(box.width * box.height);
    const old = decodeTerrainWeights(layer.weights);
    for (let y = 0; y < layer.height; y++) {
      values.set(old.subarray(y*layer.width, (y+1)*layer.width), (y+layer.top-box.top)*box.width + layer.left-box.left);
    }
    let modified = false;
    for (let z = Math.max(top, box.top); z <= Math.min(endZ, bottom(box)-1); z++)
      for (let x = Math.max(left, box.left); x <= Math.min(endX, right(box)-1); x++) {
        const sample = (z-top)*rect.width+x-left, alpha = coverage[sample]!;
        if (!alpha) continue;
        const i = (z-box.top)*box.width + x-box.left;
        // Floor the old contributions so the sum of all weights stays <= 255.
        const next = Math.floor(values[i]! * (255-alpha) / 255) + (selected ? alpha : 0);
        modified ||= next !== values[i];
        values[i] = next;
      }
    changed ||= modified;
    if (!modified) layers.push(layer);
    else if (values.some(v => v !== 0)) layers.push({ ...layer, ...box, weights: encodeWeights(values) });
  }
  if (!found) { layers.push({ material, ...rect, weights: encodeWeights(coverage) }); changed = true; }
  if (layers.length > 128) throw new Error("terrain-edit:material-limit");
  const terrainPaint: TerrainPaintMap = { columns, rows, frame: previous?.frame ?? [bounds.minX, bounds.minZ, dx, dz], layers };
  return changed ? { ...mesh, terrainPaint } : null;
}
