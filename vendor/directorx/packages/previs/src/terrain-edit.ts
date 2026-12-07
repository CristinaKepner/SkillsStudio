import { carvedWaterBed, createWaterFootprint, drawableWaterArea, isWaterProfile, waterElevation, waterProfiles, type WaterProfile } from "./terrain-water-profile";
import { TERRAIN_STARTERS, starterColor, starterHeightField, type TerrainStarter } from "./terrain-starters";
import { MAX_STAGE_PATH_POINTS, getStagePathPreset } from "./stage-path";
import { plantMixPrefabIds } from "./terrain-plant-mixes";
import { paintTerrain } from "./terrain-paint";
import type { StageMeshAsset, StageMeshData } from "./mesh-assets";
import type { PropMaterial } from "./prop-library";
import type { SceneDocument, StageObject, Transform, Vec3 } from "./types";
import { bakeTerrainMesh, inTerrainBounds, normalized, objectTerrainBounds, overlapTerrainBounds, readTerrainGrid, sampleTerrainGrid, type TerrainBounds, type TerrainGrid } from "./terrain-grid";
import { isTerrainLandform, createLandformBrush, lakeSettingsFor, type TerrainLandform } from "./terrain-landforms";

export const TERRAIN_MODES = ["draw-path", "erase-path", "roadbed", "plant-mix", "place-preset", "landform", "raise", "lower", "smooth", "flatten", "level", "plateau", "ramp", "ridge", "terrace", "cliff", "noise", "slope", "paint", "water", "erase-water", "create", "scatter", "erase-scatter"] as const;
export type TerrainMode = typeof TERRAIN_MODES[number];
/** One completed stroke; points are world-space contacts, not screen pixels. */
export interface TerrainStroke {
  mode: TerrainMode;
  landform?: TerrainLandform;
  prefabId?: string;
  pathWidth?: number;
  fitRoadbed?: boolean;
  roadOffset?: number;
  freeRoad?: [number,number][];
  retainRoad?:[number,number][];
  moveControl?: number;
  segmentWidth?: number;
  roadWidths?:number[];
  openWalls?: boolean;
  starter?: TerrainStarter;
  relief?: number;
  sculptArea?: boolean;
  wallHeight?: number;
  pathObjectId?: string;
  plantMix?: string;
  waterProfile?: WaterProfile;
  waterArea?: boolean;
  /** Include preset-specific rocks and vegetation in this stroke. */
  companions?: boolean;
  points: Vec3[];
  diameter: number;
  strength: number;
  falloff?: number;
  targetHeight?: number;
  material?: PropMaterial;
  seed?: number;
  stepHeight?: number;
  sourceObjectId?: string;
  spacing?: number;
  variation?: number;
}
export interface TerrainReplacement {
  objectId: string; assetId: string; expectedHash: string;
  mesh: StageMeshData; size: Vec3; transform: Transform;
}
export interface TerrainAddition {
  object: StageObject; assetId: string; mesh: StageMeshData;
  terrain: { kind: "ground" | "water"; groupId: string };
}
export interface TerrainEditResult {
  replacements: TerrainReplacement[];
  additions: TerrainAddition[];
  removals: string[];
  warnings: string[];
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const fail = (reason: string): never => { throw new Error(`terrain-edit:${reason}`); };
const inRange = (v: unknown, min: number, max: number) => finite(v) && v >= min && v <= max;
/** Some imported stage surfaces have no single editable height at a world X/Z point. */
export function unsupportedRoadbed(error:unknown) {
  return error instanceof Error && /^terrain-edit:(overlapping-ground|incompatible-tile-grid|tile-size|source-resolution-limit|incomplete-height-surface)$/.test(error.message);
}
export function validateTerrainStroke(value: unknown): asserts value is TerrainStroke {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("invalid-stroke");
  const s = value as TerrainStroke;
  if (Object.keys(s).some(k => !["mode", "roadOffset","freeRoad","retainRoad","moveControl","segmentWidth","roadWidths","fitRoadbed", "openWalls", "starter", "relief", "sculptArea", "plantMix", "landform", "prefabId", "pathWidth", "wallHeight", "pathObjectId", "waterProfile", "waterArea", "companions", "points", "diameter", "strength", "falloff", "targetHeight", "material", "seed", "stepHeight", "sourceObjectId", "spacing", "variation"].includes(k))) fail("unknown-field");
  if(s.segmentWidth!==undefined && (s.mode!=="draw-path" || s.moveControl===undefined || s.moveControl>=s.points.length-1 || !inRange(s.segmentWidth,.5,64))) fail("invalid-segment-width");
  if(s.roadWidths!==undefined && (s.mode!=="roadbed" || !Array.isArray(s.roadWidths) || s.roadWidths.length!==s.points.length ||
    s.roadWidths.some(w=>!inRange(w,.001,160)))) fail("invalid-road-width-profile");
  if (s.roadOffset!==undefined && (s.mode!=="draw-path" || !inRange(s.roadOffset,-12,60))) fail("invalid-road-offset");
  if(s.moveControl!==undefined && (s.mode!=="draw-path" || !s.pathObjectId || !Number.isInteger(s.moveControl) ||
    !inRange(s.moveControl,0,s.points.length-1)))fail("invalid-path-control");
  for(const ranges of [s.freeRoad,s.retainRoad])if(ranges!==undefined && (s.mode!=="roadbed" || !Array.isArray(ranges) || ranges.length>512 ||
    ranges.some(r=>!Array.isArray(r)||r.length!==2||!inRange(r[0],0,1e8)||!inRange(r[1],r[0],1e8))))fail("invalid-road-spans");
  for (const key of ["fitRoadbed","openWalls"] as const) {
    if (s[key] !== undefined && (typeof s[key] !== "boolean" || s.mode !== "draw-path")) fail("invalid-path-option");
  }
  if (s.starter !== undefined && (s.mode !== "create" || !TERRAIN_STARTERS.some(p=>p.id===s.starter))) fail("invalid-starter");
  if (s.relief !== undefined && (s.mode !== "create" || !inRange(s.relief,0,60))) fail("invalid-relief");
  if (s.sculptArea !== undefined && (typeof s.sculptArea !== "boolean" || !["plateau","lower"].includes(s.mode))) fail("invalid-sculpt-area");
  if (s.companions !== undefined && typeof s.companions !== "boolean") fail("invalid-companions");
  if (s.mode === "plant-mix" ? typeof s.plantMix !== "string" || !plantMixPrefabIds(s.plantMix).length : s.plantMix !== undefined) fail("invalid-plant-mix");
  if (!TERRAIN_MODES.includes(s.mode)) fail("unknown-mode");
  if (!Array.isArray(s.points) || !s.points.length || s.points.length > 512 || s.points.some(p => !Array.isArray(p) || p.length !== 3 || p.some(v => !inRange(v, -100_000, 100_000)))) fail("invalid-points");
  if (s.waterProfile !== undefined && (s.mode !== "water" || !isWaterProfile(s.waterProfile))) fail("invalid-water-profile");
  if (s.waterArea !== undefined && (typeof s.waterArea !== "boolean" || (s.mode !== "water" && s.mode !== "erase-water"))) fail("invalid-water-area");
  if (s.waterArea && !drawableWaterArea(s.points)) fail("water-area-needs-outline");
  if (s.mode === "draw-path") {
    const preset = typeof s.prefabId === "string" ? getStagePathPreset(s.prefabId) : undefined;
    if (!preset || s.points.length > MAX_STAGE_PATH_POINTS) fail("invalid-path-preset-or-points");
    const wall = preset!.kind === "wall";
    if (s.pathWidth !== undefined && !inRange(s.pathWidth, wall ? .1 : .5, wall ? 5 : 64) ||
      s.wallHeight !== undefined && (!wall || !inRange(s.wallHeight, .2, 12))) fail("invalid-path-dimensions");
    if (s.pathObjectId !== undefined && (typeof s.pathObjectId !== "string" || !s.pathObjectId.length || s.pathObjectId.length > 128)) fail("invalid-path-object");
  } else {
    if (s.pathWidth !== undefined || s.wallHeight !== undefined || s.pathObjectId !== undefined) fail("unexpected-path-parameters");
    if (s.mode === "place-preset" ? typeof s.prefabId !== "string" || !/^[a-z0-9][a-z0-9_/-]{0,127}$/.test(s.prefabId) || s.points.length !== 1 : s.prefabId !== undefined) fail("invalid-prefab");
  }
  if (s.mode === "landform" ? !isTerrainLandform(s.landform) || (lakeSettingsFor(s.landform) && s.points.length !== 1) : s.landform !== undefined) fail("invalid-landform");
  if (!inRange(s.diameter, s.mode === "draw-path" ? .1 : .5, s.mode === "create" ? 512 : 160) || !inRange(s.strength, 0, 1)) fail("brush-range");
  if (s.falloff !== undefined && !inRange(s.falloff, 0, 1) || s.targetHeight !== undefined && !inRange(s.targetHeight, -10_000, 10_000) ||
    s.stepHeight !== undefined && !inRange(s.stepHeight, .05, 100) || s.seed !== undefined && (!Number.isSafeInteger(s.seed) || s.seed < 0 || s.seed > 0xffffffff)) fail("parameter-range");
  if (s.mode === "level" && s.targetHeight === undefined) fail("target-height-required");
  if (s.sourceObjectId !== undefined && (typeof s.sourceObjectId !== "string" || !s.sourceObjectId.length || s.sourceObjectId.length > 128) ||
    s.spacing !== undefined && !inRange(s.spacing, .25, 100) || s.variation !== undefined && !inRange(s.variation, 0, 1)) fail("scatter-parameters");
  if (s.mode === "scatter" && !s.sourceObjectId) fail("scatter-source-required");
  if (s.material !== undefined) {
    const m = s.material;
    if (!m || typeof m !== "object" || Array.isArray(m) || Object.keys(m).some(k => !["name", "color", "roughness", "metalness", "opacity", "clearcoat", "clearcoatRoughness", "depthBias", "flatShading"].includes(k)) ||
      typeof m.name !== "string" || m.name.length > 256 || !Array.isArray(m.color) || m.color.length !== 3 ||
      [...m.color, m.roughness, m.metalness, m.opacity, m.clearcoat, m.clearcoatRoughness].some(v => !inRange(v, 0, 1)) ||
      m.depthBias !== undefined && !inRange(m.depthBias, -8, 8) ||
      m.flatShading !== undefined && typeof m.flatShading !== "boolean") fail("invalid-material");
  }
  if (s.mode === "paint" && !s.material) fail("material-required");
}

export function terrainObjectKind(scene: SceneDocument, object: StageObject): "terrain" | "water" | null {
  return terrainAssetKind(scene.meshAssets?.find(a => a.id === object.assetId));
}
export function isProtectedStageObject(scene: SceneDocument, object: StageObject): boolean {
  return object.kind === "ground" || !!(object.stagePath || object.terrainScatter || object.terrainCompanion || terrainObjectKind(scene, object));
}

export function isDirectorModelingProp(scene: SceneDocument, object: StageObject): boolean {
  return ["box", "sphere", "cylinder"].includes(object.kind) && !isProtectedStageObject(scene, object);
}

export function terrainAssetKind(asset?: StageMeshAsset): "terrain" | "water" | null {
  if (!asset) return null;
  if (asset.terrain) return asset.terrain.kind === "water" ? "water" : "terrain";
  if (!asset.source?.startsWith("Cinemap archive / ")) return null;
  return /^cinemap-terrain-terrain-/.test(asset.id) ? "terrain" : /^cinemap-terrain-water-/.test(asset.id) ? "water" : null;
}
export function terrainEditableObject(object: StageObject): boolean {
  return object.kind === "box" && !object.parentId && !object.binding && !object.keyframes.length && !object.action && !object.actionEvents?.length &&
    object.transform.rotation.every(v => Math.abs(v) < 1e-8) && (!object.transform.shear || object.transform.shear.every(v => Math.abs(v) < 1e-8)) &&
    object.transform.scale.every(v => v > 0) && object.size.every(v => v > 0);
}

const baseMaterial: PropMaterial = { name: "Ground", color: [.48,.54,.45], roughness: .95, metalness:0, opacity:1, clearcoat:0, clearcoatRoughness:0 };
const waterMaterial: PropMaterial = { name: "Water", color:[.24,.48,.57],roughness:.25,metalness:0,opacity:.85,clearcoat:.5,clearcoatRoughness:.2 };
const empty = (): TerrainEditResult => ({replacements:[],additions:[],removals:[],warnings:[]});
const clamp = (v:number,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
export function terrainStrokeBounds(stroke: TerrainStroke, padding = 0): TerrainBounds {
  const r=(stroke.waterArea ? 0 : stroke.diameter/2)+padding;
  return {minX:Math.min(...stroke.points.map(p=>p[0]))-r,maxX:Math.max(...stroke.points.map(p=>p[0]))+r,
    minZ:Math.min(...stroke.points.map(p=>p[2]))-r,maxZ:Math.max(...stroke.points.map(p=>p[2]))+r};
}
/** The nearest path contact makes the result independent of pointer event frequency. */
export function terrainStrokeContact(stroke:TerrainStroke,x:number,z:number):{distance:number;height:number;signed:number;along:number;control:number} {
  const first=stroke.points[0]!;
  let arc=0;
  let answer={control:0,along:0,distance:Math.hypot(x-first[0],z-first[2]),height:first[1],signed:x-first[0]};
  for(let i=1;i<stroke.points.length;i++) {
    const a=stroke.points[i-1]!,b=stroke.points[i]!,dx=b[0]-a[0],dz=b[2]-a[2],len=dx*dx+dz*dz;
    const t=len>1e-12?clamp(((x-a[0])*dx+(z-a[2])*dz)/len):0;
    const xx=a[0]+dx*t,zz=a[2]+dz*t,d=Math.hypot(x-xx,z-zz);
    if(d<answer.distance) answer={control:i-1+t,along:arc+t*Math.sqrt(len),distance:d,height:a[1]+(b[1]-a[1])*t,signed:len>1e-12?((x-xx)*dz-(z-zz)*dx)/Math.sqrt(len):x-xx};
    arc+=Math.sqrt(len);
  }
  return answer;
}
export function terrainStrokeWeight(stroke:TerrainStroke,x:number,z:number):number {
  const r=stroke.diameter/2,d=terrainStrokeContact(stroke,x,z).distance;
  if(d>=r) return 0;
  const width=r*(stroke.falloff??.65);
  if(width<1e-8) return 1;
  const t=clamp((r-d)/width);return t*t*(3-2*t);
}
function terrainSources(scene:SceneDocument,meshes:ReadonlyMap<string,StageMeshData>) {
  const sources=scene.objects.filter(o=>terrainObjectKind(scene,o)==="terrain" && o.visible && terrainEditableObject(o)).map(object=>{
    const mesh=meshes.get(object.assetId!); if(!mesh) fail("mesh-not-loaded");
    return {object,mesh,bounds:objectTerrainBounds(object),grid:undefined as TerrainGrid|undefined};
  });
  const grid=(source:typeof sources[number])=>source.grid??=(readTerrainGrid(source.object,source.mesh!));
  const sample=(x:number,z:number):number|null=>{
    const source=sources.find(s=>inTerrainBounds(s.bounds,x,z));return source?sampleTerrainGrid(grid(source),x,z):null;
  };
  return {sources,grid,sample};
}
export function createTerrainHeightSampler(scene:SceneDocument,meshes:ReadonlyMap<string,StageMeshData>):(x:number,z:number)=>number|null {
  return terrainSources(scene,meshes).sample;
}
function heightFunction(stroke:TerrainStroke,sample:(x:number,z:number)=>number|null, footprint?: ReturnType<typeof createWaterFootprint>) {
  const radius=stroke.diameter/2, first=stroke.points[0]!, target=stroke.targetHeight??first[1], amount=Math.max(.1,radius*.18)*stroke.strength;
  const landform = stroke.landform && createLandformBrush(stroke.landform,stroke.points,radius);
  const outline=stroke.sculptArea && createWaterFootprint({...stroke,waterArea:true});
  const cache=new Map<string,number>();
  return (x:number,z:number):number|null=>{
    const source=sample(x,z);if(source===null) return null;
    const key=`${x.toFixed(7)}:${z.toFixed(7)}`, found=cache.get(key);if(found!==undefined)return found;
    if (footprint) {
      const h = carvedWaterBed(stroke, footprint(x,z), source);
      if (!Number.isFinite(h) || Math.abs(h) > 10_000) fail("height-range");
      cache.set(key,h);
      return h;
    }
    let w=terrainStrokeWeight(stroke,x,z);
    if (outline) {
      const t=clamp(1-Math.max(0,outline(x,z).signedDistance)/Math.max(.1,radius*(stroke.falloff??.65)));
      w=t*t*(3-2*t);
    }
    if(!w || !stroke.strength)return source;
    let h=source;
    if(landform) h+=landform(x,z);
    else if(stroke.mode==="roadbed") {
      const contact=terrainStrokeContact(stroke,x,z);
      if(stroke.freeRoad?.some(([a,b])=>contact.along>=a-1e-6 && contact.along<=b+1e-6))return source;
      const retaining=stroke.retainRoad?.some(([a,b])=>contact.along>=a-1e-6 && contact.along<=b+1e-6);
      let width=stroke.diameter*(1-(stroke.falloff??.65));
      if(stroke.roadWidths) {
        const i=Math.min(stroke.roadWidths.length-2,Math.floor(contact.control));
        width=stroke.roadWidths[i]!+(stroke.roadWidths[i+1]!-stroke.roadWidths[i]!)*(contact.control-i);
      }
      if(stroke.roadWidths || retaining) {
        const shoulder=retaining ? Math.min(.42,width*.07) : Math.max(.75,Math.min(4,width*.25)),t=clamp((width/2+shoulder-contact.distance)/shoulder);
        w=t*t*(3-2*t);
      }
      h+=(contact.height-h)*w;
    }
    else if(stroke.mode==="raise") h+=amount*w;
    else if(stroke.mode==="lower") h += (stroke.sculptArea ? Math.min(0,first[1]-amount-source) : -amount)*w;
    else if(stroke.mode==="flatten"||stroke.mode==="level") h+=(target-h)*stroke.strength*w;
    else if(stroke.mode==="plateau") h+=(Math.max(source,stroke.targetHeight??first[1]+amount)-h)*w;
    else if(stroke.mode==="ramp") {
      const end=stroke.points.at(-1)!,dx=end[0]-first[0],dz=end[2]-first[2],len=dx*dx+dz*dz;
      const t=len>1e-9?clamp(((x-first[0])*dx+(z-first[2])*dz)/len):0;
      h+=(first[1]+((stroke.targetHeight??end[1])-first[1])*t-h)*stroke.strength*w;
    } else if(stroke.mode==="smooth") {
      const step=Math.max(.5,Math.min(4,radius*.2));let total=source*4,weight=4;
      for(const [dx,dz] of [[-step,0],[step,0],[0,-step],[0,step],[-step,-step],[-step,step],[step,-step],[step,step]]) {
        const v=sample(x+dx!,z+dz!);if(v!==null){total+=v;weight++;}
      }
      h+=(total/weight-h)*stroke.strength*w;
    } else if(stroke.mode==="ridge") h+=amount*1.5*w*Math.pow(1-terrainStrokeContact(stroke,x,z).distance/radius,.7);
    else if(stroke.mode==="terrace") {const step=stroke.stepHeight??1;h+=(Math.round((h-target)/step)*step+target-h)*stroke.strength*w;}
    else if(stroke.mode==="cliff") h+=amount*w*(terrainStrokeContact(stroke,x,z).signed>=0?1:-1);
    else if(stroke.mode==="slope") h+=(h-target)*(stroke.strength*2-.5)*w;
    else if(stroke.mode==="noise") {
      const k=(stroke.seed??1)*.017,frequency=1/Math.max(1,radius*.3);
      const n=(Math.sin(x*frequency+k)*Math.cos(z*frequency-k)+.5*Math.sin((x+z)*frequency*2+k)) /1.5;
      h+=amount*w*n;
    }
    if(!Number.isFinite(h)||Math.abs(h)>10000)fail("height-range");cache.set(key,h);return h;
  };
}
function addFace(groups:Map<number,number[]>,material:number,...indices:number[]) {
  let list=groups.get(material);if(!list){list=[];groups.set(material,list);}for(const i of indices)list.push(i);
}
function replacement(scene:SceneDocument,object:StageObject,mesh:StageMeshData,size:Vec3,transform:Transform):TerrainReplacement {
  return {objectId:object.id,assetId:object.assetId!,expectedHash:scene.meshAssets!.find(a=>a.id===object.assetId)!.hash,mesh,size,transform};
}
function uniquePrefix(scene:SceneDocument,kind:string,seed:number):string {
  const ids=new Set([...scene.objects.map(o=>o.id),...(scene.meshAssets??[]).map(a=>a.id)]);let n=1;
  while([...ids].some(id=>id.startsWith(`terrain-edit-${kind}-${seed}-${n}-`)))n++;
  return `terrain-edit-${kind}-${seed}-${n}`;
}
function appendNew(result:TerrainEditResult,prefix:string,index:number,baked:ReturnType<typeof bakeTerrainMesh>,kind:"ground"|"water", title?:string) {
  const assetId=`${prefix}-${index}`, name=`${title ?? (kind==="ground"?"地形":"水面")} ${index+1}`;
  result.additions.push({assetId,mesh:baked.mesh,terrain:{kind,groupId:prefix},object:{id:`${assetId}-object`,name,kind:"box",assetId,
    size:baked.size,transform:baked.transform,visible:true,collision:kind==="ground",keyframes:[]}});
}

function createFlat(scene:SceneDocument,stroke:TerrainStroke):TerrainEditResult {
  const result=empty(),center=stroke.points[0]!,size=stroke.diameter,level=stroke.targetHeight??center[1],prefix=uniquePrefix(scene,"ground",stroke.seed??1);
  const source:StageMeshData={format:"moss.stage-mesh/1",positions:[],indices:[],groups:[],materials:[stroke.material??(stroke.starter ? {...baseMaterial,color:starterColor(stroke.starter)} : baseMaterial)]};
  const height=starterHeightField(stroke);
  let count=0;
  for(let z0=-size/2;z0<size/2-1e-8;z0+=64)for(let x0=-size/2;x0<size/2-1e-8;x0+=64) {
    const width=Math.min(64,size/2-x0),depth=Math.min(64,size/2-z0),nx=Math.ceil(width/.5),nz=Math.ceil(depth/.5),positions:number[]=[],normals:number[]=[],faces=new Map<number,number[]>();
    for(let z=0;z<=nz;z++)for(let x=0;x<=nx;x++) {
      const wx=center[0]+x0+x*width/nx,wz=center[2]+z0+z*depth/nz;
      positions.push(wx,height(wx,wz),wz);
      normals.push(...normalized(height(wx-.25,wz)-height(wx+.25,wz),.5,height(wx,wz-.25)-height(wx,wz+.25)));
    }
    for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){const a=z*(nx+1)+x;addFace(faces,0,a,a+nx+1,a+1,a+1,a+nx+1,a+nx+2);}
    appendNew(result,prefix,count++,bakeTerrainMesh(positions,normals,faces,source),"ground");
  }
  if (stroke.starter==="basin" && stroke.relief!==0) {
    const lake:TerrainStroke={mode:"water",points:[center],diameter:size*.82,targetHeight:level-.04,strength:1,seed:stroke.seed};
    result.additions.push(...editWater(scene,new Map(),lake,height,false).additions);
  }
  return result;
}

export function computeTerrainEdit(scene:SceneDocument,meshes:ReadonlyMap<string,StageMeshData>,stroke:TerrainStroke):TerrainEditResult {
  validateTerrainStroke(stroke);
  if(!stroke.strength || stroke.mode === "plant-mix")return empty();
  if(stroke.mode==="draw-path" || stroke.mode==="place-preset")fail("prefab-uses-object-editor");
  if(stroke.mode==="create")return createFlat(scene,stroke);
  if(stroke.mode==="scatter"||stroke.mode==="erase-scatter")fail("scatter-uses-object-editor");
  const result=empty(),bounds=terrainStrokeBounds(stroke,1),data=terrainSources(scene,meshes);
  const relevant=data.sources.filter(s=>overlapTerrainBounds(s.bounds,bounds));
  if(!relevant.length && stroke.mode==="roadbed")return result;
  if(!relevant.length)fail("no-editable-ground");
  if(relevant.length>128)fail("too-many-tiles");
  // A height surface has only one Y for each XZ. Never project one overlapping
  // terrain object onto another because it happened to occur first in the scene.
  for(let i=0;i<relevant.length;i++)for(let j=i+1;j<relevant.length;j++) {
    const a=relevant[i]!.bounds,b=relevant[j]!.bounds;
    if(Math.min(a.maxX,b.maxX)-Math.max(a.minX,b.minX)>1e-6&&Math.min(a.maxZ,b.maxZ)-Math.max(a.minZ,b.minZ)>1e-6)fail("overlapping-ground");
  }
  if((stroke.mode==="water" && !stroke.waterProfile)||stroke.mode==="erase-water")return editWater(scene,meshes,stroke,data.sample);
  if (stroke.mode === "paint") {
    const area = terrainStrokeBounds(stroke);
    for (const source of relevant) {
      const mesh = paintTerrain(source.mesh!, source.bounds, stroke, area);
      if (mesh) result.replacements.push(replacement(scene, source.object, mesh, source.object.size, source.object.transform));
    }
    return result;
  }
  const footprint = stroke.waterProfile ? createWaterFootprint(stroke) : undefined;
  const height=heightFunction(stroke,data.sample,footprint);
  const water = lakeSettingsFor(stroke.landform);
  // Clip a new lake against the actual triangles saved to the scene. At small
  // diameters their linear interpolation can differ from the analytic profile.
  const lakeGround: TerrainGrid[] = [];
  // One world-space derivative interval for the complete stroke keeps shading
  // continuous even when adjacent tiles have different grid resolutions/scales.
  const normalStep=Math.min(...relevant.map(source=>{const g=data.grid(source);return Math.min(g.dx,g.dz)/2;}));
  for(let i=0;i<relevant.length;i++)for(let j=i+1;j<relevant.length;j++) {
    const a=data.grid(relevant[i]!),b=data.grid(relevant[j]!);
    const compatible=(stepA:number,stepB:number,originA:number,originB:number)=>Math.abs(stepA-stepB)<1e-6&&Math.abs((originA-originB)/stepA-Math.round((originA-originB)/stepA))<1e-6;
    // Scaled tiles can form T-junctions. Reject incompatible shared edges rather
    // than emitting cracks or resampling away original detail outside the stroke.
    if((Math.abs(a.maxX-b.minX)<1e-6||Math.abs(b.maxX-a.minX)<1e-6)&&Math.min(a.maxZ,b.maxZ)-Math.max(a.minZ,b.minZ)>1e-6&&!compatible(a.dz,b.dz,a.minZ,b.minZ) ||
      (Math.abs(a.maxZ-b.minZ)<1e-6||Math.abs(b.maxZ-a.minZ)<1e-6)&&Math.min(a.maxX,b.maxX)-Math.max(a.minX,b.minX)>1e-6&&!compatible(a.dx,b.dx,a.minX,b.minX))fail("incompatible-tile-grid");
  }
  for(const source of relevant) {
    const g=data.grid(source),positions:number[]=[],normals:number[]=[],faces=new Map<number,number[]>();
    const savedHeights = water || footprint ? new Float64Array(g.heights.length) : undefined;
    if (savedHeights) lakeGround.push({ ...g, heights: savedHeights });
    let changed=false;
    for(let row=0;row<=g.nz;row++)for(let col=0;col<=g.nx;col++) {
      const x=g.minX+col*g.dx,z=g.minZ+row*g.dz,i=row*(g.nx+1)+col,y=height(x,z)!;
      if (savedHeights) savedHeights[i] = y;
      changed ||= Math.abs(y-g.heights[i]!)>1e-10;positions.push(x,y,z);
      const edgeDistance = footprint ? footprint(x,z).signedDistance : terrainStrokeContact(stroke,x,z).distance - stroke.diameter/2;
      const influence=edgeDistance<Math.max(g.dx,g.dz);
      if(influence) {
        const e=normalStep,l=height(x-e,z),r=height(x+e,z),t=height(x,z-e),b=height(x,z+e);
        const dx=l!==null&&r!==null?(r-l)/(2*e):r!==null?(r-y)/e:l!==null?(y-l)/e:0;
        const dz=t!==null&&b!==null?(b-t)/(2*e):b!==null?(b-y)/e:t!==null?(y-t)/e:0;
        const normal=normalized(-dx,1,-dz);
        changed ||= normal.some((v,axis)=>Math.abs(v-g.normals[i*3+axis]!)>1e-10);
        normals.push(...normal);
      } else normals.push(g.normals[i*3]!,g.normals[i*3+1]!,g.normals[i*3+2]!);
    }
    for(let row=0;row<g.nz;row++)for(let col=0;col<g.nx;col++)for(let half=0;half<2;half++) {
      const a=row*(g.nx+1)+col,material=g.materials[(row*g.nx+col)*2+half]!;
      addFace(faces,material,...(half===0?[a,a+g.nx+1,a+1]:[a+1,a+g.nx+1,a+g.nx+2]));
    }
    if(!changed)continue;
    const baked=bakeTerrainMesh(positions,normals,faces,g.source);
    result.replacements.push(replacement(scene,source.object,baked.mesh,baked.size,baked.transform));
  }
  if(result.replacements.length || footprint) {
    const lake = water ? { ...stroke, mode: "water" as const, diameter: stroke.diameter * water.footprint,
      targetHeight: stroke.targetHeight ?? stroke.points[0]![1] + stroke.diameter * water.waterline / 2 } : footprint ? stroke : undefined;
    const waters=clipExistingWater(scene,meshes,stroke,p=>{
      if (footprint) return footprint(p[0],p[2]).signedDistance;
      const contact=terrainStrokeContact(stroke,p[0],p[2]);
      if(stroke.freeRoad?.some(([a,b])=>contact.along>=a-1e-6 && contact.along<=b+1e-6))return 1;
      const distance=contact.distance;
      const shoreline=Math.max(distance-stroke.diameter/2,p[1]-(height(p[0],p[2])??-10000)-.02);
      return lake ? Math.min(shoreline, distance - lake.diameter / 2) : shoreline;
    });
    result.replacements.push(...waters.replacements);result.removals.push(...waters.removals);
    if (lake) {
      const ground = (x: number, z: number) => {
        const grid = lakeGround.find(g => inTerrainBounds(g, x, z));
        return grid ? sampleTerrainGrid(grid, x, z) : null;
      };
      result.additions.push(...editWater(scene, meshes, lake, ground, false).additions);
    }
    if(waters.replacements.length||waters.removals.length)result.warnings.push("Existing water is clipped to the edited shore; uncaptured water regions are not inferred.");
  }
  return result;
}

// Water editing works on explicit visible surfaces. The original hidden water mask is unavailable.
function clipExistingWater(scene:SceneDocument,meshes:ReadonlyMap<string,StageMeshData>,stroke:TerrainStroke,visible:(p:Vec3)=>number):TerrainEditResult {
  const result=empty(),bounds=terrainStrokeBounds(stroke),maxEdge=Math.min(1,stroke.diameter/4);
  for(const o of scene.objects.filter(o=>terrainObjectKind(scene,o)==="water"&&o.visible&&terrainEditableObject(o)&&overlapTerrainBounds(objectTerrainBounds(o),bounds))) {
    const mesh=meshes.get(o.assetId!);if(!mesh)fail("mesh-not-loaded");
    const positions:number[]=[],normals:number[]=[],faces=new Map<number,number[]>(),unique=new Map<string,number>();let changed=false,group=0;
    const emit=(points:Vec3[],material:number)=>{
      const ids=points.map(p=>{const key=p.map(v=>v.toFixed(8)).join(":");let i=unique.get(key);if(i===undefined){i=positions.length/3;unique.set(key,i);positions.push(...p);normals.push(0,1,0);}return i;});
      for(let i=1;i<ids.length-1;i++)addFace(faces,material,ids[0]!,ids[i]!,ids[i+1]!);
    };
    const process=(points:Vec3[],material:number,depth=0)=>{
      const box={minX:Math.min(...points.map(p=>p[0])),maxX:Math.max(...points.map(p=>p[0])),minZ:Math.min(...points.map(p=>p[2])),maxZ:Math.max(...points.map(p=>p[2]))};
      if(!overlapTerrainBounds(box,bounds)){emit(points,material);return;}
      const edge=Math.max(...points.map((p,i)=>Math.hypot(p[0]-points[(i+1)%3]![0],p[2]-points[(i+1)%3]![2])));
      if(edge>maxEdge&&depth<10) {
        const [a,b,c]=points as [Vec3,Vec3,Vec3],mid=(p:Vec3,q:Vec3)=>p.map((v,i)=>(v+q[i]!)/2) as Vec3,ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);
        for(const t of [[a,ab,ca],[ab,b,bc],[ca,bc,c],[ab,bc,ca]])process(t,material,depth+1);return;
      }
      const values=points.map(visible);if(values.every(v=>v>0)){emit(points,material);return;}
      changed=true;const clipped:Vec3[]=[];
      for(let i=0;i<3;i++) {
        const p=points[i]!,q=points[(i+2)%3]!,a=values[i]!,b=values[(i+2)%3]!;
        if((a>0)!==(b>0)){const t=b/(b-a);clipped.push(q.map((v,k)=>v+(p[k]!-v)*t) as Vec3);}if(a>0)clipped.push(p);
      }
      if(clipped.length>=3)emit(clipped,material);
    };
    for(let t=0;t<mesh!.indices.length;t+=3) {
      while(group+1<mesh!.groups.length&&t>=mesh!.groups[group]!.start+mesh!.groups[group]!.count)group++;
      const p=mesh!.indices.slice(t,t+3).map(i=>[0,1,2].map(a=>mesh!.positions[i*3+a]!*o.size[a]!*o.transform.scale[a]!+o.transform.position[a]!) as Vec3);
      process(p,mesh!.groups[group]!.materialIndex);
      if(positions.length>900_000)fail("water-detail-limit");
    }
    if(!changed)continue;
    if(!positions.length)result.removals.push(o.id);
    else {const baked=bakeTerrainMesh(positions,normals,faces,mesh!);result.replacements.push(replacement(scene,o,baked.mesh,baked.size,baked.transform));}
  }
  return result;
}
function editWater(scene:SceneDocument,meshes:ReadonlyMap<string,StageMeshData>,stroke:TerrainStroke,sample:(x:number,z:number)=>number|null,replaceExisting=true):TerrainEditResult {
  const footprint=createWaterFootprint(stroke);
  const result=replaceExisting?clipExistingWater(scene,meshes,stroke,p=>footprint(p[0],p[2]).signedDistance):empty();
  if(stroke.mode==="erase-water")return result;
  const bounds=terrainStrokeBounds(stroke),prefix=uniquePrefix(scene,stroke.waterProfile ? "water-"+stroke.waterProfile : "water",stroke.seed??1);
  const source:StageMeshData={format:"moss.stage-mesh/1",positions:[],indices:[],groups:[],materials:[stroke.material??waterMaterial]};let count=0;
  if((Math.ceil((bounds.maxX-bounds.minX)/64)+1)*(Math.ceil((bounds.maxZ-bounds.minZ)/64)+1)>128)fail("water-stroke-too-large");
  // Use the same lattice on both sides of each 64 m tile, including sub-metre brushes.
  const step = 64 / Math.ceil(64 / Math.min(.5,stroke.diameter/4));
  for(let z0=Math.floor(bounds.minZ/64)*64;z0<bounds.maxZ;z0+=64)for(let x0=Math.floor(bounds.minX/64)*64;x0<bounds.maxX;x0+=64) {
    const positions:number[]=[],normals:number[]=[],faces=new Map<number,number[]>(),unique=new Map<string,number>();
    const emit=(points:Vec3[])=>{
      const ids=points.map(p=>{const key=`${p[0].toFixed(8)}:${p[2].toFixed(8)}`;let i=unique.get(key);if(i===undefined){i=positions.length/3;unique.set(key,i);positions.push(...p);normals.push(0,1,0);}return i;});
      for(let i=1;i<ids.length-1;i++)addFace(faces,0,ids[0]!,ids[i]!,ids[i+1]!);
    };
    type Corner = { point: Vec3; wet: number };
    const corners = new Map<number, Corner>();
    const cellsPerTile = Math.round(64 / step);
    const corner = (col:number,row:number): Corner => {
      const key = row * (cellsPerTile + 1) + col;
      const cached = corners.get(key);
      if (cached) return cached;
      const x = x0 + col*step, z = z0 + row*step;
      const contact = footprint(x,z), level = waterElevation(stroke,contact);
      const h = sample(x,z);
      const value: Corner = {point:[x,level,z], wet:h===null ? -1 : Math.min(level-h-.02,-contact.signedDistance)};
      corners.set(key,value);
      return value;
    };
    const startX = Math.max(0,Math.floor((bounds.minX-x0)/step)), endX=Math.min(cellsPerTile,Math.ceil((bounds.maxX-x0)/step));
    const startZ = Math.max(0,Math.floor((bounds.minZ-z0)/step)), endZ=Math.min(cellsPerTile,Math.ceil((bounds.maxZ-z0)/step));
    for(let z=startZ;z<endZ;z++)for(let x=startX;x<endX;x++) {
      const a=corner(x,z),b=corner(x+1,z),c=corner(x,z+1),d=corner(x+1,z+1);
      for(const triangle of [[a,c,b],[b,c,d]]) {
        const tri=triangle.map(v=>v.point),values=triangle.map(v=>v.wet),clipped:Vec3[]=[];
        for(let i=0;i<3;i++){const p=tri[i]!,q=tri[(i+2)%3]!,v=values[i]!,u=values[(i+2)%3]!;if((u>0)!==(v>0)){const t=u/(u-v);clipped.push(q.map((n,k)=>n+(p[k]!-n)*t) as Vec3);}if(v>0)clipped.push(p);}
        if(clipped.length>=3)emit(clipped);
      }
    }
    if(positions.length)appendNew(result,prefix,count++,bakeTerrainMesh(positions,normals,faces,source),"water",stroke.waterProfile ? waterProfiles[stroke.waterProfile].zh : undefined);
  }
  result.warnings.push("Water is an authored local surface over the recovered terrain, not the original generator's hidden water mask.");
  return result;
}
