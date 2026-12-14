import { createObject } from "./defaults";
import { compose, distance, localPoint, sub, worldPoint } from "./math";
import { buildStagePath, getStagePathPreset, roadCenterline, roadSections, stageRoadPieces, simplifyStagePathContacts } from "./stage-path";
import { mergePathGaps, pathCuts, type PathGap } from "./stage-path-cuts";
import { widthAt, supportStationAt, classifyRoadSupports, roadSectionAt, type RoadSupportSpan, type RoadSurface } from "./road-engineering";
import { createTerrainHeightSampler,unsupportedRoadbed } from "./terrain-edit";
import { waterSampler } from "./terrain-scatter";
import type { StageMeshData } from "./mesh-assets";
import { normalized } from "./terrain-grid";
import type { TerrainStroke } from "./terrain-edit";
import type { SceneDocument, StageObject, Transform, Vec3 } from "./types";

/** Convert the construction panel and automation controls to the same native road brush. */
export function roadStroke(input: {
  presetId: string; points: Vec3[]; width?: number; fitRoadbed?: boolean; openWalls?: boolean; roadOffset?: number;
}): TerrainStroke {
  const preset = getStagePathPreset(input.presetId);
  if (preset?.kind !== "road") throw new Error("invalid-road-preset");
  const width = input.width ?? preset.width;
  return { mode: "draw-path", prefabId: preset.id, points: input.points, pathWidth: width,
    diameter: width, strength: 1, fitRoadbed: input.fitRoadbed ?? true,
    openWalls: input.openWalls ?? true, roadOffset: input.roadOffset ?? 0 };
}

function staticWorld(scene: SceneDocument, object: StageObject): Transform | null {
  const seen = new Set<string>();
  let current: StageObject = object;
  let result = object.transform;
  while (current.visible && !current.binding && !current.keyframes.length && !seen.has(current.id)) {
    if (!current.parentId) return result;
    seen.add(current.id);
    const parent = scene.objects.find(o => o.id === current.parentId);
    if (!parent) return null;
    current = parent;
    result = compose(parent.transform, result);
  }
  return null;
}

function resized(point: Vec3, scale: Vec3): Vec3 {
  return [point[0] * scale[0], point[1] * scale[1], point[2] * scale[2]];
}

export function stagePathWorldPoints(scene: SceneDocument, object: StageObject): Vec3[] | null {
  const recipe = object.stagePath;
  if (!recipe) return null;
  const world = staticWorld(scene, object);
  if (!world) return null;
  const ratio = object.size.map((v, i) => v / recipe.size[i]!) as Vec3;
  return recipe.points.map(point => worldPoint(resized(point, ratio), world));
}

// Preserve every existing control point. Simplifying the whole joined line would erode the old section on repeated extensions.
function extendContacts(existing: Vec3[], contacts: Vec3[], tolerance: number) {
  if (contacts.length <= existing.length) return null;
  const tail = contacts.length - existing.length;
  const matches = (from: number) => existing.every((p, i) => distance(p, contacts[from + i]!) < .001);
  const append = matches(0);
  if (!append && !matches(tail)) throw new Error("stage-path-extension-must-keep-existing-points");
  const added = append ? contacts.slice(existing.length - 1) : contacts.slice(0, tail + 1);
  const segment = simplifyStagePathContacts(added, tolerance);
  if (segment.length < 2) return null;
  return append ? [...existing, ...segment.slice(1)] : [...segment.slice(0, -1), ...existing];
}

