import { roadFootprintFolds, RoadFootprint, type RoadRow } from "./road-footprint";
import type { StageMeshData } from "./mesh-assets";
import type { PropMaterial } from "./prop-library";
import { bakeTerrainMesh, normalized } from "./terrain-grid";
import { widthAt, roadSectionAt, supportStationAt, type RoadSection, type RoadSupportSpan } from "./road-engineering";
import { remainingPathPieces, type PathGap } from "./stage-path-cuts";
import type { Vec3 } from "./types";

export const MAX_STAGE_PATH_POINTS = 256;
export interface StagePathPreset {
  id: string; kind: "road" | "wall"; name: string; nameEn: string; width: number; wallHeight?: number;
}

/** Dimensions in metres from the Cinemap road and wall picker recipes. Width includes sidewalks or end caps. */
export const STAGE_PATH_PRESETS: readonly StagePathPreset[] = [
  { id: "road:lane", kind: "road", name: "小路", nameEn: "Lane", width: 3.5 },
  { id: "road:street", kind: "road", name: "街道", nameEn: "Street", width: 13 },
  { id: "road:avenue", kind: "road", name: "大道", nameEn: "Avenue", width: 24 },
  { id: "masonry", kind: "wall", name: "砖石墙", nameEn: "Masonry wall", width: .72, wallHeight: 2.2 },
  { id: "wood", kind: "wall", name: "木栅栏", nameEn: "Wood picket fence", width: .32, wallHeight: 1.1 },
  { id: "iron", kind: "wall", name: "铁艺围栏", nameEn: "Iron fence", width: .28, wallHeight: 1.8 },
  { id: "slat", kind: "wall", name: "木百叶", nameEn: "Slatted screen", width: .32, wallHeight: 2 },
  { id: "rampart", kind: "wall", name: "城垛墙", nameEn: "Battlement", width: 1.2, wallHeight: 3.2 },
  { id: "earth", kind: "wall", name: "夯土墙", nameEn: "Rammed earth", width: .8, wallHeight: 2.4 },
  { id: "hedge", kind: "wall", name: "修剪绿篱", nameEn: "Hedgerow", width: 1.2, wallHeight: 1.6 },
  { id: "rail", kind: "wall", name: "横杆栏", nameEn: "Rail fence", width: .32, wallHeight: 1.3 },
];
export const getStagePathPreset = (id: string) => STAGE_PATH_PRESETS.find(preset => preset.id === id);

function material(name: string, color: Vec3): PropMaterial {
  return { name, color, roughness: .92, metalness: 0, opacity: 1, clearcoat: 0, clearcoatRoughness: 1 };
}
const materials = [
  material("Road surface", [.578, .597, .631]), material("Curb stone", [.965, .956, .939]),
  material("Sidewalk", [.738, .730, .694]), material("Median planting", [.723, .791, .672]),
  material("Road marking", [.956, .956, .956]), material("Masonry", [.839, .831, .799]),
  material("Wood", [.768, .716, .638]), material("Hedge foliage", [.28,.45,.22]),
  material("Iron", [.22,.23,.24]), material("Rammed earth", [.63,.47,.34]),
  material("Bridge concrete", [.54,.54,.53]),material("Retaining wall", [.55,.51,.46]),
];
const source: StageMeshData = { format: "moss.stage-mesh/1", positions: [], indices: [], groups: [], materials };
const planarLength = (a: Vec3, b: Vec3) => Math.hypot(b[0] - a[0], b[2] - a[2]);
const mix = (a: Vec3, b: Vec3, t: number): Vec3 =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Remove redundant freehand samples before finding corner radii, preserving changes in elevation as well as direction. */
export function simplifyStagePathContacts(points: readonly Vec3[], tolerance: number): Vec3[] {
  const keep = new Set([0, points.length - 1]);
  const spans = [[0, points.length - 1]];
  while (spans.length) {
    const [first, last] = spans.pop() as [number, number];
    const a = points[first]!, b = points[last]!;
    const dx = b[0]-a[0], dy = b[1]-a[1], dz = b[2]-a[2];
    const length2 = dx*dx + dy*dy + dz*dz;
    let best = -1, error = tolerance*tolerance;
    for (let i = first+1; i < last; i++) {
      const p = points[i]!;
      const t = length2 ? Math.max(0, Math.min(1, ((p[0]-a[0])*dx+(p[1]-a[1])*dy+(p[2]-a[2])*dz)/length2)) : 0;
      const miss = (p[0]-a[0]-t*dx)**2 + (p[1]-a[1]-t*dy)**2 + (p[2]-a[2]-t*dz)**2;
      if (miss > error) { best = i; error = miss; }
    }
    if (best >= 0) {
      keep.add(best);
      spans.push([first,best],[best,last]);
    }
  }
  const result: Vec3[] = [];
  for (let i=0;i<points.length;i++) {
    if (keep.has(i) && (!result.length || planarLength(result[result.length-1]!,points[i]!) > .001))
      result.push(points[i]!);
  }
  return result;
}

