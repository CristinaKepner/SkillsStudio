import type { RoadRow } from "./road-footprint";
import type { Vec3 } from "./types";
export type RoadStation = [control:number, centerDrop:number, leftDrop:number, rightDrop:number];
export interface RoadSupportSpan { kind:"bridge"|"wall"; stations:RoadStation[] }
export interface RoadSurface { ground(x:number,z:number):number|null; water(x:number,z:number):number|null }

export interface RoadSection extends RoadRow { coord:number }
export function widthAt(width:number,widths:readonly number[]|undefined,at:number) {
  if(!widths?.length)return width;
  const i=Math.min(widths.length-2,Math.floor(at)),t=at-i;
  return widths[i]!+(widths[i+1]!-widths[i]!)*t;
}
export function roadSectionAt(sections:RoadSection[], value:number, key:"coord"|"distance"):RoadSection {
  let lo=0,hi=sections.length-1;
  while(lo<hi){const mid=(lo+hi)>>>1;if(sections[mid]![key]<value)lo=mid+1;else hi=mid;}
  const b=sections[lo]!,a=sections[Math.max(0,lo-1)]!;
  const t=Math.max(0,Math.min(1,(value-a[key])/Math.max(1e-10,b[key]-a[key])));
  return { point:a.point.map((v,i)=>v+t*(b.point[i]!-v)) as Vec3, distance:a.distance+(b.distance-a.distance)*t,
    coord:a.coord+(b.coord-a.coord)*t,nx:a.nx+(b.nx-a.nx)*t,nz:a.nz+(b.nz-a.nz)*t,
    widthFactor:(a.widthFactor??1)+((b.widthFactor??1)-(a.widthFactor??1))*t };
}

/** Reference ground-fit stations and run thresholds, measured on the pre-edit surface. */
export function classifyRoadSupports(sections:RoadSection[],width:number,surface:RoadSurface,upScale=1,widths?:number[]):RoadSupportSpan[] {
  const length=sections.at(-1)!.distance, steps=Math.max(1,Math.min(1023,Math.ceil(length/2))), spacing=length/steps;
  const samples=Array.from({length:steps+1},(_,i)=>{
    const s=roadSectionAt(sections,i*spacing,"distance"),[x,y,z]=s.point;
    const g=surface.ground(x,z),water=surface.water(x,z);
    const wet=water!==null && (g===null || water>g+.015);
    if (g===null && !wet) return {kind:"ground",row:[s.coord,0,0,0] as RoadStation,wet};
    const w=widthAt(width,widths,s.coord),drop=y-(g??water!), dx=s.nx*w/2,dz=s.nz*w/2;
    const l=surface.ground(x-dx,z-dz)??g??water!, r=surface.ground(x+dx,z+dz)??g??water!;
    const row:RoadStation=[s.coord,drop/upScale,(y-l)/upScale,(y-r)/upScale];
    const kind=wet || drop>6 ? "bridge" : Math.abs(drop)>=4 ? "wall" : "ground";
    return {kind,wet,row};
  });
  const runs=(kind:string)=>{
    const ranges:[number,number][]=[];
    for(let i=0;i<samples.length;i++){
      if(samples[i]!.kind!==kind)continue;
      const start=i;while(i+1<samples.length&&samples[i+1]!.kind===kind)i++;
      ranges.push([start,i]);
    }
    return ranges;
  };
  const runLength=(a:number,b:number)=>(b-a+(a? .5:0)+(b<steps?.5:0))*spacing;
  for(const [a,b] of runs("bridge")) {
    if(runLength(a,b)>=10 || samples.slice(a,b+1).some(s=>s.wet))continue;
    for(let i=a;i<=b;i++) samples[i]!.kind="wall";
  }
  const spans:RoadSupportSpan[]=[];
  for(const kind of ["bridge","wall"] as const)for(const [a,b] of runs(kind)) {
    if(kind==="wall" && runLength(a,b)<4)continue;
    const stations=samples.slice(a,b+1).map(s=>s.row);
    if(a>0)stations.unshift(midStation(samples[a-1]!.row,samples[a]!.row));
    if(b<steps)stations.push(midStation(samples[b]!.row,samples[b+1]!.row));
    if(stations.length>1)spans.push({kind,stations});
  }
  return spans;
}
function midStation(a:RoadStation,b:RoadStation):RoadStation {
  return a.map((v,i)=>(v+b[i]!)/2) as RoadStation;
}
export function supportStationAt(rows:RoadStation[],coord:number):RoadStation {
  const i=rows.findIndex(s=>s[0]>=coord);
  if(i<=0)return i<0 ? rows.at(-1)! : rows[0]!;
  const a=rows[i-1]!,b=rows[i]!,t=(coord-a[0])/(b[0]-a[0]);
  return a.map((v,j)=>v+t*(b[j]!-v)) as RoadStation;
}
