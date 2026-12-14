export { terrainBrushStroke } from "@dx/previs";
import * as THREE from "three";
import { MAX_STAGE_PATH_POINTS, getStagePathPreset, terrainBrushStroke, drawableWaterArea, getTerrainPrefab, lakeSettingsFor, terrainObjectKind, terrainEditableObject, type SceneDocument, type TerrainStroke, type Vec3 } from "@dx/previs";
import { pathStyleSample } from "./path-style-sample";
import { disposeTree } from "./projection";
import {pickHandle,roadHandles,type RoadHandle,type RoadHandleMode} from "./road-handles";
import { extendedPath, nearestPathEndpoint, pathEndpoints, samplePath, type PathEndpoint } from "./stage-path-drawing";
import { pathGroundContact, placementTargets } from "./placement-surface";
import type { TerrainBrushSettings } from "./TerrainPanel";

export interface TerrainBrushContext {
  enabled: boolean; disabled: boolean; scope: string; scene: SceneDocument;
  settings: TerrainBrushSettings; navigating: boolean; language?: string;
}
type ScreenGesture = { x:number; y:number; lastX:number; lastY:number; length:number; area:number };
type Gesture = { handle?:RoadHandle; metresPerPixel?:number; screen:ScreenGesture; scope: string; pointerId: number; seed: number; sourceMode: TerrainBrushSettings["mode"]; settings: TerrainBrushSettings; points: Vec3[]; extension?: PathEndpoint };

function sameTool(gesture: Gesture, ctx: TerrainBrushContext) {
  return ctx.enabled && gesture.sourceMode === ctx.settings.mode &&
    gesture.settings.prefabId === ctx.settings.prefabId && gesture.settings.inputMode === ctx.settings.inputMode &&
    gesture.settings.handleMode === ctx.settings.handleMode;
}

function sampleScreen(screen: ScreenGesture,x:number,y:number) {
  const dx=x-screen.x,dy=y-screen.y;
  screen.area+=(screen.lastX-screen.x)*dy-(screen.lastY-screen.y)*dx;
  screen.length+=Math.hypot(x-screen.lastX,y-screen.lastY);
  screen.lastX=x; screen.lastY=y;
}
function gestureStroke(g: Gesture): TerrainStroke {
  if(g.handle) {
    const h=g.handle,mode=g.settings.handleMode,points=h.points.slice();
    if(mode!=="width")points[h.index]=g.points.at(-1)!;
    const dx=g.screen.lastX-g.screen.x;
    return {mode:"draw-path",prefabId:h.preset,pathObjectId:h.id,points,pathWidth:h.baseWidth,moveControl:h.index,
      ...(mode==="width"?{segmentWidth:Math.max(.5,Math.min(64,h.width+dx*g.metresPerPixel!))}:{}),
      fitRoadbed:true,openWalls:g.settings.openWalls,diameter:h.baseWidth,strength:1,seed:g.seed};
  }
  if (!g.settings.autoSculpt || g.settings.category!=="shape")
    return terrainBrushStroke(g.settings,extendedPath(g.points,g.extension),g.seed);
  const screen=g.screen,dx=screen.lastX-screen.x,dy=screen.lastY-screen.y;
  const closed=screen.length>=40 && Math.hypot(dx,dy)<Math.max(8,screen.length*.13) &&
    Math.abs(screen.area)>screen.length**2*.035 && drawableWaterArea(g.points);
  const stroke: TerrainStroke = {mode:"raise",points:g.points,diameter:g.settings.diameter,strength:1,falloff:g.settings.falloff,seed:g.seed};
  if (closed) return {...stroke,mode:screen.area>0 ? "plateau" : "lower",sculptArea:true};
  if (Math.abs(dx)>Math.abs(dy)*1.7) return {...stroke,mode:"ridge"};
  if (Math.abs(dy)>Math.abs(dx)*1.5 || screen.length<8) {
    return {...stroke,mode:dy>0 ? "lower" : "raise",points:g.points.slice(0,1),strength:Math.min(1,Math.max(.1,Math.abs(dy)/70))};
  }
  return {...stroke,mode:"lower"};
}

