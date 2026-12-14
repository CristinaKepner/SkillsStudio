import type { StageMeshData } from "./mesh-assets";
import type { StageObject, Vec3 } from "./types";

export interface TerrainBounds { minX: number; minZ: number; maxX: number; maxZ: number }
export interface TerrainGrid extends TerrainBounds {
  nx: number; nz: number; dx: number; dz: number;
  heights: Float64Array;
  normals: Float64Array;
  /** Two upward triangles per cell: (a,c,b), (b,c,d). */
  materials: Int16Array;
  source: StageMeshData;
}
export function objectTerrainBounds(o: StageObject): TerrainBounds {
  const [x,,z] = o.transform.position, sx = o.size[0] * o.transform.scale[0], sz = o.size[2] * o.transform.scale[2];
  return { minX: x - sx / 2, maxX: x + sx / 2, minZ: z - sz / 2, maxZ: z + sz / 2 };
}
export const inTerrainBounds = (b: TerrainBounds, x: number, z: number, e = 1e-7) => x >= b.minX - e && x <= b.maxX + e && z >= b.minZ - e && z <= b.maxZ + e;
export const overlapTerrainBounds = (a: TerrainBounds, b: TerrainBounds) => a.minX <= b.maxX && a.maxX >= b.minX && a.minZ <= b.maxZ && a.maxZ >= b.minZ;
export function normalized(x: number, y: number, z: number): Vec3 {
  const len = Math.hypot(x, y, z); return len > 1e-12 ? [x / len, y / len, z / len] : [0, 1, 0];
}

/** Recover the captured triangle surface, including the large merged flat quads.
 * This reads geometry; it does not pretend to recover the original generator seed. */
export function readTerrainGrid(object: StageObject, source: StageMeshData): TerrainGrid {
  const bounds = objectTerrainBounds(object), width = bounds.maxX - bounds.minX, depth = bounds.maxZ - bounds.minZ;
  if (!(width > 0 && depth > 0 && width <= 512 && depth <= 512)) throw new Error("terrain-edit:tile-size");
  const axisCells = (axis:number, span:number) => {
    const unique=new Set<number>(), scale=object.size[axis]!*object.transform.scale[axis]!;
    for(let i=axis;i<source.positions.length;i+=3)unique.add(Math.round(source.positions[i]!*scale*1e7)/1e7);
    const sorted=[...unique].sort((a,b)=>a-b);let spacing=span;
    for(let i=1;i<sorted.length;i++){const delta=sorted[i]!-sorted[i-1]!;if(delta>1e-6)spacing=Math.min(spacing,delta);}
    const base=Math.max(1,Math.round(span/spacing));
    if(base>512)throw new Error("terrain-edit:source-resolution-limit");
    // Keep every original grid line, including scaled-down terrain. A fixed 0.5m
    // raster would silently erase detail outside the brush on such objects.
    const subdivisions=Math.max(1,Math.min(Math.ceil(spacing/.5-1e-6),Math.floor(512/base)));
    return base*subdivisions;
  };
  const nx=axisCells(0,width),nz=axisCells(2,depth);
  const dx = width / nx, dz = depth / nz, count = (nx + 1) * (nz + 1);
  const heights = new Float64Array(count).fill(NaN), normals = new Float64Array(count * 3), materials = new Int16Array(nx * nz * 2).fill(-1);
  const positions = new Float64Array(source.positions.length), vertexNormals = new Float64Array(source.positions.length);
  const scales = object.size.map((v, i) => v * object.transform.scale[i]!) as Vec3;
  for (let i = 0; i < source.positions.length; i += 3) {
    for (let axis = 0; axis < 3; axis++) positions[i + axis] = source.positions[i + axis]! * scales[axis]! + object.transform.position[axis]!;
    const normal = source.normals ? normalized(source.normals[i]! / scales[0], source.normals[i + 1]! / scales[1], source.normals[i + 2]! / scales[2]) : [0, 1, 0];
    for (let axis = 0; axis < 3; axis++) vertexNormals[i + axis] = normal[axis]!;
  }
  let groupIndex = 0;
  for (let t = 0; t < source.indices.length; t += 3) {
    while (groupIndex + 1 < source.groups.length && t >= source.groups[groupIndex]!.start + source.groups[groupIndex]!.count) groupIndex++;
    const material = source.groups[groupIndex]!.materialIndex;
    const ids = [source.indices[t]! * 3, source.indices[t + 1]! * 3, source.indices[t + 2]! * 3];
    const ax = positions[ids[0]!]!, az = positions[ids[0]! + 2]!, bx = positions[ids[1]!]!, bz = positions[ids[1]! + 2]!, cx = positions[ids[2]!]!, cz = positions[ids[2]! + 2]!;
    const denominator = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(denominator) < 1e-12) continue;
    const weights = (x: number, z: number): [number, number, number] | null => {
      const a = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / denominator;
      const b = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / denominator, c = 1 - a - b;
      return a >= -1e-7 && b >= -1e-7 && c >= -1e-7 ? [a, b, c] : null;
    };
    const x0 = Math.max(0, Math.floor((Math.min(ax,bx,cx) - bounds.minX) / dx - 1e-7));
    const x1 = Math.min(nx, Math.ceil((Math.max(ax,bx,cx) - bounds.minX) / dx + 1e-7));
    const z0 = Math.max(0, Math.floor((Math.min(az,bz,cz) - bounds.minZ) / dz - 1e-7));
    const z1 = Math.min(nz, Math.ceil((Math.max(az,bz,cz) - bounds.minZ) / dz + 1e-7));
    for (let row = z0; row <= z1; row++) for (let col = x0; col <= x1; col++) {
      const index = row * (nx + 1) + col;
      if (Number.isFinite(heights[index])) continue;
      const w = weights(bounds.minX + col * dx, bounds.minZ + row * dz); if (!w) continue;
      heights[index] = ids.reduce((v, id, i) => v + positions[id + 1]! * w[i]!, 0);
      const n = normalized(...[0,1,2].map(axis => ids.reduce((v,id,i) => v + vertexNormals[id+axis]! * w[i]!, 0)) as Vec3);
      normals.set(n, index * 3);
    }
    for (let row = z0; row < Math.min(nz,z1); row++) for (let col = x0; col < Math.min(nx,x1); col++) for (let half = 0; half < 2; half++) {
      const i = (row * nx + col) * 2 + half; if (materials[i]! >= 0) continue;
      const ratio = half === 0 ? 1/3 : 2/3;
      if (weights(bounds.minX + (col+ratio)*dx, bounds.minZ + (row+ratio)*dz)) materials[i] = material;
    }
  }
  if (heights.some(v => !Number.isFinite(v)) || materials.some(v => v < 0)) throw new Error("terrain-edit:incomplete-height-surface");
  return { ...bounds, nx, nz, dx, dz, heights, normals, materials, source };
}
export function sampleTerrainGrid(g: TerrainGrid, x: number, z: number): number {
  const u = Math.max(0, Math.min(g.nx, (x - g.minX) / g.dx)), v = Math.max(0, Math.min(g.nz, (z - g.minZ) / g.dz));
  const col = Math.min(g.nx - 1, Math.floor(u)), row = Math.min(g.nz - 1, Math.floor(v)), fx = u-col, fz=v-row;
  const i = row * (g.nx+1)+col, a=g.heights[i]!, b=g.heights[i+1]!, c=g.heights[i+g.nx+1]!, d=g.heights[i+g.nx+2]!;
  return fx+fz<=1 ? a+(b-a)*fx+(c-a)*fz : d+(c-d)*(1-fx)+(b-d)*(1-fz);
}