/** Round road elbows where there is room for the whole carriageway. Short, tight elbows keep a bevel-limited miter. */
export function roadCenterline(points: Vec3[], width: number, coordinates?:number[]): Vec3[] {
  coordinates?.push(0);
  const result = [points[0]!];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i-1]!, b = points[i]!, c = points[i+1]!;
    const ab = planarLength(a,b), bc = planarLength(b,c);
    const dot = ((b[0]-a[0])*(c[0]-b[0]) + (b[2]-a[2])*(c[2]-b[2])) / (ab*bc);
    const angle = Math.acos(Math.max(-1, Math.min(1, dot))), half = angle / 2;
    const cut = Math.min(ab*.45, bc*.45, Math.max(width*.62, width*.56*Math.sin(half)/Math.max(.02, Math.cos(half)**2)));
    const minRadius = cut * Math.cos(half)**2 / Math.max(.001, Math.sin(half));
    if (angle < .10 || minRadius < width*.50) { result.push(b); coordinates?.push(i); continue; }
    const enter = mix(b,a,cut/ab), exit = mix(b,c,cut/bc);
    result.push(enter);
    coordinates?.push(i-cut/ab);
    const steps = Math.min(6, Math.max(2, Math.ceil(angle / .32)));
    for (let j = 1; j <= steps; j++) {
      const t = j / steps;
      result.push(mix(mix(enter,b,t), mix(b,exit,t), t));
      coordinates?.push(i-(1-t)**2*cut/ab+t*t*cut/bc);
    }
  }
  result.push(points[points.length-1]!);
  coordinates?.push(points.length-1);
  return result;
}

export function stageRoadPieces(points:Vec3[], width:number, gaps:readonly PathGap[]) {
  const coordinates:number[]=[];
  const centerline=roadCenterline(points,width,coordinates);
  const asCurveIndex=(control:number)=>{
    const end=coordinates.findIndex(n=>n>=control);
    if (end<=0) return end===0 ? 0 : centerline.length-1;
    const from=coordinates[end-1]!, span=coordinates[end]!-from;
    return end-1+(control-from)/span;
  };
  return remainingPathPieces(centerline,gaps.map(([from,to])=>[asCurveIndex(from),asCurveIndex(to)]));
}