/** Editor-only cursor and stroke. Persistent geometry changes are committed once on release. */
export class TerrainBrushEditing {
  readonly group = new THREE.Group();
  private ring = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: .9 }));
  private trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: .65 }));
  private gesture: Gesture | null = null;
  private pen: Gesture | null = null;
  private markers=new THREE.Points(new THREE.BufferGeometry(),new THREE.PointsMaterial({color:0xffffff,size:9,sizeAttenuation:false,depthTest:false}));
  private controlScene?:SceneDocument;
  private controlMode?:RoadHandleMode;
  private controls:RoadHandle[]=[];
  private hoverHandle?:RoadHandle;
  private point: Vec3 | null = null;
  private targetIds: string[] = [];
  private source: SceneDocument | null = null;
  private pathTargetIds: string[] = [];
  private pathRoots: THREE.Object3D[] = [];
  private pathTargets: ReturnType<typeof placementTargets> = [];
  private endpointPreset?: string;
  private endpoints: PathEndpoint[] = [];
  private hoverEnd?: PathEndpoint;
  private sample?: ReturnType<typeof pathStyleSample>;
  private sampleStyle = "";
  private pending = false;
  private captureRelease: { deadline: number; timer: ReturnType<typeof setTimeout> } | null = null;
  constructor(private canvas: HTMLCanvasElement, private camera: THREE.PerspectiveCamera, private api: {
    context(): TerrainBrushContext; instances(): ReadonlyMap<string, THREE.Object3D>;
    commit(stroke: TerrainStroke, scope: string): Promise<boolean>;
    pickHeight(height: number): void; diameter(diameter: number): void; exit(): void;
    preview?(stroke: TerrainStroke, scope: string): void;
    clearPreview?(): void;
    dragging(value: boolean): void; notice(message: string): void;
  }) {
    this.group.name = "Terrain brush preview"; this.group.add(this.ring,this.trail,this.markers); this.markers.visible=false;this.markers.renderOrder=1001; this.group.visible = false;
    this.ring.renderOrder = this.trail.renderOrder = 1000;
    canvas.addEventListener("pointerdown", this.down, true);
    canvas.addEventListener("pointermove", this.move, true);
    canvas.addEventListener("dblclick", this.finishPenClick,true);
    // The gesture owner must see release even when another control retargets it.
    // Unowned pointer events are left untouched for the rest of the editor.
    window.addEventListener("pointerup", this.up, true);
    window.addEventListener("pointerdown", this.newPointerDown, true);
    window.addEventListener("pointercancel", this.cancelPointer, true);
    canvas.addEventListener("lostpointercapture", this.lostCapture);
    canvas.addEventListener("pointerleave", this.leave);
    canvas.addEventListener("keydown", this.key, true);
    window.addEventListener("keydown", this.panelKey, true);
    window.addEventListener("blur", this.blur);
    document.addEventListener("visibilitychange", this.visibility);
  }
  get active() { return !!this.gesture || !!this.pen; }
  private syncHandles(ctx:TerrainBrushContext) {
    const mode=ctx.enabled && ctx.settings.handleMode || undefined;
    if(mode!==this.controlMode || ctx.scene!==this.controlScene) {
      this.controlMode=mode;this.controlScene=ctx.scene;
      this.controls=mode ? roadHandles(ctx.scene,mode):[];
      this.markers.geometry.dispose();this.markers.geometry=new THREE.BufferGeometry().setFromPoints(this.controls.map(h=>new THREE.Vector3(...h.point)));
    }
    this.markers.visible=!!mode && !ctx.disabled;
    if(this.markers.visible && !this.point){this.group.visible=true;this.trail.visible=this.ring.visible=false;}
  }
  private hit(event: PointerEvent): Vec3 | null {
    const ctx = this.api.context();
    if (ctx.scene !== this.source) {
      this.source = ctx.scene;
      this.endpointPreset = undefined; this.pathRoots = []; this.pathTargets = [];
      this.pathTargetIds = []; this.targetIds = [];
      for (const object of ctx.scene.objects) {
        if (!object.visible) continue;
        const ground = terrainObjectKind(ctx.scene, object) === "terrain";
        if (ground && terrainEditableObject(object)) this.targetIds.push(object.id);
        if (ground || object.kind === "ground" || (!object.stagePath && /(?:\bfloor\b|地板|地面)/i.test(object.name)))
          this.pathTargetIds.push(object.id);
      }
    }
    const rect = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), this.camera);
    if(ctx.settings.handleMode) {
      this.syncHandles(ctx);
      const g=this.gesture,h=g?.handle;
      if(!h){this.hoverHandle=pickHandle(this.controls,this.camera,rect,event.clientX,event.clientY);return this.hoverHandle?.point??null;}
      if(ctx.settings.handleMode==="height")return [h.point[0],h.point[1]-(event.clientY-g!.screen.y)*g!.metresPerPixel!,h.point[2]];
      if(ctx.settings.handleMode==="width")return h.point;
      const plane=new THREE.Plane(new THREE.Vector3(0,1,0),-h.point[1]);
      return ray.ray.intersectPlane(plane,new THREE.Vector3())?.toArray() as Vec3 ?? null;
    }
    this.hoverHandle=undefined;
    // Mesh loading can rebuild projection roots without changing the scene snapshot.
    const instances = this.api.instances();
    if (ctx.settings.mode === "draw-path" || ctx.settings.mode==="erase-path") {
      const roots = this.pathTargetIds.map(id => instances.get(id)).filter((o): o is THREE.Object3D => !!o && o.visible);
      if (roots.length !== this.pathRoots.length || roots.some((root, i) => root !== this.pathRoots[i])) {
        this.pathRoots = roots; this.pathTargets = placementTargets(roots);
      }
      if (this.endpointPreset !== ctx.settings.prefabId) {
        this.endpointPreset = ctx.settings.prefabId;
        this.endpoints = pathEndpoints(ctx.scene, this.endpointPreset!);
      }
      const point = pathGroundContact(ray, this.pathTargets, !roots.length || ctx.scene.environment.groundVisible)?.toArray() as Vec3 | undefined;
      this.hoverEnd = ctx.settings.mode==="draw-path" && point ? nearestPathEndpoint(point, this.endpoints, ctx.settings.pathWidth ?? 1, this.gesture?.extension?.objectId) : undefined;
      return this.hoverEnd?.point ?? point ?? null;
    }
    this.hoverEnd = undefined;
    const targets = this.targetIds.map(id => instances.get(id)).filter((o): o is THREE.Object3D => !!o && o.visible);
    const hit = ray.intersectObjects(targets, true)[0];
    return hit ? hit.point.toArray() as Vec3 : null;
  }
  private available() { const c = this.api.context(); return c.enabled && !c.disabled && !c.navigating && !this.pending; }
  private report(zh: string, en: string) { this.api.notice(this.api.context().language === "zh" ? zh : en); }
  private interrupted(zh: string, en: string) {
    const active = this.active; this.cancel();
    if (active) this.report(zh, en);
  }
  private newPointerDown = (event: PointerEvent) => {
    if (this.gesture?.pointerId === event.pointerId) this.cancel();
  };
  private down = (event: PointerEvent) => {
    const c = this.api.context();
    if (!c.enabled || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (!this.available()) {
      if (c.disabled || this.pending) this.report("地形仍在更新，请完成后再绘制。", "Terrain is still updating. Draw again when it finishes.");
      return;
    }
    if (this.gesture) this.cancel();
    if (this.pen && !sameTool(this.pen, c)) this.cancel();
    const point = this.hit(event);
    if (!point) {
      if(c.settings.handleMode)this.report("请拖动视口中的白色道路把手。","Drag a white road handle in the viewport.");
      else if (c.settings.mode === "draw-path") this.report("请在场景地面上落笔。", "Start the path on the ground.");
      else this.report("请在可编辑地形表面落笔。", "Start the stroke on an editable terrain surface.");
      return;
    }
    this.canvas.focus({ preventScroll: true });
    if (c.settings.mode !== "draw-path" && c.settings.mode!=="erase-path" && (c.settings.pickHeight || event.altKey)) { this.api.pickHeight(point[1]); return; }
    const settings = { ...c.settings };
    const extension = !settings.handleMode && settings.mode === "draw-path" ? this.hoverEnd : undefined;
    if (extension) {
      if (extension.points.length >= MAX_STAGE_PATH_POINTS) {
        this.report("此构件的路径已满，请从端点附近另起一笔。", "This path is full. Start a new stroke beside its endpoint."); return;
      }
      settings.pathObjectId = extension.objectId; settings.pathWidth = extension.width;
      settings.wallHeight = extension.wallHeight; settings.diameter = Math.max(.5, extension.width);
    }
    if (event.shiftKey && settings.mode === "raise") settings.mode = "lower";
    const next:Gesture = { screen:{x:event.clientX,y:event.clientY,lastX:event.clientX,lastY:event.clientY,length:0,area:0},scope: c.scope, pointerId: event.pointerId, seed: Math.floor(Math.random() * 0x7fffffff), sourceMode: c.settings.mode, settings, points: [point], extension };
    if(settings.handleMode && this.hoverHandle) {
      next.handle=this.hoverHandle;
      const depth=Math.abs(new THREE.Vector3(...point).applyMatrix4(this.camera.matrixWorldInverse).z);
      next.metresPerPixel=2*depth*Math.tan(this.camera.fov*Math.PI/360)/Math.max(1,this.canvas.getBoundingClientRect().height);
    }
    this.point = point;
    if (settings.inputMode==="pen") {
      if (!this.pen) this.pen=next;
      else {
        const pen=this.pen, first=pen.points[0]!, prev=pen.points.at(-1)!;
        const gap=Math.hypot(point[0]-first[0],point[2]-first[2]);
        if (pen.points.length>=3 && (settings.mode==="water" || settings.mode==="erase-water") && gap<Math.max(.15,Math.min(1,settings.diameter*.08))) {
          this.finishPen(true); return;
        }
        const limit=settings.mode==="draw-path" ? MAX_STAGE_PATH_POINTS-(pen.extension ? pen.extension.points.length-1 : 0) : 512;
        if (pen.points.length<limit && Math.hypot(point[0]-prev[0],point[2]-prev[2])>.02) pen.points.push(point);
      }
      this.draw();
      if (this.pen.points.length>=2) this.preview(this.pen);
      return;
    }
    if (settings.inputMode==="radius") next.settings.diameter=.5;
    this.gesture=next;
    this.api.dragging(true);
    try {
      this.canvas.setPointerCapture(event.pointerId);
      if (!this.canvas.hasPointerCapture(event.pointerId)) throw new Error("pointer-not-active");
    } catch {
      this.interrupted("未能开始指针拖动，本笔未保存，请重新落笔。", "Pointer capture could not start. The stroke was not saved; start it again."); return;
    }
    this.draw();
    this.preview(this.gesture);
  };
  private finishPenClick=(event: MouseEvent)=>{
    if (!this.pen) return;
    event.preventDefault(); event.stopImmediatePropagation(); this.finishPen(false);
  };
  private finishPen(area:boolean) {
    const pen=this.pen;
    if (pen && !sameTool(pen, this.api.context())) { this.cancel(); return; }
    if (!pen || pen.points.length<2 || !this.available() || pen.scope!==this.api.context().scope) return;
    this.pen=null;
    if (area && drawableWaterArea(pen.points)) pen.settings.inputMode="area";
    this.pending=true; this.hide();
    void this.api.commit(gestureStroke(pen),pen.scope).catch(error=>this.api.notice(String(error))).finally(()=>{this.pending=false;});
  }
  private radius(g:Gesture,point:Vec3) {
    const origin=g.points[0]!;
    g.settings.diameter=Math.max(.5,Math.min(160,2*Math.hypot(point[0]-origin[0],point[2]-origin[2])));
    this.point=origin;
  }
  private pathSamples(g: Gesture, point: Vec3) {
    if (g.settings.inputMode !== "line") {
      samplePath(g.points, point, g.settings.pathWidth ?? 1, g.extension);
      return;
    }
    const start = g.points[0]!;
    const span = Math.hypot(point[0] - start[0], point[2] - start[2]);
    const budget = MAX_STAGE_PATH_POINTS - (g.extension ? g.extension.points.length - 1 : 0);
    const parts = this.pathTargets.length ? Math.max(1, Math.min(64, budget - 1, Math.ceil(span / 2))) : 1;
    g.points = [start];
    for (let i = 1; i < parts; i++) {
      const t = i / parts, x = start[0] + t * (point[0] - start[0]), z = start[2] + t * (point[2] - start[2]);
      const ray = new THREE.Raycaster(new THREE.Vector3(x, 100001, z), new THREE.Vector3(0, -1, 0));
      const contact = pathGroundContact(ray, this.pathTargets, false);
      g.points.push([x, contact?.y ?? start[1] + t * (point[1] - start[1]), z]);
    }
    g.points.push(point);
  }
  private pathLongEnough(g: Gesture) {
    const first = g.points[0]!;
    return g.points.some(p => Math.hypot(p[0] - first[0], p[2] - first[2]) >= .12);
  }
  private preview(g: Gesture) {
    if (g.settings.mode === "draw-path" && !(g.handle ? g.screen.length>=2 : this.pathLongEnough(g))) {
      this.api.clearPreview?.(); return;
    }
    if (g.settings.inputMode === "area" && !drawableWaterArea(g.points)) return;
    this.api.preview?.(gestureStroke(g),g.scope);
  }
  private move = (event: PointerEvent) => {
    if (!this.available()) { if (!this.gesture) this.hide(); return; }
    const point = this.hit(event); this.point = point;
    if (!point) { if (!this.gesture) this.hide(); return; }
    const g = this.gesture;
    if (this.pen) {
      const pen=this.pen,last=pen.points.at(-1)!;
      if (Math.hypot(point[0]-last[0],point[2]-last[2])>.02 && pen.points.length<(pen.settings.mode==="draw-path" ? MAX_STAGE_PATH_POINTS-(pen.extension ? pen.extension.points.length-1 : 0) : 512))
        this.preview({...pen,points:[...pen.points,point]});
      else if (pen.points.length === 1) this.api.clearPreview?.();
      this.draw(); return;
    }
    if (g && g.pointerId === event.pointerId) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (this.captureRelease !== null) {
        if (event.buttons !== 0) this.interrupted("指针拖动中断，本笔未保存，请重新绘制。", "Pointer capture was interrupted. The stroke was not saved; draw it again.");
        return;
      }
      if (!this.canvas.hasPointerCapture(g.pointerId)) {
        this.captureLost(event); return;
      }
      // Captured pointer lifecycle is authoritative. Some input bridges report
      // zero buttons on intermediate movement; only pointerup can commit it.
      // An explicit switch to another pressed button still ends this left drag.
      if (event.buttons !== 0 && !(event.buttons & 1)) {
        this.interrupted("绘制按键已切换，本笔未保存。", "The active mouse button changed. The stroke was not saved."); return;
      }
      sampleScreen(g.screen,event.clientX,event.clientY);
      if(g.handle){g.points=[point];this.preview(g);}
      else if (g.settings.inputMode==="radius") {
        this.radius(g,point); this.preview(g);
      } else if (g.settings.mode === "draw-path") {
        this.pathSamples(g, point);
        this.preview(g);
      } else if (g.settings.inputMode === "line") {
        g.points = [g.points[0]!, point];
        this.preview(g);
      } else if (g.settings.inputMode === "stamp" && (g.settings.mode === "place-preset" || g.settings.mode === "landform" || g.settings.mode === "water")) {
        if (Math.hypot(point[0] - g.points[0]![0], point[2] - g.points[0]![2]) >= .05) {
          g.points = [point];
          this.preview(g);
        }
      } else if (g.settings.inputMode !== "stamp") {
        const last = g.points.at(-1)!;
        const spacing = (g.settings.inputMode === "area" || g.settings.category==="shape" && g.settings.autoSculpt) ? Math.min(1, Math.max(.15, g.settings.diameter / 32)) : Math.max(.25, g.settings.diameter / 12);
        if (Math.hypot(point[0] - last[0], point[2] - last[2]) >= spacing && g.points.length < 512) {
          g.points.push(point);
          this.preview(g);
        }
      }
    }
    this.draw();
  };
  private up = (event: PointerEvent) => {
    const g = this.gesture;
    if (!g || g.pointerId !== event.pointerId || event.button !== 0) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (event.buttons !== 0 || (this.captureRelease && performance.now() > this.captureRelease.deadline)) {
      this.interrupted("指针拖动中断，本笔未保存，请重新绘制。", "Pointer capture was interrupted. The stroke was not saved; draw it again."); return;
    }
    if (!sameTool(g, this.api.context())) { this.cancel(); return; }
    const point = this.captureRelease ? null : this.hit(event);
    if (point && g.settings.inputMode !== "stamp") {
      if(g.handle){g.points=[point];sampleScreen(g.screen,event.clientX,event.clientY);}
      else if (g.settings.inputMode==="radius") this.radius(g,point);
      else if (g.settings.mode === "draw-path") this.pathSamples(g, point);
      else if (g.settings.inputMode === "line") g.points = [g.points[0]!, point];
      else if (g.points.length < 512) g.points.push(point);
    }
    if (point && g.settings.inputMode === "stamp" && (g.settings.mode === "place-preset" || g.settings.mode === "landform" || g.settings.mode === "water")) g.points = [point];
    this.release();
    if (g.scope !== this.api.context().scope || !this.available()) {
      this.api.clearPreview?.(); this.hide(); this.report("场次或编辑状态已变化，本笔未保存，请重新绘制。", "The scene or editing state changed. The stroke was not saved; draw it again."); return;
    }
    if (g.settings.inputMode === "area" && !drawableWaterArea(g.points)) {
      this.api.clearPreview?.(); this.hide();
      this.report("沿水域边缘画出一圈再松开。", "Trace an area on the ground before releasing.");
      return;
    }
    if (g.settings.mode === "draw-path" && !(g.handle ? g.screen.length>=2 : this.pathLongEnough(g))) {
      this.api.clearPreview?.(); this.hide();
      this.report("按住左键并拖出一段距离。", "Hold and drag to draw a path."); return;
    }
    sampleScreen(g.screen,event.clientX,event.clientY);
    const stroke=gestureStroke(g);
    this.pending = true; this.hide();
    void this.api.commit(stroke, g.scope).catch(error => this.api.notice(String(error))).finally(() => { this.pending = false; });
  };
  private release() {
    if (this.captureRelease !== null) { clearTimeout(this.captureRelease.timer); this.captureRelease = null; }
    const g = this.gesture; this.gesture = null;
    if (g && this.canvas.hasPointerCapture(g.pointerId)) this.canvas.releasePointerCapture(g.pointerId);
    if (g) this.api.dragging(false);
  }
  cancel = () => {
    if (this.active) this.api.clearPreview?.();
    this.pen=null;
    this.release(); this.hide();
  };
  private cancelPointer = (event: PointerEvent) => {
    if (this.gesture?.pointerId === event.pointerId) this.interrupted("系统取消了指针操作，本笔未保存。", "The system cancelled the pointer gesture. The stroke was not saved.");
  };
  private lostCapture = (event: PointerEvent) => {
    if (this.gesture?.pointerId === event.pointerId && !this.canvas.hasPointerCapture(event.pointerId))
      this.captureLost(event);
  };
  private captureLost(event: PointerEvent) {
    if (event.buttons !== 0 || event.pointerType !== "mouse") {
      this.interrupted("指针拖动中断，本笔未保存，请重新绘制。", "Pointer capture was interrupted. The stroke was not saved; draw it again."); return;
    }
    // Chromium may deliver a zero-button move before pointerup on mouse release,
    // clearing capture first. Await only that release; never save on loss or timeout.
    if (this.captureRelease !== null) return;
    this.hide();
    const gesture = this.gesture;
    const timer = setTimeout(() => {
      if (this.gesture !== gesture) return;
      this.captureRelease = null;
      this.interrupted("指针拖动中断，本笔未保存，请重新绘制。", "Pointer capture was interrupted. The stroke was not saved; draw it again.");
    }, 100);
    this.captureRelease = { deadline: performance.now() + 100, timer };
  }
  private blur = () => this.interrupted("窗口失去焦点，本笔未保存。", "The window lost focus. The stroke was not saved.");
  private visibility = () => { if (document.hidden) this.interrupted("编辑器已隐藏，本笔未保存。", "The editor was hidden. The stroke was not saved."); };
  private leave = () => { if (!this.gesture) this.hide(); };
  private key = (event: KeyboardEvent) => {
    if (!this.api.context().enabled) return;
    if (event.key==="Enter" && this.pen && !event.isComposing) { event.preventDefault(); event.stopImmediatePropagation(); this.finishPen(false); return; }
    if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.cancel();
      this.api.exit();
      this.canvas.focus({ preventScroll: true });
      return;
    }
    this.resizeFromKey(event);
  };
  private panelKey = (event: KeyboardEvent) => {
    const target = event.target as Element | null;
    if (!target?.closest?.('.stage-terrain-panel, [data-testid="stage-tool-terrain"]')) return;
    if (event.key === "Escape") {
      if (!target.matches("select:open")) this.key(event);
      return;
    }
    if (target.closest('input:not([type="range"]):not([type="checkbox"]), textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) return;
    this.resizeFromKey(event);
  };
  private resizeFromKey(event: KeyboardEvent) {
    const { enabled, settings } = this.api.context();
    if (!enabled || settings.mode === "place-preset" || settings.mode === "draw-path" || event.defaultPrevented ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    // IMEs can report "Process" or a full-width character for the physical bracket keys.
    const smaller = event.code === "BracketLeft" || ["[", "【", "［"].includes(event.key);
    if (!smaller && event.code !== "BracketRight" && !["]", "】", "］"].includes(event.key)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.api.diameter(Math.max(.5, Math.min(160, settings.diameter * (smaller ? .8 : 1.25))));
    this.draw();
  }
  private hide() { this.point=null; this.group.visible=this.markers.visible;this.ring.visible=this.trail.visible=false; }
  private draw() {
    if (!this.point) return;
    const settings = this.gesture?.settings ?? this.api.context().settings;
    const prefab = settings.mode === "place-preset" && settings.prefabId ? getTerrainPrefab(settings.prefabId) : undefined;
    const diameter = settings.mode === "draw-path" ? Math.max(.3, settings.pathWidth ?? 1) : settings.diameter;
    this.ring.material.color.set(settings.mode === "draw-path" && this.hoverEnd ? 0xffcf69 : 0xffffff);
    const rx = (prefab?.size[0] ?? diameter) / 2;
    const rz = (prefab?.size[2] ?? diameter) / 2;
    const points = Array.from({ length: 64 }, (_, i) => {
      const angle = i / 64 * Math.PI * 2;
      return new THREE.Vector3(this.point![0] + Math.cos(angle) * rx, this.point![1] + .06, this.point![2] + Math.sin(angle) * rz);
    });
    this.ring.geometry.dispose(); this.ring.geometry = new THREE.BufferGeometry().setFromPoints(points);
    let path = this.pen ? [...this.pen.points,this.point] : this.gesture?.points ?? [];
    this.ring.visible = settings.inputMode !== "area" || !this.gesture;
    if (settings.inputMode === "area" && path.length > 2) path = [...path, path[0]!];
    this.trail.geometry.dispose(); this.trail.geometry = new THREE.BufferGeometry().setFromPoints(path.map(p => new THREE.Vector3(p[0], p[1] + .07, p[2])));
    this.trail.visible = this.active && path.length > 1; this.group.visible = true;
  }
  private updatePathSample(c: TerrainBrushContext) {
    const settings = c.settings;
    const enabled = c.enabled && !c.disabled && !c.navigating && !this.pending &&
      settings.mode === "draw-path" && !settings.handleMode;
    const start = (this.gesture ?? this.pen)?.points;
    const point = this.point;
    const atStart = !start || (start.length === 1 && point && Math.hypot(point[0] - start[0]![0], point[2] - start[0]![2]) < .12);
    if (!enabled || !point || !atStart) {
      if (this.sample) this.sample.visible = false;
      return;
    }
    const style = [settings.prefabId, settings.pathWidth, settings.wallHeight].join("/");
    if (style !== this.sampleStyle) {
      this.sample?.removeFromParent();
      if (this.sample) disposeTree(this.sample);
      const preset = getStagePathPreset(settings.prefabId ?? "");
      this.sample = preset && pathStyleSample(preset, settings.pathWidth, settings.wallHeight, true);
      if (this.sample) this.group.add(this.sample);
      this.sampleStyle = style;
    }
    if (this.sample) {
      this.sample.position.fromArray(point);
      if (settings.fitRoadbed && settings.prefabId?.startsWith("road:")) this.sample.position.y += settings.roadOffset ?? 0;
      this.sample.visible = true;
    }
  }
  update() {
    const c = this.api.context();
    this.syncHandles(c);
    this.updatePathSample(c);
    const active=this.gesture??this.pen;
    if (active && active.scope !== c.scope)
      this.interrupted("场次或历史版本已变化，本笔未保存，请重新绘制。", "The scene or history revision changed. The stroke was not saved; draw it again.");
    else if (active && !sameTool(active, c)) this.cancel();
    else if (c.disabled) this.interrupted("地形模型开始更新，本笔未保存，请加载完成后再绘制。", "Terrain models started updating. The stroke was not saved; wait for loading to finish.");
    else if (!c.enabled || c.navigating) this.interrupted("视口已切换编辑或导航状态，本笔未保存。", "The viewport switched editing or navigation state. The stroke was not saved.");
    this.canvas.dataset.terrainTool = c.enabled ? c.settings.mode : "";
    this.canvas.style.cursor = c.enabled ? c.disabled || this.pending ? "progress" : "crosshair" : "";
  }
  dispose() {
    if (this.sample) disposeTree(this.sample);
    this.cancel(); this.group.removeFromParent(); this.ring.geometry.dispose(); this.ring.material.dispose(); this.trail.geometry.dispose(); this.trail.material.dispose();this.markers.geometry.dispose();this.markers.material.dispose();
    this.canvas.removeEventListener("pointerdown", this.down, true); this.canvas.removeEventListener("pointermove", this.move, true);
    window.removeEventListener("pointerup", this.up, true); window.removeEventListener("pointercancel", this.cancelPointer, true);
    window.removeEventListener("pointerdown", this.newPointerDown, true);
    this.canvas.removeEventListener("lostpointercapture", this.lostCapture); this.canvas.removeEventListener("pointerleave", this.leave);
    window.removeEventListener("keydown", this.panelKey, true);
    this.canvas.removeEventListener("dblclick",this.finishPenClick,true);
    this.canvas.removeEventListener("keydown", this.key, true); window.removeEventListener("blur", this.blur); document.removeEventListener("visibilitychange", this.visibility);
  }
}