/** Build in the original object's coordinate system so rotation, size edits and hierarchy survive an extension. */
export function buildStagePathStroke(scene: SceneDocument, stroke: TerrainStroke, recut?: PathGap[], newSupports?:RoadSupportSpan[]) {
  const preset = getStagePathPreset(stroke.prefabId ?? "");
  if (!preset || stroke.mode !== "draw-path" || stroke.points.length < 2) return null;
  const prior = stroke.pathObjectId ? scene.objects.find(o => o.id === stroke.pathObjectId) : undefined;
  const recipe = prior?.stagePath;
  if (stroke.pathObjectId && (!prior || recipe?.presetId !== preset.id)) throw new Error("invalid-path-source");
  const frame = prior ? staticWorld(scene, prior) : null;
  if (prior && !frame) throw new Error("invalid-path-transform");
  const width = recipe?.width ?? stroke.pathWidth ?? preset.width;
  const wallHeight = recipe?.wallHeight ?? stroke.wallHeight ?? preset.wallHeight;
  const tolerance = Math.max(.01, Math.min(.12, width * .025));
  const ratio: Vec3 = prior && recipe ? prior.size.map((v, i) => v / recipe.size[i]!) as Vec3 : [1, 1, 1];
  const contacts = frame ? stroke.points.map(p => localPoint(p, frame).map((v, i) => v / ratio[i]!) as Vec3) : stroke.points;
  if(!recut && stroke.moveControl!==undefined && recipe) {
    const moving=stroke.moveControl;
    if (contacts.length!==recipe.points.length || contacts.some((p,i)=>i!==moving && distance(p,recipe.points[i]!)>.001))
      throw new Error("path-control-shape-changed");
    if (contacts.some((p,i)=>i>0 && Math.hypot(p[0]-contacts[i-1]![0],p[2]-contacts[i-1]![2])<.01))return null;
  }
  const points = recut && recipe ? recipe.points : stroke.moveControl!==undefined && recipe ? contacts : recipe ? extendContacts(recipe.points, contacts, tolerance) : simplifyStagePathContacts(contacts, tolerance);
  if (!points || points.length < 2) return null;
  const prepend = recipe && !recut && stroke.moveControl===undefined && points[0] !== recipe.points[0] ? points.length - recipe.points.length : 0;
  const gaps: PathGap[] = recut ?? (recipe?.gaps ?? []).map(([a,b]) => [a+prepend,b+prepend]);
  const supports=newSupports ?? recipe?.supports?.map(span=>({...span,stations:span.stations.map(([s,c,l,r]):[number,number,number,number]=>[s+prepend,c,l,r])}));
  let widths=recipe?.widths?.slice();
  if (widths && points.length>widths.length) {
    const extra=Array<number>(points.length-widths.length).fill(prepend ? widths[0]! : widths.at(-1)!);
    widths=prepend ? [...extra,...widths] : [...widths,...extra];
  }
  if (!recut && stroke.segmentWidth!==undefined && stroke.moveControl!==undefined && preset.kind==="road") {
    widths??=Array<number>(points.length).fill(width);
    widths[stroke.moveControl]=stroke.segmentWidth;widths[stroke.moveControl+1]=stroke.segmentWidth;
  }
  const built = buildStagePath(preset.id, points, width, wallHeight,gaps,supports,widths);
  if (!built) return null;

  const object = prior ? { ...prior } : createObject("box", preset.name, "path-preview-object");
  const center = built.transform.position;
  let recipeSize = built.size;
  let local = points.map(p => sub(p, center));
  let world = built.transform;
  if (prior && frame) {
    // A followed or parented-to path must keep its pivot or its children and cameras would shift.
    const anchored = scene.objects.some(o => o.parentId === prior.id) || scene.cameras.some(c => c.followObjectId === prior.id);
    if (anchored) {
      local = points;
      recipeSize = built.size.map((v, i) => v + 2 * Math.abs(center[i]!)) as Vec3;
      const { positions, normals } = built.mesh;
      for (let i = 0; i < positions.length; i += 3) {
        for (let axis = 0; axis < 3; axis++)
          positions[i + axis] = (positions[i + axis]! * built.size[axis]! + center[axis]!) / recipeSize[axis]!;
        if (normals) {
          const n = normalized(normals[i]! * recipeSize[0] / built.size[0], normals[i + 1]! * recipeSize[1] / built.size[1],
            normals[i + 2]! * recipeSize[2] / built.size[2]);
          [normals[i], normals[i + 1], normals[i + 2]] = n;
        }
      }
      world = frame;
    } else {
      const offset = resized(center, ratio);
      object.transform = { ...prior.transform, position: worldPoint(offset, prior.transform) };
      world = { ...frame, position: worldPoint(offset, frame) };
    }
  } else object.transform = built.transform;
  object.size = resized(recipeSize, ratio);
  object.assetId = "path-preview-mesh";
  object.stagePath = { presetId: preset.id, points: local, size: recipeSize, width, ...(widths ? {widths} : {}), ...(supports?.length ? {supports} : {}), ...(gaps.length ? {gaps} : {}), ...(wallHeight === undefined ? {} : { wallHeight }) };
  return { object, mesh: built.mesh, world };
}

