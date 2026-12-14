import { useEffect, useMemo, useRef, useState } from "react";
import { Touchpad } from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { OutlinePass } from "three/addons/postprocessing/OutlinePass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import {
  canAimLight,
  characterColors,
  diagnoseEvaluated,
  evaluateScene,
  evaluatePreview,
  findSafeView,
  getStagePathPreset,
  terrainAssetKind,
  terrainObjectKind,
  transformMatrix,
  transformFromMatrix,
  type StageAtmosphere,
  type CameraFocus,
  type SceneDocument,
  type EvaluatedScene,
  type Transform,
  type TransformKeyframe,
  type Vec2,
  type Vec3,
  type ViewPose,
  type Region,
  type StageMeshData,
  type StageLight,
} from "@dx/previs";
import { applyCamera, disposeTree, ProgramProjection } from "./projection";
import { HandheldRig, HandheldSurfaces, handheldPickPoint, type HandheldRigSettings } from "./handheld-rig";
import { FlyNavigation } from "./fly-navigation";
import { ViewportZoom } from "./viewport-zoom";
import { reportGraphicsAdapter } from "./graphics";
import { RegionEditing } from "./region-editing";
import { containingRegion, PathPlanning } from "./path-planning";
import { frameBounds, selectionBounds } from "./viewport-framing";
import { stageShortcut, type StageShortcut } from "./viewport-shortcuts";
import { CameraMarkers, cameraPoseMatrix, cameraPoseFromMatrix, cameraPosePatch, cameraRotationDisabledReason, type CameraEditPatch, type CameraPose } from "./camera-editing";
import { CameraModeSession } from "./camera-mode";
import { CameraLensWheel } from "./camera-lens-wheel";
import { PathVisuals, type PathKeyReference } from "./path-visuals";
import { PathKeyPopover } from "./PathKeyPopover";
import { PathKeyDragging } from "./path-key-dragging";
import { positionKeyTimeBounds } from "./path-key-time";
import { CharacterLabels } from "./character-labels";
import { CameraPathVisuals } from "./camera-path-visuals";
import { LightMarkers } from "./light-markers";
import { LightSizeHandles } from "./light-size-handles";
import { rotateLight, type LightSizePatch, type LightPosePatch } from "./stage-lights";
import { EntityPlacement } from "./character-placement";
import { PLACEMENT_DRAG_TYPE, placementId, validPlacementDrag, type PendingPlacement } from "./entity-placement";
import { TerrainPreviewSession } from "./terrain-preview-session";
import { TerrainPreviewProjection } from "./terrain-preview-projection";
import { TerrainBrushEditing } from "./terrain-brush-editing";
import type { TerrainBrushSettings } from "./TerrainPanel";
import type { TerrainStroke } from "@dx/previs";
import "./region-editing.css";
import "./path-planning.css";
import "./character-labels.css";
import "./camera-path-visuals.css";
import "./light-markers.css";

interface Props {
  handheldRig?: HandheldRigSettings;
  handheldAspect?: number;
  handheldRoam?: boolean;
  onHandheldRoamChange?(enabled: boolean): void;
  handheldReview?: boolean;
  onHandheldFocusDistance?(distanceM: number): void;
  onHandheldFlightHeight?(height: number, revision: number): void;
  onHandheldPickFocus?(objectId: string): void;
  handheldSeed?:{id:string;pose:ViewPose};
  handheldSubject?:string;
  handheldFocus?:CameraFocus;
  handheldFov?:number;
  onHandheldFrame?(timeUs:number, view:ViewPose, focus?:CameraFocus):void;
  atmosphereDraft?: StageAtmosphere;
  terrainBrush?: { settings: TerrainBrushSettings; scope: string; disabled: boolean };
  onTerrainStroke?(stroke: TerrainStroke, scope: string): Promise<boolean>;
  onTerrainHeight?(height: number): void;
  onTerrainDiameter?(diameter: number): void;
  onExitTerrain?(): void;
  suspended?: boolean;
  /** Changes when a freshly built scene should be placed piece by piece in front of the person. */
  revealToken?: number;
  /** Point the free view at these objects (with room around them) when the id changes. */
  frameRequest?: { id: number; objectIds: string[] } | null;
  meshes?: ReadonlyMap<string, StageMeshData>;
  language: string;
  scene: SceneDocument;
  timeUs: number;
  frame: number;
  selectedId: string | null;
  selectedCameraId: string | null;
  selectedLightId?: string | null;
  onSelectLight?(id: string | null): void;
  onCommitLight?(id: string, patch: LightPosePatch | LightSizePatch): void | Promise<boolean>;
  pendingPlacement?: PendingPlacement | null;
  onPlaceObject?(position: Vec3): Promise<boolean>;
  onCancelPlacement?(): void;
  previewRequest: { frame?: number; timeUs?: number; cameraId?: string; shotId?: string };
  mode: "translate" | "rotate" | "scale";
  clean: boolean;
  cameraMode?: boolean;
  cameraLensPreviewFov?: number;
  onCameraLensWheelPreview?(fov: number | null): void;
  choreography?: boolean;
  playing?: boolean;
  pathKeyEditingDisabled?: boolean;
  onRetimePathKey(objectId: string, fromUs: number, toUs: number): Promise<boolean>;
  onMovePathKey(objectId: string, timeUs: number, keyframes: TransformKeyframe[], revision: number): Promise<boolean>;
  regionId: string | null;
  drawPoints: Vec2[] | null;
  editingRegion: Region | null;
  pathPlanning: boolean;
  pathTimeUs: number;
  onPathTime(timeUs: number): void;
  onPathWheel?(): void;
  cameraKeyIntervalUs?: number;
  onCameraKeyAdded?(timeUs: number): void;
  navigationEnabled?: boolean;
  roamingDisabled?: boolean;
  onNavigation?(kind: "look" | "move" | "pan"): void;
  onPathPoint(worldPoint: Vec3, timeUs: number, contact?: Vec3, normal?: Vec3): Promise<boolean>;
  onPathStroke(worldPoints: Vec3[], timeUs: number, contacts?: Vec3[], normal?: Vec3, drawn?: boolean, seat?: import("./blocking-route").SeatMark, automated?: boolean): Promise<boolean>;
  onPathExit(): void;
  onEnterObject(id: string, regionId: string | null): void;
  enterToken: number;
  topToken: number;
  terrainFrameToken?: number;
  viewCommand: { id: number; kind: "focus" | "reset" | "capture-camera" | "camera-key" } | null;
  onShortcut(action: StageShortcut): void;
  onSelect(id: string | null): void;
  onSelectCamera(id: string | null): void;
  onCommitCamera(id: string, patch: CameraEditPatch): void | Promise<boolean>;
  onCommit(id: string, transform: Transform): void | Promise<boolean>;
  onPoint(point: Vec2): void;
  onDraftChange(points: Vec2[]): void;
  onDraftUndo(): void;
  onRegionCommit(regionId: string, patch: Pick<Region, "vertices" | "minY" | "maxY">): void;
  onNotice(text: string): void;
  onEnterFailed(restoreRegionId: string | null): void;
}

interface Runtime {
  cameraFocus?:CameraFocus;
  revealToken?: number;
  revealSceneId?: string;
  revealKnown?: Set<string>;
  renderer: THREE.WebGLRenderer;
  projection: ProgramProjection;
  helpers: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  navigation: FlyNavigation;
  zoom: ViewportZoom;
  cameraSession: CameraModeSession;
  lensWheel: CameraLensWheel;
  modeFreeView: ViewPose | null;
  modeSyncKey: string;
  regionEditing: RegionEditing;
  pathPlanning: PathPlanning;
  cameraMarkers: CameraMarkers;
  pathVisuals: PathVisuals;
  pathKeyDragging: PathKeyDragging | null;
  collisionLabels: Array<{ id: string; text: string; position: Vec3 }>;
  cameraPathVisuals: CameraPathVisuals;
  characterLabels: CharacterLabels;
  lightMarkers: LightMarkers;
  lightSizeHandles: LightSizeHandles;
  placement: EntityPlacement;
  terrainEditing: TerrainBrushEditing | null;
  syncTerrainPreview(): void;
  gizmo: TransformControls;
  composer: EffectComposer;
  selectionOutline: OutlinePass;
  collisionOutline: OutlinePass;
  decorations: THREE.Group;
  handle: THREE.Object3D;
  handleStart: THREE.Matrix4;
  objectStart: THREE.Matrix4;
  transformGesture: number;
  previous: ViewPose;
  whole: ViewPose | null;
  terrainBounds: THREE.Box3 | null;
  terrainBoundsScene: SceneDocument | null;
  handheld: HandheldRig;
  surfaces: HandheldSurfaces;
  activeRegion: string | null;
  dragging: boolean;
  down: [number, number];
  cameraDrag: { sceneId: string; revision: number; cameraId: string; timeUs: number; pose: CameraPose; mode: "translate" | "rotate"; patch: CameraEditPatch | null } | null;
  lightDrag: { light: StageLight; sceneId: string; revision: number; mode: "rotate" | "translate";
    inverseStart: THREE.Quaternion; patch: LightPosePatch | null } | null;
  cancelRigDrag(): void;
}
const vector = (v: THREE.Vector3): Vec3 => [v.x, v.y, v.z];
const vectorsDiffer = (a: Vec3, b: Vec3) => a.some((value, i) => Math.abs(value - b[i]!) > 1e-7);
const poseOf = (r: Runtime): ViewPose => ({
  position: vector(r.camera.position),
  target: vector(r.controls.target),
  fov: r.camera.fov,
  aspect: r.camera.aspect,
  near: r.camera.near,
  far: r.camera.far,
});
/** Ground, terrain and floor slabs: what the scene stands on rather than what it shows. */
function isFloor(scene: SceneDocument, object: SceneDocument["objects"][number]): boolean {
  const [x, y, z] = object.size ?? [0, 0, 0];
  return object.kind === "ground" || terrainObjectKind(scene, object) === "terrain"
    || (object.kind === "box" && !object.assetId && Math.abs(y) < 0.3 && Math.max(Math.abs(x), Math.abs(z)) > 8);
}
/** Ground and set first, then furniture and props, then the cast; bigger pieces before smaller. */
function revealOrder(scene: SceneDocument, ids: readonly string[]): string[] {
  const byId = new Map(scene.objects.map(object => [object.id, object]));
  const rank = (id: string) => {
    const object = byId.get(id);
    if (!object) return 9;
    if (isFloor(scene, object)) return 0;
    return object.kind === "character" ? 3 : object.assetId ? 2 : 1;
  };
  const volume = (id: string) => { const size = byId.get(id)?.size; return size ? Math.abs(size[0] * size[1] * size[2]) : 0; };
  return ids.filter(id => byId.get(id)?.kind !== "group").sort((a, b) => rank(a) - rank(b) || volume(b) - volume(a));
}
function setPose(r: Runtime, p: ViewPose) {
  // Consume queued damping before assigning the validated pose; intermediate poses are never rendered.
  const damping = r.controls.enableDamping;
  r.controls.enableDamping = false;
  r.controls.update();
  applyCamera(r.camera, p, p.aspect);
  r.controls.target.fromArray(p.target);
  r.controls.update();
  r.controls.enableDamping = damping;
  r.previous = poseOf(r);
}
/** A nearly overhead view fits the complete landscape while retaining a little relief. */
export function terrainOverviewPose(bounds: THREE.Box3, prior: ViewPose): ViewPose | null {
  const center = bounds.getCenter(new THREE.Vector3());
  const fitted = frameBounds(bounds, { ...prior,
    position: [center.x, center.y + 1, center.z + .18], target: center.toArray() as Vec3 }, 1.2);
  if (!fitted) return null;
  return { ...fitted, far: Math.max(prior.far ?? 1000, bounds.getSize(new THREE.Vector3()).length() * 3) };
}
function framedSize(p: Props) {
  const { width, height } = p.scene.exportSettings;
  const aspect = p.handheldRig && p.handheldAspect;
  if (!aspect || aspect <= 0) return { width, height };
  return aspect < width / height ? { width: Math.max(1, Math.round(height * aspect)), height }
    : { width, height: Math.max(1, Math.round(width / aspect)) };
}
function matrix(transform: Transform) {
  return new THREE.Matrix4().fromArray(transformMatrix(transform));
}
function pathKeyEditingAllowed(p: Props) {
  return !p.suspended && !p.clean && !p.cameraMode && !p.drawPoints && !p.editingRegion &&
    !p.pendingPlacement && !p.terrainBrush && !p.playing && !p.pathKeyEditingDisabled && !!p.selectedId && !p.selectedCameraId;
}