type Section = RoadRow;
function makeSections(points: Vec3[]): Section[] {
  let distance = 0;
  const normals = points.slice(1).map((point, i) => {
    const a = points[i]!, length = planarLength(a, point);
    return [-(point[2]-a[2])/length, (point[0]-a[0])/length] as const;
  });
  return points.map((point, i) => {
    if (i) distance += planarLength(points[i-1]!, point);
    const a = normals[Math.max(0,i-1)]!, b = normals[Math.min(i,normals.length-1)]!;
    const x = a[0]+b[0], z = a[1]+b[1], magnitude = Math.hypot(x,z);
    if (magnitude < .001) return { point, distance, nx:b[0], nz:b[1] };
    // Limit the join at hairpin turns so an almost-reversed pen stroke cannot produce a long spike.
    const factor = Math.min(1.65, 2/magnitude)/magnitude;
    return { point, distance, nx:x*factor, nz:z*factor };
  });
}
export function roadSections(points:Vec3[],width:number):RoadSection[] {
  const coordinates:number[]=[];
  return makeSections(roadCenterline(points,width,coordinates)).map((s,i)=>({...s,coord:coordinates[i]!}));
}
function sectionIndex(sections: Section[], distance: number) {
  let low=0, high=sections.length-1;
  while (low<high) {
    const mid = (low+high) >>> 1;
    if (sections[mid]!.distance < distance) low=mid+1;
    else high=mid;
  }
  return low;
}
function at(sections: Section[], distance: number): Section {
  const i = sectionIndex(sections,distance), b=sections[i]!;
  if (!i || b.distance === distance) return b;
  const a=sections[i-1]!, t=(distance-a.distance)/(b.distance-a.distance);
  return { point:mix(a.point,b.point,t), distance, nx:a.nx+(b.nx-a.nx)*t, nz:a.nz+(b.nz-a.nz)*t,
    widthFactor:(a.widthFactor??1)+((b.widthFactor??1)-(a.widthFactor??1))*t };
}
function slice(sections: Section[], from: number, to: number): Section[] {
  const start = sectionIndex(sections,from), end = sectionIndex(sections,to);
  return [at(sections,from), ...sections.slice(sections[start]!.distance === from ? start+1 : start,end), at(sections,to)];
}
function vertex(section: Section, offset: number, h: number): Vec3 {
  return [section.point[0]+section.nx*offset, section.point[1]+h, section.point[2]+section.nz*offset];
}

