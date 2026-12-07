import * as THREE from "three";
import { getStagePathPreset, stagePathWorldPoints, type SceneDocument, type Vec3 } from "@dx/previs";
export type RoadHandleMode="move"|"height"|"width";
export interface RoadHandle {id:string; preset:string; point:Vec3; points:Vec3[]; index:number; width:number; baseWidth:number}

export function roadHandles(scene:SceneDocument,mode:RoadHandleMode) {
  const handles:RoadHandle[]=[];
  for(const object of scene.objects) {
    const path=object.stagePath;
    if(!path || getStagePathPreset(path.presetId)?.kind!=="road")continue;
    const points=stagePathWorldPoints(scene,object);
    if(!points)continue;
    for(let i=0;i<points.length-(mode==="width"?1:0);i++) {
      const a=points[i]!,b=points[i+1];
      const point=mode==="width"&&b ? a.map((v,j)=>(v+b[j]!)/2) as Vec3 : a;
      const width=path.widths&&mode==="width" ? (path.widths[i]!+path.widths[i+1]!)/2:path.width;
      handles.push({id:object.id,preset:path.presetId,point,points,index:i,baseWidth:path.width,width});
    }
  }
  return handles;
}
export function pickHandle(handles:RoadHandle[],camera:THREE.PerspectiveCamera,rect:DOMRect,x:number,y:number) {
  let closest:RoadHandle|undefined, distance=16, depth=Infinity;
  const projected=new THREE.Vector3();
  for(const h of handles){
    projected.fromArray(h.point).project(camera);
    if(Math.abs(projected.z)>1)continue;
    const d=Math.hypot(rect.left+(projected.x+1)*rect.width/2-x,rect.top+(1-projected.y)*rect.height/2-y);
    if(d<distance-.1 || Math.abs(d-distance)<.1 && projected.z<depth){
      distance=d;depth=projected.z;closest=h;
    }
  }
  return closest;
}
