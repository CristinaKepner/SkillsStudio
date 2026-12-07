import type { Vec3 } from "./types";

type Point = [number, number];
type Polygon = Point[];
type Bounds = [number, number, number, number];
export interface RoadRow { point: Vec3; distance: number; nx: number; nz: number; widthFactor?: number }
interface Cell { ring: Polygon; bounds: Bounds; a: Vec3; b: Vec3; order: number }

const EPS = 1e-9;
const SAME_DECK_HEIGHT = .25;
const cross = (a: Point, b: Point, c: Point) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const lerp = (a: Point, b: Point, t: number): Point => [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const meets = (a: Bounds, b: Bounds) => a[0]<=b[2]+EPS && a[2]+EPS>=b[0] && a[1]<=b[3]+EPS && a[3]+EPS>=b[1];
function bounds(ring: Polygon): Bounds {
  return ring.reduce<Bounds>((r,[x,z]) => [Math.min(r[0],x),Math.min(r[1],z),Math.max(r[2],x),Math.max(r[3],z)],
    [Infinity,Infinity,-Infinity,-Infinity]);
}
function area(ring: Polygon) {
  let sum=0;
  for(let i=2;i<ring.length;i++) sum+=cross(ring[0]!,ring[i-1]!,ring[i]!);
  return sum;
}
function halfPlane(ring: Polygon, value: (p: Point)=>number): Polygon {
  const result: Polygon=[];
  let previous=ring.at(-1)!, d=previous ? value(previous) : 0;
  for (const current of ring) {
    const e=value(current);
    if ((d<0)!==(e<0)) result.push(lerp(previous,current,d/(d-e)));
    if (e>=0) result.push(current);
    previous=current; d=e;
  }
  return result;
}

/** Sweep along the longest horizontal extent to skip distant segments on long freehand roads. */
function neighbours(cells: Cell[]): Map<Cell,Cell[]> {
  let xMin=Infinity, zMin=Infinity, xMax=-Infinity, zMax=-Infinity;
  for(const {bounds: [x0,z0,x1,z1]} of cells) {
    xMin=Math.min(xMin,x0); zMin=Math.min(zMin,z0); xMax=Math.max(xMax,x1); zMax=Math.max(zMax,z1);
  }
  const axis=xMax-xMin>=zMax-zMin ? 0 : 1, end=axis===0 ? 2 : 3;
  const list = [...cells].sort((a,b)=>a.bounds[axis]-b.bounds[axis]);
  const result = new Map(cells.map(c=>[c, [] as Cell[]]));
  for(let i=0;i<list.length;i++) {
    const a=list[i]!;
    for(let j=i+1;j<list.length && list[j]!.bounds[axis]<=a.bounds[end]+EPS;j++) {
      const b=list[j]!;
      if (meets(a.bounds,b.bounds)) { result.get(a)!.push(b); result.get(b)!.push(a); }
    }
  }
  return result;
}
function elevation(cell: Cell, p: Point) {
  const {a,b}=cell, dx=b[0]-a[0], dz=b[2]-a[2], length2=dx*dx+dz*dz;
  const t=length2 ? ((p[0]-a[0])*dx+(p[1]-a[2])*dz)/length2 : 0;
  return a[1]+t*(b[1]-a[1]);
}
function cell(ring:Polygon,a:Vec3,b:Vec3,order:number):Cell { return {ring,bounds:bounds(ring),a,b,order}; }

// Only competing surfaces at road level participate; an overhead crossing keeps both decks.
function maskFor(current: Cell, other: Cell): Polygon {
  const delta=(p:Point)=>elevation(current,p)-elevation(other,p);
  if (current.a[1]===current.b[1] && other.a[1]===other.b[1])
    return Math.abs(current.a[1]-other.a[1])<=SAME_DECK_HEIGHT ? other.ring : [];
  return halfPlane(halfPlane(other.ring,p=>SAME_DECK_HEIGHT-delta(p)),p=>SAME_DECK_HEIGHT+delta(p));
}
function intersection(a: Polygon, b: Polygon) {
  let overlap=a;
  for(let i=0;i<b.length && overlap.length;i++) overlap=halfPlane(overlap,p=>cross(b[i]!,b[(i+1)%b.length]!,p));
  return overlap;
}
function subtract(ring: Polygon, mask: Polygon): Polygon[] {
  if (mask.length<3 || area(intersection(ring,mask))<=EPS) return [ring];
  let remaining=ring;
  const result: Polygon[]=[];
  // Each exterior piece is convex, so a triangle fan also handles holes without a triangulator.
  for(let i=0;i<mask.length && remaining.length;i++) {
    const a=mask[i]!, b=mask[(i+1)%mask.length]!;
    const outside=halfPlane(remaining,p=>cross(b,a,p));
    if (area(outside)>EPS) result.push(outside);
    remaining=halfPlane(remaining,p=>cross(a,b,p));
  }
  return result;
}

export function roadFootprintFolds(path:RoadRow[],width:number):boolean {
  const sides=path.map(s=>{
    const dx=s.nx*width*.5,dz=s.nz*width*.5;
    return [[s.point[0]-dx,s.point[2]-dz],[s.point[0]+dx,s.point[2]+dz]] as [Point,Point];
  });
  const cells:Cell[]=[];
  for(let i=1;i<sides.length;i++) {
    const [l,r]=sides[i-1]!,[ll,rr]=sides[i]!;
    const ring=[l,ll,rr,r];
    if (ring.some((p,j)=>cross(p,ring[(j+1)%4]!,ring[(j+2)%4]!)<=EPS)) return true;
    cells.push(cell(ring,path[i-1]!.point,path[i]!.point,i));
  }
  for (const [c,near] of neighbours(cells)) for(const other of near) {
    if(other.order>=c.order-1)continue;
    const mask=maskFor(c,other);
    if(mask.length>=3 && area(intersection(c.ring,mask))>EPS) return true;
  }
  return false;
}

/** Variable-width segment trapezoids and circular outer joins have no inverted elements.
 * Their union is the swept road footprint, including where the two arms of a hairpin meet. */
function envelope(paths:RoadRow[][],offset:number):Cell[] {
  const cells:Cell[]=[];
  for(const path of paths) {
    let previous:Point|undefined;
    for(let i=1;i<path.length;i++) {
      const start=path[i-1]!, end=path[i]!, a=start.point,b=end.point;
      const dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
      if(length<=EPS)continue;
      const n:Point=[-dz/length,dx/length], r0=offset*(start.widthFactor??1),r1=offset*(end.widthFactor??1);
      const offsetPoint=(p:Vec3,r:number,v:Point):Point=>[p[0]+r*v[0],p[2]+r*v[1]];
      if(previous) {
        const angle=Math.atan2(previous[0]*n[1]-previous[1]*n[0],previous[0]*n[0]+previous[1]*n[1]);
        if(Math.abs(angle)>1e-6) {
          const side=angle>0?-1:1, startAngle=Math.atan2(side*previous[1],side*previous[0]);
          const steps=Math.ceil(Math.abs(angle)/(.125*Math.PI));
          const join:Polygon=[[a[0],a[2]],offsetPoint(a,side*r0,previous)];
          for(let j=1;j<steps;j++) {
            const t=startAngle+angle*j/steps;
            join.push([a[0]+Math.cos(t)*r0,a[2]+Math.sin(t)*r0]);
          }
          join.push(offsetPoint(a,side*r0,n));
          if(angle<0)join.reverse();
          cells.push(cell(join,a,a,cells.length));
        }
      }
      cells.push(cell([offsetPoint(a,-r0,n),offsetPoint(b,-r1,n),offsetPoint(b,r1,n),offsetPoint(a,r0,n)],a,b,cells.length));
      previous=n;
    }
  }
  return cells;
}

/** Portion of a directed line inside a convex mask, with a tiny offset for coincident boundaries. */
function interval(a:Point,b:Point,mask:Polygon):[number,number]|null {
  let lo=0,hi=1;
  for(let i=0;i<mask.length;i++) {
    const p=mask[i]!,q=mask[(i+1)%mask.length]!,s=cross(p,q,a),t=cross(p,q,b);
    if(s<0 && t<0)return null;
    if((s<0)!==(t<0)) {
      const v=s/(s-t);
      if(s<0)lo=Math.max(lo,v);else hi=Math.min(hi,v);
    }
    if(lo>=hi)return null;
  }
  return [lo,hi];
}

interface Faces {
  triangle(mat:number,a:Vec3,b:Vec3,c:Vec3):void;
  quad(mat:number,a:Vec3,b:Vec3,c:Vec3,d:Vec3):void;
}

/** Build a solid or a band between nested envelopes. A cell owns its visible part and
 * interpolates its original road elevation. Only genuine exposed boundaries get side faces. */
export class RoadFootprint {
  private readonly cache=new Map<number,Cell[]>();
  constructor(private readonly path:RoadRow[], private readonly mesh:Faces) {}
  private whole(radius:number) {
    if(!this.cache.has(radius)) this.cache.set(radius,envelope([this.path],radius));
    return this.cache.get(radius)!;
  }
  band(mat:number,inner:number,outer:number,bottom:number,top:number,dashes?:RoadRow[][]) {
    const outside=dashes?envelope(dashes,outer):this.whole(outer), inside=inner>0?this.whole(inner):[];
    const innerSet=new Set(inside), near=neighbours([...outside,...inside]);
    for(const c of outside) {
      let pieces=[c.ring];
      for(const other of near.get(c)!) {
        if(!innerSet.has(other) && other.order>c.order)continue;
        const mask=maskFor(c,other);
        if(mask.length>=3)pieces=pieces.flatMap(poly=>subtract(poly,mask));
        if(!pieces.length)break;
      }
      for(const poly of pieces) for(let i=2;i<poly.length;i++) {
        const a=poly[0]!,b=poly[i-1]!,d=poly[i]!;
        if(cross(a,b,d)<=EPS)continue;
        const point=(p:Point,h:number):Vec3=>[p[0],elevation(c,p)+h,p[1]];
        this.mesh.triangle(mat,point(a,top),point(d,top),point(b,top));
        if(bottom<top) this.mesh.triangle(mat,point(a,bottom),point(b,bottom),point(d,bottom));
      }
    }
    if(bottom===top)return;
    this.sides(mat,bottom,top,near,innerSet);
  }

  private sides(mat:number, bottom:number, top:number, near:Map<Cell,Cell[]>, innerSet:Set<Cell>) {
    const emitted=new Set<string>();
    for (const [current, others] of near) {
      const masks=[current,...others].map(other=>({
        inner:innerSet.has(other), ring:other===current ? current.ring : maskFor(current,other),
      })).filter(mask=>mask.ring.length>=3);
      for (let i=0; i<current.ring.length; i++) {
        const a=current.ring[i]!, b=current.ring[(i+1)%current.ring.length]!;
        const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
        if (length<EPS) continue;
        // Test material occupancy on both sides, including at coincident end caps.
        // Inner envelope edges bound a hole; their exposed face points into that hole.
        const normal:Point=[dz/length*1e-7,-dx/length*1e-7];
        const cuts=[0,1];
        const coverage=([-1,1] as const).map(side=>{
          const start:Point=[a[0]+side*normal[0],a[1]+side*normal[1]];
          const end:Point=[b[0]+side*normal[0],b[1]+side*normal[1]];
          const ranges:{inner:boolean; lo:number; hi:number}[]=[];
          for(const mask of masks) {
            const range=interval(start,end,mask.ring);
            if (!range) continue;
            const [lo,hi]=range;
            cuts.push(lo,hi);
            ranges.push({inner:mask.inner,lo,hi});
          }
          return ranges;
        });
        cuts.sort((x,y)=>x-y);
        for(let j=1; j<cuts.length; j++) {
          const lo=cuts[j-1]!, hi=cuts[j]!, mid=(lo+hi)/2;
          if ((hi-lo)*length<1e-7) continue;
          const [left,right]=coverage.map(ranges=>{
            let solid=false;
            for(const range of ranges) {
              if (mid<range.lo || mid>range.hi) continue;
              if (range.inner) return false;
              solid=true;
            }
            return solid;
          });
          if (left===right) continue;
          const p=lerp(a,b,left?lo:hi), q=lerp(a,b,left?hi:lo);
          const low:Vec3=[p[0],elevation(current,p)+bottom,p[1]];
          const end:Vec3=[q[0],elevation(current,q)+bottom,q[1]];
          const key=[...low,...end].map(v=>Math.round(v*1e6)).join(',');
          if (emitted.has(key)) continue;
          emitted.add(key);
          this.mesh.quad(mat,low,[p[0],low[1]+top-bottom,p[1]],[q[0],end[1]+top-bottom,q[1]],end);
        }
      }
    }
  }
}
