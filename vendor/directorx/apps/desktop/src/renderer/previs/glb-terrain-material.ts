import * as THREE from "three";
import type { TerrainPaintMap } from "@dx/previs";
import { terrainPaintPixels } from "./terrain-paint-material";

type Material = THREE.MeshPhysicalMaterial;
type Shore = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const byte = (x: number) => Math.round(255 * Math.max(0, Math.min(1, x)));
const srgb = (x: number) => byte(x <= .0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - .055);

function component(material: Material, shore: Shore | undefined, vertex: number, channel: number) {
  const base = channel===0 ? material.color.r : channel===1 ? material.color.g : material.color.b;
  return shore && material.userData.shoreColor?.value
    ? base * (1 - shore.getW(vertex)) + shore.getComponent(vertex, channel) : base;
}

function image(width: number, height: number, bytes: Uint8ClampedArray<ArrayBuffer>, color = false) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  canvas.getContext("2d")!.putImageData(new ImageData(bytes, width, height), 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Bake the shader-only shore blend to vertex color when there is no fine user paint. */
export function bakeShore(mesh: THREE.Mesh<THREE.BufferGeometry, Material[]>) {
  const original=mesh.geometry;
  const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  const shore = geometry.getAttribute("shoreColor"), count = geometry.getAttribute("position").count;
  const rgb = new Float32Array(count * 3);
  for (const group of geometry.groups) {
    const material = mesh.material[group.materialIndex ?? 0]!;
    for (let v = group.start; v < group.start + group.count; ++v)
      for (let c = 0; c < 3; ++c) rgb[v * 3 + c] = component(material, shore, v, c);
  }
  geometry.deleteAttribute("shoreColor");
  geometry.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
  mesh.geometry = geometry;
  for (const material of mesh.material) { material.color.setRGB(1, 1, 1); material.vertexColors = true; }
  return () => {mesh.geometry=original;geometry.dispose();};
}

/** Bake at the authored weight-map resolution; interpolating only at mesh vertices loses narrow painted features. */
export function bakePaint(mesh: THREE.Mesh<THREE.BufferGeometry, Material[]>, paint: TerrainPaintMap) {
  const p = terrainPaintPixels(paint), width = p.columns, height = p.rows, pixels = width * height;
  const color = new Uint8ClampedArray(pixels * 4), metalRough = new Uint8ClampedArray(pixels * 4);
  const hasCoat = p.hasCoat || mesh.material.some(m => m.clearcoat > 0);
  const coat = hasCoat ? new Uint8ClampedArray(pixels * 4) : undefined;
  const original=mesh.geometry;
  const geometry = mesh.geometry.clone(), positions = geometry.getAttribute("position");
  const shore = geometry.getAttribute("shoreColor"), index = geometry.index!;
  const uv = new Float32Array(positions.count * 2);
  const xAt = (v: number) => (positions.getX(v) + .5) * (width - 1);
  const zAt = (v: number) => (positions.getZ(v) + .5) * (height - 1);
  for (let v = 0; v < positions.count; v++) {
    uv[2*v] = (xAt(v) + .5) / width;
    uv[2*v+1] = (zAt(v) + .5) / height;
  }
  let transparent = false;
  for (const group of geometry.groups) {
    const mat = mesh.material[group.materialIndex ?? 0]!;
    for (let face = group.start; face < group.start + group.count; face += 3) {
      const a = index.getX(face), b = index.getX(face+1), c = index.getX(face+2);
      const x0 = xAt(a), z0 = zAt(a), x1 = xAt(b), z1 = zAt(b), x2 = xAt(c), z2 = zAt(c);
      const det = (z1-z2)*(x0-x2)+(x2-x1)*(z0-z2);
      if (Math.abs(det)<1e-9) continue;
      const colors = [a,b,c].map(v => [0,1,2].map(k => component(mat, shore, v, k)));
      const minX = Math.max(0, Math.ceil(Math.min(x0,x1,x2)-1e-6)), maxX = Math.min(width-1, Math.floor(Math.max(x0,x1,x2)+1e-6));
      const minZ = Math.max(0, Math.ceil(Math.min(z0,z1,z2)-1e-6)), maxZ = Math.min(height-1, Math.floor(Math.max(z0,z1,z2)+1e-6));
      for (let z=minZ; z<=maxZ; z++) for (let x=minX; x<=maxX; x++) {
        const wa=((z1-z2)*(x-x2)+(x2-x1)*(z-z2))/det, wb=((z2-z0)*(x-x2)+(x0-x2)*(z-z2))/det, wc=1-wa-wb;
        if (Math.min(wa,wb,wc) < -1e-6) continue;
        const crop = x>=p.left && x<p.left+p.width && z>=p.top && z<p.top+p.height;
        const src = crop ? (z-p.top)*p.width+x-p.left : -1, offset = (z*width+x)*4;
        const keep = src<0 ? 1 : 1-p.color[src*4+3]!/255;
        for (let k=0;k<3;k++) {
          const base = wa*colors[0]![k]! + wb*colors[1]![k]! + wc*colors[2]![k]!;
          color[offset+k]=srgb(mat.userData.terrainPaintColor?.value && crop ? base*keep+p.color[src*4+k]!/255 : base);
        }
        color[offset+3]=byte(mat.opacity*keep+1-keep-(crop && p.transparency ? p.transparency[src]!/255 : 0));
        transparent ||= color[offset+3]!<255;
        metalRough[offset]=255;
        metalRough[offset+1]=byte(mat.roughness*keep+(crop?p.surface[src*4]!/255:0));
        metalRough[offset+2]=byte(mat.metalness*keep+(crop?p.surface[src*4+1]!/255:0));
        metalRough[offset+3]=255;
        if (coat) {
          coat[offset]=byte(mat.clearcoat*keep+(crop?p.surface[src*4+2]!/255:0));
          coat[offset+1]=byte(mat.clearcoatRoughness*keep+(crop?p.surface[src*4+3]!/255:0));
          coat[offset+3]=255;
        }
      }
    }
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv,2));
  geometry.deleteAttribute("shoreColor");
  geometry.clearGroups();
  geometry.addGroup(0,index.count,0);
  const base = image(width,height,color,true), orm = image(width,height,metalRough);
  const finish = coat && image(width,height,coat);
  const material = new THREE.MeshPhysicalMaterial({
    name:"Baked terrain", map:base, roughness:1, metalness:1, roughnessMap:orm, metalnessMap:orm,
    transparent, side:THREE.DoubleSide, clearcoat:finish ? 1 : 0, clearcoatRoughness:finish ? 1 : 0,
    clearcoatMap:finish ?? null, clearcoatRoughnessMap:finish ?? null,
  });
  mesh.geometry=geometry;
  const old=mesh.material;
  mesh.material=[material];
  return () => {
    mesh.material=old;mesh.geometry=original;
    geometry.dispose(); material.dispose(); base.dispose(); orm.dispose(); finish?.dispose();
  };
}
