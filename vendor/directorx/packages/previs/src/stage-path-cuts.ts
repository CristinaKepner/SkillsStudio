// Gap coordinates use control-point index plus fractional progress along its segment.
// This keeps holes attached when an object's transform or dimensions change.
import type { Vec3 } from "./types";
export type PathGap = [number, number];

export function mergePathGaps(ranges: PathGap[]): PathGap[] {
  const merged: PathGap[] = [];
  for (const [from,to] of [...ranges].sort((a,b) => a[0]-b[0])) {
    if (to <= from + 1e-6) continue;
    const last = merged.at(-1);
    if (last && from <= last[1]+1e-6) last[1] = Math.max(last[1],to);
    else merged.push([from,to]);
  }
  return merged;
}

export function remainingPathPieces(points: readonly Vec3[], gaps: readonly PathGap[]): Vec3[][] {
  const last = points.length-1;
  const point = (at: number): Vec3 => {
    const i = Math.min(last-1, Math.floor(at)), t = at-i;
    return points[i]!.map((v,axis) => v+(points[i+1]![axis]!-v)*t) as Vec3;
  };
  const pieces: Vec3[][] = [];
  let start = 0;
  for (const [from,to] of [...gaps,[last,last] as PathGap]) {
    if (from-start>1e-6) pieces.push([point(start),...points.slice(Math.floor(start)+1,Math.ceil(from)),point(from)]);
    start=to;
  }
  return pieces;
}

// Intersect an entire path segment with a swept circular brush analytically.
// Sparse input and wide tracks therefore have the same coverage as dense samples.
function capsule(a: Vec3,b: Vec3,c: Vec3,d: Vec3,r: number,vertical: number): PathGap[] {
  const x=a[0]-c[0], z=a[2]-c[2], u=b[0]-a[0], v=b[2]-a[2];
  const dx=d[0]-c[0], dz=d[2]-c[2], len=Math.hypot(dx,dz);
  if (Math.max(a[0],b[0])+r<Math.min(c[0],d[0]) || Math.min(a[0],b[0])-r>Math.max(c[0],d[0]) ||
      Math.max(a[2],b[2])+r<Math.min(c[2],d[2]) || Math.min(a[2],b[2])-r>Math.max(c[2],d[2])) return [];
  const ranges:PathGap[]=[];
  function slab(range:PathGap, offset:number, delta:number, lo:number, hi:number) {
    if (Math.abs(delta)<1e-12) return offset>=lo && offset<=hi;
    const t0=(lo-offset)/delta,t1=(hi-offset)/delta;
    range[0]=Math.max(range[0],Math.min(t0,t1)); range[1]=Math.min(range[1],Math.max(t0,t1));
    return range[1]>range[0];
  }
  function disk(end:Vec3) {
    const sx=a[0]-end[0],sz=a[2]-end[2],aa=u*u+v*v,bb=sx*u+sz*v,det=bb*bb-aa*(sx*sx+sz*sz-r*r);
    if (aa<1e-12 || det<=0) return;
    const gap:PathGap=[Math.max(0,(-bb-Math.sqrt(det))/aa),Math.min(1,(-bb+Math.sqrt(det))/aa)];
    if (gap[1]>gap[0] && slab(gap,a[1]-end[1],b[1]-a[1],-vertical,vertical)) ranges.push(gap);
  }
  disk(c);
  if (len>1e-9) {
    disk(d);
    const along=(x*dx+z*dz)/len, speed=(u*dx+v*dz)/len, rise=(d[1]-c[1])/len;
    const gap:PathGap=[0,1];
    if (slab(gap,along,speed,0,len) && slab(gap,(x*dz-z*dx)/len,(u*dz-v*dx)/len,-r,r) &&
      slab(gap,a[1]-c[1]-along*rise,b[1]-a[1]-speed*rise,-vertical,vertical)) ranges.push(gap);
  }
  return ranges;
}
export function pathCuts(points: readonly Vec3[], brush: readonly Vec3[], radius:number, vertical:number): PathGap[] {
  const minX=Math.min(...brush.map(p=>p[0]))-radius, maxX=Math.max(...brush.map(p=>p[0]))+radius;
  const minZ=Math.min(...brush.map(p=>p[2]))-radius, maxZ=Math.max(...brush.map(p=>p[2]))+radius;
  const ranges:PathGap[]=[];
  for(let i=1;i<points.length;i++) {
    const a=points[i-1]!, b=points[i]!;
    if (Math.max(a[0],b[0])<minX || Math.min(a[0],b[0])>maxX ||
        Math.max(a[2],b[2])<minZ || Math.min(a[2],b[2])>maxZ) continue;
    const segment:PathGap[]=[];
    for(let j=0;j<Math.max(1,brush.length-1);j++) {
      segment.push(...capsule(a,b,brush[j]!,brush[j+1]??brush[j]!,radius,vertical));
    }
    for (const [from,to] of mergePathGaps(segment)) ranges.push([i-1+from,i-1+to]);
  }
  return mergePathGaps(ranges);
}