/** Faces are grouped once by material, independently of the number of posts, markings or bends. */
class PathMesh {
  positions: number[] = [];
  normals: number[] = [];
  faces = new Map<number, number[]>();
  private face(mat: number, a: Vec3, b: Vec3, c: Vec3, d?: Vec3) {
    const u = [b[0]-a[0], b[1]-a[1], b[2]-a[2]] as Vec3, v = [c[0]-a[0],c[1]-a[1],c[2]-a[2]] as Vec3;
    const normal = normalized(u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]);
    const first = this.positions.length/3;
    this.positions.push(...a,...b,...c);
    this.normals.push(...normal,...normal,...normal);
    let indices = this.faces.get(mat);
    if (!indices) this.faces.set(mat, indices=[]);
    indices.push(first,first+1,first+2);
    if (d) {
      this.positions.push(...d);
      this.normals.push(...normal);
      indices.push(first,first+2,first+3);
    }
  }
  triangle(mat: number, a: Vec3, b: Vec3, c: Vec3) { this.face(mat,a,b,c); }
  quad(mat: number, a: Vec3, b: Vec3, c: Vec3, d: Vec3) { this.face(mat,a,b,c,d); }
  strip(mat: number, path: Section[], left: number, right: number, bottom: number, top: number) {
    let prior = path[0]!;
    for (const s of path.slice(1)) {
      const a=vertex(prior,left,top), b=vertex(prior,right,top), c=vertex(s,right,top), d=vertex(s,left,top);
      this.quad(mat,a,b,c,d);
      if (bottom < top) {
        const e=vertex(prior,left,bottom), f=vertex(prior,right,bottom), g=vertex(s,right,bottom), h=vertex(s,left,bottom);
        this.quad(mat,a,d,h,e); this.quad(mat,b,f,g,c); this.quad(mat,e,h,g,f);
      }
      prior=s;
    }
    if (bottom < top) {
      const front=path[0]!, back=path[path.length-1]!;
      this.quad(mat,vertex(front,left,top),vertex(front,left,bottom),vertex(front,right,bottom),vertex(front,right,top));
      this.quad(mat,vertex(back,left,top),vertex(back,right,top),vertex(back,right,bottom),vertex(back,left,bottom));
    }
  }
  post(mat: number, section: Section, length: number, width: number, bottom: number, top: number) {
    const norm = Math.hypot(section.nx,section.nz);
    if (norm < .001) return;
    const nx=section.nx/norm, nz=section.nz/norm;
    const ends = [-.5,.5].map(factor => ({
      ...section, nx, nz,
      point: [section.point[0]+nz*length*factor,section.point[1],section.point[2]-nx*length*factor] as Vec3,
    }));
    this.strip(mat,ends,-width/2,width/2,bottom,top);
  }
}
function road(mesh: PathMesh, path: Section[], preset: StagePathPreset, width: number) {
  const scale=width/preset.width, lane=preset.id==="road:lane", avenue=preset.id==="road:avenue";
  const edge = (lane ? 1.75 : avenue ? 8 : 3.5)*scale;
  const footprint=roadFootprintFolds(path,width) ? new RoadFootprint(path,mesh) : null;
  function band(mat:number,inner:number,outer:number,bottom:number,top:number,dashes?:Section[][]) {
    if (footprint) {
      footprint.band(mat,inner,outer,bottom,top,dashes);
      return;
    }
    for (const part of dashes??[path]) {
      if (inner>0) {
        mesh.strip(mat,part,-outer,-inner,bottom,top);
        mesh.strip(mat,part,inner,outer,bottom,top);
      } else mesh.strip(mat,part,-outer,outer,bottom,top);
    }
  }
  band(0,0,edge,0,.04);
  if (lane) {
    band(4,1.38*scale,1.52*scale,.046,.046);
    return;
  }
  band(1,edge,edge+.20*scale,0,.19);
  band(2,edge+.20*scale,width/2,0,.19);
  if (avenue) {
    band(1,0,scale,.04,.19);
    band(3,0,.85*scale,.19,.20);
  }
  // Subdivide each dash through any bend it crosses; keep phase continuous along the entire stroke.
  const length=path.at(-1)!.distance, period=Math.max(6,length/1024);
  const dashes:Section[][]=[];
  for(let s=0;s<length;s+=period) dashes.push(slice(path,s,Math.min(length,s+period/3)));
  band(4,avenue?4.425*scale:0,(avenue?4.575:.075)*scale,.046,.046,dashes);
}
function wall(mesh: PathMesh, path: Section[], preset: StagePathPreset, width: number, height: number) {
  const masonry=preset.id==="masonry", wood=preset.id==="wood";
  const body=masonry?5:6, length=path[path.length-1]!.distance, scale=width/preset.width;
  if (preset.id === "hedge") {
    mesh.strip(6,path,-width*.12,width*.12,0,height*.24);
    mesh.strip(7,path,-width*.50,width*.50,height*.18,height*.81);
    mesh.strip(7,path,-width*.43,width*.43,height*.81,height);
    return;
  }
  if (preset.id === "earth") {
    mesh.strip(9,path,-width/2,width/2,0,height*.92);
    mesh.strip(5,path,-width*.44,width*.44,height*.92,height);
    return;
  }
  if (preset.id === "rampart") {
    mesh.strip(5,path,-width*.45,width*.45,0,height*.79);
    mesh.strip(1,path,-width*.5,width*.5,height*.76,height*.81);
    const count=Math.min(500,Math.max(1,Math.round(length/1.6)));
    for(let i=0;i<count;i++) mesh.post(5,at(path,(i+.5)*length/count),length/count*.56,width*.9,height*.81,height);
    return;
  }
  if (preset.id === "iron" || preset.id==="slat") {
    const iron=preset.id==="iron", mat=iron ? 8 : 6;
    if (iron) {
      mesh.strip(5,path,-width/2,width/2,0,height*.10);
      for(const y of [.22,.8]) mesh.strip(mat,path,-width*.18,width*.18,height*y,height*y+.06);
      const n=Math.min(1200,Math.max(1,Math.ceil(length/.20)));
      for(let i=0;i<n;i++) mesh.post(mat,at(path,(i+.5)*length/n),Math.min(.05,length/n*.4),width*.25,0,height);
    } else {
      const n=Math.min(64,Math.max(3,Math.round(height/.18)));
      for(let i=0;i<n;i++) mesh.strip(mat,path,-width*.24,width*.24,height*(i+.25)/n,height*(i+1)/n);
    }
    const spans=Math.min(512,Math.max(1,Math.round(length/2.3)));
    for(let i=0;i<=spans;i++) mesh.post(iron ? mat : 8,at(path,length*i/spans),width*.7,width,0,height*1.04);
    return;
  }
  if (masonry) {
    mesh.strip(body,path,-.15*scale,.15*scale,0,height*.945);
    mesh.strip(1,path,-.21*scale,.21*scale,height*.945,height);
  } else {
    const rails = wood ? [.22,.79] : [.26,.61,.94];
    for (const level of rails) mesh.strip(body,path,-.04*scale,.04*scale,height*(level-.04),height*(level+.04));
    if (wood) {
      const count=Math.min(1200,Math.max(1,Math.ceil(length/.17)));
      for (let i=0;i<count;i++)
        mesh.post(body,at(path,(i+.5)*length/count),Math.min(.105,length/count*.66),.13*scale,0,height);
    }
  }
  // Anchor posts to real corners. Extra mouse samples along a straight fence must not add extra posts.
  const anchors = [path[0]!];
  for (let i=1;i<path.length-1;i++) {
    const a=path[i-1]!.point, b=path[i]!.point, c=path[i+1]!.point;
    const dot=((b[0]-a[0])*(c[0]-b[0])+(b[2]-a[2])*(c[2]-b[2])) / (planarLength(a,b)*planarLength(b,c));
    if (dot < .87 && path[i]!.distance-anchors[anchors.length-1]!.distance > width && length-path[i]!.distance > width)
      anchors.push(path[i]!);
  }
  anchors.push(path[path.length-1]!);
  const spacing = Math.max(2.5,length/512);
  for (let i=0;i<anchors.length;i++) {
    const a=anchors[i]!, next=anchors[i+1];
    const spans=next ? Math.max(1,Math.round((next.distance-a.distance)/spacing)) : 1;
    for (let n=0;n<spans;n++) {
      const s=n && next ? at(path,a.distance+(next.distance-a.distance)*n/spans) : a;
      const terminal=i===0 && n===0 || i===anchors.length-1;
      const postWidth=width*(terminal ? .82 : .5);
      const postHeight=height*(terminal ? 1.10 : 1);
      mesh.post(body,s,postWidth,postWidth,0,postHeight);
      const capWidth=terminal ? width : postWidth*1.22;
      mesh.post(1,s,capWidth,capWidth,postHeight,postHeight+height*.06);
    }
  }
}