export function bakeTerrainMesh(positions: number[], normals: number[], indicesByMaterial: Map<number, number[]>, source: StageMeshData): {mesh: StageMeshData; size: Vec3; transform: StageObject["transform"]} {
  const min: Vec3=[Infinity,Infinity,Infinity], max:Vec3=[-Infinity,-Infinity,-Infinity];
  for (let i=0;i<positions.length;i++) { const axis=i%3; min[axis]=Math.min(min[axis]!,positions[i]!);max[axis]=Math.max(max[axis]!,positions[i]!); }
  const center=min.map((v,i)=>(v+max[i]!)/2) as Vec3, size=min.map((v,i)=>Math.max(.001,max[i]!-v)) as Vec3;
  for (let i=0;i<positions.length;i+=3) {
    for(let axis=0;axis<3;axis++) positions[i+axis]=(positions[i+axis]!-center[axis]!)/size[axis]!;
    const n=normalized(normals[i]!*size[0],normals[i+1]!*size[1],normals[i+2]!*size[2]); for(let axis=0;axis<3;axis++)normals[i+axis]=n[axis]!;
  }
  const indices:number[]=[], groups:StageMeshData["groups"]=[], materials:StageMeshData["materials"]=[];
  for (const [material, faces] of [...indicesByMaterial].sort(([a],[b])=>a-b)) {
    if (!faces.length) continue;
    groups.push({start:indices.length,count:faces.length,materialIndex:materials.length}); materials.push(source.materials[material]!);
    for (const i of faces) indices.push(i);
  }
  return { mesh:{format:"moss.stage-mesh/1",positions,normals,indices,groups,materials,...(source.terrainPaint && {terrainPaint:source.terrainPaint})}, size, transform:{position:center,rotation:[0,0,0],scale:[1,1,1]} };
}