/** Scene projection is shared with export; all visual feedback is isolated in helpers. */
export function StageViewport(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const runtime = useRef<Runtime | null>(null);
  const [roaming, setRoaming] = useState(false);
  const [cruising, setCruising] = useState(false);
  const piloting = !!props.handheldRig;
  const groundIds = useMemo(() => {
    if (!piloting) return [];
    const terrainIds = new Set(props.scene.meshAssets?.filter(asset => terrainAssetKind(asset) === "terrain").map(asset => asset.id));
    return props.scene.objects.filter(object => object.kind === "ground" || (object.assetId && terrainIds.has(object.assetId))
      || (object.stagePath && getStagePathPreset(object.stagePath.presetId)?.kind === "road")
      || (!object.stagePath && object.kind === "box" && /(?:\bfloor\b|地板|地面)/i.test(object.name))).map(object => object.id);
  }, [props.scene, piloting]);
  const current = useRef(props);
  current.current = props;
  const [error, setError] = useState<string | null>(null);
  const handledTerrainFrame = useRef(0);
  const operatorSession = useRef<{ sceneId: string; world: ViewPose; beforeReview?: ViewPose } | null>(null);
  const [pathKey, setPathKey] = useState<(PathKeyReference & { sceneId: string; revision: number }) | null>(null);
  const retimingPath = useRef(false);
  const openPathKey = useRef<(key: PathKeyReference) => void>(() => {});
  openPathKey.current = key => {
    const p = current.current, r = runtime.current;
    if (!r || !pathKeyEditingAllowed(p) || r.dragging || r.pathKeyDragging?.active || r.regionEditing.dragging || r.navigation.active || retimingPath.current || key.objectId !== p.selectedId) return;
    const object = p.scene.objects.find(item => item.id === key.objectId);
    if (!object || object.binding || !positionKeyTimeBounds(object, key.timeUs, p.scene.exportSettings.fps)) return;
    // Leave point placement without seeking, so the popover owns Escape and outside clicks.
    if (p.pathPlanning) p.onPathExit();
    setPathKey({ ...key, sceneId: p.scene.sceneId, revision: p.scene.revision });
  };
  const [bubbles, setBubbles] = useState<
    Array<{ id: string; text: string; x: number; y: number }>
  >([]);
  useEffect(() => {
    if (!host.current) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch (e) {
      setError(String(e));
      return;
    }
    reportGraphicsAdapter(renderer, "stage");
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.current.append(renderer.domElement);
    const revealCaption = document.createElement("div");
    revealCaption.className = "stage-reveal-caption";
    revealCaption.setAttribute("role", "status");
    revealCaption.dataset.testid = "stage-reveal-caption";
    revealCaption.hidden = true;
    host.current.append(revealCaption);
    renderer.domElement.setAttribute(
      "aria-label",
      "3D stage viewport / 三维片场",
    );
    renderer.domElement.setAttribute("data-testid", "stage-canvas");
    renderer.domElement.tabIndex = 0;
    const projection = new ProgramProjection(),
      helpers = new THREE.Scene(),
      camera = new THREE.PerspectiveCamera(50, 1, 0.08, 1000);
    const lockedCamera = new THREE.PerspectiveCamera(), lockedTarget = new THREE.Vector3();
    const handheld = new HandheldRig(), surfaces = new HandheldSurfaces();
    let nextFocusReading = 0, reportedFocus = -1;
    camera.position.set(7, 6, 9);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1, 0);
    // Imported worlds can be hundreds of metres across or above the origin.
    const importedView = props.scene.meshAssets?.length ? props.scene.cameras[0] : undefined;
    if (importedView) {
      applyCamera(camera, importedView, 1);
      controls.target.fromArray(importedView.target);
    }
    // Left drag belongs to picking/Gizmo/drawing; right drag is an in-place fly-camera look.
    // FlyNavigation handles panning and scene-scaled dollying.
    controls.mouseButtons.LEFT = null;
    controls.mouseButtons.MIDDLE = null;
    controls.mouseButtons.RIGHT = null;
    controls.enableRotate = false;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.enableDamping = false;
    // Entering a region frames it once; the editor remains free to leave its boundaries.
    controls.minDistance = 0.01;
    controls.maxDistance = Infinity;
    controls.update();
    const gizmo = new TransformControls(camera, renderer.domElement);
    gizmo.setSpace("world");
    helpers.add(gizmo.getHelper());
    const composer = new EffectComposer(renderer);
    const collisionOutline = new OutlinePass(
      new THREE.Vector2(1, 1),
      projection.scene,
      camera,
    );
    collisionOutline.visibleEdgeColor.set("#fa334a");
    collisionOutline.hiddenEdgeColor.set("#fa334a");
    collisionOutline.edgeThickness = 3;
    collisionOutline.edgeGlow = 1;
    collisionOutline.edgeStrength = 4;
    const selectionOutline = new OutlinePass(
      new THREE.Vector2(1, 1),
      projection.scene,
      camera,
    );
    selectionOutline.visibleEdgeColor.set("#00d8f2");
    selectionOutline.hiddenEdgeColor.set("#00d8f2");
    selectionOutline.edgeThickness = 1;
    selectionOutline.edgeStrength = 4;
    // Additive outlines disappear against white geometry. The pass emits premultiplied edge colour;
    // normal alpha composition retains a distinct cyan edge and the broader red warning on either theme.
    for (const pass of [collisionOutline, selectionOutline]) {
      pass.overlayMaterial.blending = THREE.NormalBlending;
      pass.overlayMaterial.premultipliedAlpha = true;
    }
    const programPass = new RenderPass(projection.scene, camera),
      helperPass = new RenderPass(helpers, camera),
      outputPass = new OutputPass();
    helperPass.clear = false;
    // Outline passes retain the program depth buffer. Keep it so grid/region edges remain occluded by walls;
    // TransformControls already renders its interactive handles without depth testing.
    helperPass.clearDepth = false;
    composer.addPass(programPass);
    composer.addPass(collisionOutline);
    composer.addPass(selectionOutline);
    composer.addPass(helperPass);
    composer.addPass(outputPass);
    const decorations = new THREE.Group(),
      handle = new THREE.Object3D();
    helpers.add(decorations, handle);
    const cameraSession = new CameraModeSession({
      context: () => ({ scene: current.current.scene, cameraId: current.current.selectedCameraId,
        timeUs: current.current.timeUs, enabled: !!current.current.cameraMode && !current.current.clean, playing: !!current.current.playing,
        keyIntervalUs: current.current.cameraKeyIntervalUs }),
      pose: () => poseOf(r),
      restore: pose => { applyCamera(camera, { ...pose, fov: pose.fov ?? camera.fov, near: camera.near, far: camera.far }, camera.aspect); controls.target.fromArray(pose.target); controls.update(); },
      commit: (id, patch) => current.current.onCommitCamera(id, patch),
      keyAdded: timeUs => current.current.onCameraKeyAdded?.(timeUs),
      navigating: () => navigation.active,
      notice: message => current.current.onNotice(message),
    });
    const lensWheel = new CameraLensWheel({
      context: () => ({ scene: current.current.scene, cameraId: current.current.selectedCameraId, timeUs: current.current.timeUs,
        enabled: !!current.current.cameraMode && !current.current.clean && current.current.navigationEnabled !== false, playing: !!current.current.playing }),
      fov: () => camera.fov,
      preview: fov => {
        const p = current.current;
        const saved = evaluateScene(p.scene, p.timeUs).cameras.find(c => c.id === p.selectedCameraId);
        if (p.cameraMode && !p.clean && (fov !== null || saved)) {
          camera.fov = fov ?? saved!.fov; camera.updateProjectionMatrix();
        }
        p.onCameraLensWheelPreview?.(fov);
      },
      commit: (_id, patch) => cameraSession.updateLens(patch),
      notice: message => current.current.onNotice(message),
    });
    const zoom = new ViewportZoom(projection.scene);
    const navigation = new FlyNavigation(
      renderer.domElement,
      camera,
      controls.target,
      () => !current.current.suspended && current.current.navigationEnabled !== false && !current.current.clean && !r.dragging && !r.pathKeyDragging?.active && !r.terrainEditing?.active && !regionEditing.dragging && (!current.current.cameraMode || cameraSession.navigationAllowed),
      () => !current.current.pathPlanning,
      { begin: () => cameraSession.begin(), end: kind => cameraSession.end(kind), cancel: cameraSession.cancel,
        zoomDistance: () => zoom.distance(camera, controls.target),
        handheld: () => current.current.handheldRig,
        roamingChanged: active => {
          setRoaming(active);
          if (current.current.handheldRig) current.current.onHandheldRoamChange?.(active);
        },
        cruisingChanged: setCruising,
        wheel: event => {
          if (!current.current.cameraMode) return false;
          event.preventDefault(); renderer.domElement.focus({ preventScroll: true });
          if (!cameraSession.busy) lensWheel.change(event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? renderer.domElement.clientHeight : 1), event.shiftKey);
          return true;
        },
        activity: kind => current.current.onNavigation?.(kind) },
    );
    const lensVisibility = () => { if (document.hidden) lensWheel.cancel(); };
    renderer.domElement.addEventListener("blur", lensWheel.cancel);
    window.addEventListener("blur", lensWheel.cancel);
    document.addEventListener("visibilitychange", lensVisibility);
    const regionEditing = new RegionEditing(host.current, renderer.domElement, camera, {
      state: () => ({
        sceneId: current.current.scene.sceneId,
        revision: current.current.scene.revision,
        clean: current.current.clean || !!current.current.cameraMode || !!current.current.handheldRig || !!current.current.onHandheldFrame,
        draft: current.current.drawPoints,
        region: current.current.editingRegion,
      }),
      draft: points => current.current.onDraftChange(points),
      commit: (id, bounds) => current.current.onRegionCommit(id, bounds),
      notice: message => current.current.onNotice(message),
      dragging: active => {
        navigation.reset();
        controls.enabled = !active && !current.current.clean && !r.dragging;
        gizmo.enabled = !active && !current.current.clean;
      },
    });
    const pathPlanning = new PathPlanning(host.current, renderer.domElement, camera, {
      geometry: () => projection.scene,
      state: () => ({ active: current.current.pathPlanning && !r.pathKeyDragging?.active, clean: current.current.clean || !!current.current.cameraMode || !!current.current.handheldRig || !!current.current.onHandheldFrame,
        scene: current.current.scene, objectId: current.current.selectedId, meshes: current.current.meshes,
        timeUs: current.current.timeUs, proposedTimeUs: current.current.pathTimeUs, navigating: navigation.active }),
      time: (timeUs, source) => { current.current.onPathTime(timeUs); if (source === "wheel") current.current.onPathWheel?.(); },
      commit: (point, timeUs, contact, normal) => current.current.onPathPoint(point, timeUs, contact, normal),
      commitPath: (points, timeUs, contacts, normal, drawn, seat, automated) => current.current.onPathStroke(points, timeUs, contacts, normal, drawn, seat, automated),
      exit: () => { navigation.reset(); current.current.onPathExit(); },
      notice: text => current.current.onNotice(text),
    });
    helpers.add(pathPlanning.group);
    const cameraMarkers = new CameraMarkers();
    helpers.add(cameraMarkers.group);
    const pathVisuals = new PathVisuals(host.current, key => openPathKey.current(key),
      (key, event) => r.pathKeyDragging?.begin(key, event));
    helpers.add(pathVisuals.group);
    const cameraPathVisuals = new CameraPathVisuals(host.current);
    helpers.add(cameraPathVisuals.group);
    const characterLabels = new CharacterLabels(host.current);
    const lightMarkers = new LightMarkers(host.current, id => current.current.onSelectLight?.(id));
    helpers.add(lightMarkers.aim);
    const lightSizeHandles = new LightSizeHandles(host.current, camera, {
      scope: () => {
        const p = current.current;
        if (!p.selectedLightId || !p.onCommitLight || p.suspended || p.clean || p.cameraMode || p.playing ||
          p.pendingPlacement || p.terrainBrush || p.drawPoints || p.editingRegion || p.pathPlanning ||
          p.handheldRig || p.onHandheldFrame || r.lightDrag || navigation.active) return null;
        return JSON.stringify([p.scene.sceneId, p.scene.revision, p.selectedLightId, p.mode]);
      },
      selected: () => lightMarkers.selected,
      language: () => current.current.language,
      dragging: active => {
        r.dragging = active;
        if (active) navigation.reset();
        controls.enabled = !active && !current.current.clean && !current.current.cameraMode;
        gizmo.enabled = controls.enabled;
      },
      preview: light => { projection.previewLightSize(light); lightMarkers.setAim(light); },
      restore: id => {
        if (runtime.current !== r) return;
        const p = current.current, light = p.scene.lights.find(item => item.id === id);
        if (light) projection.previewLightSize(light);
        if (p.selectedLightId === id) lightMarkers.setAim(light);
      },
      commit: async (id, patch) => current.current.onCommitLight?.(id, patch),
      notice: message => current.current.onNotice(message),
    });
    const placement = new EntityPlacement(); helpers.add(placement.group);
    const previewProjection = new TerrainPreviewProjection(projection);
    let previewBasis: { scope: string; scene: SceneDocument } | null = null;
    const canShowPreview = () => {
      const p = current.current;
      return previewBasis && p.terrainBrush?.scope === previewBasis.scope &&
        p.scene.sceneId === previewBasis.scene.sceneId && p.scene.revision === previewBasis.scene.revision &&
        !p.clean && !p.cameraMode && !p.playing;
    };
    const preview = new TerrainPreviewSession({
      present: patch => {
        if (canShowPreview()) previewProjection.show(current.current.scene, current.current.meshes, patch);
      },
      clear: () => previewProjection.clear(),
      error: message => current.current.onNotice(message),
    });
    const r: Runtime = {
      renderer,
      projection,
      helpers,
      camera,
      controls,
      navigation,
      zoom,
      cameraSession,
      lensWheel,
      modeFreeView: null,
      modeSyncKey: "",
      regionEditing,
      pathPlanning,
      cameraMarkers,
      pathVisuals,
      pathKeyDragging: null,
      collisionLabels: [],
      cameraPathVisuals,
      characterLabels,
      lightMarkers,
      lightSizeHandles,
      placement,
      terrainEditing: null,
      syncTerrainPreview: () => {
        if (!previewBasis) return;
        if (canShowPreview()) previewProjection.refresh();
        else { preview.clear(); previewBasis = null; }
      },
      gizmo,
      composer,
      selectionOutline,
      collisionOutline,
      decorations,
      handle,
      handleStart: new THREE.Matrix4(),
      objectStart: new THREE.Matrix4(),
      transformGesture: 0,
      previous: {
        position: [7, 6, 9],
        target: [0, 1, 0],
        fov: 50,
        aspect: 1,
        near: 0.08,
      },
      whole: null,
      terrainBounds: null,
      terrainBoundsScene: null,
      handheld, surfaces,
      activeRegion: null,
      dragging: false,
      down: [0, 0],
      cameraDrag: null,
      lightDrag: null,
      cancelRigDrag: () => {},
    };
    runtime.current = r;
    r.terrainEditing = new TerrainBrushEditing(renderer.domElement, camera, {
      context: () => { const p = current.current; return {
        enabled: !p.suspended && !!p.terrainBrush && !p.clean && !p.cameraMode && !p.playing,
        disabled: p.terrainBrush?.disabled ?? true, scope: p.terrainBrush?.scope ?? "",
        settings: p.terrainBrush?.settings as TerrainBrushSettings, scene: p.scene, navigating: navigation.active, language: p.language,
      }; },
      instances: () => projection.instances,
      preview: (stroke, scope) => {
        const p = current.current;
        if (!p.meshes || p.terrainBrush?.scope !== scope) return;
        if (!previewBasis || previewBasis.scope !== scope) previewBasis = { scope, scene: p.scene };
        preview.enqueue(p.scene, p.meshes, scope, stroke);
      },
      clearPreview: () => { preview.clear(); previewBasis = null; },
      commit: async (stroke, scope) => {
        preview.finish();
        let changed = false;
        try {
          changed = await current.current.onTerrainStroke?.(stroke, scope) ?? false;
          return changed;
        } finally {
          if (!changed) { preview.clear(); previewBasis = null; }
        }
      },
      pickHeight: height => current.current.onTerrainHeight?.(height),
      diameter: diameter => current.current.onTerrainDiameter?.(diameter),
      exit: () => current.current.onExitTerrain?.(),
      dragging: active => { if (active) navigation.reset(); controls.enabled = !active && !current.current.clean; gizmo.enabled = !active && !current.current.terrainBrush; },
      notice: text => current.current.onNotice(text),
    });
    helpers.add(r.terrainEditing.group);
    r.pathKeyDragging = new PathKeyDragging(renderer.domElement, camera, {
      context: () => ({ scene: current.current.scene, objectId: current.current.selectedId, timeUs: current.current.timeUs, meshes: current.current.meshes,
        enabled: pathKeyEditingAllowed(current.current) && !r.dragging && !regionEditing.dragging && !navigation.active && !retimingPath.current }),
      pick: ray => pathVisuals.pick(ray), geometry: () => projection.scene,
      begin: () => {
        setPathKey(null); navigation.reset(); controls.enabled = false;
        gizmo.enabled = false; gizmo.getHelper().visible = false;
      },
      preview: (draft, key) => {
        const p = current.current, scene = draft ?? p.scene, time = draft && key ? key.timeUs : p.timeUs;
        const frame = p.clean ? evaluatePreview(scene, p.previewRequest)
          : evaluateScene(scene, time, { cameraId: p.cameraMode ? p.selectedCameraId ?? undefined : undefined });
        projection.update(frame, p.clean || p.cameraMode ? undefined : characterColors(scene.objects), p.atmosphereDraft);
        characterLabels.setFrame(frame, projection.instances);
        pathVisuals.setScene(scene, p.selectedId, p.choreography);
        refreshFeedback(r, frame, p);
      },
      end: () => {
        const p = current.current;
        controls.enabled = !p.clean && !p.cameraMode; gizmo.detach();
        if (!pathKeyEditingAllowed(p) || p.pathPlanning) return;
        const selected = p.selectedId && projection.instances.get(p.selectedId);
        if (selected) {
          selected.updateMatrixWorld(true);
          selected.matrixWorld.decompose(handle.position, handle.quaternion, handle.scale);
          handle.updateMatrixWorld(true); gizmo.attach(handle); gizmo.setMode(p.mode); gizmo.enabled = true;
        }
      },
      click: key => openPathKey.current(key),
      commit: (key, keyframes, expected) => {
        const p = current.current;
        if (p.scene.sceneId !== expected.sceneId || p.scene.revision !== expected.revision || p.selectedId !== key.objectId || !pathKeyEditingAllowed(p))
          return Promise.resolve(false);
        return p.onMovePathKey(key.objectId, key.timeUs, keyframes, expected.revision);
      },
      notice: message => current.current.onNotice(message),
    });
    let gizmoPointerGesture = false;
    const restoreObjectDraft = (gesture: number) => {
      // A rejected async write must never overwrite a newer live transform gesture.
      if (runtime.current !== r || r.dragging || r.transformGesture !== gesture) return;
      const p = current.current;
      const frame = p.clean ? evaluatePreview(p.scene, p.previewRequest)
        : evaluateScene(p.scene, p.timeUs, { cameraId: p.cameraMode ? p.selectedCameraId ?? undefined : undefined });
      projection.update(frame, p.clean || p.cameraMode ? undefined : characterColors(p.scene.objects), p.atmosphereDraft);
      characterLabels.setFrame(frame, projection.instances);
      refreshFeedback(r, frame, p);
      const selected = p.selectedId && projection.instances.get(p.selectedId);
      if (selected && !p.clean && !p.cameraMode) {
        selected.updateMatrixWorld(true);
        selected.matrixWorld.decompose(handle.position, handle.quaternion, handle.scale);
        handle.updateMatrixWorld(true);
      }
    };
    const restoreLight = (id: string) => {
      const p = current.current, light = p.scene.lights.find(item => item.id === id);
      if (!light) return;
      projection.previewLightPose(light);
      if (p.selectedLightId !== id) return;
      lightMarkers.setAim(light);
      handle.position.fromArray(light.position);
      handle.quaternion.identity();
      handle.updateMatrixWorld(true);
    };
    let cancellingRig = false;
    const changeDrag = (event: { value: unknown }) => {
      r.dragging = !!event.value;
      if (r.dragging) { r.transformGesture++; navigation.reset(); gizmoPointerGesture = true; }
      controls.enabled = !r.dragging;
      const p = current.current;
      if (cancellingRig) return;
      if (r.lightDrag && !r.dragging) {
        const drag = r.lightDrag;
        r.lightDrag = null;
        const id = drag.light.id;
        if (drag.patch && drag.sceneId === p.scene.sceneId && drag.revision === p.scene.revision && id === p.selectedLightId) {
          const gesture = r.transformGesture;
          const rollback = () => {
            if (runtime.current === r && r.transformGesture === gesture && current.current.scene.sceneId === drag.sceneId) restoreLight(id);
          };
          void Promise.resolve(p.onCommitLight?.(id, drag.patch)).then(saved => {
            if (saved === false) rollback();
          }).catch(error => { rollback(); current.current.onNotice(String(error)); });
        } else restoreLight(id);
        return;
      }
      if (p.selectedLightId && !p.selectedId && !p.selectedCameraId) {
        const light = p.scene.lights.find(item => item.id === p.selectedLightId);
        if (r.dragging && light && light.type !== "ambient") {
          r.lightDrag = { light, sceneId: p.scene.sceneId, revision: p.scene.revision, mode: canAimLight(light.type) && p.mode === "rotate" ? "rotate" : "translate",
            inverseStart: handle.quaternion.clone().invert(), patch: null };
        }
        return;
      }
      if (r.cameraDrag && !r.dragging) {
        const drag = r.cameraDrag;
        r.cameraDrag = null;
        if (drag.sceneId === p.scene.sceneId && drag.revision === p.scene.revision && drag.cameraId === p.selectedCameraId && drag.timeUs === p.timeUs && drag.patch)
          p.onCommitCamera(drag.cameraId, drag.patch);
        cameraMarkers.update(evaluateScene(p.scene, p.timeUs).cameras, p.scene.exportSettings.width / p.scene.exportSettings.height, p.selectedCameraId);
        return;
      }
      if (p.selectedCameraId && !p.selectedId) {
        const camera = evaluateScene(p.scene, p.timeUs).cameras.find(item => item.id === p.selectedCameraId);
        if (r.dragging && camera) {
          r.cameraDrag = { sceneId: p.scene.sceneId, revision: p.scene.revision, cameraId: camera.id, timeUs: p.timeUs,
            pose: { position: camera.position, target: camera.target, fov: camera.fov }, mode: p.mode === "rotate" ? "rotate" : "translate", patch: null };
        }
        return;
      }
      const
        object = p.scene.objects.find((x) => x.id === p.selectedId),
        instance = object && projection.instances.get(object.id);
      if (!object || !instance) return;
      if (r.dragging) {
        handle.updateMatrixWorld(true);
        r.handleStart.copy(handle.matrixWorld).invert();
        instance.updateMatrixWorld(true);
        r.objectStart.copy(instance.matrixWorld);
        return;
      }
      instance.updateMatrixWorld(true);
      let m = instance.matrixWorld.clone();
      const evaluated = evaluateScene(p.scene, p.timeUs);
      if (object.parentId) {
        const parent = evaluated.objects.find((o) => o.id === object.parentId);
        if (parent) m = matrix(parent.world).invert().multiply(m);
      }
      if (object.binding) {
        const joint = evaluated.objects
          .find((o) => o.id === object.binding!.characterId)
          ?.joints.find((j) => j.id === object.binding!.jointId);
        if (joint)
          m = matrix(joint.world).invert().multiply(instance.matrixWorld);
      }
      if (!instance.matrixWorld.equals(r.objectStart)) {
        const gesture = r.transformGesture;
        try {
          void Promise.resolve(p.onCommit(object.id, transformFromMatrix(m.elements))).then(saved => {
            if (saved === false) restoreObjectDraft(gesture);
          }).catch(error => { restoreObjectDraft(gesture); current.current.onNotice(String(error)); });
        } catch (error) { restoreObjectDraft(gesture); p.onNotice(String(error)); }
      }
    };
    gizmo.addEventListener("dragging-changed", changeDrag);
    const previewDrag = () => {
      if (!r.dragging || cancellingRig) return;
      const p = current.current;
      if (r.lightDrag) {
        const drag = r.lightDrag, light = drag.light;
        if (drag.sceneId !== p.scene.sceneId || drag.revision !== p.scene.revision || light.id !== p.selectedLightId) return;
        if (drag.mode === "rotate") {
          const rotation = handle.quaternion.clone().multiply(drag.inverseStart);
          drag.patch = rotateLight(light, rotation);
        } else {
          const position = vector(handle.position);
          drag.patch = vectorsDiffer(position, light.position) ? { position } : null;
          if (drag.patch && (light.type === "spot" || light.type === "area")) {
            drag.patch.target = new THREE.Vector3().fromArray(light.target).add(handle.position)
              .sub(new THREE.Vector3().fromArray(light.position)).toArray();
          }
        }
        const draft = { ...light, ...drag.patch };
        projection.previewLightPose(draft);
        lightMarkers.setAim(draft);
        return;
      }
      if (r.cameraDrag) {
        const drag = r.cameraDrag;
        if (drag.sceneId !== p.scene.sceneId || drag.revision !== p.scene.revision || drag.cameraId !== p.selectedCameraId || drag.timeUs !== p.timeUs) return;
        handle.updateMatrixWorld(true);
        try {
          const pose = cameraPoseFromMatrix(handle.matrixWorld, drag.pose);
          const moved = pose.position.some((value, i) => Math.abs(value - drag.pose.position[i]!) > 1e-7)
            || pose.target.some((value, i) => Math.abs(value - drag.pose.target[i]!) > 1e-7);
          drag.patch = moved ? cameraPosePatch(p.scene, drag.cameraId, drag.timeUs, pose, drag.mode) : null;
          const draft = drag.patch ? { ...p.scene, cameras: p.scene.cameras.map(camera => camera.id === drag.cameraId ? { ...camera, ...drag.patch } : camera) } : p.scene;
          cameraMarkers.update(evaluateScene(draft, p.timeUs).cameras, p.scene.exportSettings.width / p.scene.exportSettings.height, p.selectedCameraId);
        } catch (error) { drag.patch = null; p.onNotice(String(error)); }
        return;
      }
      const
        object = p.scene.objects.find((o) => o.id === p.selectedId),
        instance = object && projection.instances.get(object.id);
      if (!object || !instance) return;
      handle.updateMatrixWorld(true);
      instance.matrix
        .copy(handle.matrixWorld)
        .multiply(r.handleStart)
        .multiply(r.objectStart);
      instance.updateMatrixWorld(true);
      let m = instance.matrixWorld.clone();
      const evaluated = evaluateScene(p.scene, p.timeUs);
      const ancestor = object.binding
        ? evaluated.objects
            .find((o) => o.id === object.binding!.characterId)
            ?.joints.find((j) => j.id === object.binding!.jointId)?.world
        : object.parentId
          ? evaluated.objects.find((o) => o.id === object.parentId)?.world
          : null;
      if (ancestor) m = matrix(ancestor).invert().multiply(m);
      const transform = transformFromMatrix(m.elements);
      const draft = structuredClone(p.scene),
        o = draft.objects.find((x) => x.id === object.id)!;
      if (o.binding) o.binding.offset = transform;
      else o.transform = transform;
      // A gizmo directly previews the root transform at this playhead, without writing animation history.
      o.keyframes = [];
      const moved = evaluateScene(draft, p.timeUs);
      for (const candidate of moved.objects) {
        if (candidate.id === object.id) continue;
        const model = projection.instances.get(candidate.id);
        if (!model) continue;
        model.matrix.fromArray(candidate.worldMatrix);
        model.updateMatrixWorld(true);
      }
      characterLabels.setFrame(moved, projection.instances);
      refreshFeedback(r, moved, p);
    };
    gizmo.addEventListener("objectChange", previewDrag);
    const cancelRigDrag = () => {
      if (!r.cameraDrag && !r.lightDrag) return;
      const lightId = r.lightDrag?.light.id;
      r.cameraDrag = null;
      r.lightDrag = null;
      cancellingRig = true;
      gizmo.reset();
      gizmo.dragging = false;
      cancellingRig = false;
      gizmo.axis = null;
      r.dragging = false;
      controls.enabled = !current.current.clean;
      if (lightId) { restoreLight(lightId); return; }
      const p = current.current, cameras = evaluateScene(p.scene, p.timeUs).cameras;
      cameraMarkers.update(cameras, p.scene.exportSettings.width / p.scene.exportSettings.height, p.selectedCameraId);
      const selected = cameras.find(camera => camera.id === p.selectedCameraId);
      if (selected) { cameraPoseMatrix(selected).decompose(handle.position, handle.quaternion, handle.scale); handle.updateMatrixWorld(true); }
    };
    r.cancelRigDrag = cancelRigDrag;
    const cancelKey = (event: KeyboardEvent) => {
      if (event.code === "Escape" && (r.cameraDrag || r.lightDrag)) { event.preventDefault(); cancelRigDrag(); }
      if (event.code === "Escape" && current.current.pendingPlacement) { event.preventDefault(); current.current.onCancelPlacement?.(); }
    };
    renderer.domElement.addEventListener("pointercancel", cancelRigDrag);
    window.addEventListener("blur", cancelRigDrag);
    window.addEventListener("keydown", cancelKey);
    let selectedBeforeClick: string | null = null;
    const pointerRay = (event: PointerEvent | MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1,
        1 - (event.clientY - rect.top) / rect.height * 2), camera);
      return ray;
    };
    let focusTap: { id: number; x: number; y: number } | undefined;
    const pointerDown = (event: PointerEvent) => {
      focusTap = current.current.handheldRig && event.button === 0 && !navigation.roaming
        ? { id: event.pointerId, x: event.clientX, y: event.clientY } : undefined;
      if (event.button === 0) {
        gizmoPointerGesture = false;
        r.down = [event.clientX, event.clientY];
        if (current.current.pendingPlacement) {
          event.preventDefault(); event.stopImmediatePropagation();
          renderer.domElement.focus({ preventScroll: true }); return;
        }
      }
    };
    const mouseDown = (event: MouseEvent) => {
      if (event.button === 0 && event.detail === 1) selectedBeforeClick = current.current.selectedId;
    };
    let placing = false;
    const commitPlacement = (point: Vec3) => {
      const p = current.current;
      if (placing || !p.pendingPlacement || !p.onPlaceObject || p.clean || p.cameraMode || navigation.active) return;
      placing = true;
      void p.onPlaceObject(point).catch(error => p.onNotice(String(error))).finally(() => { placing = false; });
    };
    const placementMove = (event: PointerEvent) => {
      if (focusTap?.id === event.pointerId && Math.hypot(event.clientX - focusTap.x, event.clientY - focusTap.y) > 4) focusTap = undefined;
      if (current.current.pendingPlacement && !navigation.active) placement.move(pointerRay(event));
    };
    const placementLeave = () => placement.hide();
    const placementDragOver = (event: DragEvent) => {
      const p = current.current;
      if (!p.pendingPlacement || p.clean || p.cameraMode || !event.dataTransfer?.types.includes(PLACEMENT_DRAG_TYPE)) return;
      event.preventDefault(); event.stopPropagation();
      event.dataTransfer.dropEffect = placement.move(pointerRay(event)) ? "copy" : "none";
    };
    const placementDrop = (event: DragEvent) => {
      const p = current.current;
      if (!event.dataTransfer || !validPlacementDrag(event.dataTransfer.getData(PLACEMENT_DRAG_TYPE), p.pendingPlacement, p.scene.sceneId)) return;
      event.preventDefault(); event.stopPropagation();
      const point = placement.move(pointerRay(event));
      if (!point || placing || p.clean || p.cameraMode) { event.dataTransfer.dropEffect = "none"; return; }
      event.dataTransfer.dropEffect = "copy"; renderer.domElement.focus({ preventScroll: true });
      commitPlacement(point);
    };
    const pointerUp = (event: PointerEvent) => {
      const p = current.current;
      if (p.handheldRig) {
        if (focusTap?.id === event.pointerId && event.button === 0 && p.onHandheldPickFocus &&
          Math.hypot(event.clientX - focusTap.x, event.clientY - focusTap.y) <= 4) {
          const rect = renderer.domElement.getBoundingClientRect();
          const point = handheldPickPoint(event.clientX, event.clientY, rect, handheld.camera.aspect);
          const picked = point && surfaces.pick(handheld.camera, point, projection.instances, projection.groundSurface);
          if (picked) p.onHandheldPickFocus(picked);
        }
        focusTap = undefined;
        return;
      }
      if (p.terrainBrush || p.onHandheldFrame) return;
      if (event.button === 0 && p.pendingPlacement) {
        event.preventDefault(); event.stopImmediatePropagation();
        if (placing || navigation.active || Math.hypot(event.clientX - r.down[0], event.clientY - r.down[1]) > 4) return;
        const point = placement.move(pointerRay(event));
        if (point) commitPlacement(point);
        return;
      }
      if (event.button === 0 && gizmoPointerGesture) { gizmoPointerGesture = false; return; }
      if (
        event.button !== 0 ||
        r.dragging ||
        gizmo.axis ||
        Math.hypot(event.clientX - r.down[0], event.clientY - r.down[1]) > 4 ||
        p.clean || p.cameraMode || p.pathPlanning
      )
        return;
      const rect = renderer.domElement.getBoundingClientRect(),
        ray = new THREE.Raycaster();
      ray.setFromCamera(
        new THREE.Vector2(
          ((event.clientX - rect.left) / rect.width) * 2 - 1,
          (-(event.clientY - rect.top) / rect.height) * 2 + 1,
        ),
        camera,
      );
      if (p.drawPoints) {
        const at = new THREE.Vector3();
        if (
          ray.ray.intersectPlane(
            new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
            at,
          )
        )
          p.onPoint([
            Math.round(at.x * 100) / 100,
            Math.round(at.z * 100) / 100,
          ]);
        return;
      }
      if (p.editingRegion) return;
      if (pathKeyEditingAllowed(p) && !retimingPath.current) {
        const key = pathVisuals.pick(ray);
        if (key) { openPathKey.current(key); return; }
      }
      const cameraHit = ray.intersectObjects([...cameraMarkers.instances.values()].filter(instance => instance.visible), true)[0];
      if (cameraHit?.object.userData.cameraId) {
        p.onSelectCamera(String(cameraHit.object.userData.cameraId));
        return;
      }
      const found = ray
        .intersectObjects([...projection.instances.values()], true)
        .find(
          (hit) =>
            hit.object.userData.objectId &&
            projection.instances.get(String(hit.object.userData.objectId))
              ?.visible,
        );
      p.onSelect(found ? String(found.object.userData.objectId) : null);
    };
    const doubleClick = (event: MouseEvent) => {
      const p = current.current;
      if (p.clean || p.cameraMode || p.handheldRig || p.onHandheldFrame || p.pathPlanning || p.terrainBrush || p.pendingPlacement || p.editingRegion || p.drawPoints || r.dragging || !p.selectedId || selectedBeforeClick !== p.selectedId) return;
      const rect = renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera);
      if (pathVisuals.pick(ray)) return;
      const hit = ray.intersectObjects([...projection.instances.values()], true)
        .find(item => item.object.userData.objectId && projection.instances.get(String(item.object.userData.objectId))?.visible);
      if (hit?.object.userData.objectId !== p.selectedId) return;
      const object = evaluateScene(p.scene, p.timeUs).objects.find(item => item.id === p.selectedId);
      const bounds = selectionBounds(p.scene.objects, projection.instances, p.selectedId);
      const fitted = bounds && frameBounds(bounds, poseOf(r));
      if (!object || !fitted) return;
      navigation.reset();
      const regionId = containingRegion(p.scene, object.world.position);
      if (regionId && !r.whole) r.whole = poseOf(r);
      if (!regionId) r.whole = null;
      r.activeRegion = regionId;
      setPose(r, fitted);
      p.onEnterObject(object.id, regionId);
    };
    renderer.domElement.addEventListener("pointerdown", pointerDown, true);
    renderer.domElement.addEventListener("mousedown", mouseDown);
    renderer.domElement.addEventListener("pointerup", pointerUp);
    renderer.domElement.addEventListener("pointermove", placementMove);
    renderer.domElement.addEventListener("pointerleave", placementLeave);
    renderer.domElement.addEventListener("dragover", placementDragOver);
    renderer.domElement.addEventListener("dragleave", placementLeave);
    renderer.domElement.addEventListener("drop", placementDrop);
    renderer.domElement.addEventListener("dblclick", doubleClick);
    const draftKey = (event: KeyboardEvent) => {
      if (current.current.drawPoints && event.code === "Backspace") {
        event.preventDefault();
        event.stopPropagation();
        regionEditing.cancel();
        current.current.onDraftUndo();
      }
    };
    const viewportHost = host.current;
    viewportHost.addEventListener("keydown", draftKey);
    const shortcutKey = (event: KeyboardEvent) => {
      const p = current.current;
      if (p.handheldRig || p.onHandheldFrame) return;
      if (p.cameraMode) {
        if (event.code === "Escape" && lensWheel.active) {
          event.preventDefault(); event.stopPropagation(); lensWheel.cancel(); return;
        }
        if (event.code === "Escape" && cameraSession.active) {
          event.preventDefault(); event.stopPropagation(); navigation.reset(); return;
        }
        if (event.code === "KeyF" && !event.repeat && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey && !p.clean) {
          event.preventDefault(); event.stopPropagation(); void cameraSession.addKey();
        }
        return;
      }
      const action = stageShortcut(event, {
        clean: p.clean,
        navigating: navigation.active,
        dragging: r.dragging || regionEditing.dragging || !!r.pathKeyDragging?.active,
        drawing: p.drawPoints !== null || p.pathPlanning || !!p.terrainBrush,
      });
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      p.onShortcut(action);
    };
    renderer.domElement.addEventListener("keydown", shortcutKey);
    const resize = () => {
      if (!host.current || current.current.suspended) return;
      const width = Math.max(1, host.current.clientWidth),
        height = Math.max(1, host.current.clientHeight);
      const p = current.current;
      const framed = p.clean || p.cameraMode || !!p.handheldRig || !!p.onHandheldFrame;
      const frameSize = framedSize(p);
      renderer.setSize(
        framed ? frameSize.width : width,
        framed ? frameSize.height : height,
        false,
      );
      camera.aspect = framed
        ? frameSize.width / frameSize.height
        : width / height;
      camera.updateProjectionMatrix();
      composer.setSize(width, height);
      if (!p.clean && !p.cameraMode) {
        r.previous = { ...r.previous, aspect: camera.aspect };
        if (r.whole) r.whole = { ...r.whole, aspect: camera.aspect };
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host.current);
    resize();
    let raf = 0,
      bubbleAt = 0,
      lastTick = performance.now();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const p = current.current;
      const now = performance.now(),
        elapsed = (now - lastTick) / 1000;
      lastTick = now;
      if (p.suspended) return;
      r.pathKeyDragging?.sync();
      if (!p.clean) {
        cameraSession.sync(); lensWheel.sync();
        navigation.update(elapsed);
        controls.update();
        if (!p.cameraMode && r.terrainBounds) {
          // Keep large archived landscapes stable from afar, restoring close inspection
          // as the free camera approaches or enters the scene. Authored lenses stay intact.
          const near = Math.max(.05, Math.min(5, r.terrainBounds.distanceToPoint(camera.position) * .015));
          if (Math.abs(camera.near - near) > .001) { camera.near = near; camera.updateProjectionMatrix(); }
        }
        if (!p.cameraMode) r.previous = poseOf(r);
      }
      r.terrainEditing?.update();
      pathPlanning.update();
      const showHelpers = !p.clean && !p.cameraMode && !p.handheldRig && !p.onHandheldFrame;
      pathVisuals.update(camera, showHelpers, pathKeyEditingAllowed(p) && !r.dragging && !r.pathKeyDragging?.active && !regionEditing.dragging && !navigation.active && !retimingPath.current);
      cameraPathVisuals.update(camera, showHelpers, p.timeUs);
      characterLabels.update(camera, showHelpers);
      lightMarkers.update(camera, showHelpers && !p.pendingPlacement && !!p.onSelectLight,
        r.lightDrag ? { id: r.lightDrag.light.id, position: handle.position } : null);
      lightSizeHandles.update();
      if (p.clean || p.cameraMode || !p.pendingPlacement) placement.group.visible = false;
      renderer.domElement.dataset.placementKind = p.pendingPlacement?.kind ?? "";
      renderer.domElement.dataset.placementId = p.pendingPlacement ? placementId(p.pendingPlacement) : "";
      renderer.domElement.dataset.placementPosition = placement.group.visible && placement.position ? JSON.stringify(placement.position) : "";
      if (!p.clean && !p.cameraMode) {
        cameraMarkers.updatePickScale(camera, renderer.domElement.clientHeight);
        // A camera moved into the user's view must not draw its transform gizmo around the lens.
        // Visibility follows actual proximity, so navigation away reveals the same rig again.
        if (p.selectedCameraId && !p.selectedId && gizmo.object === handle) {
          const visible = cameraMarkers.instances.get(p.selectedCameraId)?.visible ?? false;
          gizmo.getHelper().visible = visible;
          gizmo.enabled = visible;
        }
      }
      renderer.autoClear = true;
      const filming = p.handheldRig || p.onHandheldFrame;
      const subject = filming && p.handheldSubject ? projection.instances.get(p.handheldSubject) : undefined;
      if (subject) {
        subject.getWorldPosition(lockedTarget);
        if (subject.userData.kind === "character") lockedTarget.y += 1;
      }
      let display = camera, pose = poseOf(r), focus = r.cameraFocus;
      if (p.handheldRig) {
        const height = handheld.update(camera, controls.target, p.handheldRig, surfaces,
          elapsed, p.handheldFov, subject && p.handheldSubject ? { id: p.handheldSubject, point: lockedTarget } : undefined);
        const measured = Math.round(height * 100) / 100;
        if (Math.abs(measured - p.handheldRig.height) >= .009)
          p.onHandheldFlightHeight?.(measured, p.handheldRig.heightRevision ?? 0);
        display = handheld.camera;
        pose = handheld.pose();
        focus = surfaces.focus(display, p.handheldFocus, now, projection.instances, projection.groundSurface);
        if (focus && focus.mode !== "off" && now >= nextFocusReading) {
          nextFocusReading = now + 120;
          const distance = Math.round(focus.distanceM * 10) / 10;
          if (distance !== reportedFocus) { reportedFocus = distance; p.onHandheldFocusDistance?.(distance); }
        }
      } else if (p.onHandheldFrame) {
        // Legacy quick recordings store the navigation pose. Their lens/subject
        // choices are applied later by the existing editable take treatment.
        lockedCamera.copy(camera, false);
        if (p.handheldFov !== undefined) { lockedCamera.fov = p.handheldFov; lockedCamera.updateProjectionMatrix(); }
        if (subject) lockedCamera.lookAt(lockedTarget);
        lockedCamera.updateMatrixWorld();
        display = lockedCamera;

        focus = p.handheldFocus;
      } else if (p.clean) {
        reportedFocus = -1;
        pose.target = vector(camera.getWorldDirection(new THREE.Vector3()).add(camera.position));
      }
      // Read-only inspection and take samples describe the actual photographed view.
      renderer.domElement.dataset.editorView = JSON.stringify({ ...pose, up: vector(display.up) });
      p.onHandheldFrame?.(p.timeUs, pose, focus);
      if (p.clean || filming) { if (projection.revealing) projection.finishReveal(); }
      const placing = p.clean || filming ? null : projection.tickReveal(now);
      const captionText = placing ? `${p.language === "zh" ? "摆放" : "Placing"} ${placing.name} · ${placing.done}/${placing.total}` : "";
      if (captionText !== revealCaption.textContent) { revealCaption.textContent = captionText; revealCaption.hidden = !captionText; }
      if (p.clean || p.cameraMode || filming) projection.render(renderer, display, focus);
      else composer.render();
      regionEditing.update();
      if (performance.now() - bubbleAt > 120) {
        bubbleAt = performance.now();
        setBubbles(
          !showHelpers
            ? []
            : r.collisionLabels.flatMap(({ id, position, text }) => {
                const point = new THREE.Vector3()
                  .fromArray(position)
                  .add(new THREE.Vector3(0, 2.1, 0))
                  .project(camera);
                if (point.z > 1) return [];
                return [
                  {
                    id,
                    text,
                    x: ((point.x + 1) / 2) * renderer.domElement.clientWidth,
                    y: ((1 - point.y) / 2) * renderer.domElement.clientHeight,
                  },
                ];
              }),
        );
      }
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      r.pathKeyDragging?.dispose();
      regionEditing.dispose();
      pathPlanning.dispose();
      cameraMarkers.dispose();
      pathVisuals.dispose();
      cameraPathVisuals.dispose();
      characterLabels.dispose();
      lightSizeHandles.dispose();
      lightMarkers.dispose();
      placement.dispose();
      r.terrainEditing?.dispose();
      preview.dispose();
      navigation.dispose();
      cameraSession.dispose();
      renderer.domElement.removeEventListener("blur", lensWheel.cancel);
      window.removeEventListener("blur", lensWheel.cancel);
      document.removeEventListener("visibilitychange", lensVisibility);
      lensWheel.dispose();
      renderer.domElement.removeEventListener("pointerdown", pointerDown, true);
      renderer.domElement.removeEventListener("pointercancel", cancelRigDrag);
      window.removeEventListener("blur", cancelRigDrag);
      window.removeEventListener("keydown", cancelKey);
      renderer.domElement.removeEventListener("mousedown", mouseDown);
      renderer.domElement.removeEventListener("pointerup", pointerUp);
      renderer.domElement.removeEventListener("pointermove", placementMove);
      renderer.domElement.removeEventListener("pointerleave", placementLeave);
      renderer.domElement.removeEventListener("dragover", placementDragOver);
      renderer.domElement.removeEventListener("dragleave", placementLeave);
      renderer.domElement.removeEventListener("drop", placementDrop);
      renderer.domElement.removeEventListener("dblclick", doubleClick);
      renderer.domElement.removeEventListener("keydown", shortcutKey);
      viewportHost.removeEventListener("keydown", draftKey);
      gizmo.dispose();
      for (const pass of [
        programPass,
        collisionOutline,
        selectionOutline,
        helperPass,
        outputPass,
      ])
        pass.dispose();
      composer.dispose();
      controls.dispose();
      projection.dispose();
      disposeTree(r.decorations);
      renderer.dispose();
      renderer.domElement.remove();
      revealCaption.remove();
      runtime.current = null;
    };
  }, []);

  useEffect(() => {
    if (!props.suspended) return;
    const r = runtime.current;
    r?.navigation.reset(); r?.regionEditing.cancel(); r?.terrainEditing?.cancel();
    r?.cancelRigDrag(); r?.lensWheel.cancel();
  }, [props.suspended]);

  useEffect(() => {
    setPathKey(key => key && (!pathKeyEditingAllowed(props) || key.objectId !== props.selectedId ||
      key.sceneId !== props.scene.sceneId || key.revision !== props.scene.revision) ? null : key);
  }, [props.scene.sceneId, props.scene.revision, props.selectedId, props.selectedCameraId, props.clean,
    props.cameraMode, props.pathPlanning, props.drawPoints, props.editingRegion, props.playing, props.pathKeyEditingDisabled]);

  useEffect(() => {
    runtime.current?.navigation.reset();
    runtime.current?.regionEditing.cancel();
    if ((props.pathPlanning || props.cameraMode) && !props.clean) runtime.current?.renderer.domElement.focus({ preventScroll: true });
  }, [props.clean, props.cameraMode, props.pathPlanning, props.scene.sceneId, props.enterToken, props.topToken]);

  useEffect(() => {
    // Switching scenes unmounts the focused scene button along with its viewport.
    // Restore keyboard control unless another field or panel already has focus.
    if (props.navigationEnabled !== false && !props.clean && document.activeElement === document.body)
      runtime.current?.renderer.domElement.focus({ preventScroll: true });
  }, [props.scene.sceneId, props.navigationEnabled, props.clean]);

  useEffect(() => {
    const r = runtime.current;
    if (!r) return;
    r.cameraSession.sync();
    r.lensWheel.sync();
    if ((props.cameraMode || r.modeFreeView) && !r.cameraSession.preserveView) r.navigation.reset();
    if (props.cameraMode && !r.modeFreeView) r.modeFreeView = structuredClone(r.previous);
    if (!props.cameraMode && r.modeFreeView) {
      r.previous = r.modeFreeView;
      if (!props.clean) setPose(r, r.modeFreeView);
      r.modeFreeView = null; r.modeSyncKey = "";
    }
  }, [props.cameraMode, props.clean, props.playing, props.scene.sceneId, props.scene.revision, props.selectedCameraId, props.timeUs]);

  useEffect(() => {
    const r = runtime.current;
    if (!r) return;
    const active = operatorSession.current;
    if (active && active.sceneId !== props.scene.sceneId) {
      r.handheld.reset(); operatorSession.current = null;
    }
    if (props.handheldRig) {
      if (!operatorSession.current) {
        operatorSession.current = { sceneId: props.scene.sceneId, world: poseOf(r) };
        r.handheld.reset();
      } else if (operatorSession.current.beforeReview) {
        setPose(r, operatorSession.current.beforeReview);
        delete operatorSession.current.beforeReview;
      }
      r.renderer.domElement.focus({ preventScroll: true });
    } else if (props.handheldReview && operatorSession.current) {
      operatorSession.current.beforeReview ??= poseOf(r);
      r.navigation.reset();
    } else if (operatorSession.current) {
      r.navigation.reset();
      r.handheld.reset();
      const world = operatorSession.current.world;
      operatorSession.current = null;
      if (props.cameraMode) r.modeFreeView = world;
      else setPose(r, world);
    }
  }, [!!props.handheldRig, props.handheldReview, props.scene.sceneId]);

  useEffect(() => {
    const r = runtime.current;
    if (!r || !props.handheldRig || r.navigation.roaming === !!props.handheldRoam) return;
    r.navigation.toggleRoaming();
  }, [!!props.handheldRig, props.handheldRoam]);

  // Camera mode restores the last free view on exit. A retake starts at its authored first frame.
  useEffect(() => {
    if (props.handheldSeed && runtime.current) { runtime.current.handheld.reset(); setPose(runtime.current, props.handheldSeed.pose); }
  }, [props.handheldSeed]);

  useEffect(() => {
    const r = runtime.current, drag = r?.cameraDrag;
    const lightDrag = r?.lightDrag;
    if (r && lightDrag && (props.clean || props.cameraMode || props.pendingPlacement || props.terrainBrush ||
        lightDrag.sceneId !== props.scene.sceneId || lightDrag.revision !== props.scene.revision ||
        lightDrag.light.id !== props.selectedLightId || lightDrag.mode !== props.mode)) r.cancelRigDrag();
    if (r && drag && (props.clean || props.cameraMode || props.pathPlanning || props.drawPoints || props.editingRegion ||
        drag.sceneId !== props.scene.sceneId || drag.revision !== props.scene.revision ||
        drag.timeUs !== props.timeUs || drag.cameraId !== props.selectedCameraId || props.selectedId ||
        drag.mode !== props.mode)) r.cancelRigDrag();
  }, [props.clean, props.cameraMode, props.pathPlanning, props.drawPoints, props.editingRegion, props.scene, props.timeUs, props.selectedId, props.selectedCameraId, props.selectedLightId, props.pendingPlacement, props.terrainBrush, props.mode]);

  useEffect(() => {
    const r = runtime.current;
    r?.lightSizeHandles.sync();
    if (!r || props.suspended) return;
    r.pathKeyDragging?.sync();
    if (r.dragging || r.pathKeyDragging?.active) return;
    const ev = props.clean
      ? evaluatePreview(props.scene, props.previewRequest)
      : evaluateScene(props.scene, props.timeUs, { cameraId: props.cameraMode ? props.selectedCameraId ?? undefined : undefined });
    r.cameraFocus = (props.clean ? (ev as ReturnType<typeof evaluatePreview>).camera
      : ev.cameras.find(c=>c.id===props.selectedCameraId))?.focus;
    // Pieces new to the scene on screen (the Director placing them, or a whole scene just built)
    // drop into place one by one. Film view and exports always show the finished frame.
    const objectIds = props.scene.objects.map(object => object.id);
    const wholeScene = !!props.revealToken && props.revealToken !== r.revealToken;
    const fresh = wholeScene ? objectIds
      : r.revealSceneId === props.scene.sceneId && r.revealKnown ? objectIds.filter(id => !r.revealKnown!.has(id)) : [];
    r.revealToken = props.revealToken; r.revealSceneId = props.scene.sceneId; r.revealKnown = new Set(objectIds);
    if (props.clean || props.handheldRig || props.onHandheldFrame) r.projection.finishReveal();
    else if (fresh.length && fresh.length <= 6000) {
      // Only what is on screen at this moment is placed; an actor of a later shot appears in its shot.
      const onScreen = new Set(ev.objects.filter(object => object.visible).map(object => object.id));
      r.projection.revealObjects(revealOrder(props.scene, fresh.filter(id => onScreen.has(id))));
    }
    r.projection.setMeshes(props.meshes, props.scene);
    r.projection.update(ev, props.clean || props.cameraMode || props.handheldRig || props.onHandheldFrame ? undefined : characterColors(props.scene.objects), props.atmosphereDraft);
    if (wholeScene && fresh.length && !props.clean && !props.cameraMode && !props.handheldRig && !props.onHandheldFrame) {
      // Frame the whole new scene so the build happens in view.
      // People and props, not the floor under them, unless the floor is all there is.
      const kinds = new Map(props.scene.objects.map(object => [object.id, isFloor(props.scene, object)]));
      const subjects = fresh.filter(id => !kinds.get(id));
      const bounds = new THREE.Box3();
      for (const id of subjects.length ? subjects : fresh) { const instance = r.projection.instances.get(id); if (instance?.visible) bounds.expandByObject(instance); }
      // At least a few metres around them, so the set they stand in is in view too.
      if (!bounds.isEmpty()) bounds.union(new THREE.Box3().setFromCenterAndSize(bounds.getCenter(new THREE.Vector3()), new THREE.Vector3(6, 2.5, 6)));
      const fitted = !bounds.isEmpty() && frameBounds(bounds, poseOf(r), 1.3);
      if (fitted) { r.whole = null; r.activeRegion = null; setPose(r, fitted); }
    }
    r.zoom.invalidate();
    r.syncTerrainPreview();
    if (props.handheldRig) {
      const roots = groundIds.flatMap(id => {
        const mesh = r.projection.instances.get(id);
        return mesh?.visible ? [mesh] : [];
      });
      r.surfaces.setGround(r.projection.groundSurface ? [...roots, r.projection.groundSurface] : roots);
    }

    if (r.terrainBoundsScene !== props.scene) {
      r.terrainBoundsScene = props.scene;
      const bounds = new THREE.Box3();
      for (const object of props.scene.objects) {
        if (!object.visible || terrainObjectKind(props.scene, object) !== "terrain") continue;
        const instance = r.projection.instances.get(object.id);
        if (instance?.visible) bounds.expandByObject(instance);
      }
      r.terrainBounds = bounds.isEmpty() ? null : bounds;
      if (r.terrainBounds?.isEmpty()) r.terrainBounds = null;
    }
    r.characterLabels.setFrame(ev, r.projection.instances);
    r.lightMarkers.setLights(props.scene.lights, props.selectedLightId);
    r.placement.setPending(props.scene, props.pendingPlacement ?? null, props.meshes, r.projection.instances.values());
    r.gizmo.detach();
    r.cameraMarkers.group.visible = !props.clean && !props.cameraMode;
    r.pathVisuals.setScene(props.scene, props.selectedId, props.choreography);
    r.cameraPathVisuals.setScene(props.scene, props.selectedCameraId, props.choreography);
    r.helpers.remove(r.decorations);
    disposeTree(r.decorations);
    r.decorations = new THREE.Group();
    r.helpers.add(r.decorations);
    r.renderer.domElement.setAttribute(
      "data-testid",
      props.clean ? "program-preview" : props.cameraMode ? "camera-mode-preview" : "stage-canvas",
    );
    if (props.clean) {
      const pf = evaluatePreview(props.scene, props.previewRequest);
      applyCamera(
        r.camera,
        pf.camera,
        props.scene.exportSettings.width / props.scene.exportSettings.height,
      );
      r.renderer.setSize(
        props.scene.exportSettings.width,
        props.scene.exportSettings.height,
        false,
      );
      r.controls.enabled = false;
      return;
    }
    if (props.cameraMode) {
      const selected = ev.cameras.find(camera => camera.id === props.selectedCameraId);
      const key = [props.scene.sceneId, props.scene.revision, props.selectedCameraId, props.timeUs, props.playing,
        props.scene.exportSettings.width, props.scene.exportSettings.height].join(":");
      if (selected && key !== r.modeSyncKey) {
        if (!r.cameraSession.preserveView) {
          applyCamera(r.camera, selected, props.scene.exportSettings.width / props.scene.exportSettings.height);
          r.controls.target.fromArray(selected.target);
        }
        r.modeSyncKey = key;
      }
      r.renderer.setSize(props.scene.exportSettings.width, props.scene.exportSettings.height, false);
      r.controls.enabled = !props.playing;
      r.gizmo.enabled = false;
      return;
    }
    if (props.handheldRig || props.onHandheldFrame) {
      const {width,height} = framedSize(props);
      r.renderer.setSize(width,height,false); r.camera.aspect=width/height; r.camera.updateProjectionMatrix();
      r.controls.enabled=true; r.gizmo.detach(); return;
    }
    r.renderer.setSize(
      Math.max(1, host.current?.clientWidth ?? 1),
      Math.max(1, host.current?.clientHeight ?? 1),
      false,
    );
    r.composer.setSize(
      Math.max(1, host.current?.clientWidth ?? 1),
      Math.max(1, host.current?.clientHeight ?? 1),
    );
    r.camera.aspect =
      (host.current?.clientWidth ?? 1) / (host.current?.clientHeight ?? 1);
    r.camera.updateProjectionMatrix();
    r.previous = { ...r.previous, aspect: r.camera.aspect };
    if (r.whole) r.whole = { ...r.whole, aspect: r.camera.aspect };
    r.controls.enabled = true;
    const selected =
      props.selectedId && r.projection.instances.get(props.selectedId);
    r.gizmo.enabled = true;
    r.gizmo.showX = true; r.gizmo.showY = true; r.gizmo.showZ = true;
    if (selected && !props.editingRegion && !props.drawPoints && !props.pathPlanning && !props.pendingPlacement && !props.terrainBrush) {
      selected.updateMatrixWorld(true);
      selected.matrixWorld.decompose(
        r.handle.position,
        r.handle.quaternion,
        r.handle.scale,
      );
      r.handle.updateMatrixWorld(true);
      r.gizmo.attach(r.handle);
      r.gizmo.setMode(props.mode);
    }
    const selectedCamera = !props.selectedId && ev.cameras.find(camera => camera.id === props.selectedCameraId);
    if (selectedCamera && !props.editingRegion && !props.drawPoints && !props.pathPlanning && !props.pendingPlacement && !props.terrainBrush) {
      cameraPoseMatrix(selectedCamera).decompose(r.handle.position, r.handle.quaternion, r.handle.scale);
      r.handle.updateMatrixWorld(true);
      r.gizmo.attach(r.handle);
      r.gizmo.setMode(props.mode === "rotate" ? "rotate" : "translate");
      if (props.mode === "rotate") {
        r.gizmo.showZ = false;
        r.gizmo.enabled = !cameraRotationDisabledReason(selectedCamera);
        if (!r.gizmo.enabled) r.gizmo.detach();
      }
    }
    const selectedLight = props.scene.lights.find(light => light.id === props.selectedLightId && light.type !== "ambient");
    if (selectedLight && !selected && !selectedCamera && !props.pendingPlacement && !props.editingRegion && !props.drawPoints && !props.pathPlanning && !props.terrainBrush) {
      r.handle.position.fromArray(selectedLight.position); r.handle.quaternion.identity(); r.handle.scale.setScalar(1);
      r.handle.updateMatrixWorld(true); r.gizmo.attach(r.handle);
      r.gizmo.setMode(canAimLight(selectedLight.type) && props.mode === "rotate" ? "rotate" : "translate");
    }
    r.cameraMarkers.update(ev.cameras, props.scene.exportSettings.width / props.scene.exportSettings.height, props.selectedCameraId);
    refreshFeedback(r, ev, props);
    const grid = new THREE.GridHelper(30, 30, 0x8b8e90, 0xb1b3b2);
    grid.position.y = 0.002;
    r.decorations.add(grid);
    for (const region of props.scene.regions) {
      if (region.id === props.editingRegion?.id) continue;
      const colour = region.id === props.regionId ? 0x41cddd : 0x6d8b99;
      for (const y of [region.minY, region.maxY]) {
        const points = [...region.vertices, region.vertices[0]!].map(
          ([x, z]) => new THREE.Vector3(x, y, z),
        );
        r.decorations.add(
          new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(points),
            new THREE.LineBasicMaterial({
              color: colour,
              transparent: true,
              opacity: 0.75,
            }),
          ),
        );
      }
      for (const [x, z] of region.vertices)
        r.decorations.add(
          new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(x, region.minY, z),
              new THREE.Vector3(x, region.maxY, z),
            ]),
            new THREE.LineBasicMaterial({
              color: colour,
              transparent: true,
              opacity: 0.45,
            }),
          ),
        );
    }
  }, [
    props.suspended,
    props.meshes,
    props.atmosphereDraft,
    !!props.onHandheldFrame,
    !!props.handheldRig,
    props.handheldAspect,
    props.scene,
    props.timeUs,
    props.frame,
    props.selectedId,
    props.selectedCameraId,
    props.selectedLightId,
    props.pendingPlacement,
    props.previewRequest.frame,
    props.previewRequest.timeUs,
    props.previewRequest.cameraId,
    props.previewRequest.shotId,
    props.mode,
    props.clean,
    props.cameraMode,
    props.choreography,
    props.viewCommand?.id,
    props.revealToken,
    props.enterToken,
    props.topToken,
    props.playing,
    props.regionId,
    props.drawPoints,
    props.editingRegion,
    props.pathPlanning,
    props.terrainBrush,
  ]);

  useEffect(() => {
    const r = runtime.current;
    if (!r || props.clean || !props.cameraMode) return;
    // Lens drafts affect the live projection without reapplying the camera pose or writing history.
    // Clearing a draft (Escape, blur or context switch) restores the evaluated, persisted lens.
    const saved = evaluateScene(props.scene, props.timeUs).cameras.find(camera => camera.id === props.selectedCameraId);
    const fov = props.cameraLensPreviewFov ?? saved?.fov;
    if (fov !== undefined && Number.isFinite(fov) && fov !== r.camera.fov) {
      r.camera.fov = fov;
      r.camera.updateProjectionMatrix();
    }
  }, [props.cameraLensPreviewFov, props.cameraMode, props.clean, props.scene, props.selectedCameraId, props.timeUs]);

  useEffect(() => {
    const r = runtime.current;
    if (!r) return;
    if (props.clean || props.cameraMode) return;
    setPose(r, r.previous);
  }, [props.clean]);
  useEffect(() => {
    const r = runtime.current;
    if (!r || !props.enterToken || props.clean || props.cameraMode) return;
    const region = props.scene.regions.find((x) => x.id === props.regionId);
    if (!region) {
      r.activeRegion = null;
      if (r.whole) {
        setPose(r, r.whole);
        r.whole = null;
      }
      return;
    }
    const bounds = new THREE.Box3();
    for (const [x, z] of region.vertices) for (const y of [region.minY, region.maxY])
      bounds.expandByPoint(new THREE.Vector3(x, y, z));
    const target = evaluateScene(props.scene, props.timeUs).objects.find(object => object.id === props.selectedId)?.world.position;
    const fitted = findSafeView(props.scene, props.timeUs, region, poseOf(r), target)
      ?? frameBounds(bounds, poseOf(r));
    if (!fitted) return;
    if (!r.whole) r.whole = poseOf(r);
    r.activeRegion = region.id;
    setPose(r, fitted);
  }, [props.enterToken]);
  useEffect(() => {
    const r = runtime.current;
    if (!r || !props.topToken || props.clean || props.cameraMode) return;
    r.whole = null;
    r.activeRegion = null;
    r.camera.up.set(0, 0, -1);
    r.camera.position.set(0, 18, 0.001);
    r.controls.target.set(0, 0, 0);
    r.camera.lookAt(r.controls.target);
    r.controls.update();
    r.previous = poseOf(r);
  }, [props.topToken]);
  useEffect(() => {
    const r = runtime.current, request = props.frameRequest;
    if (!r || !request || props.suspended || props.clean || props.cameraMode) return;
    const bounds = new THREE.Box3();
    for (const id of request.objectIds) { const instance = r.projection.instances.get(id); if (instance?.visible) bounds.expandByObject(instance); }
    if (bounds.isEmpty()) return;
    const c = bounds.getCenter(new THREE.Vector3());
    bounds.union(new THREE.Box3().setFromCenterAndSize(c, new THREE.Vector3(6, 2.5, 6)));
    // From above and behind the current view direction, so low walls and fences stay below the lens.
    const prior = poseOf(r), dir = new THREE.Vector3().fromArray(prior.position).sub(new THREE.Vector3().fromArray(prior.target));
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 1);
    dir.normalize();
    const fitted = frameBounds(bounds, { ...prior, target: c.toArray() as [number, number, number],
      position: [c.x + dir.x * 10, c.y + 8, c.z + dir.z * 10] }, 1.3);
    if (fitted) { r.navigation.reset(); r.whole = null; r.activeRegion = null; setPose(r, fitted); }
  }, [props.frameRequest?.id, props.suspended]);
  useEffect(() => {
    const r = runtime.current, token = props.terrainFrameToken ?? 0;
    if (!r || !token || token === handledTerrainFrame.current || props.suspended || props.clean || props.cameraMode) return;
    const fitted = r.terrainBounds && terrainOverviewPose(r.terrainBounds, poseOf(r));
    if (!fitted) return;
    handledTerrainFrame.current = token;
    r.navigation.reset(); r.terrainEditing?.cancel(); r.whole = null; r.activeRegion = null;
    setPose(r, fitted); props.onEnterFailed(null);
  }, [props.terrainFrameToken, props.suspended, props.scene, props.meshes, props.clean, props.cameraMode]);
  useEffect(() => {
    const r = runtime.current;
    if (!r || !props.viewCommand || props.clean || r.dragging) return;
    if (props.viewCommand.kind === "camera-key") { void r.cameraSession.addKey(); return; }
    if (props.cameraMode) return;
    r.navigation.reset();
    r.regionEditing.cancel();
    if (props.viewCommand.kind === "reset") {
      r.whole = null;
      r.activeRegion = null;
      const importedView = props.scene.meshAssets?.length ? props.scene.cameras[0] : undefined;
      setPose(r, importedView ? { ...poseOf(r), ...importedView }
        : { ...poseOf(r), position: [7, 6, 9], target: [0, 1, 0] });
      props.onEnterFailed(null);
      props.onNotice("");
      return;
    }
    const selectedCamera = evaluateScene(props.scene, props.timeUs).cameras.find(camera => camera.id === props.selectedCameraId);
    if (props.viewCommand.kind === "capture-camera") {
      if (!selectedCamera) { props.onNotice("请选择拍摄机位 / Select a filming camera"); return; }
      const commandId = props.viewCommand.id, sceneId = props.scene.sceneId;
      void (async () => {
        try {
          const saved = await props.onCommitCamera(selectedCamera.id, cameraPosePatch(props.scene, selectedCamera.id, props.timeUs, poseOf(r)));
          if (saved !== false && current.current.scene.sceneId === sceneId && current.current.viewCommand?.id === commandId)
            props.onNotice("机位已移到当前视角，可撤销 / Camera moved to the current view; Undo restores it");
        } catch (error) {
          if (current.current.scene.sceneId === sceneId && current.current.viewCommand?.id === commandId) props.onNotice(String(error));
        }
      })();
      return;
    }
    const bounds = selectedCamera && !props.selectedId
      ? new THREE.Box3().setFromCenterAndSize(new THREE.Vector3().fromArray(selectedCamera.position), new THREE.Vector3(2, 2, 2))
      : selectionBounds(props.scene.objects, r.projection.instances, props.selectedId);
    const fitted = bounds && frameBounds(bounds, poseOf(r));
    if (!fitted) {
      props.onNotice("请选择可见且有实体的对象 / Select a visible object with geometry");
      return;
    }
    setPose(r, fitted);
    props.onNotice("");
  }, [props.viewCommand?.id]);
  const zh = props.language === "zh";
  const roamLabel = zh ? "触控板漫游" : "Trackpad navigation";
  return (
    <div
      ref={host}
      className={`stage-viewport ${props.clean || props.cameraMode || props.handheldRig || props.onHandheldFrame ? "clean" : ""}`}
      data-testid="stage-viewport"
    >
      {!props.clean && !props.handheldRig && !error && props.navigationEnabled !== false && (
        <button className="stage-roam-toggle" type="button" data-testid="stage-touchpad-roam"
          aria-pressed={roaming} aria-keyshortcuts="V" aria-label={roamLabel} disabled={!roaming && props.roamingDisabled}
          title={zh ? "触控板漫游 (V) · 单指转向，双指平移，捏合推拉" : "Trackpad navigation (V) · Glide to look, scroll to pan, pinch to dolly"}
          onMouseDown={event => event.preventDefault()} onClick={() => runtime.current?.navigation.toggleRoaming()}>
          <Touchpad size={17} aria-hidden />
          {roaming && <span>{cruising
            ? (zh ? "巡航中 · 空格停止" : "Cruising · Space to stop")
            : (zh ? "漫游中 · V 退出" : "Roaming · V to exit")}</span>}
        </button>
      )}
      {error && (
        <div className="stage-render-error" role="alert">
          WebGL: {error}
        </div>
      )}
      {pathKey && pathKeyEditingAllowed(props) && pathKey.sceneId === props.scene.sceneId && pathKey.revision === props.scene.revision &&
        props.scene.objects.filter(object => object.id === pathKey.objectId && object.id === props.selectedId).map(object =>
          <PathKeyPopover key={`${pathKey.sceneId}:${pathKey.revision}:${pathKey.objectId}:${pathKey.timeUs}`}
            hostRef={host} object={object} fromUs={pathKey.timeUs} fps={props.scene.exportSettings.fps} language={props.language}
            anchor={() => runtime.current?.pathVisuals.screenPoint(pathKey) ?? null} onClose={() => setPathKey(null)}
            onSave={async toUs => {
              const p = current.current;
              if (retimingPath.current || !pathKeyEditingAllowed(p) || p.selectedId !== pathKey.objectId ||
                p.scene.sceneId !== pathKey.sceneId || p.scene.revision !== pathKey.revision) return false;
              retimingPath.current = true;
              try { return await p.onRetimePathKey(pathKey.objectId, pathKey.timeUs, toUs); }
              finally { retimingPath.current = false; }
            }} />)}
      {!props.clean && !props.cameraMode && !props.handheldRig &&
        bubbles.map((b) => (
          <div
            className="stage-collision"
            role="status"
            key={b.id}
            title={b.text}
            aria-label={b.text}
            style={{ left: b.x, top: b.y }}
          >
            {b.text.split(" / ").length > 2
              ? `${b.text.split(" / ")[0]} · 另 ${b.text.split(" / ").length - 1} 处`
              : b.text}
          </div>
        ))}
    </div>
  );
}