type BuiltPath = NonNullable<ReturnType<typeof buildStagePathStroke>>;
export interface ConstructionPlan {
  paths: { priorId?: string; built: BuiltPath }[];
  hidden: string[];
  roadbed?: TerrainStroke;
}

function pathWidthInWorld(scene: SceneDocument, object: StageObject) {
  const recipe = object.stagePath!, world = staticWorld(scene,object)!;
  return recipe.width * Math.max(Math.abs(world.scale[0])*object.size[0]/recipe.size[0],
    Math.abs(world.scale[2])*object.size[2]/recipe.size[2]);
}
function cutExisting(scene: SceneDocument, object: StageObject, cuts: PathGap[], plan: ConstructionPlan) {
  const recipe=object.stagePath!, original=recipe.gaps ?? [];
  const gaps=mergePathGaps([...original,...cuts]);
  if (gaps.length===original.length && gaps.every(([a,b],i)=>Math.abs(a-original[i]![0])<1e-6 && Math.abs(b-original[i]![1])<1e-6)) return;
  if (gaps.length>512) throw new Error("path-opening-limit");
  const stroke: TerrainStroke = {mode:"draw-path",prefabId:recipe.presetId,pathObjectId:object.id,
    points:stagePathWorldPoints(scene,object)!,strength:1,diameter:recipe.width};
  const built=buildStagePathStroke(scene,stroke,gaps);
  if (built) plan.paths.push({priorId:object.id,built});
  else plan.hidden.push(object.id);
}

function eraserCuts(scene: SceneDocument, object: StageObject, stroke: TerrainStroke) {
  const points=stagePathWorldPoints(scene,object), recipe=object.stagePath!;
  if (!points) return [];
  const coordinates:number[]=[];
  const road=getStagePathPreset(recipe.presetId)!.kind==="road";
  const line=road ? roadCenterline(points,pathWidthInWorld(scene,object),coordinates) : points;
  const cuts=pathCuts(line,stroke.points,stroke.diameter/2,Math.max(2,recipe.wallHeight??0));
  if (!road) return cuts;
  const control=(curve:number)=>{
    const index=Math.min(coordinates.length-2,Math.floor(curve)), t=curve-index;
    return coordinates[index]!+(coordinates[index+1]!-coordinates[index]!)*t;
  };
  return cuts.map(([a,b]):PathGap=>[control(a),control(b)]);
}