function engineeringMesh(mesh:PathMesh,sections:RoadSection[],width:number,spans:RoadSupportSpan[],gaps:readonly PathGap[]) {
  for(const span of spans) {
    const from=span.stations[0]![0],to=span.stations.at(-1)![0];
    let start=from;
    for(const [gapStart,gapEnd] of [...gaps,[to,to] as PathGap]) {
      if(gapEnd<start)continue;
      const end=Math.min(to,gapStart);
      if(end>start+1e-6) {
        const rows=[supportStationAt(span.stations,start),...span.stations.filter(r=>r[0]>start&&r[0]<end),supportStationAt(span.stations,end)];
        const path=rows.map(row=>roadSectionAt(sections,row[0],"coord"));
        if(span.kind==="bridge") {
          const slab=Math.min(.6,.18+width*.018);
          if (roadFootprintFolds(path,width*.96)) new RoadFootprint(path,mesh).band(10,0,width*.48,-slab,0);
          else mesh.strip(10,path,-width*.48,width*.48,-slab,0);
          const a=path[0]!.distance,b=path.at(-1)!.distance,count=Math.max(1,Math.min(256,Math.ceil((b-a)/24)));
          for(let i=0;i<count;i++) {
            const p=roadSectionAt(sections,a+(b-a)*(i+.5)/count,"distance");
            const drop=supportStationAt(rows,p.coord)[1];
            if(drop>slab+.1)mesh.post(10,p,Math.min(1.4,width*.19),Math.min(2.2,width*.46),-drop-.08,-slab);
          }
        } else {
          for(let i=1;i<path.length;i++)for(const side of [-1,1]) {
            const a=path[i-1]!,b=path[i]!,column=side<0?2:3;
            const y0=-rows[i-1]![column]!,y1=-rows[i]![column]!;
            const inner=side*width*.50,outer=side*(width*.50+Math.min(.42,width*.07));
            const low0=Math.min(0,y0)-.08,low1=Math.min(0,y1)-.08,high0=Math.max(0,y0)+.08,high1=Math.max(0,y1)+.08;
            mesh.quad(11,vertex(a,inner,low0),vertex(b,inner,low1),vertex(b,inner,high1),vertex(a,inner,high0));
            mesh.quad(11,vertex(a,outer,high0),vertex(b,outer,high1),vertex(b,outer,low1),vertex(a,outer,low0));
            mesh.quad(11,vertex(a,inner,high0),vertex(b,inner,high1),vertex(b,outer,high1),vertex(a,outer,high0));
            if(i===1)mesh.quad(11,vertex(a,inner,low0),vertex(a,inner,high0),vertex(a,outer,high0),vertex(a,outer,low0));
            if(i===path.length-1)mesh.quad(11,vertex(b,inner,low1),vertex(b,outer,low1),vertex(b,outer,high1),vertex(b,inner,high1));
          }
        }
      }
      start=Math.max(start,gapEnd);if(start>=to)break;
    }
  }
}