const PART_NAMES: Record<string, string> = {
  root: "根节点",
  pelvis: "骨盆",
  torso: "躯干",
  head: "头部",
  leftUpperArm: "左上臂",
  leftLowerArm: "左前臂",
  leftHand: "左手",
  rightUpperArm: "右上臂",
  rightLowerArm: "右前臂",
  rightHand: "右手",
  leftThigh: "左大腿",
  leftShin: "左小腿",
  leftFoot: "左脚",
  rightThigh: "右大腿",
  rightShin: "右小腿",
  rightFoot: "右脚",
};
function refreshFeedback(
  r: Runtime,
  frame: EvaluatedScene,
  { selectedId, meshes }: Props,
) {
  const objects = new Map(frame.objects.map(o => [o.id, o]));
  const messages = new Map<string, Set<string>>();
  for (const hit of diagnoseEvaluated(frame, meshes).collisions) {
    const parts = messages.get(hit.characterId) ?? new Set<string>();
    const part = hit.heldObjectId
      ? `手持${objects.get(hit.heldObjectId)?.name ?? "道具"}`
      : PART_NAMES[hit.part] ?? hit.part;
    parts.add(`${part} 穿入 ${hit.objectName}`);
    messages.set(hit.characterId, parts);
  }
  r.collisionLabels = [...messages].flatMap(([id, parts]) => {
    const actor = objects.get(id);
    return actor ? [{ id, text: [...parts].join(" / "), position: actor.world.position }] : [];
  });
  r.collisionOutline.selectedObjects = r.collisionLabels.flatMap(({ id }) => {
    const instance = r.projection.instances.get(id);
    return instance?.visible ? [instance] : [];
  });
  const selected = selectedId
    ? r.projection.instances.get(selectedId)
    : undefined;
  r.selectionOutline.selectedObjects = selected?.visible ? [selected] : [];
}