function gradedRoadStroke(scene:SceneDocument,stroke:TerrainStroke,surface?:RoadSurface) {
  if (!stroke.fitRoadbed || !stroke.prefabId || getStagePathPreset(stroke.prefabId)?.kind!=="road" || stroke.points.length<2 || stroke.moveControl!==undefined) return stroke;
  const points=stroke.points;
  let start=0, end=points.length-1;
  if (stroke.pathObjectId) {
    const previous=scene.objects.find(o=>o.id===stroke.pathObjectId);
    const old=previous && stagePathWorldPoints(scene,previous);
    if (!old) return stroke;
    if (distance(points[0]!,old[0]!)<.001) start=old.length-1;
    else end=points.length-old.length;
  }
  const raw=points.slice(start,end+1);
  const available=256-start-(points.length-1-end);
  const length=raw.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-raw[i]![0],p[2]-raw[i]![2]),0);
  const interval=Math.max(2,length/Math.max(1,available-raw.length));
  const samples:Vec3[]=[raw[0]!];
  for(let i=1;i<raw.length;i++) {
    const a=raw[i-1]!,b=raw[i]!,steps=Math.min(Math.max(1,Math.floor(Math.hypot(b[0]-a[0],b[2]-a[2])/interval)),available-samples.length-(raw.length-1-i));
    for(let j=1;j<steps;j++)samples.push(a.map((v,k)=>v+(b[k]!-v)*j/steps) as Vec3);
    samples.push(b);
  }
  const surfaces=samples.map(([x,,z])=>({wet:surface?.water(x,z),ground:surface?.ground(x,z)}));
  const target=samples.map(([,y],i)=>{
    if(stroke.pathObjectId && (start>0 && i===0 || end<points.length-1 && i===samples.length-1)) return y;
    const {wet,ground:g}=surfaces[i]!;
    return Math.max(y+(stroke.roadOffset??0),wet!=null && (g==null || wet>g+.015) ? wet+2.5 : -Infinity);
  });
  const arc=[0];
  for(let i=1;i<samples.length;i++) arc.push(arc[i-1]!+Math.hypot(samples[i]![0]-samples[i-1]![0],samples[i]![2]-samples[i-1]![2]));
  const half=Math.max(1,Math.min(5,(stroke.pathWidth??4)*.45));
  const at=(distance:number,heights:number[])=>{
    let i=1;
    while(i<arc.length-1 && arc[i]!<distance) i++;
    const t=Math.max(0,Math.min(1,(distance-arc[i-1]!)/Math.max(1e-8,arc[i]!-arc[i-1]!)));
    return heights[i-1]!+(heights[i]!-heights[i-1]!)*t;
  };
  let heights=target.slice();
  for(let pass=0;pass<3;pass++) {
    heights=heights.map((y,i)=>i===0 || i===heights.length-1 ? y :
      (at(arc[i]!-half,heights)+2*y+at(arc[i]!+half,heights))/4);
  }
  const grade=Math.max(.1,Math.abs(target.at(-1)!-target[0]!)/Math.max(.01,arc.at(-1)!));
  for(let pass=0;pass<5;pass++) {
    for(const direction of [1,-1])for(let n=1;n<heights.length-1;n++) {
      const i=direction===1 ? n : heights.length-1-n, next=i-direction, delta=grade*Math.abs(arc[i]!-arc[next]!);
      const {wet,ground:g}=surfaces[i]!;
      const floor=Math.max(g==null ? -Infinity : g-12,wet!=null&&(g==null||wet>g+.015) ? wet+2.5 : -Infinity);
      heights[i]=Math.max(floor,Math.max(heights[next]!-delta,Math.min(heights[next]!+delta,heights[i]!)));
    }
  }
  return {...stroke,points:[...points.slice(0,start),...samples.map(([x,,z],i):Vec3=>[x,heights[i]!,z]),...points.slice(end+1)]};
}