/** Construct the portable mesh and its world pivot from ground contact points. Both the preview and commit use this. */
export function buildStagePath(presetId: string, points: readonly Vec3[], width?: number, wallHeight?: number, gaps: readonly PathGap[] = [], supports: RoadSupportSpan[] = [], widths?:number[]) {
  const preset=getStagePathPreset(presetId);
  if (!preset || points.length<2 || points.length>MAX_STAGE_PATH_POINTS) return null;
  const isRoad=preset.kind==="road", w=width ?? preset.width, h=wallHeight ?? preset.wallHeight ?? 0;
  if (!Number.isFinite(w) || w < (isRoad ? .5 : .1) || w > (isRoad ? 64 : 5) ||
    (!isRoad && (!Number.isFinite(h) || h<.2 || h>12))) return null;
  const contacts: Vec3[]=[];
  for (const p of points) {
    if (!Array.isArray(p) || p.length!==3 || !p.every(v=>Number.isFinite(v) && Math.abs(v)<=100_000)) return null;
    if (!contacts.length || planarLength(contacts[contacts.length-1]!,p) > .001) contacts.push(p);
  }
  if (contacts.length<2) return null;
  const mesh=new PathMesh();
  const tolerance=Math.max(.01,Math.min(.12,w*.025));
  // Existing gap coordinates address the original recipe control points.
  const prepared=gaps.length || widths ? contacts : simplifyStagePathContacts(contacts,tolerance);
  if (prepared.length<2) return null;
  if (isRoad && widths) {
    const full=roadSections(contacts,w).map(s=>{
      const factor=widthAt(w,widths,s.coord)/w;
      return {...s,widthFactor:factor,nx:s.nx*factor,nz:s.nz*factor};
    });
    let start=0;
    for(const [next,end] of [...gaps,[prepared.length-1,prepared.length-1] as PathGap]) {
      if(next>start+1e-6) {
        const at0=roadSectionAt(full,start,"coord").distance,at1=roadSectionAt(full,next,"coord").distance;
        const visible=slice(full,at0,at1).map(s=>({...s,distance:s.distance-at0}));
        road(mesh,visible,preset,w);
      }
      start=end;
    }
    if (mesh.positions.length && supports.length) engineeringMesh(mesh,full,w,supports,gaps);
  } else {
    const pieces=isRoad ? stageRoadPieces(prepared,w,gaps) : remainingPathPieces(prepared,gaps);
    for (const piece of pieces) {
      if (piece.length<2 || !piece.slice(1).some((v,i)=>planarLength(v,piece[i]!)>.001)) continue;
      const sections=makeSections(piece);
      if (isRoad) road(mesh,sections,preset,w);
      else wall(mesh,sections,preset,w,h);
    }
    if (mesh.positions.length && isRoad && supports.length) engineeringMesh(mesh,roadSections(contacts,w),w,supports,gaps);
  }
  if (!mesh.positions.length) return null;
  return bakeTerrainMesh(mesh.positions,mesh.normals,mesh.faces,source);
}