function clippedSupports(spans:RoadSupportSpan[],from:number,to:number):RoadSupportSpan[] {
  return spans.flatMap(span=>{
    const a=Math.max(from,span.stations[0]![0]),b=Math.min(to,span.stations.at(-1)![0]);
    if(b<=a+1e-6)return [];
    return [{kind:span.kind,stations:[supportStationAt(span.stations,a),...span.stations.filter(s=>s[0]>a&&s[0]<b),supportStationAt(span.stations,b)]}];
  });
}
function openingCuts(road:Vec3[],width:number,widths:number[]|undefined,holes:PathGap[],wall:Vec3[],wallWidth:number) {
  if(!widths)return stageRoadPieces(road,width,holes).flatMap(piece=>pathCuts(wall,piece,(width+wallWidth)/2,1.25));
  const sections=roadSections(road,width), cuts:PathGap[]=[];
  for(let i=0;i+1<sections.length;i++) {
    const s=sections[i]!,end=sections[i+1]!.coord;
    const div=Math.max(1,Math.ceil(Math.abs(widthAt(width,widths,end)-widthAt(width,widths,s.coord))/.5));
    const boundaries=[s.coord,end,...holes.flat().filter(c=>c>s.coord&&c<end)];
    for(let j=1;j<div;j++)boundaries.push(s.coord+(end-s.coord)*j/div);
    boundaries.sort((a,b)=>a-b);
    for(let j=1;j<boundaries.length;j++){
      const a=boundaries[j-1]!,b=boundaries[j]!,mid=(a+b)/2;
      if(b-a<1e-8 || holes.some(([h,k])=>mid>=h&&mid<=k))continue;
      const radius=(Math.max(widthAt(width,widths,a),widthAt(width,widths,b))+wallWidth)/2;
      cuts.push(...pathCuts(wall,[roadSectionAt(sections,a,"coord").point,roadSectionAt(sections,b,"coord").point],radius,1.25));
    }
  }
  return mergePathGaps(cuts);
}
export function planConstruction(scene: SceneDocument, stroke: TerrainStroke, meshes?:ReadonlyMap<string,StageMeshData>): ConstructionPlan {
  const plan:ConstructionPlan={paths:[],hidden:[]};
  const paths=scene.objects.filter(o=>o.stagePath && o.visible && !o.binding && !o.keyframes.length);
  if (stroke.mode==="erase-path") {
    for (const obj of paths) {
      cutExisting(scene,obj,eraserCuts(scene,obj,stroke),plan);
    }
    return plan;
  }
  const sampler=stroke.fitRoadbed && getStagePathPreset(stroke.prefabId??"")?.kind==="road" && meshes ? createTerrainHeightSampler(scene,meshes):undefined;
  const surface=sampler && meshes ? {ground:(x:number,z:number)=>sampler(x,z)??(scene.environment.groundVisible &&
    Math.max(Math.abs(x),Math.abs(z))<=scene.environment.groundSize/2 ? -.015:null),water:waterSampler(scene,meshes)} : undefined;
  let built:BuiltPath|null;
  try {built=buildStagePathStroke(scene,gradedRoadStroke(scene,stroke,surface));}
  catch(error){if(!unsupportedRoadbed(error))throw error;built=buildStagePathStroke(scene,gradedRoadStroke(scene,stroke));}
  if (!built) return plan;
  const object=built.object, recipe=object.stagePath!, isRoad=getStagePathPreset(recipe.presetId)!.kind==="road";
  const context={...scene,objects:[...scene.objects.filter(o=>o.id!==object.id),object]};
  const points=stagePathWorldPoints(context,object)!, width=pathWidthInWorld(context,object);
  const worldWidths=recipe.widths?.map(w=>w*width/recipe.width);
  if (isRoad && stroke.fitRoadbed) {
    const widest=Math.max(width,...worldWidths??[]);
    const shoulder=Math.max(.75,Math.min(4,widest*.25));
    // Fit the new stroke only. In particular, extending a road must preserve
    // later terrain edits along the previous sections.
    let contacts=points;
    let controlOffset=0;
    if(stroke.moveControl!==undefined) {
      controlOffset=Math.max(0,stroke.moveControl-1);
      contacts=points.slice(controlOffset,Math.min(points.length,stroke.moveControl+(stroke.segmentWidth!==undefined ? 3:2)));
    } else if (stroke.pathObjectId) {
      const old=scene.objects.find(o=>o.id===stroke.pathObjectId)!.stagePath!;
      const count=points.length-old.points.length+1;
      const prev=stagePathWorldPoints(scene,scene.objects.find(o=>o.id===stroke.pathObjectId)!)!;
      controlOffset=distance(points[0]!,prev[0]!)<.001 ? points.length-count : 0;
      contacts=points.slice(controlOffset,controlOffset+count);
    }
    const sections=roadSections(points,width);
    let supports=recipe.supports??[];
    if(surface) {
      try {
        const frame=staticWorld(context,object)!;
        const up=frame.scale[1]*object.size[1]/recipe.size[1];
        // Built structural offsets are in object-local vertical metres.
        if(Math.abs(frame.rotation[0])+Math.abs(frame.rotation[2])<1e-5 && up>.001) {
          const detected=classifyRoadSupports(sections,width,surface,up,worldWidths);
          const first=controlOffset,last=controlOffset+contacts.length-1;
          supports=[...clippedSupports(supports,0,first),...clippedSupports(detected,first,last),...clippedSupports(supports,last,points.length-1)];
          const amended=buildStagePathStroke(context,{...stroke,pathObjectId:object.id,points},recipe.gaps??[],supports);
          if(amended)built=amended;
        }
      } catch(error) { if(!unsupportedRoadbed(error))throw error; }
    }
    const controls:number[]=[];
    const centerline=roadCenterline(contacts,width,controls);
    // The public brush envelope accepts 512 contacts. Retain both ends for very long winding paths.
    const bed=centerline.length<=512 ? centerline : Array.from({length:512},(_,i)=>centerline[Math.round(i*(centerline.length-1)/511)]!);
    const roadWidths=worldWidths && bed.map((_,i)=>widthAt(width,worldWidths,controls[Math.round(i*(controls.length-1)/(bed.length-1))]!+controlOffset));
    const startDistance=roadSectionAt(sections,controlOffset,"coord").distance;
    const rangesFor=(kind:RoadSupportSpan["kind"])=>supports.filter(span=>span.kind===kind).map(span=>span.stations.map(row=>roadSectionAt(sections,row[0],"coord").distance-startDistance))
      .filter(v=>v.at(-1)!>0).map(v=>[Math.max(0,v[0]!),v.at(-1)!] as [number,number]);
    const freeRoad=rangesFor("bridge"),retainRoad=rangesFor("wall");
    plan.roadbed={mode:"roadbed",points:bed,...(retainRoad.length?{retainRoad}:{}),...(freeRoad.length ? {freeRoad}:{}),...(roadWidths ? {roadWidths}:{}),diameter:Math.min(160,widest+shoulder*2),strength:1,
      falloff:2*shoulder/(widest+2*shoulder),seed:stroke.seed};
  }
  if (stroke.openWalls) {
    const gaps:PathGap[]=[];
    for (const other of paths) {
      if (other.id===object.id) continue;
      const otherRoad=getStagePathPreset(other.stagePath!.presetId)!.kind==="road";
      if (isRoad===otherRoad) continue;
      const route=stagePathWorldPoints(scene,other);
      if (!route) continue;
      // Include the wall end cap so the actual clear space spans the road.
      const otherWidth=pathWidthInWorld(scene,other);
      if (isRoad) {
        const cuts=openingCuts(points,width,worldWidths,recipe.gaps??[],route,otherWidth);
        cutExisting(scene,other,cuts,plan);
      } else {
        const shape=other.stagePath!;
        gaps.push(...openingCuts(route,otherWidth,shape.widths?.map(w=>w*otherWidth/shape.width),shape.gaps??[],points,width));
      }
    }
    if (!isRoad && gaps.length) {
      const combined=mergePathGaps([...(recipe.gaps??[]),...gaps]);
      if(combined.length>512) throw new Error("path-opening-limit");
      const amended=buildStagePathStroke(context,{...stroke,pathObjectId:object.id,points},combined);
      if (amended) plan.paths.push({priorId:stroke.pathObjectId,built:amended});
      else if (stroke.pathObjectId) plan.hidden.push(stroke.pathObjectId);
      return plan;
    }
  }
  plan.paths.push({priorId:stroke.pathObjectId,built});
  return plan;
}
