import { generateMulticam } from "./multicam-director";
import { AgentViewControls, timelineControl } from "./agent-view";
import { newId, PROTOCOL, type StageViewAction, type StageViewMessage } from "@dx/contracts";
import { useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from "react";
import {
  ArrowLeft,
  Camera,
  Focus,
  Lightbulb,
  Move,
  Rotate3d,
  ScanEye,
  Settings2,
  Video,
  ChevronLeft,
  ChevronRight,
  Copy,
  Plus,
  Redo2,
  Trash2,
  Undo2,
} from "lucide-react";
import {
  canAimLight,
  LIGHT_SHAPE,
  STAGE_LIGHT_TYPES,
  withLightShape,
  createObject,
  getPropAsset,
  characterColors,
  createCamera,
  createRegion,
  evaluateCamera,
  evaluateProgram,
  evaluateScene,
  identityTransform,
  jointCurveEndUs,
  localPoint,
  worldPoint,
  isMotionCompatibleCharacter,
  isWhiteModelTier,
  shotWhiteModelTier,
  whiteModelShotAt,
  newPrevisId,
  sceneDurationUs,
  withSceneTimeline,
  validateRegion,
  type PrevisOperation,
  type IKAnchor,
  type IKConstraint,
  type Region,
  type SceneDocument,
  type StageAtmosphere,
  type StageCamera,
  type StageDocument,
  type StageLight,
  type StageObject,
  type Shot,
  type Vec2,
  type Vec3,
} from "@dx/previs";
import { undo, redo } from "../actions";
import { cancelNumericHistoryDraft, publishEditorHistory, type HistoryDirection } from "../editor-history";
import { CommandFailed, dx, send } from "../bridge";
import { failureText } from "../format";
import { useStore } from "../store";
import { applyStage } from "./actions";
import { CameraFocusControls } from "./CameraFocusControls";
import { HandheldViewfinder } from "./HandheldViewfinder";
import { useHandheldControls } from "./use-handheld-controls";
import { HandheldPanel } from "./HandheldPanel";
import { useHandheldTake } from "./use-handheld-take";
import { AtmospherePanel } from "./AtmospherePanel";
import { StageViewport } from "./StageViewport";
import { useStageMeshes } from "./use-stage-meshes";
import { ConstructionPanel, defaultConstructionSettings } from "./ConstructionPanel";
import { TerrainPanel, defaultTerrainBrushSettings } from "./TerrainPanel";
import { useTerrainEditing } from "./use-terrain-editing";
import { terrainObjectKind, terrainEditableObject } from "@dx/previs";
import { PLACEMENT_DRAG_TYPE, placementId, placementOperations, type PendingPlacement } from "./entity-placement";
import { isSelectionDeleteKey, stageShortcut, stepStageFrame, type StageShortcut } from "./viewport-shortcuts";
import { canInitializeSample, ensureSampleOnce, sampleInitializationKey } from "./sample-initialization";
import { StageResizeGrip, useStageLayout } from "./StageLayout";
import { SceneStrip } from "./SceneStrip";
import { ShotPrompt } from "./ShotPrompt";
import { ReferenceDesk } from "./ReferenceDesk";
import { ProductionLibrary, type TakeLocation } from "./ProductionLibrary";
import { SIMPLE_STAGE_TOOLS, StageToolRail, stageToolLabel, type StageBrowserTool } from "./StageToolRail";
import { StageTimeline } from "./StageTimeline";
import { DialoguePanel } from "./DialoguePanel";
import { WordInspector } from "./WordInspector";
import { useDialogue } from "./use-dialogue";
import { useMotionReplan } from "./use-motion-replan";
import { MotionReplanComparison } from "./MotionReplanComparison";
import "./motion-replan.css";
import { useWordAlignment } from "./use-word-alignment";
import type { SelectedWord } from "./DialogueWords";
import { FrameRateControl } from "./FrameRateControl";
import { MotionLibraryPanel } from "./MotionLibraryPanel";
import { CinemapLibraryPanel } from "./CinemapLibraryPanel";
import { programFrameForSource, shotLayout, snapTimelineTime, timelineDurationUs, timelineKeyOperations, timelineLastFrame, type TimelineClock } from "./timeline-model";
import { pathPlanningStart, PATH_MAX_TIME_US, positionKeyframesAtWorld, positionPathKeyframesAtWorld } from "./path-planning";
import { ObjectFloatingControls } from "./ObjectFloatingControls";
import { MulticamPanel } from "./MulticamPanel";
import { ObjectMovementPanel } from "./ObjectMovementPanel";
import { JointCurvePanel } from "./JointCurvePanel";
import { removePositionKey, transformKeyframesAt } from "./object-keyframes";
import { positionKeyRetimeOperations } from "./path-key-time";
import { cameraFocusPatch, cameraPosePatch } from "./camera-editing";
import { bakeCameraMotionPatch, cameraModeEditable, cameraModePosePatch } from "./camera-mode";
import { CAMERA_FILM_GAUGE_MM, CAMERA_FOV_MIN, CAMERA_FOV_MAX, fovToFocalLength, focalLengthToFov } from "./camera-lens";
import { CameraTimeHistory } from "./camera-time-history";
import { NumericScrubInput } from "./NumericScrubInput";
import { StageTutorial } from "./StageTutorial";
import { enterTutorial, getStageTutorial, reportTutorialMilestone, setTutorialDemo, setTutorialScope, setTutorialPracticeScene,
  shouldEnterTutorial, tutorialFeatureAllowed, useStageTutorial, type TutorialFeature } from "./stage-tutorial";
import { registerTutorialDemo, type TutorialDemoContext } from "./tutorial-demo-bridge";
import { tutorialSceneOperations } from "./tutorial-scene";
import { SceneGlbExportControl, type SaveGlb } from "./SceneGlbExportControl";
import { ProgramExportPanel, type ProgramExportRange, type ProgramExportFormat, type ProgramExportPanelProps } from "./ProgramExportPanel";
import { SurfaceContactCheck } from "./SurfaceContactCheck";
import "./stage.css";

/** Scene ids each stage node had or showed in this window; a scene outside it is new (just built). */
const seenStageScenes = new Map<string, Set<string>>();

type Tab = "objects" | "cameras" | "regions" | "lights" | "environment";
type Apply = (ops: PrevisOperation[]) => Promise<boolean>;
const sec = (us: number) => Math.round(us / 1000) / 1000;
const micro = (s: number) => Math.round(s * 1e6);
const CAMERA_MOVEMENT_LABELS: Record<StageCamera["motion"]["type"], [string, string]> = {
  fixed: ["固定", "Fixed"], dolly: ["推进", "Dolly"], truck: ["横移", "Truck"],
  orbit: ["环绕", "Orbit"], keyframes: ["关键帧", "Keyframes"],
};
const CAMERA_KEY_INTERVAL_STORAGE = "mosscreate.camera-key-interval-us.v1";
const STAGE_MODE_STORAGE = "skillslab.stage-mode.v1";
function loadCameraKeyInterval() {
  try {
    const value = Number(localStorage.getItem(CAMERA_KEY_INTERVAL_STORAGE));
    if (Number.isFinite(value) && value > 0 && value <= 86_400_000_000) return value;
  } catch { /* Keep the default when preferences are unavailable. */ }
  return 1_000_000;
}

type RegionDraft = { points: Vec2[]; past: Vec2[][]; future: Vec2[][] };
const copyPoints = (points: Vec2[]): Vec2[] => points.map(([x, z]) => [x, z]);
function changeRegionDraft(draft: RegionDraft, points: Vec2[]): RegionDraft {
  if (JSON.stringify(draft.points) === JSON.stringify(points)) return draft;
  return {
    points: copyPoints(points),
    past: [...draft.past.slice(-99), copyPoints(draft.points)],
    future: [],
  };
}

const lightTypeNames: Record<StageLight["type"], [string, string]> = {
  ambient: ["环境光", "Ambient"], directional: ["平行光", "Directional"], point: ["点光源", "Point"],
  spot: ["聚光灯", "Spotlight"], area: ["平面光", "Rectangular area light"],
};
function lightTypeOptions(tr: Tr) {
  return STAGE_LIGHT_TYPES.map(type => [type, tr(...lightTypeNames[type])] as const);
}

export default function StageEditor({ onOpenDialogue, onOpenDirector }: { onOpenDialogue?: () => void; onOpenDirector: () => void }) {
  const layout = useStageLayout();
  const [newLightType, setNewLightType] = useState<StageLight["type"]>("point");
  const view = useStore((s) => s.view)!;
  const focus = useStore((s) => s.stageFocus)!;
  const language = useStore((s) => s.lang);
  const tr = (zh: string, en: string) => (language === "zh" ? zh : en);
  const node = view.nodes.find((n) => n.id === focus.nodeId);
  const document = node?.params["document"] as StageDocument | undefined;
  const storedScene = document?.scenes.find((s) => s.sceneId === focus.sceneId);
  const hosted = useStore(s => s.app?.studio === true);
  const embedded = useStore(s => s.app?.embedded === true);
  const [studioVisible, setStudioVisible] = useState(() => useStore.getState().app?.studioVisible !== false);
  const returnLabel = embedded ? tr("返回实验画布", "Back to lab canvas") : tr("返回画布", "Back to canvas");
  const leaveStage = () => {
    if (hosted) {
      void dx().studio.returnToLab().catch(error => setNotice(String(error)));
      return;
    }
    useStore.getState().set({ stageFocus: null });
  };
  const propGrant = useStore(s => s.allowPropModeling);
  useEffect(() => {
    if (hosted && storedScene) void dx().studio.focus({ branchId: view.branchId, nodeId: focus.nodeId, sceneId: focus.sceneId, allowPropModeling: propGrant });
  }, [hosted, view.branchId, focus.nodeId, focus.sceneId, !!storedScene, propGrant]);
  useEffect(() => {
    if (!hosted) return;
    const unsub = dx().studio.onGrantConsumed(() => useStore.getState().set({ allowPropModeling: false }));
    return () => { unsub(); void dx().studio.focus(null); };
  }, [hosted]);
  const replan = useMotionReplan(view, focus.nodeId, focus.sceneId);
  const replanActive = !!replan.draft;
  const comparingMotion = replanActive && replan.comparing;
  const originalSource = replan.originalScene ?? storedScene;
  const originalScene = useMemo(() => originalSource && withSceneTimeline(originalSource), [originalSource]);
  const displayedScene = replan.scene ?? storedScene;
  const scene = useMemo(() => displayedScene && withSceneTimeline(displayedScene), [displayedScene]);
  const [weatherDraft, setWeatherDraft] = useState<{ sceneId: string; revision: number; value: StageAtmosphere }>();
  const currentWeatherDraft = scene && weatherDraft?.sceneId === scene.sceneId && weatherDraft.revision === scene.revision
    ? weatherDraft.value : undefined;
  const stageMeshes = useStageMeshes(view.projectId, scene);
  // Keep the last complete projection mounted while immutable meshes are replaced.
  // A scene snapshot and its mesh map must become visible together.
  const projectionScope = JSON.stringify([view.projectId, focus.nodeId, focus.sceneId]);
  const readyProjection = useRef<{ scope: string; scene: SceneDocument; meshes: typeof stageMeshes.meshes } | null>(null);
  const meshesPending = stageMeshes.loading || !!stageMeshes.error;
  if (scene && !meshesPending) readyProjection.current = { scope: projectionScope, scene, meshes: stageMeshes.meshes };
  const priorProjection = readyProjection.current?.scope === projectionScope ? readyProjection.current : null;
  const viewportScene = priorProjection?.scene ?? scene;
  const viewportMeshes = priorProjection?.meshes ?? stageMeshes.meshes;
  // A scene that appears while the stage is open (a reconstruction, a new place) is built in front
  // of the person: the viewport places its pieces one by one. "reveal" replays it on request.
  // The editor remounts for each scene, so the scenes already seen are kept per stage node.
  const fresh = useRef<boolean | null>(null);
  if (document && viewportScene && fresh.current === null) {
    let seen = seenStageScenes.get(focus.nodeId);
    if (!seen) seenStageScenes.set(focus.nodeId, seen = new Set(document.scenes.map(s => s.sceneId)));
    fresh.current = !seen.has(viewportScene.sceneId);
    seen.add(viewportScene.sceneId);
  }
  const [revealAgain, setRevealAgain] = useState(0);
  const [frameRequest, setFrameRequest] = useState<{ id: number; objectIds: string[] } | null>(null);
  const revealToken = (fresh.current ? 1 : 0) + revealAgain;
  const tutorialScope = useMemo(() => ({ projectId: view.projectId, nodeId: focus.nodeId, sceneId: focus.sceneId }),
    [view.projectId, focus.nodeId, focus.sceneId]);
  const tutorial = useStageTutorial(tutorialScope);
  const tutorialPending = !hosted && shouldEnterTutorial(tutorialScope);
  const tutorialStep = tutorial.isActive ? tutorial.step : tutorialPending ? "director" : null;
  const allowed = (feature: TutorialFeature) => tutorialFeatureAllowed(tutorialStep, feature);
  const milestone = (id: Parameters<typeof reportTutorialMilestone>[0]) => reportTutorialMilestone(id, tutorialScope);
  const allowedTools: StageBrowserTool[] | undefined = !tutorialStep || tutorialStep === "complete" ? undefined : [
    ...(allowed("path") ? ["characters" as const] : []),
    ...(allowed("motion") ? ["motions" as const] : []),
    ...(allowed("camera") ? ["cameras" as const] : []),
  ];
  useEffect(() => { if (!hosted && scene) enterTutorial(tutorialScope); }, [hosted, tutorialScope, !!scene]);
  // Simple stage (default inside SkillsStudio): fewer tools, no multicam or motion choreography.
  // The pro stage is the full original editor. The choice is remembered per profile.
  const [simpleStage, setSimpleStage] = useState(() => {
    try {
      const stored = localStorage.getItem(STAGE_MODE_STORAGE);
      if (stored === "pro") return false;
      if (stored === "simple") return true;
    } catch { /* Fall back to the host default. */ }
    return embedded;
  });
  const railTools = allowedTools ?? (simpleStage ? SIMPLE_STAGE_TOOLS : undefined);
  const [tab, setTab] = useState<Tab>("objects"),
    [selected, setSelected] = useState<string | null>(null),
    [cameraId, setCameraId] = useState<string | null>(null),
    [lightId, setLightId] = useState<string | null>(null),
    [shotId, setShotId] = useState<string | null>(null);
  // Store the rate at which a frame was chosen. FPS edits (including undo/redo or Agent edits)
  // resample this position by time instead of reinterpreting an old frame number at a new speed.
  const currentFps = scene?.exportSettings.fps ?? 30;
  const [framePosition, setFramePosition] = useState({ frame: 0, fps: currentFps });
  const frame = Math.round(framePosition.frame * currentFps / framePosition.fps);
  const setFrame = (next: number | ((previous: number) => number)) => setFramePosition(previous => ({
    frame: typeof next === "function" ? next(Math.round(previous.frame * currentFps / previous.fps)) : next,
    fps: currentFps,
  }));
  const [playing, setPlaying] = useState(false),
    [clean, setClean] = useState(false),
    [mode, setMode] = useState<"translate" | "rotate" | "scale">("translate");
  const [regionDraft, setRegionDraft] = useState<RegionDraft | null>(null),
    [boundaryEditing, setBoundaryEditing] = useState(false),
    [regionBusy, setRegionBusy] = useState(false),
    [regionId, setRegionId] = useState<string | null>(null),
    [entered, setEntered] = useState<string | null>(null),
    [enterToken, setEnterToken] = useState(0),
    [topToken, setTopToken] = useState(0);
  const [terrainFrameToken, setTerrainFrameToken] = useState(0);
  const [notice, setNotice] = useState("");
  const [dialogueEditor, setDialogueEditor] = useState<{ clipId: string | null; objectId: string | null; token: number } | null>(null);
  const [dialoguePending, setDialoguePending] = useState(false);
  const [selectedWord, setSelectedWord] = useState<SelectedWord | null>(null);
  const wordAlignment = useWordAlignment(view, focus.nodeId, focus.sceneId);
  useEffect(() => { wordAlignment.cancel(); setSelectedWord(null); }, [dialogueEditor?.clipId, focus.sceneId, view.projectId, view.branchId]);
  useEffect(() => {
    if (dialogueEditor?.clipId && scene && !scene.dialogue?.some(clip => clip.id === dialogueEditor.clipId)) {
      setDialogueEditor(null); setSelectedWord(null); setDialoguePending(false);
    }
  }, [dialogueEditor?.clipId, scene?.revision]);
  const [viewCommand, setViewCommand] = useState<{ id: number; kind: "focus" | "reset" | "capture-camera" | "camera-key" } | null>(null);
  const [cameraView, setCameraView] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraKeyIntervalUs, setCameraKeyIntervalUs] = useState(loadCameraKeyInterval);
  const [pendingPlacement, setPendingPlacement] = useState<PendingPlacement | null>(null);
  const pendingPlacementRef = useRef(pendingPlacement); pendingPlacementRef.current = pendingPlacement;
  const placementCommitting = useRef(false);
  const placementDragged = useRef(false);
  const placementDragId = useRef<string | null>(null);
  const [objectSearch, setObjectSearch] = useState("");
  const [cameraLensPreview, setCameraLensPreview] = useState<{ context: string; fov: number } | null>(null);
  const [cameraTimeHistory] = useState(() => new CameraTimeHistory());
  const [cameraHistoryVersion, setCameraHistoryVersion] = useState(0);
  const historyOwner = useRef({}).current;
  const historyRun = useRef<(direction: HistoryDirection) => Promise<void>>(async () => {});
  const historyRunning = useRef(false);
  const previousHistory = useRef({ head: view.head, ...view.history });
  const [timelineCollapsed, setTimelineCollapsed] = useState(false);
  const [timelineClock, setTimelineClock] = useState<TimelineClock>("source");
  const [choreography, setChoreography] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [jobs, setJobs] = useState<Array<Record<string, unknown>>>([]);
  const [sourceTime, setSourceTime] = useState<number | null>(null);
  const [playClock, setPlayClock] = useState<"source" | "program">("source");
  const [referenceHost, setReferenceHost] = useState<HTMLDivElement | null>(null);
  const [referenceOpen, setReferenceOpen] = useState(!!focus.referenceCompare && !!scene?.referenceVideo);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [browserTool, setBrowserTool] = useState<StageBrowserTool>("objects");
  const [cameraPane, setCameraPane] = useState<"handheld" | "properties">("handheld");
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const [timelineDetached, setTimelineDetached] = useState(false);
  const [pathPlanning, setPathPlanning] = useState(false);
  const [pathTimeUs, setPathTimeUs] = useState(1_000_000);
  const [pathAnchorTime, setPathAnchorTime] = useState(0);
  const [sourceSeekRequest, setSourceSeekRequest] = useState<{ id: number; timeUs: number; objectId: string }>();
  const [actionSelectionRequest, setActionSelectionRequest] = useState<{ id: number; objectId: string; eventId: string }>();
  const [sampleBusy, setSampleBusy] = useState(false);
  const [sceneBusy, setSceneBusy] = useState(false);
  const [cinemapBusy, setCinemapBusy] = useState(false);
  const [terrainSettings, setTerrainSettings] = useState(defaultTerrainBrushSettings);
  const [constructionSettings, setConstructionSettings] = useState(defaultConstructionSettings);
  const [constructionActive, setConstructionActive] = useState(false);
  const terrainEditing = useTerrainEditing(view, focus.nodeId, scene, language);
  const terrainActive = browserOpen && browserTool === "terrain" && !clean && !cameraView && !replanActive;
  const brushSettings = constructionActive ? constructionSettings : terrainSettings;
  const terrainBrush = useMemo(() => terrainActive ? { settings: brushSettings, scope: terrainEditing.scope,
    disabled: terrainEditing.busy || stageMeshes.loading || !!stageMeshes.error || playing || sampleBusy || sceneBusy || cinemapBusy } : undefined,
    [terrainActive, brushSettings, terrainEditing.scope, terrainEditing.busy, stageMeshes.loading, stageMeshes.error, playing, sampleBusy, sceneBusy, cinemapBusy]);
  const terrainMaterials = useMemo(() => scene?.objects.filter(o => terrainObjectKind(scene, o) === "terrain")
    .flatMap(o => o.assetId ? stageMeshes.meshes.get(o.assetId)?.materials ?? [] : []) ?? [], [scene, stageMeshes.meshes]);
  useEffect(() => { if (!terrainActive) terrainEditing.cancel(); }, [terrainActive]);

  const [frameRateBusy, setFrameRateBusy] = useState(false);
  const changingFrameRate = useRef(false);
  const sceneRemoval = useRef<{ projectId: string; nodeId: string; sceneId: string; nextId: string | null } | null>(null);
  const deletingSelection = useRef(false);
  // Camera mode/shot selection and entering a region also populate inspector IDs. Only a direct pick may delete them.
  const explicitPick = useRef<{ tab: "regions" | "cameras"; id: string } | null>(null);
  const sampleKey = scene ? sampleInitializationKey(view.projectId, view.branchId, focus.nodeId, scene.sceneId) : null;
  const drawPoints = regionDraft?.points ?? null;
  const drawing = tab === "regions" && regionDraft !== null && !clean;
  const changeDraft = (points: Vec2[]) => {
    if (regionBusy) return;
    setNotice("");
    setRegionDraft((draft) => draft && changeRegionDraft(draft, points));
  };
  const undoDraft = () => {
    if (regionBusy) return;
    setNotice("");
    setRegionDraft((draft) => {
      const points = draft?.past.at(-1);
      return draft && points
        ? {
            points,
            past: draft.past.slice(0, -1),
            future: [draft.points, ...draft.future],
          }
        : draft;
    });
  };
  const redoDraft = () => {
    if (regionBusy) return;
    setNotice("");
    setRegionDraft((draft) => {
      const points = draft?.future[0];
      return draft && points
        ? {
            points,
            past: [...draft.past, draft.points],
            future: draft.future.slice(1),
          }
        : draft;
    });
  };
  const evaluated = useMemo(
    () => (scene ? evaluateProgram(scene, frame) : null),
    [scene, frame],
  );
  const fallbackDuration = Math.max(
    2_000_000,
    ...(scene?.dialogue ?? []).map(clip => clip.startUs + clip.durationUs),
    ...(scene?.objects.flatMap((o) => [
      ...o.keyframes.map((k) => k.timeUs),
      ...(o.poseKeyframes ?? []).map((k) => k.timeUs),
      jointCurveEndUs(o),
      ...(o.ikConstraints ?? []).map(c => c.endUs),
      ...(o.actionEvents ?? []).map(event => event.endUs),
    ]) ?? []),
  );
  const totalFrames = Math.max(
    1,
    evaluated?.totalFrames ||
      Math.ceil((fallbackDuration * (scene?.exportSettings.fps ?? 30)) / 1e6) +
        1,
  );
  const timeUs =
    sourceTime ??
    (scene?.shots.length
      ? (evaluated?.timeUs ?? 0)
      : Math.round((frame * 1e6) / (scene?.exportSettings.fps ?? 30)));
  const selectedObject = scene?.objects.find((o) => o.id === selected),
    selectedCamera = scene?.cameras.find((c) => c.id === cameraId),
    selectedLight = scene?.lights.find((light) => light.id === lightId),
    selectedRegion = scene?.regions.find((r) => r.id === regionId);
  // In the Lab, the director chat beside the stage knows what the person is pointing at.
  const shotIndex = scene ? scene.shots.findIndex(s => timeUs >= s.inUs && timeUs < s.outUs) : -1;
  const currentShot = shotIndex >= 0 ? scene!.shots[shotIndex] : undefined;
  const selectionKey = hosted && scene ? [scene.sceneId, scene.name, currentShot?.id, currentShot?.name, selectedObject?.id, selectedObject?.name,
    selectedCamera?.id, selectedCamera?.name, Math.round(timeUs / 1e5)].join("|") : "";
  useEffect(() => {
    if (!selectionKey || !scene) return;
    const timer = setTimeout(() => dx().studio.selection({
      sceneId: scene.sceneId, sceneName: scene.name, timeUs,
      ...(currentShot ? { shot: { id: currentShot.id, name: currentShot.name, index: shotIndex + 1 } } : {}),
      ...(selectedObject ? { object: { id: selectedObject.id, name: selectedObject.name, kind: selectedObject.kind } } : {}),
      ...(selectedCamera ? { camera: { id: selectedCamera.id, name: selectedCamera.name } } : {}),
    }), 150);
    return () => clearTimeout(timer);
  }, [selectionKey]);
  const cameraLensContext = (id: string | undefined, atUs: number) =>
    `${view.projectId}:${view.branchId}:${focus.nodeId}:${scene?.sceneId}:${scene?.revision}:${id}:${atUs}`;
  const activeLensContext = cameraLensContext(selectedCamera?.id, timeUs);
  const cameraTimeScope = `${view.projectId}:${view.branchId}:${focus.nodeId}:${focus.sceneId}:${cameraId}:${cameraView}`;
  const activeCameraTimeScope = useRef(cameraTimeScope);
  activeCameraTimeScope.current = cameraTimeScope;
  useEffect(() => {
    activeCameraTimeScope.current = cameraTimeScope;
    return () => { if (activeCameraTimeScope.current === cameraTimeScope) activeCameraTimeScope.current = ""; };
  }, [cameraTimeScope]);
  useEffect(() => {
    setCameraLensPreview(preview => cameraView && preview?.context === activeLensContext ? preview : null);
  }, [activeLensContext, cameraView]);
  useEffect(() => {
    cameraTimeHistory.clear();
    setCameraHistoryVersion(version => version + 1);
  }, [cameraTimeHistory, view.projectId, view.branchId, focus.nodeId, focus.sceneId, cameraId, cameraView]);
  useEffect(() => {
    const previous = previousHistory.current;
    // Project heads are event IDs; undo/redo targets and current are checkpoint IDs.
    const movedThroughHistory = !!view.history.current &&
      (view.history.current === previous.undoTo || view.history.current === previous.redoTo);
    if (view.head !== previous.head && !movedThroughHistory) cameraTimeHistory.clearRedo();
    previousHistory.current = { head: view.head, ...view.history };
  }, [view.head, view.history, cameraTimeHistory]);
  useEffect(() => {
    publishEditorHistory(historyOwner, tutorialStep && tutorialStep !== "complete" ? {
      canUndo: false, canRedo: false, run: () => {},
    } : cameraView ? {
      canUndo: !cameraBusy && (cameraTimeHistory.canUndo(view.head) || !!view.history.undoTo),
      canRedo: !cameraBusy && (cameraTimeHistory.canRedo(view.head) || !!view.history.redoTo),
      run: direction => historyRun.current(direction),
    } : null);
    return () => publishEditorHistory(historyOwner, null);
  }, [tutorialStep, cameraView, cameraBusy, cameraHistoryVersion, cameraTimeHistory, historyOwner, view.head, view.history]);
  useEffect(() => {
    if (browserTool === "motions" && selectedObject?.kind !== "character") setBrowserOpen(false);
  }, [browserTool, selectedObject?.kind]);
  useEffect(() => {
    try { localStorage.setItem(CAMERA_KEY_INTERVAL_STORAGE, String(cameraKeyIntervalUs)); } catch { /* The in-memory preference still works. */ }
  }, [cameraKeyIntervalUs]);
  useEffect(() => {
    if (playing || clean || cameraView) setPendingPlacement(null);
  }, [playing, clean, cameraView]);
  useEffect(() => { setPendingPlacement(null); }, [view.projectId, view.branchId]);
  useEffect(() => { if (!choreography) setActionSelectionRequest(undefined); }, [choreography]);
  useEffect(() => {
    if (clean || playing || !selectedObject || selectedObject.binding) setPathPlanning(false);
  }, [clean, playing, selected, selectedObject?.binding]);
  useEffect(() => { setPathPlanning(false); }, [selected, entered]);
  useEffect(() => { if (tab !== "objects") setPathPlanning(false); }, [tab]);
  useEffect(() => {
    if (!clean && !cameraView) return;
    const leavePreview = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      if (replanActive) { setPlaying(false); if (replan.saved) setClean(false); void replan.cancel(); }
      else { setClean(false); setCameraView(false); }
    };
    window.addEventListener("keydown", leavePreview);
    return () => window.removeEventListener("keydown", leavePreview);
  }, [clean, cameraView, replan.draft?.planId, replan.busy]);
  const apply: Apply = (ops) =>
    scene && !cinemapBusy && !terrainEditing.busy && !meshesPending && !replanActive
      ? applyStage(view, focus.nodeId, scene.sceneId, scene.revision, ops)
      : Promise.resolve(false);
  const handheld = useHandheldTake({ scene: scene ?? undefined, timeUs, playing, tr, apply,
    available: browserTool === "cameras" && browserOpen && !sampleBusy && !sceneBusy && !cinemapBusy && !meshesPending && !replanActive,
    startClock: atUs => {
      setCameraPane("handheld");
      setClean(false); setCameraView(false); setPathPlanning(false); setRegionDraft(null); setBoundaryEditing(false); setPendingPlacement(null);
      setTimelineClock("source"); setPlayClock("source"); setSourceTime(atUs); setFrame(Math.round(atUs*currentFps/1e6)); setPlaying(true);
    },
    onSeek: atUs => seekSource(atUs),
    stopClock: () => setPlaying(false),
    onSave: (id, shot, atUs) => {
      setSelected(null); setLightId(null); setCameraId(id); setShotId(shot); setTab("cameras"); setCameraView(true); setClean(false);
      setTimelineClock("source"); setSourceTime(atUs); setFrame(Math.round(atUs*currentFps/1e6));
    },
  });
  const finder = useHandheldControls({active:handheld.viewfinder, recording:handheld.mode === "record", reviewing:handheld.mode === "review",
    scene:scene ?? undefined, language, apply, notice:setNotice});
  const piloting = handheld.viewfinder && handheld.mode !== "review";
  const reviewedCamera = handheld.viewfinder && handheld.camera ? evaluateCamera(handheld.camera,timeUs) : undefined;
  const openViewfinder = () => {
    if (!handheld.available || handheld.mode !== "idle") return;
    setPlaying(false); setCameraView(false); setClean(false); setPendingPlacement(null); setChoreography(false);
    setPropertiesOpen(false); setSettingsOpen(false); setRegionDraft(null); setPathPlanning(false); setBoundaryEditing(false);
    finder.prepare(); handheld.openViewfinder();
  };
  const handheldScene = useMemo(() => viewportScene && handheld.camera ? { ...viewportScene,
    cameras: [...viewportScene.cameras, handheld.camera] } : viewportScene, [viewportScene, handheld.camera]);
  const dialogue = useDialogue({ view, nodeId: focus.nodeId, scene, language, playing });
  const recordingEndUs = useRef<number | null>(null);
  const onStudioHidden = useRef<() => void>(() => {});
  onStudioHidden.current = () => {
    setPlaying(false);
    dialogue.stopRecording();
    dialogue.engine.stop();
    finder.cancelTalk();
    if (handheld.mode !== "idle") handheld.stop();
    const page = window.document;
    if (page.pointerLockElement) page.exitPointerLock();
    page.querySelectorAll<HTMLMediaElement>("video, audio").forEach(media => media.pause());
  };
  useEffect(() => {
    if (!embedded) return;
    let changed = false;
    const offHidden = dx().studio.onHidden(() => {
      changed = true;
      setStudioVisible(false);
      onStudioHidden.current();
    });
    const offShown = dx().studio.onShown(() => { changed = true; setStudioVisible(true); });
    // A view can be attached while the editor bundle or scene is still loading.
    void dx().state().then(app => { if (!changed) setStudioVisible(app.studioVisible !== false); }).catch(() => {});
    return () => { changed = true; offHidden(); offShown(); };
  }, [embedded]);

  useEffect(() => {
    if (!scene) return;
    try {
      const camera = selectedCamera && tab === "cameras" ? selectedCamera.id : evaluated?.camera.id;
      const preview = cameraView && selectedCamera ? { timeUs, cameraId: selectedCamera.id }
        : scene.shots.length && (clean || (playing && playClock === "program")) ? { frame }
        : { timeUs, ...(scene.cameras.some(c => c.id === camera) ? { cameraId: camera } : {}) };
      const audibleScene = dialogue.recordingClipId ? { ...scene, dialogue: scene.dialogue?.map(c => c.id === dialogue.recordingClipId ? { ...c, muted: true } : c) } : scene;
      dialogue.engine.sync(audibleScene, "source", timeUs, playing, preview);
    } catch (error) { dialogue.setError(String(error)); dialogue.engine.stop(); }
  });
  // An edit after Undo can fork the branch; keep the same dialogue editor open for that save.
  useEffect(() => { setDialogueEditor(null); setDialoguePending(false); }, [focus.nodeId, focus.sceneId, view.projectId]);
  const changeFrameRate = async (fps: number) => {
    if (!scene || !Number.isInteger(fps) || fps < 1 || fps > 60 || fps === scene.exportSettings.fps ||
      changingFrameRate.current || sampleBusy || sceneBusy || cameraBusy || !allowed("motion")) return;
    changingFrameRate.current = true; setFrameRateBusy(true);
    setPlaying(false); setPathPlanning(false); setNotice("");
    try { await apply([{ op: "exportSettings.set", settings: { ...scene.exportSettings, fps } }]); }
    catch (error) { setNotice(error instanceof CommandFailed ? failureText(error.failure) : String(error)); }
    finally { changingFrameRate.current = false; setFrameRateBusy(false); }
  };
  const createTutorialDemo = useRef<(context: TutorialDemoContext) => Promise<boolean>>(async () => false);
  createTutorialDemo.current = async context => {
    if (!context.isCurrent()) return false;
    let latest = useStore.getState().view;
    let currentScene = (latest?.nodes.find(item => item.id === focus.nodeId)?.params["document"] as StageDocument | undefined)?.scenes.find(item => item.sceneId === focus.sceneId);
    if (!latest || !currentScene) return false;
    let targetId = currentScene.sceneId;
    if (!canInitializeSample(currentScene)) {
      const stage = latest.nodes.find(item => item.id === focus.nodeId)?.params["document"] as StageDocument;
      const pendingId = getStageTutorial(tutorialScope).practiceSceneId;
      const reusable = pendingId && stage.scenes.find(item => item.sceneId === pendingId && item.revision === 1);
      if (reusable) { targetId = reusable.sceneId; currentScene = reusable; }
      else {
        targetId = newPrevisId();
        const ordered = stage.scenes.map(item => item.sceneId);
        ordered.splice(ordered.indexOf(currentScene.sceneId) + 1, 0, targetId);
        // An explicit empty predecessor creates a blank scene instead of inheriting the user's set.
        if (!context.isCurrent() || !await applyStage(latest, focus.nodeId, currentScene.sceneId, currentScene.revision, [
          { op: "scene.create", sceneId: targetId, afterSceneId: "", name: tr("导演台练习", "Director practice") },
          { op: "scene.reorder", sceneIds: ordered },
        ])) return false;
        setTutorialPracticeScene(targetId, tutorialScope);
        latest = useStore.getState().view;
        currentScene = (latest?.nodes.find(item => item.id === focus.nodeId)?.params["document"] as StageDocument | undefined)?.scenes.find(item => item.sceneId === targetId);
      }
    }
    if (!context.isCurrent() || !latest || !currentScene) return false;
    const saved = await applyStage(latest, focus.nodeId, targetId, currentScene.revision, tutorialSceneOperations(currentScene, language));
    if (!saved || !context.isCurrent()) return false;
    setTutorialPracticeScene(undefined, tutorialScope);
    setTutorialDemo("ready", undefined, tutorialScope);
    setTutorialScope({ ...tutorialScope, sceneId: targetId });
    useStore.getState().set({ stageFocus: { nodeId: focus.nodeId, sceneId: targetId, regionId: null, objectIds: [] } });
    return true;
  };
  useEffect(() => registerTutorialDemo(tutorialScope, context => createTutorialDemo.current(context)), [tutorialScope]);
  function showTake(location: TakeLocation) {
    if (!scene) return;
    const shot = scene.shots.find(s => s.id === location.shotId);
    const target = scene.cameras.find(c => c.id === location.cameraId) ?? scene.cameras.find(c => c.id === shot?.cameraId);
    setBrowserOpen(false); setClean(false); setPlaying(false); setPathPlanning(false);
    setCameraId(target?.id ?? null); setCameraView(!!target); setShotId(shot?.id ?? null);
    if (location.objectId) {
      setSelected(location.objectId); setTab("objects"); setPropertiesOpen(true);
      setViewCommand(command => ({ id: (command?.id ?? 0) + 1, kind: "focus" }));
    } else if (location.regionId) {
      setTab("regions"); setRegionId(location.regionId); setEntered(location.regionId);
      setEnterToken(value => value + 1);
    } else setTab("cameras");
    setTimelineClock("source"); setSourceTime(location.timeUs); setFrame(Math.round(location.timeUs * currentFps / 1e6));
  }
  useEffect(() => {
    explicitPick.current = null;
    setRegionDraft(null);
    setSelected(null);
    setCameraId(null);
    setLightId(null);
    setPendingPlacement(null);
    setObjectSearch("");
    setCameraView(false); setClean(false); setChoreography(false);
    setShotId(null);
    setActionSelectionRequest(undefined);
    setSourceTime(null);
    setFrame(0);
    setPlaying(false);
    setBoundaryEditing(false);
    setRegionId(null);
    setEntered(null);
    setEnterToken((value) => value + 1);
    if (focus.referenceCompare) {
      const { referenceCompare: consumed, ...rest } = focus;
      useStore.getState().set({ stageFocus: rest });
    }
    if (focus.take) {
      showTake({ sceneId: focus.sceneId, ...focus.take });
      const { take: consumed, ...rest } = focus;
      useStore.getState().set({ stageFocus: rest });
    }
  }, [focus.nodeId, focus.sceneId]);
  useEffect(() => {
    if (!replan.draft) return;
    if (dialogue.recording || dialogue.busy || wordAlignment.busy) {
      void replan.cancel();
      setNotice(tr("正在录音、导入或对齐，请完成后再生成重规划预览。", "Finish the recording, import or alignment before creating a motion preview."));
      return;
    }
    setPlaying(false); setClean(true); setCameraView(false); setPathPlanning(false); setPendingPlacement(null);
    setBrowserOpen(false); setPropertiesOpen(false); setSettingsOpen(false); setDialogueEditor(null);
    setTimelineCollapsed(false); setPlayClock("source"); setTimelineClock("source"); setSourceTime(replan.draft.request.startUs);
  }, [replan.draft?.planId]);
  useEffect(() => {
    if (!tutorial.isActive) return;
    setPathPlanning(false); setPlaying(false); setClean(false); setCameraView(false); setChoreography(false);
    setRegionDraft(null); setBoundaryEditing(false);
    if (!tutorialFeatureAllowed(tutorial.step, "path")) { setSelected(null); setCameraId(null); setTab("objects"); }
    if (!tutorialFeatureAllowed(tutorial.step, "motion")) setTimelineDetached(false);
    setSettingsOpen(false); setPropertiesOpen(false); setBrowserOpen(false);
    if (tutorial.step === "motion") {
      const actor = scene?.objects.find(object => object.id === selected && object.kind === "character") ?? scene?.objects.find(object => object.kind === "character");
      if (actor) { setSelected(actor.id); setCameraId(null); setTab("objects"); setBrowserTool("motions"); setBrowserOpen(true); }
      setSourceTime(0); setTimelineClock("source"); setTimelineCollapsed(false);
    }
  }, [tutorial.isActive, tutorial.step]);
  useEffect(() => {
    const removal = sceneRemoval.current;
    const sameScope = removal?.projectId === view.projectId && removal.nodeId === focus.nodeId && removal.sceneId === focus.sceneId;
    if (scene) {
      if (removal && !sameScope) sceneRemoval.current = null;
      return;
    }
    const next = (sameScope && document?.scenes.find(item => item.sceneId === removal.nextId)) || document?.scenes[0];
    sceneRemoval.current = null;
    useStore.getState().set({
      stageFocus: next ? { ...focus, sceneId: next.sceneId, regionId: null, objectIds: [] } : null,
    });
  }, [scene, document, focus.nodeId, focus.sceneId, view.projectId]);
  useEffect(() => {
    if (frame >= totalFrames) setFrame(Math.max(0, totalFrames - 1));
  }, [totalFrames]);
  useEffect(() => {
    if (selected && !scene?.objects.some((o) => o.id === selected))
      setSelected(null);
    if (cameraId && !scene?.cameras.some((c) => c.id === cameraId)) {
      setCameraId(null);
      setCameraView(false);
    }
    if (lightId && !scene?.lights.some(light => light.id === lightId)) setLightId(null);
    if (regionId && !scene?.regions.some((r) => r.id === regionId))
      setRegionId(null);
    if (entered && !scene?.regions.some((r) => r.id === entered)) {
      setEntered(null);
      setEnterToken((x) => x + 1);
    }
  }, [scene]);
  useEffect(() => {
    if (!playing || !scene) return;
    const start = dialogue.engine.nowMs(),
      base = frame, baseSource = timeUs;
    let id = 0;
    const tick = () => {
      if (playClock === "source") {
        const elapsedFrames = Math.floor((dialogue.engine.nowMs() - start) * scene.exportSettings.fps / 1000);
        const end = Math.min(handheld.endUs ?? timelineDurationUs(scene, "source"), recordingEndUs.current ?? Infinity, replan.draft?.request.endUs ?? Infinity);
        const nextTime = Math.min(end, baseSource + Math.round(elapsedFrames * 1e6 / scene.exportSettings.fps));
        setSourceTime(nextTime);
        const mapped = programFrameForSource(scene, nextTime, shotId ?? evaluated?.shotId);
        if (mapped !== null) setFrame(mapped);
        if (nextTime >= end) { setPlaying(false); return; }
        id = requestAnimationFrame(tick);
        return;
      }
      const next =
        base +
        Math.floor(
          ((dialogue.engine.nowMs() - start) * scene.exportSettings.fps) / 1000,
        );
      if (next >= totalFrames) {
        setFrame(Math.max(0, totalFrames - 1));
        setPlaying(false);
        return;
      }
      setFrame(next);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, playClock, scene, totalFrames, handheld.mode, handheld.endUs, replan.draft?.planId]);
  useEffect(() => {
    const s = useStore.getState();
    if (s.stageFocus?.sceneId !== focus.sceneId) return;
    s.set({
      stageFocus: {
        ...s.stageFocus,
        regionId: entered,
        objectIds: selected ? [selected] : [],
      },
    });
  }, [selected, entered]);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const value = await dx().core.read({
          kind: "previs.job-status",
          nodeId: focus.nodeId,
          sceneId: focus.sceneId,
        });
        if (alive)
          setJobs(
            Array.isArray(value)
              ? value
              : ((value as { jobs?: Array<Record<string, unknown>> })?.jobs ??
                  []),
          );
      } catch {
        /* A failed query never mutates the scene. */
      }
    };
    void load();
    const id = setInterval(() => void load(), 1000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [focus.nodeId, focus.sceneId]);
  if (!scene || !document || !node)
    return (
      <div className="stage-loading">
        {tr("正在恢复场次…", "Restoring scene…")}
      </div>
    );
  const selectScene = (id: string) =>
    useStore.getState().set({
      stageFocus: {
        nodeId: focus.nodeId,
        sceneId: id,
        regionId: null,
        objectIds: [],
      },
    });
  const createScene = async () => {
    const id = newPrevisId();
    if (
      await apply([
        {
          op: "scene.create",
          name: tr(
            `场次 ${document.scenes.length + 1}`,
            `Scene ${document.scenes.length + 1}`,
          ),
          sceneId: id,
          afterSceneId: scene.sceneId,
        },
      ])
    )
      selectScene(id);
  };
  const deleteScene = async () => {
    if (sceneBusy || sampleBusy || sceneRemoval.current) return;
    const index = document.scenes.findIndex(item => item.sceneId === scene.sceneId);
    const request = {
      projectId: view.projectId, nodeId: focus.nodeId, sceneId: scene.sceneId,
      nextId: document.scenes[index + 1]?.sceneId ?? document.scenes[index - 1]?.sceneId ?? null,
    };
    sceneRemoval.current = request;
    setSceneBusy(true); setPlaying(false); setPathPlanning(false); setBoundaryEditing(false); setRegionDraft(null);
    try {
      const saved = await apply([{ op: "scene.delete" }]);
      // Successful deletion is consumed by the missing-scene recovery effect,
      // which selects the neighbour without redirecting a different open scene.
      if (!saved && sceneRemoval.current === request) sceneRemoval.current = null;
    } catch (error) {
      if (sceneRemoval.current === request) sceneRemoval.current = null;
      setNotice(String(error));
    } finally { setSceneBusy(false); }
  };
  const reorderScene = (sourceId: string, targetId: string, placement: "before" | "after") => {
    if (sceneBusy || sampleBusy || sourceId === targetId) return;
    const ids = document.scenes.map(item => item.sceneId);
    const from = ids.indexOf(sourceId);
    if (from < 0) return;
    ids.splice(from, 1);
    const target = ids.indexOf(targetId);
    if (target < 0) return;
    const to = target + (placement === "after" ? 1 : 0);
    if (to === from) return;
    ids.splice(to, 0, sourceId);
    void apply([{ op: "scene.reorder", sceneIds: ids }]);
  };
  const renameScene = async (sceneId: string, name: string) => {
    const current = useStore.getState();
    if (!current.view || current.stageFocus?.nodeId !== focus.nodeId || sceneBusy || sampleBusy) return false;
    const stage = current.view.nodes.find(item => item.id === focus.nodeId)?.params["document"] as StageDocument | undefined;
    const target = stage?.scenes.find(item => item.sceneId === sceneId);
    return target ? applyStage(current.view, focus.nodeId, target.sceneId, target.revision, [{ op: "scene.rename", name }]) : false;
  };
  const locateTake = (location: TakeLocation) => {
    if (location.sceneId === scene.sceneId) showTake(location);
    else useStore.getState().set({ stageFocus: {
      nodeId: focus.nodeId, sceneId: location.sceneId, regionId: null, objectIds: [],
      take: { timeUs: location.timeUs, cameraId: location.cameraId, shotId: location.shotId },
    }});
  };
  const setStageMode = (simple: boolean) => {
    setSimpleStage(simple);
    try { localStorage.setItem(STAGE_MODE_STORAGE, simple ? "simple" : "pro"); } catch { /* In-memory choice still applies. */ }
    if (simple) {
      setChoreography(false);
      if (browserOpen && !SIMPLE_STAGE_TOOLS.includes(browserTool)) setBrowserOpen(false);
    }
  };
  const openBrowserTool = (tool: StageBrowserTool, force = false) => {
    if (allowedTools && !allowedTools.includes(tool)) return;
    if (!force && simpleStage && !SIMPLE_STAGE_TOOLS.includes(tool)) return;
    if (tool === "motions" && selectedObject?.kind !== "character") return;
    setPendingPlacement(null);
    setBrowserOpen(!browserOpen || browserTool !== tool);
    setBrowserTool(tool);
    setTab(tool === "production" || tool === "library" || tool === "terrain" || tool === "characters" || tool === "assets" || tool === "motions" ? "objects" : tool);
    setCameraView(false); setClean(false); setSettingsOpen(false);
    setBoundaryEditing(false); setRegionDraft(null); setNotice("");
    if (tool === "terrain") {
      setSelected(null); setCameraId(null); setLightId(null); setPlaying(false); setPathPlanning(false);
      setChoreography(false); setPropertiesOpen(false); setDialogueEditor(null); setSelectedWord(null);
    }
  };
  const activateRegions = () => {
    explicitPick.current = null;
    setTab("regions"); setCameraView(false); setClean(false);
    setSelected(null); setCameraId(null); setLightId(null); setPendingPlacement(null); setChoreography(false);
    setSettingsOpen(false); setPropertiesOpen(true);
    setPlaying(false); setPathPlanning(false);
  };
  const updateObject = (patch: Partial<Omit<StageObject, "id">>) =>
    selectedObject &&
    void apply([{ op: "object.update", objectId: selectedObject.id, patch }]);
  const deleteEntity = async (operation: Extract<PrevisOperation, { op: "object.delete" | "camera.delete" | "region.delete" | "light.delete" }>) => {
    if (deletingSelection.current || sampleBusy || cinemapBusy || sceneBusy || cameraBusy || regionBusy ||
      playing || (tutorialStep && tutorialStep !== "complete")) return;
    deletingSelection.current = true;
    try {
      await apply([operation]);
    } finally {
      deletingSelection.current = false;
    }
  };
  const selectedEntityId = tab === "objects" ? selectedObject?.id : tab === "cameras" ? selectedCamera?.id
    : tab === "lights" ? selectedLight?.id : tab === "regions" ? selectedRegion?.id : undefined;
  const deletePickedEntity = () => {
    if (!selectedEntityId || clean || cameraView || pathPlanning || pendingPlacement || drawing || boundaryEditing) return;
    switch (tab) {
      case "objects": return deleteEntity({ op: "object.delete", objectId: selectedEntityId });
      case "lights": return deleteEntity({ op: "light.delete", lightId: selectedEntityId });
      case "cameras": case "regions":
        if (explicitPick.current?.tab !== tab || explicitPick.current.id !== selectedEntityId) return;
        return deleteEntity(tab === "cameras" ? { op: "camera.delete", cameraId: selectedEntityId } : { op: "region.delete", regionId: selectedEntityId });
    }
  };
  const selectObject = (id: string | null, preservePreview = false) => {
    if (!allowed("path")) return;
    explicitPick.current = null;
    setSelected(id); setCameraId(null); setLightId(null); setPendingPlacement(null); setCameraView(false);
    setTab("objects"); if (!preservePreview) setClean(false); setPlaying(false);
    if (id) { setPropertiesOpen(true); setSettingsOpen(false); }
  };
  const editCharacterAction = (objectId: string, eventId: string, startUs: number, openEditor = true) => {
    selectObject(objectId); setPathPlanning(false); setChoreography(allowed("choreography")); setTimelineClock("source");
    setSourceTime(startUs); setTimelineCollapsed(false);
    setActionSelectionRequest(request => openEditor ? { id: (request?.id ?? 0) + 1, objectId, eventId } : undefined);
  };
  const selectCamera = (id: string | null, preserveChoreography = false) => {
    if (!allowed("camera")) return;
    explicitPick.current = id ? { tab: "cameras", id } : null;
    setCameraId(id); setSelected(null); setLightId(null); setPendingPlacement(null); setTab("cameras");
    if (browserOpen && browserTool === "cameras") setCameraPane(id ? "properties" : "handheld");
    setClean(false); setCameraView(false); setPathPlanning(false);
    setBoundaryEditing(false); setRegionDraft(null); setPlaying(false);
    if (id) { setPropertiesOpen(true); setSettingsOpen(false); }
    if (!preserveChoreography) setChoreography(false);
    setMode("translate");
  };
  const selectLight = (id: string | null) => {
    if (!allowed("settings")) return;
    explicitPick.current = null;
    setLightId(id); setSelected(null); setCameraId(null); setPendingPlacement(null); setTab("lights");
    setClean(false); setCameraView(false); setPlaying(false); setPathPlanning(false);
    setBoundaryEditing(false); setRegionDraft(null); setSettingsOpen(false);
    setBrowserTool("lights"); setBrowserOpen(true); setPropertiesOpen(!!id); setMode("translate");
  };
  const beginPlacement = (draft: PendingPlacement) => {
    if (sampleBusy || sceneBusy || regionBusy || cameraBusy || placementCommitting.current ||
      !allowed(draft.kind === "camera" ? "camera" : draft.kind === "light" || draft.kind === "region" ? "settings" : "path")) return false;
    setSelected(null); setCameraId(null); setLightId(null); setPlaying(false); setClean(false); setCameraView(false);
    setPathPlanning(false); setRegionDraft(null); setBoundaryEditing(false); setPropertiesOpen(false); setChoreography(false);
    setTab(draft.kind === "camera" ? "cameras" : draft.kind === "light" ? "lights" : draft.kind === "region" ? "regions" : "objects");
    pendingPlacementRef.current = draft; setPendingPlacement(draft); setNotice("");
    return true;
  };
  const placementControl = (create: () => PendingPlacement) => ({
    draggable: !sampleBusy && !sceneBusy && !regionBusy && !cameraBusy,
    onPointerDown: () => { placementDragged.current = false; },
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      if (placementDragged.current && event.detail > 0) { placementDragged.current = false; return; }
      placementDragged.current = false; beginPlacement(create());
    },
    onDragStart: (event: DragEvent<HTMLButtonElement>) => {
      const draft = create();
      if (!beginPlacement(draft)) { event.preventDefault(); return; }
      const id = placementId(draft);
      placementDragged.current = true; placementDragId.current = id;
      event.dataTransfer.setData(PLACEMENT_DRAG_TYPE, JSON.stringify({ id, sceneId: scene.sceneId }));
      event.dataTransfer.effectAllowed = "copy";
    },
    onDragEnd: (event: DragEvent<HTMLButtonElement>) => {
      const id = placementDragId.current; placementDragId.current = null;
      if (event.dataTransfer.dropEffect === "none" && !placementCommitting.current && pendingPlacementRef.current && placementId(pendingPlacementRef.current) === id) {
        pendingPlacementRef.current = null; setPendingPlacement(null);
      }
    },
  });
  const objectPlacement = (kind: StageObject["kind"], preset?: { name: string; size: Vec3 }): PendingPlacement => {
    const object = createObject(
      kind,
      tr(
        kind === "character" ? "角色" : kind === "cylinder" ? "杯子" : "道具",
        kind === "character"
          ? "Performer"
          : kind === "cylinder"
            ? "Cup"
            : "Prop",
      ),
    );
    if (kind === "cylinder") {
      object.size = [0.16, 0.22, 0.16];
      object.transform.position = [0, 0.11, 0];
    } else if (kind !== "character") object.transform.position = [0, 0.5, 0];
    if (preset) {
      object.name = preset.name;
      object.size = preset.size;
      object.transform.position = [0, preset.size[1] / 2, 0];
    }
    return { kind: "object", object };
  };
  const placeObject = async (position: Vec3) => {
    const pending = pendingPlacementRef.current;
    if (!pending || !pendingPlacement || placementId(pending) !== placementId(pendingPlacement) || placementCommitting.current) return false;
    const current = useStore.getState();
    if (!current.view || current.view.projectId !== view.projectId || current.view.branchId !== view.branchId ||
      current.stageFocus?.nodeId !== focus.nodeId || current.stageFocus.sceneId !== focus.sceneId) return false;
    const active = (current.view.nodes.find(item => item.id === focus.nodeId)?.params["document"] as StageDocument | undefined)?.scenes.find(item => item.sceneId === focus.sceneId);
    if (!active) return false;
    placementCommitting.current = true;
    try {
      const id = placementId(pending);
      const saved = await applyStage(current.view, focus.nodeId, active.sceneId, active.revision, placementOperations(pending, position, active.objects));
      if (saved) {
        const latest = useStore.getState();
        if (pendingPlacementRef.current && placementId(pendingPlacementRef.current) === id && latest.view?.projectId === current.view.projectId && latest.view.branchId === current.view.branchId &&
          latest.stageFocus?.nodeId === focus.nodeId && latest.stageFocus.sceneId === focus.sceneId) {
          pendingPlacementRef.current = null; setPendingPlacement(null);
          if (pending.kind === "object") selectObject(id);
          else if (pending.kind === "camera") selectCamera(id);
          else if (pending.kind === "light") selectLight(id);
          else {
            activateRegions(); setRegionId(id); setEntered(null); setBoundaryEditing(true); setNotice("");
          }
        }
      }
      return saved;
    } catch (error) { setNotice(String(error)); return false; }
    finally { placementCommitting.current = false; }
  };
  const mappedSourceFrame = sourceTime !== null
    ? programFrameForSource(scene, sourceTime, shotId ?? evaluated?.shotId) : frame;
  const programFrame = mappedSourceFrame ?? frame;
  const previewCamera =
    selectedCamera && tab === "cameras"
      ? selectedCamera.id
      : evaluated?.camera.id;
  const previewRequest: { frame?: number; timeUs?: number; cameraId?: string } =
    cameraView && selectedCamera ? { timeUs, cameraId: selectedCamera.id } :
    scene.shots.length && (clean || (playing && playClock === "program")) ? { frame } : sourceTime !== null ||
    !scene.shots.length ||
    (selectedCamera && tab === "cameras")
      ? {
          timeUs,
          ...(scene.cameras.some((c) => c.id === previewCamera)
            ? { cameraId: previewCamera }
            : {}),
        }
      : { frame };
  const programSample = clean && previewRequest.frame !== undefined ? evaluated : null;
  const showProgramPrompt = clean && !replanActive
    && (!!scene.referenceVideo || !!scene.whiteModelShots?.some(shot => shot.prompts.length));
  const shotTimeUs = programSample?.timeUs ?? timeUs;
  const currentWhiteModelShot = whiteModelShotAt(scene, shotTimeUs, {
    shotId: programSample?.shotId ?? undefined,
    cameraId: cameraView ? selectedCamera?.id : undefined,
  });
  const saveGlb:SaveGlb=async options=>{
    if (!scene || meshesPending) throw new Error("scene-models-loading");
    const {buildSceneGlb}=await import("./scene-glb");
    const bytes=await buildSceneGlb(scene,stageMeshes.meshes,shotTimeUs,options,currentWhiteModelShot?.id);
    return dx().files.saveGlb(view.projectId,scene.name,bytes);
  };
  const exportJob = async (kind: "previs.export" | "previs.preview", range?: ProgramExportRange, format: ProgramExportFormat = "video") => {
    if (!allowed("export") || replanActive) return false;
    setNotice("");
    try {
      let exportView = view, exportScene = scene;
      if (storedScene?.timelineMode !== "scene") {
        if (!await apply([{ op: "timeline.unify" }])) return false;
        exportView = useStore.getState().view!;
        exportScene = (exportView.nodes.find(n => n.id === focus.nodeId)?.params["document"] as StageDocument).scenes.find(s => s.sceneId === scene.sceneId)!;
      }
      const result = await send(exportView, kind, {
        nodeId: focus.nodeId,
        sceneId: scene.sceneId,
        expectedSceneRevision: exportScene.revision,
        ...(kind === "previs.export" ? { format } : {}),
        ...(kind === "previs.preview" ? previewRequest : range ? { range } : {}),
      });
      setNotice(
        format === "reconstruction-bundle" ? tr("重建包任务已提交。", "Reconstruction ZIP queued.") : format === "package" ? tr("结构化包任务已提交，可在导出面板查看进度并打开文件夹。", "Package queued. Follow progress and open its folder in the export panel.") : tr(
          "任务已提交。完成后会生成素材卡。",
          "Job queued. A media card appears when complete.",
        ),
      );
      void result;
      return true;
    } catch (e) {
      setNotice(
        e instanceof CommandFailed ? failureText(e.failure) : String(e),
      );
      return false;
    }
  };
  const exportPanel: ProgramExportPanelProps = {
    scene, language, busy: sampleBusy || sceneBusy || replanActive, frameRateBusy: frameRateBusy || cameraBusy,
    jobs: jobs as unknown as SceneDocument["exports"],
    onExport: (range, format) => exportJob("previs.export", range, format),
    onCancel: jobId => send(view, "previs.cancel", { jobId }),
    onReveal: job => job.outputFile || job.outputDirectory ? dx().timeline.reveal((job.outputFile || job.outputDirectory)!)
      : job.assetHash ? dx().assets.reveal(job.assetHash) : Promise.resolve(),
  };
  const shot = scene.shots.find((s) => s.id === shotId);
  const toggleClean = () => {
    if (!allowed("preview")) return;
    if (!clean) milestone("preview-open");
    setBrowserOpen(false); setPropertiesOpen(false);
    setChoreography(false);
    setCameraView(false);
    setPathPlanning(false);
    setFrame(programFrame);
    setSourceTime(timeUs);
    setPlayClock("source");
    setTimelineClock("source");
    setSourceSeekRequest(undefined);
    setClean((value) => !value);
  };
  const requestView = (kind: "focus" | "reset" | "capture-camera") => {
    if (replanActive) return;
    if (!allowed(kind === "capture-camera" ? "camera" : "navigation")) return;
    if (kind === "capture-camera") setChoreography(false);
    setPathPlanning(false);
    setCameraView(false);
    setClean(false);
    setNotice("");
    setViewCommand((command) => ({ id: (command?.id ?? 0) + 1, kind }));
  };
  const enterCameraMode = async (id?: string) => {
    if (cameraBusy || !allowed("camera")) return;
    explicitPick.current = null;
    setChoreography(false);
    let camera = scene.cameras.find(item => item.id === (id ?? cameraId))
      ?? scene.cameras.find(item => item.id === evaluated?.camera.id) ?? scene.cameras[0];
    if (!camera) {
      setCameraBusy(true);
      try {
        camera = createCamera(tr("机位 1", "Camera 1"));
        if (!await apply([{ op: "camera.add", camera }])) return;
        const latest = useStore.getState();
        if (latest.stageFocus?.nodeId !== focus.nodeId || latest.stageFocus?.sceneId !== scene.sceneId ||
          latest.view?.projectId !== view.projectId || latest.view?.branchId !== view.branchId) return;
      } catch (error) { setNotice(String(error)); return; }
      finally { setCameraBusy(false); }
    }
    setCameraId(camera.id); setSelected(null); setLightId(null); setTab("cameras");
    setPlaying(false); setClean(false); setPathPlanning(false); setRegionDraft(null); setBoundaryEditing(false);
    setSourceTime(timeUs); setCameraView(true); setNotice(""); milestone("camera-enter");
  };
  const cameraModePose = cameraView && selectedCamera
    ? evaluateScene(scene, timeUs).cameras.find(item => item.id === selectedCamera.id) : undefined;
  const canEditCameraView = !replanActive && !!selectedCamera && cameraModeEditable(selectedCamera) && !playing && !cameraBusy;
  const previewCameraLens = (id: string, atUs: number, fov: number | null) => {
    const context = cameraLensContext(id, atUs);
    setCameraLensPreview(previous => fov === null
      ? (previous?.context === context ? null : previous)
      : cameraView ? { context, fov } : previous);
  };
  const cameraLensPreviewFov = cameraView && cameraLensPreview?.context === activeLensContext ? cameraLensPreview.fov : undefined;
  const togglePlayback = async (clock: "source" | "program" = "program") => {
    if (!allowed("motion")) return false;
    const nextClock = "source";
    if (clean) { setCameraView(false); setChoreography(false); }
    setPathPlanning(false);
    if (playing && playClock === nextClock) { setPlaying(false); return true; }
    try { await dialogue.engine.ready(); } catch (error) { dialogue.setError(String(error)); return false; }
    setPlayClock(nextClock);
    setSourceTime(timeUs >= timelineDurationUs(scene, "source") ? 0 : timeUs);
    setPlaying(true);
    return true;
  };
  const stepFrames = (delta: number) => {
    setPathPlanning(false);
    setPlaying(false);
    if (sourceTime !== null) {
      const fps = scene.exportSettings.fps;
      const end = Math.max(sourceTime, timelineDurationUs(scene, "source"));
      const next = stepStageFrame(Math.round(sourceTime * fps / 1e6), delta, Math.floor(end * fps / 1e6) + 1);
      const nextTime = Math.round(next * 1e6 / fps);
      setSourceTime(nextTime);
      const mapped = programFrameForSource(scene, nextTime, shotId ?? evaluated?.shotId);
      if (mapped !== null) setFrame(mapped);
      return;
    }
    setSourceTime(null);
    setFrame((value) => stepStageFrame(value, delta, totalFrames));
  };
  const seekFrame = (next: number) => {
    setPathPlanning(false);
    setPlaying(false);
    setSourceTime(null);
    setFrame(next);
  };
  const seekSource = (next: number) => {
    setPathPlanning(false);
    setPlaying(false);
    if (clean) {
      setSourceTime(next); setFrame(Math.round(next * currentFps / 1e6));
      setTimelineClock("source");
      return;
    }
    setClean(false);
    if (tab !== "cameras") setCameraView(false);
    setSourceTime(next);
    const mapped = programFrameForSource(scene, next, shotId ?? evaluated?.shotId);
    if (mapped !== null) setFrame(mapped);
  };
  const commitCameraTime = (seconds: number, previousSeconds: number) => {
    if (!cameraView || activeCameraTimeScope.current !== cameraTimeScope) return;
    const next = snapTimelineTime(micro(seconds), scene.exportSettings.fps);
    const previous = snapTimelineTime(micro(previousSeconds), scene.exportSettings.fps);
    cameraTimeHistory.record(useStore.getState().view?.head ?? view.head, previous, next);
    setCameraHistoryVersion(version => version + 1);
    seekSource(next);
  };
  historyRun.current = async direction => {
    if (cancelNumericHistoryDraft(direction) || historyRunning.current || cameraBusy) return;
    setPlaying(false); setCameraLensPreview(null);
    const head = useStore.getState().view?.head;
    if (!head) return;
    const time = direction === "undo" ? cameraTimeHistory.undo(head) : cameraTimeHistory.redo(head);
    if (time !== null) {
      seekSource(time);
      setCameraHistoryVersion(version => version + 1);
      return;
    }
    historyRunning.current = true;
    setCameraBusy(true);
    try { await (direction === "undo" ? undo() : redo()); }
    finally { historyRunning.current = false; setCameraBusy(false); }
  };
  const selectShot = (id: string) => {
    if (!allowed("camera")) return;
    const item = shotLayout(scene).find(item => item.shot.id === id);
    if (!item) return;
    explicitPick.current = null;
    setPathPlanning(false);
    setPlaying(false);
    setShotId(id);
    setCameraId(item.shot.cameraId);
    setSelected(null);
    setLightId(null); setPendingPlacement(null);
    setTab("cameras");
    setCameraView(false);
    setPropertiesOpen(true);
    setSourceTime(null);
    setFrame(Math.min(totalFrames - 1, Math.ceil(item.startUs * scene.exportSettings.fps / 1e6 - 1e-9)));
  };
  const togglePathPlanning = () => {
    if (!allowed("path")) return;
    if (pathPlanning) { setPathPlanning(false); return; }
    if (!selectedObject || selectedObject.binding || drawing || clean) return;
    setPlaying(false);
    setBoundaryEditing(false);
    setTab("objects");
    setNotice("");
    // Resume the latest authored path point; the wheel changes only the next key's time.
    const { anchorTimeUs, nextTimeUs } = pathPlanningStart(scene, selectedObject.id, timeUs);
    if (anchorTimeUs >= PATH_MAX_TIME_US) {
      setNotice(tr("轨迹已到达 24 小时时间上限。", "The path has reached the 24-hour time limit."));
      return;
    }
    setSourceTime(anchorTimeUs);
    setPathAnchorTime(anchorTimeUs);
    setPathTimeUs(nextTimeUs);
    setPathPlanning(true);
    setPropertiesOpen(true);
  };
  const seekObjectKey = (keyTimeUs: number) => {
    if (!selectedObject) return;
    setTimelineCollapsed(false);
    seekSource(keyTimeUs);
    setSourceSeekRequest(request => ({ id: (request?.id ?? 0) + 1, timeUs: keyTimeUs, objectId: selectedObject.id }));
  };
  const retimePathKey = async (objectId: string, fromUs: number, toUs: number, seek = true) => {
    if (sampleBusy || playing || sceneBusy || selectedObject?.id !== objectId) return false;
    setPathPlanning(false);
    const operations = positionKeyRetimeOperations(scene, objectId, fromUs, toUs);
    const saved = !operations.length || await apply(operations);
    const current = useStore.getState();
    if (saved && seek && current.view?.projectId === view.projectId && current.view?.branchId === view.branchId &&
      current.stageFocus?.nodeId === focus.nodeId && current.stageFocus?.sceneId === scene.sceneId &&
      current.stageFocus.objectIds.includes(objectId)) seekObjectKey(snapTimelineTime(toUs, scene.exportSettings.fps));
    return saved;
  };
  const addShot = () => {
    const camera = selectedCamera ?? scene.cameras[0];
    if (!camera) return;
    void apply([{ op: "shot.add", shot: {
      id: newPrevisId(), name: tr(`镜头 ${scene.shots.length + 1}`, `Shot ${scene.shots.length + 1}`),
      cameraId: camera.id, inUs: Math.round(timeUs), outUs: Math.min(86_400_000_000, Math.round(timeUs) + 3_000_000), speed: 1,
    } }]);
  };
  const handleShortcut = (action: StageShortcut) => {
    if (replanActive && (action === "toggle-clean" || action === "exit-clean")) { setPlaying(false); if (replan.saved) setClean(false); void replan.cancel(); return; }
    if (!allowed("navigation") || (replanActive && ["delete-selection", "translate", "rotate", "scale"].includes(action))) return;
    if (["translate", "rotate", "scale"].includes(action) && !allowed(tab === "lights" ? "settings" : "path")) return;
    if (!allowed("motion") && (action.startsWith("previous") || action.startsWith("next"))) return;
    switch (action) {
      case "delete-selection": void deletePickedEntity(); break;
      case "focus": case "reset": requestView(action); break;
      case "translate": case "rotate": case "scale":
        if (tab === "lights") {
          if (!selectedLight || action === "scale") return;
          if (action === "rotate" && !canAimLight(selectedLight.type)) {
            setNotice(tr("要调整照射方向，请在灯光属性里选择平行光、聚光灯或平面光。", "To aim this light, choose Directional, Spotlight or Rectangular area light in its properties."));
          } else if (selectedLight.type !== "ambient") setMode(action);
          return;
        }
        if (tab !== "cameras" || (action !== "scale" && (action !== "rotate" || !selectedCamera || (!selectedCamera.followObjectId && selectedCamera.motion.type !== "orbit")))) setMode(action);
        break;
      case "toggle-clean": toggleClean(); break;
      case "exit-clean": setClean(false); setCameraView(false); break;
      case "toggle-play": togglePlayback("source"); break;
      case "previous-frame": stepFrames(-1); break;
      case "next-frame": stepFrames(1); break;
      case "previous-12": stepFrames(-12); break;
      case "next-12": stepFrames(12); break;
    }
  };
  const cameraOrientationLocked = !!selectedCamera && (!!selectedCamera.followObjectId || selectedCamera.motion.type === "orbit");
  const cameraOrientationHint = selectedCamera?.followObjectId
    ? tr("在机位设置中更改「跟随对象」来调整镜头朝向。", "Change Follow object in the camera settings to aim the camera.")
    : tr("在机位设置中调整「环绕中心」来改变镜头朝向。", "Adjust Orbit centre in the camera settings to aim the camera.");
  const showTimelineScrubber = timelineCollapsed && !timelineDetached;
  const timelineFps = scene.exportSettings.fps;
  const visibleTimelineClock = timelineClock;
  const scrubDuration = showTimelineScrubber ? timelineDurationUs(scene, visibleTimelineClock) : 0;
  const scrubLastFrame = timelineLastFrame(scrubDuration, timelineFps, visibleTimelineClock);
  const scrubFrame = Math.min(scrubLastFrame, visibleTimelineClock === "source" ? Math.round(timeUs * timelineFps / 1e6) : programFrame);
  const scrubSeconds = (scrubFrame / timelineFps).toFixed(2);
  const cameraBrowserOpen = browserOpen && browserTool === "cameras";
  const inspectorUnlocked = !tutorial.isActive || tutorial.step === "complete";
  const cameraPropertiesShown = inspectorUnlocked && cameraPane === "properties" && tab === "cameras" && !!selectedCamera;
  const cameraInspector = tab === "cameras" && selectedCamera && <>
    {!simpleStage && <MulticamPanel key={scene.sceneId} scene={scene} meshes={stageMeshes.meshes} language={language} timeUs={timeUs}
      disabled={sceneBusy || meshesPending || sampleBusy} playing={playing} onPlay={() => void togglePlayback("source")}
      onSeek={seekSource} onOpenScene={selectScene} onApply={apply} />}
    <CameraProperties key={selectedCamera.id} camera={selectedCamera} scene={scene} timeUs={timeUs}
      onSeek={seekSource} onLensPreview={(atUs, fov) => previewCameraLens(selectedCamera.id, atUs, fov)} apply={apply} tr={tr} />
  </>;
  const inspectorAvailable = tab === "objects" ? !!selectedObject : tab === "cameras" ? !!selectedCamera && !cameraBrowserOpen
    : tab === "lights" ? !!selectedLight : tab === "regions" ? !!selectedRegion || drawing : false;
  const panelVisible = inspectorUnlocked && (settingsOpen || inspectorAvailable);
  const panelOpen = settingsOpen || propertiesOpen;
  const panelTitle = settingsOpen ? tr("导演台设置", "Stage settings")
    : tab === "lights" ? tr("灯光属性", "Light properties") : tab === "environment" ? tr("环境", "Environment")
    : tab === "regions" ? tr("区域", "Region") : tab === "cameras" ? tr("机位属性", "Camera properties") : tr("对象属性", "Object properties");
  const listedObjects = scene.objects.filter(object => browserTool === "characters"
    ? object.kind === "character"
    : `${object.name} ${object.kind}`.toLocaleLowerCase().includes(objectSearch.trim().toLocaleLowerCase()));
  const recordDialogue = async (clipId:string, authorize?: () => Promise<boolean>) => {
    const clip = scene.dialogue?.find(c => c.id === clipId);
    if (!clip || dialogue.busy || dialogue.recording || !clean || replanActive) return false;
    if (clip.durationUs > 600_000_000) {
      dialogue.setError(tr("请先把对白缩短到十分钟以内。", "Trim the dialogue to ten minutes or less first."));
      return false;
    }
    setPlaying(false);
    return dialogue.record(clip, "", () => {
      recordingEndUs.current = clip.startUs + clip.durationUs;
      setClean(true); setCameraView(false); setPlayClock("source"); setTimelineClock("source");
      setSourceTime(clip.startUs); setFrame(Math.floor(clip.startUs * currentFps / 1e6)); setPlaying(true);
    }, () => { recordingEndUs.current = null; setPlaying(false); }, { replaceId:clip.id, maxDurationUs:clip.durationUs, authorize });
  };
  const handleViewControl = async (control:StageViewAction, message?:StageViewMessage) => {
    switch (control.action) {
      case "status": return {projectId:view.projectId, branchId:view.branchId, nodeId:focus.nodeId, sceneId:scene.sceneId, revision:scene.revision, timeUs, playing, mode:clean ? "film" : cameraView ? "camera" : "free",
        selectedObjectId:selected, panel:browserOpen ? browserTool : null, collapsed:timelineCollapsed, timeline:timelineControl(control),
        handheld:handheld.mode, recording:dialogue.recording };
      case "glb": { const file=await saveGlb({scope:control.geometry,water:control.water,dressing:control.dressing}); return {file,cancelled:!file}; }
      case "multicam_candidates": {
        if (meshesPending || !storedScene || new Set(control.cameraIds).size !== control.cameraIds.length ||
          control.cameraIds.some(id=>!storedScene.cameras.some(camera=>camera.id===id))) throw new Error("multicam-cameras-unavailable");
        return {candidates:await generateMulticam(storedScene,stageMeshes.meshes,control.cameraIds,language,new AbortController().signal,()=>{})};
      }
      case "pause": setPlaying(false); break;
      case "reveal": setClean(false); setCameraView(false); setRevealAgain(x => x + 1); break;
      case "frame": {
        const ids = control.objectIds ?? scene.objects.map(o => o.id);
        if (!ids.length || ids.some(id => !scene.objects.some(o => o.id === id))) throw new Error("scene-object-not-found");
        setClean(false); setCameraView(false); setFrameRequest({ id: Date.now(), objectIds: ids }); break;
      }
      case "play":
        if (!allowed("motion") || dialogue.recording) throw new Error("playback-unavailable");
        if (!playing && !await togglePlayback("source")) throw new Error("playback-unavailable"); break;
      case "seek": seekSource(Math.min(control.timeUs,timelineDurationUs(scene,"source"))); break;
      case "view":
        if(replanActive) throw new Error("finish-motion-preview-first");
        setCameraView(false); setClean(control.mode === "film"); if(control.mode==="top") setTopToken(old=>old+1); break;
      case "panel":
        if (allowedTools && !allowedTools.includes(control.panel) || control.panel === "motions" && selectedObject?.kind !== "character") throw new Error("panel-unavailable");
        // The Director may open any panel; a pro-only one switches the stage to pro.
        if (simpleStage && !SIMPLE_STAGE_TOOLS.includes(control.panel)) setStageMode(false);
        if (!browserOpen || browserTool !== control.panel) openBrowserTool(control.panel, true); break;
      case "scene":
        if (!document.scenes.some(s => s.sceneId === control.to)) throw new Error("scene-not-found");
        if (control.to !== scene.sceneId) selectScene(control.to);
        break;
      case "select":
        if(!scene.objects.some(o=>o.id===control.objectId)) throw new Error("scene-object-not-found");
        setSelected(control.objectId); setCameraId(null); setLightId(null); break;
      case "timeline":
        if (control.zoom !== undefined || control.onlySelected !== undefined || control.expandedObjects) timelineControl(control);
        if (control.collapsed !== undefined) setTimelineCollapsed(control.collapsed); break;
      case "record_dialogue":
        if (!message || !await recordDialogue(control.clipId,() => dx().stageView.validate(message.id)))
          throw new Error("microphone-not-started-check-film-mode-permission-and-dialogue");
        return {recording:true, clipId:control.clipId};
      case "stop_recording": dialogue.stopRecording(); setPlaying(false); break;
      case "history": {
        if (!message || historyRunning.current || cameraBusy || !await dx().stageView.validate(message.id))
          throw new Error("history-unavailable-or-expired");
        const current = useStore.getState().view;
        if (!current || current.projectId !== view.projectId || current.branchId !== view.branchId || current.head !== control.expectedHead)
          throw new Error("history-head-changed");
        const checkpointId = control.direction === "undo" ? current.history.undoTo : current.history.redoTo;
        if (!checkpointId) throw new Error("history-step-unavailable");
        const result = await dx().core.dispatch({protocol:PROTOCOL, commandId:newId(), projectId:current.projectId,
          branchId:current.branchId, expectedHead:control.expectedHead, operation:"head.move", payload:{checkpointId}});
        if (!result.ok) throw new CommandFailed(result.error);
        setPlaying(false); setCameraLensPreview(null);
        return {checkpointId, head:result.head, branchId:result.branchId};
      }
      case "handheld_draft": {
        const operations = handheld.draftOperations();
        if (!operations) throw new Error("stop-handheld-recording-first");
        return {operations};
      }
      case "handheld_start":
        if(!handheld.available || handheld.mode !== "idle") throw new Error("open-cameras-before-recording");
        handheld.record(false); break;
      case "handheld_stop": if(handheld.mode!=="record") throw new Error("handheld-not-recording"); handheld.stop(); break;
      case "handheld_review": if(!handheld.take) throw new Error("handheld-no-take"); handheld.review(); break;
      default: throw new Error("unknown-view-control");
    }
    return {accepted:true};
  };
  return (
    <section
      ref={layout.editorRef}
      style={layout.style}
      className={`stage-editor stage-overlay-editor${handheld.viewfinder ? " stage-viewfinder-open" : ""}${browserOpen ? " browser-open" : ""}${panelVisible && panelOpen ? " properties-open" : ""}${timelineDetached ? " timeline-detached" : allowed("motion") && !timelineCollapsed ? " timeline-open" : ""}`}
      data-testid="stage-editor"
      data-tutorial-step={tutorialStep ?? undefined}
      onKeyDown={event => {
        if (!selectedEntityId) return;
        // Only the selected marker, list item or toolbar owns these keys. Text fields keep their input.
        const owner = (event.target as Element).closest<HTMLElement>("[data-stage-selection-id]");
        if (owner?.dataset.stageSelectionId !== selectedEntityId) return;
        const action = isSelectionDeleteKey(event.nativeEvent) ? "delete-selection"
          : stageShortcut(event.nativeEvent, { clean, navigating: cameraView, dragging: false, drawing: !!pendingPlacement });
        if (action !== "delete-selection" && !(tab === "lights" && (action === "translate" || action === "rotate"))) return;
        event.preventDefault();
        event.stopPropagation();
        handleShortcut(action);
      }}
      aria-busy={sampleBusy || cinemapBusy}
      aria-label={tr("3D 导演台", "3D director")}
    >
      <AgentViewControls handle={handleViewControl} />
      <ReferenceDesk bundleExport={!replanActive && allowed("export") && <ProgramExportPanel {...exportPanel} bundleOnly />} nodeId={focus.nodeId} onShowDirector={() => { setReferenceOpen(false); setPlaying(false); onOpenDirector(); }} open={referenceOpen} inlineHost={referenceHost} onExpand={() => { setPlaying(false); setReferenceOpen(true); }}
        onClose={() => setReferenceOpen(false)} scene={scene} meshes={stageMeshes.meshes}
        projectId={view.projectId} branchId={view.branchId} tr={tr} startUs={timeUs} onSeek={seekSource}
        onAdopt={async generated => {
          const saved = await apply([{ op: "scene.import", mode: "append", scene: generated }]);
          if (saved) useStore.getState().set({ stageFocus: { nodeId: focus.nodeId, sceneId: generated.sceneId,
            objectIds: [], regionId: null, referenceCompare: true } });
          return !!saved;
        }} />
      <StageTutorial scope={tutorialScope} language={language} />
      <header className="stage-header">
        <button
          className="btn secondary sm stage-back-button"
          data-testid="stage-back"
          disabled={cinemapBusy}
          onClick={leaveStage}
        >
          <ArrowLeft size={14} />
          {returnLabel}
        </button>
        <div hidden={!allowed("scene-management")} className="stage-header-scenes" role="group" aria-label={tr("场次管理", "Scene management")} inert={sampleBusy || sceneBusy || cinemapBusy || replan.busy}>
          <SceneStrip scenes={document.scenes} activeSceneId={scene.sceneId} onSelect={selectScene} onReorder={reorderScene} onRename={renameScene} editingDisabled={replanActive} tr={tr} />
          <button className="ib" aria-label={tr("新建场次", "New scene")} title={tr("新建场次", "New scene")}
            data-testid="stage-scene-add" disabled={replanActive} onClick={() => void createScene()}><Plus size={15} /></button>
          <button className="ib" aria-label={tr("删除场次", "Delete scene")} data-testid="stage-scene-delete"
            disabled={sampleBusy || sceneBusy || replanActive}
            title={tr("删除当前场次，可撤销。最后一场删除后保留一个空白场次。", "Delete this scene; Undo restores it. Deleting the last scene leaves a new blank scene.")}
            onClick={() => void deleteScene()}><Trash2 size={14} /></button>
        </div>
        <div hidden={!allowed("settings")} className="stage-mode-toggle" role="group" aria-label={tr("导演台模式", "Stage mode")}>
          <button type="button" data-testid="stage-mode-simple" aria-pressed={simpleStage} onClick={() => setStageMode(true)}
            title={tr("只留常用工具，按镜头编辑", "Common tools only")}>{tr("简单", "Simple")}</button>
          <button type="button" data-testid="stage-mode-pro" aria-pressed={!simpleStage} onClick={() => setStageMode(false)}
            title={tr("全部工具：多机位、运动编排、区域、环境、拍摄资料", "Every tool: multicam, choreography, regions, environment, production")}>{tr("专业", "Pro")}</button>
        </div>
        <button hidden={!allowed("settings")} disabled={cinemapBusy} className="ib stage-settings-button" data-testid="stage-settings-toggle" aria-label={tr("导演台设置", "Stage settings")}
          title={tr("导演台设置 · 快捷键、画幅与导出", "Stage settings · Shortcuts, format and export")} aria-pressed={settingsOpen}
          onClick={() => setSettingsOpen(value => !value)}><Settings2 size={16} /></button>
      </header>
      <div className="stage-workspace" ref={layout.workspaceRef} inert={sampleBusy}>
        <StageToolRail disabled={cinemapBusy || replanActive} allowedTools={railTools} active={browserOpen ? browserTool : null} onSelect={tool => openBrowserTool(tool)} tr={tr} characterSelected={selectedObject?.kind === "character"}
          onMore={simpleStage && !allowedTools ? () => setStageMode(false) : undefined} />
        {browserOpen && (!allowedTools || allowedTools.includes(browserTool)) && (browserTool !== "motions" || selectedObject?.kind === "character") && <aside className={`stage-browser stage-floating-panel${cameraBrowserOpen ? " stage-camera-browser" : ""}`} aria-label={stageToolLabel(browserTool, tr)}>
          <header className="stage-floating-header">
            <button disabled={cinemapBusy} aria-expanded="true" aria-controls="stage-browser-content" onClick={() => setBrowserOpen(false)}>
              <ChevronLeft size={14} /><span>{stageToolLabel(browserTool, tr)}</span>
            </button>
          </header>
          <div className="stage-floating-body" id="stage-browser-content">
          {browserTool === "production" && <ProductionLibrary key={projectionScope} scene={scene} stage={document} images={view.nodes} tr={tr} jump={locateTake}
            setReferenceHost={setReferenceHost}
            save={card => apply([{ op: "production.card.put", card }])}
            remove={id => apply([{ op: "production.card.remove", id }])}
            queueScope={{ projectId: view.projectId, branchId: view.branchId, nodeId: focus.nodeId }}/>}
          {browserTool === "terrain" && <TerrainPanel scene={scene} language={language} settings={terrainSettings}
            onConstructionChange={setConstructionActive}
            constructionControls={constructionActive ? <ConstructionPanel settings={constructionSettings} onChange={setConstructionSettings}
              tr={tr} busy={terrainEditing.busy || stageMeshes.loading} /> : null}
            onChange={setTerrainSettings} onClose={() => setBrowserOpen(false)} busy={terrainEditing.busy || stageMeshes.loading}
            onCancel={terrainEditing.busy ? terrainEditing.cancel : undefined}
            onFrame={() => setTerrainFrameToken(token => token + 1)}
            error={terrainEditing.error || stageMeshes.error} notice={terrainEditing.notice} materials={terrainMaterials}
            hasTerrain={scene.objects.some(o => o.visible !== false && terrainObjectKind(scene, o) === "terrain" && terrainEditableObject(o))}
            onCreate={async size => {
              const changed = await terrainEditing.commit({ mode: "create", points: [[0, 0, 0]], diameter: size,
                strength: 1, targetHeight: 0, starter:terrainSettings.starter,seed:terrainSettings.starterSeed??1,relief:terrainSettings.relief,
                material:terrainSettings.starter && terrainSettings.starter!=="flat" ? undefined : terrainSettings.material });
              if (changed) setTerrainFrameToken(token => token + 1);
            }} />}
          {browserTool === "library" && <CinemapLibraryPanel scene={scene} nodeId={focus.nodeId}
            disabled={playing || sampleBusy || sceneBusy || cameraBusy || regionBusy} tr={tr}
            onBusy={busy => {
              setCinemapBusy(busy);
              if (busy) { setPlaying(false); setPathPlanning(false); setPendingPlacement(null); setRegionDraft(null); }
            }}
            onPlaced={selectObject}
            onImported={(sceneId, warnings) => {
              setSelected(null); setCameraId(null); setLightId(null); setRegionId(null); setEntered(null);
              setPlaying(false); setClean(false); setCameraView(false); setChoreography(false);
              setSourceTime(null); setFrame(0); setPropertiesOpen(false); setBrowserOpen(false);
              useStore.getState().toast({ tone: "ok", title: tr("场景已导入，可撤销。", "Scene imported. Undo is available."),
                sub: warnings.length ? warnings.join(" ") : undefined });
              selectScene(sceneId);
            }} />}
          {browserTool === "motions" && selectedObject?.kind === "character" && <MotionLibraryPanel
            key={`${scene.sceneId}:${selectedObject.id}`} scene={scene} character={selectedObject} timeUs={timeUs}
            disabled={playing || sampleBusy || sceneBusy || cameraBusy || regionBusy} tr={tr} onApply={apply}
            onAdded={event => editCharacterAction(selectedObject.id, event.id, event.startUs, false)} />}
          {browserTool === "assets" && <>
            <h4>{tr("基础形状", "Primitives")}</h4>
            <div className="stage-prop-library">
              <button {...placementControl(() => objectPlacement("box"))}><Plus size={14} />{tr("方块", "Box")}</button>
              <button {...placementControl(() => objectPlacement("sphere"))}><Plus size={14} />{tr("球体", "Sphere")}</button>
              <button {...placementControl(() => objectPlacement("cylinder"))}><Plus size={14} />{tr("杯子", "Cup")}</button>
            </div>
            <h4>{tr("预制道具", "Prop presets")}</h4>
            <div className="stage-prop-library">
              {([
                [tr("桌子", "Table"), [2.2, 0.8, 1]], [tr("长凳", "Bench"), [2, 0.5, 0.7]],
                [tr("道具箱", "Crate"), [0.9, 0.9, 0.9]], [tr("墙体", "Wall"), [4, 3, 0.16]],
              ] as [string, Vec3][]).map(([name, size]) => <button key={name}
                {...placementControl(() => objectPlacement("box", { name, size }))}><Plus size={14} />{name}</button>)}
            </div>
            <button type="button" className="btn secondary sm" onClick={() => openBrowserTool("library")}>
              <Plus size={14} />{tr("从资产库添加对象", "Add from asset library")}
            </button>
          </>}
          {(browserTool === "objects" || browserTool === "characters") && (

            <>
              {browserTool === "objects" && <input className="stage-object-search" type="search" data-testid="stage-object-search"
                aria-label={tr("搜索对象", "Search objects")} placeholder={tr("搜索对象名称…", "Search objects…")}
                value={objectSearch} onChange={event => setObjectSearch(event.target.value)} />}
              {browserTool === "characters" && <button className="btn secondary sm" data-testid="stage-add-character" {...placementControl(() => objectPlacement("character"))}>
                <Plus size={14} />{tr("添加角色", "Add character")}
              </button>}
              <div role="listbox" aria-label={tr("场景对象", "Scene objects")}>
                {listedObjects.map((o) => (
                  <button
                    className="stage-list-item"
                    role="option"
                    aria-selected={selected === o.id}
                    data-stage-selection-id={o.id}
                    key={o.id}
                    onClick={() => {
                      selectObject(o.id);
                    }}
                  >
                    <span>{o.name}</span>
                    <small>
                      {o.kind}
                      {o.binding ? " ↪" : ""}
                    </small>
                  </button>
                ))}
              </div>
              {browserTool === "objects" && !listedObjects.length && <p className="stage-help">{objectSearch.trim()
                ? tr("未找到匹配对象", "No matching objects") : tr("场景中还没有对象", "No objects in this scene")}</p>}
            </>
          )}
          {browserTool === "cameras" && (
            <>
              <div className="stage-camera-selector" role="group" aria-label={tr("选择机位或手持拍摄", "Choose a camera or handheld shooting")}>
                <div className="stage-camera-actions">
                  <button type="button" className="btn secondary sm" aria-pressed={!cameraPropertiesShown} aria-controls="stage-camera-detail"
                    onClick={() => setCameraPane("handheld")}>
                    <Video size={13} aria-hidden="true" />{tr("手持拍摄", "Handheld shooting")}
                  </button>
                  <button type="button" className="btn secondary sm" data-testid="stage-add-camera"
                    {...placementControl(() => ({ kind: "camera", camera: createCamera(tr("新机位", "Camera")) }))}>
                    <Plus size={13} aria-hidden="true" />{tr("添加机位", "Add camera")}
                  </button>
                </div>
                <div className="stage-camera-list">
                  {scene.cameras.map(c => (
                    <button type="button" className="stage-list-item" aria-controls="stage-camera-detail" aria-pressed={cameraId === c.id && (cameraPropertiesShown || !inspectorUnlocked)}
                      data-stage-selection-id={c.id} key={c.id} title={c.name} onClick={() => selectCamera(c.id)}>
                      <Camera size={13} aria-hidden="true" />
                      <span>{c.name}</span><small>{tr(...CAMERA_MOVEMENT_LABELS[c.motion.type])}</small>
                    </button>
                  ))}
                </div>
              </div>
              <div className="stage-camera-detail" id="stage-camera-detail" key={cameraPropertiesShown ? selectedCamera.id : "handheld"}
                role="region" aria-label={cameraPropertiesShown ? tr("机位属性", "Camera properties") : tr("手持拍摄", "Handheld shooting")}>
                {cameraPropertiesShown ? cameraInspector :
                  <HandheldPanel onOpenViewfinder={openViewfinder} session={handheld} shot={shot} scene={scene} timeUs={timeUs} tr={tr} />}
              </div>
            </>
          )}
          {browserTool === "regions" && (
            <>
              <button
                className="btn secondary sm"
                data-testid="stage-draw-region"
                disabled={regionDraft !== null || regionBusy}
                onClick={() => {
                  activateRegions();
                  setClean(false);
                  setEntered(null);
                  setBoundaryEditing(false);
                  setRegionDraft({ points: [], past: [], future: [] });
                  setTopToken((x) => x + 1);
                  setNotice(
                    tr(
                      "单击加点，拖动顶点调整；误点可撤回，完成后闭合轮廓。",
                      "Click to add points, drag vertices to adjust, undo mistakes, then close the polygon.",
                    ),
                  );
                }}
              >
                <Plus size={13} />
                {tr("俯视划区", "Draw region")}
              </button>
              <button
                className="btn secondary sm stage-region-create"
                data-testid="stage-rectangle-region"
                disabled={regionDraft !== null || regionBusy}
                {...placementControl(() => ({ kind: "region", region: createRegion(tr("矩形区域", "Rectangle region")) }))}
              >
                <Plus size={13} />
                {tr("矩形区域", "Rectangle region")}
              </button>
              {drawPoints && (
                <div className="stage-region-draft">
                  <small>
                    {drawPoints.length} {tr("个顶点", "vertices")}
                  </small>
                  <div className="stage-region-draft-actions">
                    <button
                      className="btn secondary sm"
                      data-testid="stage-draft-undo"
                      title={tr("撤回上一笔加点或顶点调整", "Undo the last point or vertex adjustment")}
                      disabled={regionBusy || !regionDraft?.past.length}
                      onClick={undoDraft}
                    >
                      <Undo2 size={13} />
                      {tr("撤回上一点", "Undo last point")}
                    </button>
                    <button
                      className="btn secondary sm"
                      data-testid="stage-draft-redo"
                      disabled={regionBusy || !regionDraft?.future.length}
                      onClick={redoDraft}
                    >
                      <Redo2 size={13} />
                      {tr("重做草稿", "Redo draft")}
                    </button>
                  </div>
                  <button
                    className="btn secondary sm"
                    disabled={regionBusy || drawPoints.length < 3}
                    onClick={async () => {
                      const region = {
                        ...createRegion(tr("拍摄区域", "Shooting region")),
                        vertices: drawPoints,
                      };
                      try {
                        validateRegion(region);
                      } catch {
                        setNotice(tr(
                          "轮廓无效：顶点不能重合或自交，范围必须有面积。可拖动顶点或撤回后重试。",
                          "Invalid outline: remove duplicate points or self-intersections and keep a nonzero area. Adjust or undo a point and try again.",
                        ));
                        return;
                      }
                      setRegionBusy(true);
                      try {
                        if (await apply([{ op: "region.add", region }])) {
                          const active = useStore.getState().stageFocus;
                          if (active?.nodeId !== focus.nodeId || active.sceneId !== focus.sceneId) return;
                          setRegionId(region.id);
                          setRegionDraft(null);
                          setBoundaryEditing(true);
                          setSelected(null);
                          setNotice("");
                        }
                      } finally {
                        setRegionBusy(false);
                      }
                    }}
                  >
                    {tr("闭合轮廓", "Close polygon")}
                  </button>
                  <button
                    disabled={regionBusy}
                    onClick={() => {
                      setRegionDraft(null);
                      setNotice("");
                    }}
                  >
                    {tr("取消", "Cancel")}
                  </button>
                </div>
              )}
              {scene.regions.map((r) => (
                <button
                  className="stage-list-item"
                  aria-pressed={regionId === r.id}
                  data-stage-selection-id={r.id}
                  key={r.id}
                  disabled={regionDraft !== null || regionBusy}
                  onClick={() => {
                    activateRegions();
                    explicitPick.current = { tab: "regions", id: r.id };
                    setRegionId(r.id);
                    setBoundaryEditing(false);
                    setPropertiesOpen(true);
                  }}
                >
                  <span>{r.name}</span>
                  <small>
                    {r.minY}–{r.maxY}m
                  </small>
                </button>
              ))}
            </>
          )}
          {browserTool === "lights" && <>
            <Select label={tr("要添加的光源", "Light to add")} value={newLightType} options={lightTypeOptions(tr)}
              onChange={type => setNewLightType(type as StageLight["type"])} />
            <button className="btn secondary sm" data-testid="stage-light-add" {...placementControl(() => ({
              kind: "light", light: withLightShape({
                id: newPrevisId(), name: newLightType === "point" ? tr("灯光", "Light") : tr(...lightTypeNames[newLightType]),
                type: newLightType, position: newLightType === "spot" || newLightType === "area" ? [0, 3, 0] : [2, 3, 2],
                target: [0, 0, 0], color: "#ffffff", intensity: newLightType === "spot" ? 30 : 5,
              }),
            }))}><Plus size={14} />{tr("添加灯光", "Add light")}</button>
            <div role="listbox" aria-label={tr("场景灯光", "Scene lights")}>
              {scene.lights.map(light => <button className="stage-list-item" role="option" key={light.id}
                aria-selected={light.id === lightId} data-light-id={light.id} data-stage-selection-id={light.id} onClick={() => selectLight(light.id)}>
                <Lightbulb size={14} /><span>{light.name}</span>
                <small>{tr(...lightTypeNames[light.type])}</small>
              </button>)}
            </div>
          </>}
          {browserTool === "environment" && <>
            <EnvironmentProperties scene={scene} apply={apply} tr={tr} />
            <AtmospherePanel key={scene.sceneId} revision={scene.revision} saved={scene.environment.atmosphere} draft={currentWeatherDraft} tr={tr}
              onPreview={value => setWeatherDraft(previous => value ? { sceneId: scene.sceneId, revision: scene.revision, value }
                : previous?.sceneId === scene.sceneId && previous.revision === scene.revision ? undefined : previous)}
              onCommit={atmosphere => apply([{ op: "environment.set", environment: { atmosphere } }])} />
          </>}
          </div>
          {browserOpen && <StageResizeGrip layout={layout} panel="browser" label={tr("调整对象栏宽度", "Resize object browser")} />}
        </aside>}
        <div inert={cinemapBusy} className={`stage-center-column${timelineCollapsed && !timelineDetached ? " timeline-collapsed" : ""}`}>
        <div className="stage-center">
          <div className="stage-view-tools" hidden={!allowed("navigation") || replanActive}>
            <div role="group" aria-label={tr("视图模式", "View mode")}>
              <button aria-pressed={!clean && !cameraView && !choreography} onClick={() => { setClean(false); setCameraView(false); setChoreography(false); setPendingPlacement(null); }}>{tr("自由模式", "Free")}</button>
              <button hidden={!allowed("camera")} data-testid="stage-camera-view" disabled={cameraBusy} aria-pressed={cameraView}
                title={tr("进入机位模式并直接调整镜头，Esc 返回自由模式", "Enter camera mode and compose directly; Esc returns to Free")}
                onClick={() => void enterCameraMode()}>{tr("机位模式", "Camera")}</button>
              <button hidden={!allowed("choreography") || simpleStage} data-testid="stage-choreography" aria-pressed={choreography} onClick={() => {
                const next = !choreography;
                setChoreography(next); setCameraView(false); setClean(false); setPlaying(false); setPendingPlacement(null);
                setPathPlanning(false); setBoundaryEditing(false); setRegionDraft(null);
                if (next) {
                  milestone("choreography-open");
                  setTimelineClock("source"); setSourceTime(timeUs); setTimelineCollapsed(false);
                  if (tab !== "objects" && tab !== "cameras") setTab("objects");
                  setLightId(null); setPendingPlacement(null); setSettingsOpen(false);
                }
              }}>{tr("运动编排", "Motion choreography")}</button>
            </div>
            <button
              onClick={() => {
                setPathPlanning(false);
                setClean(false);
                setCameraView(false);
                setEntered(null);
                setTopToken((x) => x + 1);
              }}
            >
              {tr("俯视", "Top")}
            </button>
            <button
              data-testid="stage-reset-view"
              disabled={clean || drawing}
              title={tr("返回默认视角并退出区域 (Home)", "Reset editor view and leave region (Home)")}
              aria-keyshortcuts="Home"
              onClick={() => requestView("reset")}
            >
              {tr("重置视角", "Reset view")}
            </button>
            <span className="grow" />
            <button
              aria-pressed={clean}
              hidden={!allowed("preview")}
              data-testid="stage-clean"
              title={tr("切换拍摄画面 (P)，Esc 返回编辑", "Toggle Program view (P), Esc returns to editing")}
              aria-keyshortcuts="P"
              onClick={toggleClean}
            >
              {clean
                ? tr("返回编辑", "Edit view")
                : tr("成片预演", "Program")}
            </button>
          </div>
          {cameraView && selectedCamera && cameraModePose && <div className="stage-camera-mode-panel" data-testid="stage-camera-mode-panel">
            <div className="stage-camera-mode-controls">
              <label><Camera size={14} /><select aria-label={tr("拍摄机位", "Filming camera")} value={selectedCamera.id} disabled={cameraBusy}
                onChange={event => void enterCameraMode(event.target.value)}>
                {scene.cameras.map(camera => <option key={camera.id} value={camera.id}>{camera.name}</option>)}
              </select></label>
              <Numeric key={cameraTimeScope} label={tr("时间 s", "Time s")} value={sec(timeUs)} min={0} max={86400} step={1 / scene.exportSettings.fps}
                scrub testId="stage-camera-mode-time" disabled={playing || cameraBusy} onCommit={commitCameraTime}
                onPreview={value => {
                  if (cameraView && activeCameraTimeScope.current === cameraTimeScope)
                    seekSource(snapTimelineTime(micro(value), scene.exportSettings.fps));
                }} />
              <fieldset disabled={!canEditCameraView}>
                <CameraLensControls key={activeLensContext} fov={cameraModePose.fov} previewFov={cameraLensPreviewFov} aspect={scene.exportSettings.width / scene.exportSettings.height}
                  tr={tr} testId="stage-camera-mode-lens" onPreview={fov => previewCameraLens(selectedCamera.id, timeUs, fov)}
                  onCommit={async fov => {
                    if (!canEditCameraView) return false;
                    setCameraBusy(true);
                    try {
                      return await apply([{ op: "camera.update", cameraId: selectedCamera.id,
                        patch: cameraModePosePatch(scene, selectedCamera.id, timeUs, { ...cameraModePose, fov }) }]);
                    } catch (error) { setNotice(String(error)); return false; }
                    finally { setCameraBusy(false); }
                  }} />
              </fieldset>
              <Numeric label={tr("间隔 s", "Interval s")} value={sec(cameraKeyIntervalUs)} min={1 / scene.exportSettings.fps} max={86400}
                step={1 / scene.exportSettings.fps} scrub testId="stage-camera-key-interval" disabled={playing || cameraBusy}
                onCommit={value => setCameraKeyIntervalUs(Math.max(Math.round(1e6 / scene.exportSettings.fps), snapTimelineTime(micro(value), scene.exportSettings.fps)))} />
              <button disabled={!canEditCameraView} data-testid="stage-camera-add-key" aria-keyshortcuts="F"
                onClick={() => setViewCommand(command => ({ id: (command?.id ?? 0) + 1, kind: "camera-key" }))}>
                <Plus size={14} />{tr("添加关键帧", "Add key")} <kbd>F</kbd>
              </button>
            </div>
            {!cameraModeEditable(selectedCamera) ? <div className="stage-camera-mode-convert">
              <span>{tr("转换后可直接控制镜头；原运镜按项目帧率保留为关键帧，并解除对象跟随。", "Convert to edit directly; motion is preserved as keys at the project frame rate and object following is released.")}</span>
              <button disabled={cameraBusy || playing} onClick={async () => {
                setCameraBusy(true);
                try { await apply([{ op: "camera.update", cameraId: selectedCamera.id,
                  patch: bakeCameraMotionPatch(scene, selectedCamera.id, timeUs) }]); }
                catch (error) { setNotice(String(error)); }
                finally { setCameraBusy(false); }
              }}>{tr("转换为可编辑关键帧", "Convert to editable keys")}</button>
            </div> : <details className="stage-camera-mode-help"><summary>{tr("镜头控制与关键帧", "Camera controls and keys")}</summary>
              <p>{tr("按住右键转向，WASD / 方向键移动，Q 下降、E 上升，滚轮调焦。使用触控板时，点击画面后按 V 漫游，单指转向、双指平移、捏合推拉机位。", "Hold RMB to look, use WASD or the arrows to move, Q/E to descend or rise, and the wheel to adjust focal length. For a trackpad, click the view and press V. Slide one finger to look, two to pan, and pinch to dolly.")}</p>
              <p>{tr("按 F 按设定间隔追加关键帧，漫游或按住右键时都可记录。再按 V 保留构图并退出漫游，Esc 取消本次未记录的机位调整。已有运镜时，按 F 才会保存新关键帧。", "Press F to append a key at the chosen interval, including during trackpad navigation or while holding RMB. Press V again to keep the framing and leave navigation, or Esc to discard the current unrecorded adjustment. For an animated camera, F saves the new key.")}</p>
              <p>{tr("数字可左右拖动，Shift 精调；Ctrl/⌘ + Z 撤回，Ctrl/⌘ + Shift + Z 重做。", "Drag numbers horizontally; Shift for fine adjustment. Ctrl/⌘ + Z to undo; Ctrl/⌘ + Shift + Z to redo.")}</p>
              <div className="stage-camera-key-times">{selectedCamera.motion.keyframes?.map(key => <button key={key.timeUs}
                aria-pressed={key.timeUs === timeUs} onClick={() => seekSource(key.timeUs)}>{sec(key.timeUs)} s</button>)}</div>
            </details>}
          </div>}
          {clean && !playing && !replanActive && allowed("export") && <ProgramExportPanel {...exportPanel} onSaveGlb={saveGlb} glbDisabled={meshesPending}
            onFrameRateChange={fps => void changeFrameRate(fps)} />}
          {pathPlanning && <div className="stage-path-help" role="status">
            {tr("单击落点 / 长按左键画线 · 滚轮选时间 · V 或右键导航 · 退出导航后 Esc 结束规划", "Click to place / Hold LMB to draw · Wheel sets time · V or RMB to navigate · Esc finishes the route outside navigation")}
            <span>{sec(pathTimeUs).toFixed(3)} s · {Math.round(pathTimeUs * scene.exportSettings.fps / 1e6)} f</span>
          </div>}
          {pendingPlacement && <div className="stage-path-help" data-testid="stage-placement-hint" role="status">
            {tr("移动鼠标选择落点 · 单击或松开拖拽放置 · Esc 取消", "Move the pointer to choose a position · Click or drop to place · Esc to cancel")}
            <button onClick={() => setPendingPlacement(null)}>{tr("取消", "Cancel")}</button>
          </div>}
          <div className="stage-view-frame">
          <div className="stage-replan-single" hidden={comparingMotion} inert={meshesPending}>
          <StageViewport
            suspended={!studioVisible || comparingMotion || meshesPending}
            terrainBrush={terrainBrush}
            onTerrainStroke={terrainEditing.commit}
            onTerrainHeight={height => setTerrainSettings(settings => ({ ...settings, targetHeight: Math.round(height * 100) / 100, pickHeight: false }))}
            onTerrainDiameter={diameter => {
              const size=Math.round(diameter*2)/2;
              if (constructionActive) setConstructionSettings(settings=>({...settings,diameter:size}));
              else setTerrainSettings(settings=>({...settings,diameter:size}));
            }}
            onExitTerrain={() => setBrowserOpen(false)}
            meshes={viewportMeshes}
            roamingDisabled={cameraView && !canEditCameraView}
            navigationEnabled={allowed("navigation")}
            onNavigation={kind => milestone(`navigation-${kind}`)}
            cameraKeyIntervalUs={cameraKeyIntervalUs}
            onCameraKeyAdded={atUs => { setSourceTime(atUs); setTimelineClock("source"); milestone("camera-key"); }}
            cameraLensPreviewFov={cameraLensPreviewFov}
            onCameraLensWheelPreview={fov => { if (selectedCamera) previewCameraLens(selectedCamera.id, timeUs, fov); }}
            atmosphereDraft={browserTool === "environment" ? currentWeatherDraft : undefined}
            handheldSeed={handheld.seed}
            handheldRig={piloting ? finder.rig : undefined}
            handheldReview={handheld.viewfinder && handheld.mode === "review"}
            handheldAspect={piloting ? finder.aspect : undefined}
            handheldRoam={piloting && finder.roaming}
            onHandheldRoamChange={piloting ? finder.setRoaming : undefined}
            onHandheldFocusDistance={piloting ? finder.setFocusDistance : undefined}
            onHandheldFlightHeight={piloting ? finder.onFlightHeight : undefined}
            onHandheldPickFocus={piloting ? subjectId => finder.onFocusChange({ ...finder.focus, mode:"subject", subjectId }) : undefined}
            handheldSubject={piloting ? (finder.rig.follow ? finder.subjectId : undefined) : handheld.settings.subjectId}
            handheldFocus={piloting ? finder.focus : handheld.focus}
            handheldFov={piloting ? focalLengthToFov(finder.lensMm, finder.aspect) : handheld.fov}
            onHandheldFrame={piloting || handheld.mode === "record" ? handheld.sample : undefined}
            scene={handheldScene ?? scene}
            language={language}
            pathKeyEditingDisabled={sampleBusy || sceneBusy || playing || replanActive}
            onRetimePathKey={(objectId, fromUs, toUs) => retimePathKey(objectId, fromUs, toUs, false)}
            onMovePathKey={async (objectId, _keyTime, keyframes, revision) => {
              if (!allowed("path") || sampleBusy || sceneBusy || playing || clean || cameraView ||
                scene.revision !== revision || selectedObject?.id !== objectId) return false;
              setPathPlanning(false);
              return apply([{ op: "object.update", objectId, patch: { keyframes } }]);
            }}
            timeUs={timeUs}
            frame={frame}
            selectedId={!replanActive && allowed("path") && tab === "objects" ? selected : null}
            selectedCameraId={!replanActive && allowed("camera") && tab === "cameras" ? cameraId : null}
            selectedLightId={!replanActive && allowed("settings") && tab === "lights" ? lightId : null}
            onSelectLight={allowed("settings") ? selectLight : undefined}
            onCommitLight={(id, patch) => apply([{ op: "light.update", lightId: id, patch }])}
            pendingPlacement={pendingPlacement}
            onPlaceObject={placeObject}
            onCancelPlacement={() => setPendingPlacement(null)}
            previewRequest={handheld.camera ? { timeUs, cameraId: handheld.camera.id } : previewRequest}
            mode={mode}
            clean={clean || replanActive || !!handheld.camera}
            cameraMode={cameraView}
            choreography={choreography}
            playing={playing}
            regionId={entered}
            drawPoints={drawing ? drawPoints : null}
            editingRegion={
              tab === "regions" && boundaryEditing && !drawPoints && !clean
                ? selectedRegion ?? null
                : null
            }
            enterToken={enterToken}
            topToken={topToken}
            revealToken={revealToken}
            frameRequest={frameRequest}
            terrainFrameToken={terrainFrameToken}
            viewCommand={viewCommand}
            onShortcut={handleShortcut}
            onSelect={selectObject}
            onSelectCamera={id => selectCamera(id, choreography)}
            onCommitCamera={async (id, patch) => {
              setCameraBusy(true);
              try {
                if (!allowed("camera")) return false;
                const saved = await apply([{ op: "camera.update", cameraId: id, patch }]);
                return saved;
              }
              catch (error) { setNotice(String(error)); return false; }
              finally { setCameraBusy(false); }
            }}
            onEnterObject={(id, containingRegionId) => {
              if (!allowed("path")) return;
              setSelected(id);
              setCameraId(null);
              setLightId(null);
              setEntered(containingRegionId);
              setRegionId(containingRegionId);
              setTab("objects");
              setBoundaryEditing(false);
              setPathPlanning(false);
            }}
            pathPlanning={pathPlanning}
            pathTimeUs={pathTimeUs}
            onPathTime={setPathTimeUs}
            onPathWheel={() => milestone("path-time")}
            onPathExit={() => setPathPlanning(false)}
            onPathPoint={async (point, keyTime, contact, normal) => {
              if (!pathPlanning || !selectedObject) return false;
              try {
                const keyframes = positionKeyframesAtWorld(scene, selectedObject.id, keyTime, point, pathAnchorTime, contact, normal);
                const saved = await apply([{ op: "object.update", objectId: selectedObject.id, patch: { keyframes } }]);
                if (saved) { setPathAnchorTime(keyTime); milestone("path-point"); }
                return saved;
              } catch (error) { setNotice(String(error)); return false; }
            }}
            onPathStroke={async (points, keyTime, contacts, normal, drawn = true, seat, automated) => {
              if (!pathPlanning || !selectedObject) return false;
              try {
                const keyframes = positionPathKeyframesAtWorld(scene, selectedObject.id, keyTime, points, pathAnchorTime, contacts, normal);
                if (automated) {
                  const destination = keyframes.find(k => k.timeUs === keyTime)!;
                  destination.blocking = { id: newPrevisId(), gait: "walk", ...destination.blocking, ...(seat ? { seat } : {}) };
                }
                const saved = await apply([{ op: "object.update", objectId: selectedObject.id, patch: { keyframes } }]);
                if (saved) { setPathAnchorTime(keyTime); milestone(drawn ? "path-stroke" : "path-point"); }
                return saved;
              } catch (error) { setNotice(String(error)); return false; }
            }}
            onPoint={(p) => {
              if (!regionBusy) {
                if ((drawPoints?.length ?? 0) >= 128) {
                  setNotice(tr("轮廓最多包含 128 个顶点。", "An outline supports up to 128 vertices."));
                  return;
                }
                setNotice("");
                setRegionDraft(
                  (draft) => draft && changeRegionDraft(draft, [...draft.points, p]),
                );
              }
            }}
            onDraftChange={changeDraft}
            onDraftUndo={undoDraft}
            onRegionCommit={(regionId, patch) => {
              void apply([{ op: "region.update", regionId, patch }]).then(ok => {
                const active = useStore.getState().stageFocus;
                if (ok && active?.nodeId === focus.nodeId && active.sceneId === focus.sceneId)
                  setNotice("");
              });
            }}
            onNotice={setNotice}
            onEnterFailed={setEntered}
            onCommit={async (id, transform) => {
              if (!allowed("path")) return false;
              const object = scene.objects.find((o) => o.id === id);
              if (!object) return false;
              try {
                const channel = mode === "translate" ? "position" : mode === "rotate" ? "rotation" : "scale";
                return await apply([{ op: "object.update", objectId: id,
                  patch: object.binding ? { binding: { ...object.binding, offset: transform } }
                    : object.keyframes.length ? { keyframes: transformKeyframesAt(object, timeUs, { [channel]: transform[channel] }) }
                    : { transform },
                }]);
              } catch (error) { setNotice(String(error)); return false; }
            }}
          />
          </div>
          {handheld.viewfinder && <HandheldViewfinder {...finder}
            lensMm={reviewedCamera ? Math.round(fovToFocalLength(reviewedCamera.fov,finder.aspect)) : finder.lensMm}
            focus={reviewedCamera?.focus ?? finder.focus}
            focusDistance={reviewedCamera?.focus?.distanceM ?? finder.focusDistance} session={handheld} scene={scene} timeUs={timeUs} tr={tr}
            onExit={handheld.closeViewfinder} />}
          {studioVisible && comparingMotion && originalScene && !meshesPending && <MotionReplanComparison original={originalScene} candidate={scene}
            request={previewRequest} meshes={stageMeshes.meshes} language={language} />}
          {meshesPending && <div className="stage-loading" role="status" data-testid="stage-mesh-loading"
            style={{ position: "absolute", inset: 0, zIndex: 5, background: priorProjection ? "transparent" : "var(--panel)", pointerEvents: "auto" }}>
            <div style={{ background: "var(--panel)", padding: "12px 16px", borderRadius: 6 }}>
              {stageMeshes.error ? <>
                <p>{tr("场景模型加载失败，请重试。", "Scene models could not be loaded. Please retry.")}</p>
                <button onClick={stageMeshes.retry}>{tr("重试", "Retry")}</button>
                <button onClick={leaveStage}>{returnLabel}</button>
              </> : tr("正在加载场景模型…", "Loading scene models…")}
            </div>
          </div>}
          {allowed("path") && !clean && !cameraView && !drawing && !boundaryEditing && tab === "objects" && selectedObject && <ObjectFloatingControls
            objectId={selectedObject.id} language={language} mode={mode} pathPlanning={pathPlanning} disabled={sampleBusy || playing}
            pathDisabledReason={selectedObject.binding ? tr("请先解除道具绑定", "Unbind this prop first") : undefined}
            onMode={next => { setPathPlanning(false); setMode(next); }}
            onPathToggle={togglePathPlanning} onFocus={() => requestView("focus")}
          />}
          {!clean && !cameraView && tab === "lights" && selectedLight && canAimLight(selectedLight.type) && <div className="stage-object-tools"
            role="toolbar" data-stage-selection-id={selectedLight.id} aria-label={tr("灯光工具", "Light tools")}>
            <button aria-pressed={mode === "translate"} title={tr("移动灯光 (W)", "Move light (W)")} onClick={() => handleShortcut("translate")}>
              <Move size={18} /><span>{tr("移动", "Move")}</span></button>
            <button aria-pressed={mode === "rotate"} title={tr("旋转灯光 (E)", "Rotate light (E)")} onClick={() => handleShortcut("rotate")}>
              <Rotate3d size={18} /><span>{tr("旋转", "Rotate")}</span></button>
          </div>}
          {!clean && !cameraView && tab === "cameras" && selectedCamera && <div className="stage-object-tools stage-camera-tools" role="toolbar"
            data-testid="stage-camera-tools" data-stage-selection-id={selectedCamera.id} aria-label={tr("机位工具", "Camera tools")}>
            <button disabled={playing} aria-pressed={mode === "translate"} title={tr("整体平移机位及运镜轨迹", "Translate the camera and its motion path")}
              onClick={() => setMode("translate")}><Move size={18} /><span>{tr("移动", "Move")}</span></button>
            <button disabled={playing || cameraOrientationLocked} aria-pressed={mode === "rotate" && !cameraOrientationLocked}
              title={cameraOrientationLocked ? cameraOrientationHint : tr("调整机位朝向", "Rotate the camera")}
              onClick={() => setMode("rotate")}><Rotate3d size={18} /><span>{tr("旋转", "Rotate")}</span></button>
            <button onClick={() => requestView("focus")} title={tr("聚焦选中机位", "Focus camera")}><Focus size={18} /><span>{tr("聚焦", "Focus")}</span></button>
            <button disabled={playing || cameraBusy} data-testid="stage-camera-align" onClick={() => void enterCameraMode(selectedCamera.id)}
              title={tr("进入所选摄像机的机位模式，Esc 返回自由视角", "Enter the selected camera view; Esc returns to the free view")}
              ><ScanEye size={18} /><span>{tr("进入机位模式", "Enter camera mode")}</span></button>
            <button disabled={playing || cameraBusy || cameraOrientationLocked} data-testid="stage-camera-capture"
              title={cameraOrientationLocked ? cameraOrientationHint : tr("把所选摄像机移到当前视角，保存当前位置、朝向和视野；可撤销", "Move the selected camera to the current view and save its position, direction and FOV; undoable")}
              onClick={() => requestView("capture-camera")}><Video size={18} /><span>{tr("机位移到当前视角处", "Move camera to current view")}</span></button>
          </div>}
          </div>
          <div className="stage-view-status" hidden={!allowed("navigation")}>
            <span>
              {cameraView ? `${tr("机位预览", "Camera preview")} · ${selectedCamera?.name ?? ""}` : clean
                ? tr("拍摄机位 · 无辅助层", "Program camera · clean")
                : entered
                  ? `${tr("区域编辑", "Region edit")} · ${scene.regions.find((r) => r.id === entered)?.name}`
                  : tr("自由编辑相机", "Free editor camera")}
            </span>
            {!clean && !cameraView && (
              <span
                className="stage-navigation-help"
                title={tr(
                  "点击 3D 画面，按 V 开关触控板漫游。单指转向、双指平移、捏合推拉。键鼠可按住右键转向、中键平移。WASD 移动，Q 下降、E 上升，按 Shift 立即提速，按得越久加速度越大。",
                  "Click the 3D view and press V to toggle trackpad navigation. Slide one finger to look, two to pan, and pinch to dolly. With a mouse, hold RMB to look or drag MMB to pan. WASD moves, Q/E lower or raise the view, and Shift immediately boosts speed. Keep it held to accelerate faster over time.",
                )}
              >
                {tr(
                  "V 触控板漫游 · 右键 + WASD",
                  "V for trackpad navigation · RMB + WASD",
                )}
              </span>
            )}
            <span className="grow" />
            {entered && (
              <button
                onClick={() => {
                  setEntered(null);
                  setEnterToken((x) => x + 1);
                }}
              >
                {tr("返回全场", "Whole stage")}
              </button>
            )}
            <span>{sec(timeUs).toFixed(3)} s</span>
          </div>
        </div>
      <div className="stage-timeline stage-floating-timeline" data-testid="stage-timeline" ref={layout.timelineRef} inert={sampleBusy}
        hidden={handheld.viewfinder || timelineDetached || !allowed("motion")}>
        <StageResizeGrip layout={layout} panel="timelineWidth" edge="left" label={tr("拖动左边缘调整时间线宽度，双击恢复默认", "Drag left edge to resize timeline width; double-click to reset")} />
        <StageResizeGrip layout={layout} panel="timelineWidth" edge="right" label={tr("拖动右边缘调整时间线宽度，双击恢复默认", "Drag right edge to resize timeline width; double-click to reset")} />
        {!timelineDetached && !timelineCollapsed && <StageResizeGrip layout={layout} panel="timeline" label={tr("调整时间线高度", "Resize timeline")} />}
        {replan.draft && <div className="stage-replan-bar" role="region" aria-label={tr("重规划预览", "Motion replan preview")}>
          <span>{replan.saved ? tr("重规划效果 · 已自动保存", "Motion result · Saved automatically") : tr("重规划预览 · 未应用", "Motion preview · Unsaved")} · {(replan.draft.request.startUs / 1e6).toFixed(2)}–{(replan.draft.request.endUs / 1e6).toFixed(2)} s
            {replan.draft.summary.peaks.filter(p => p.beforeUs !== p.afterUs).map(p => <span key={p.eventId}> · {tr("峰值", "Apex")} {(p.beforeUs / 1e6).toFixed(2)} → {(p.afterUs / 1e6).toFixed(2)} s</span>)}
            {` · ${replan.draft.summary.transitions.length} ${tr("处衔接", "joins")}`}</span>
          <button type="button" disabled={replan.busy} aria-pressed={replan.comparing} onClick={() => replan.setComparing(!replan.comparing)}>{replan.comparing ? tr("退出左右对比", "Exit side-by-side") : tr("对比原动作", "Compare original")}</button>
          <button type="button" disabled={replan.busy} onClick={() => { setPlaying(false); setPlayClock("source"); setTimelineClock("source"); setSourceTime(replan.draft!.request.startUs); requestAnimationFrame(() => setPlaying(true)); }}>{tr("播放编辑区间", "Play edit window")}</button>
          {!replan.saved && <button type="button" disabled={replan.busy} onClick={() => { setPlaying(false); void replan.apply(); }}>{tr("应用重规划", "Apply replan")}</button>}
          <button type="button" disabled={replan.busy} onClick={() => { setPlaying(false); if (replan.saved) setClean(false); void replan.cancel(); }}>{replan.saved ? tr("返回编辑", "Return to editing") : tr("取消预览", "Cancel preview")}</button>
          {replan.error && <p role="alert">{replan.error}</p>}
        </div>}
        <header className={`stage-timeline-heading${showTimelineScrubber ? " with-scrubber" : ""}`}>
          <button data-testid="stage-timeline-toggle" aria-expanded={!timelineCollapsed || timelineDetached} aria-controls="stage-timeline-content" disabled={timelineDetached}
            onClick={() => setTimelineCollapsed(value => !value)}>
            {timelineCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}<span>{choreography ? tr("运动编排", "Motion choreography") : tr("时间线", "Timeline")}</span>
          </button>
          {showTimelineScrubber ? (
            <input className="stage-timeline-scrubber" type="range" min={0} max={scrubLastFrame} step={1} value={scrubFrame}
              aria-label={tr("调整时间", "Seek time")}
              aria-valuetext={`${scrubSeconds} s`} disabled={scrubLastFrame === 0}
              onChange={event => {
                const next = event.currentTarget.valueAsNumber;
                if (visibleTimelineClock === "source") seekSource(Math.min(scrubDuration, snapTimelineTime(next * 1e6 / timelineFps, timelineFps)));
                else seekFrame(next);
              }} />
          ) : <span className="grow" />}
          <small>{showTimelineScrubber ? scrubSeconds : sec(timeUs).toFixed(2)} s</small>
        </header>
        <div className="stage-floating-body" id="stage-timeline-content" inert={timelineCollapsed && !timelineDetached}>
        {allowed("motion") && <StageTimeline
          onHoldRecordStart={id => { void recordDialogue(id); }}
          onHoldRecordStop={() => { dialogue.stopRecording(); setPlaying(false); }}
          selectedDialogueId={dialogueEditor?.clipId ?? null}
          selectedWord={selectedWord} onSelectWord={setSelectedWord}
          recording={dialogue.recording} waveforms={dialogue.waveforms} wordTimingBusy={wordAlignment.busy || dialoguePending}
          onEditDialogue={(clipId, objectId) => {
            onOpenDialogue?.();
            setSelectedWord(null);
            setPropertiesOpen(false); setSettingsOpen(false);
            setDialogueEditor(previous => ({ clipId, objectId: objectId === undefined ? selected : objectId, token: (previous?.token ?? 0) + 1 }));
          }}
          choreography={choreography} onApplyOperations={apply} editingLocked={replanActive}
          onMotionDropped={() => milestone("motion-drop")}
          scene={scene} frame={programFrame} timeUs={timeUs} playing={playing} clock={visibleTimelineClock} playbackClock={playClock}
          programPreview={clean} frameRateBusy={frameRateBusy || sceneBusy || cameraBusy || replanActive}
          onFrameRateChange={fps => void changeFrameRate(fps)}
          selectedId={selected} selectedShotId={shotId} language={language} disabled={sampleBusy}
          selectedCameraId={cameraId} onSelectCamera={id => selectCamera(id, true)}
          proposedPathTimeUs={pathPlanning ? pathTimeUs : undefined}
          sourceSeekRequest={clean ? undefined : sourceSeekRequest}
          actionSelectionRequest={actionSelectionRequest}
          onEditCharacterAction={editCharacterAction}
          onDetachedChange={detached => { setTimelineDetached(detached); if (!detached) setTimelineCollapsed(false); }}
          onTogglePlayback={togglePlayback}
          onClockChange={() => setTimelineClock("source")}
          onSeekFrame={seekFrame}
          onSeekSourceTime={seekSource}
          onSelectObject={id => { setPathPlanning(false); selectObject(id, true); }}
          onSelectShot={selectShot}
          onMoveKey={async move => {
            setPathPlanning(false);
            setPlaying(false);
            try {
              const operations = timelineKeyOperations(scene, move);
              return operations.length ? await apply(operations) : true;
            } catch (error) { setNotice(String(error)); return false; }
          }}
          onAddShot={allowed("camera") ? addShot : undefined}
        >
        {shot && (
          <div className="stage-shot-edit">
            <Field
              label={tr("镜名", "Shot name")}
              value={shot.name}
              onCommit={(name) =>
                void apply([
                  { op: "shot.update", shotId: shot.id, patch: { name } },
                ])
              }
            />
            <Select
              label={tr("机位", "Camera")}
              value={shot.cameraId}
              options={scene.cameras.map((c) => [c.id, c.name])}
              onChange={(cameraId) =>
                void apply([
                  { op: "shot.update", shotId: shot.id, patch: { cameraId } },
                ])
              }
            />
            <Numeric
              label={tr("入点 s", "In s")}
              value={sec(shot.inUs)}
              onCommit={(v) =>
                void apply([
                  {
                    op: "shot.update",
                    shotId: shot.id,
                    patch: { inUs: micro(v) },
                  },
                ])
              }
            />
            <Numeric
              label={tr("出点 s", "Out s")}
              value={sec(shot.outUs)}
              onCommit={(v) =>
                void apply([
                  {
                    op: "shot.update",
                    shotId: shot.id,
                    patch: { outUs: micro(v) },
                  },
                ])
              }
            />
            <RegionSelect
              scene={scene}
              value={shot.regionId}
              onChange={(regionId) =>
                void apply([
                  { op: "shot.update", shotId: shot.id, patch: { regionId } },
                ])
              }
            />
            <button
              className="ib"
              aria-label={tr("删除镜头", "Delete shot")}
              onClick={() =>
                void apply([{ op: "shot.delete", shotId: shot.id }])
              }
            >
              <Trash2 />
            </button>
          </div>
        )}
        </StageTimeline>}
        </div>
      </div>
        </div>
        {dialogueEditor && !replanActive && selectedWord?.clipId === dialogueEditor.clipId && scene.dialogue?.filter(clip =>
          clip.id === selectedWord.clipId && clip.wordAlignmentEnabled).map(clip => <WordInspector key={`${scene.sceneId}:${clip.id}:${selectedWord.wordId}`}
            scene={scene} clip={clip} wordId={selectedWord.wordId} timeUs={timeUs} language={language}
            disabled={playing || dialoguePending || dialogue.busy || dialogue.recording || wordAlignment.busy || cinemapBusy}
            onApply={apply} onSelectWord={setSelectedWord} onSeek={seekSource} onClose={() => setSelectedWord(null)} />)}
        <div className={showProgramPrompt ? "stage-program-sidebar" : "stage-right-inspectors"}>
        {showProgramPrompt && <ShotPrompt scene={scene} shot={currentWhiteModelShot} timeUs={shotTimeUs} tr={tr} />}
        {dialogueEditor && !replanActive && <DialoguePanel key={`${scene.sceneId}:${dialogueEditor.token}`}
          alignment={wordAlignment} selectedWord={selectedWord} onSelectWord={setSelectedWord} onSeek={seekSource}
          scene={scene} clipId={dialogueEditor.clipId} objectId={dialogueEditor.objectId}
          clock={visibleTimelineClock} timeUs={timeUs} programUs={programFrame * 1e6 / currentFps}
          programDurationUs={sceneDurationUs(scene)} language={language} playing={playing}
          control={dialogue} onClose={() => { setDialogueEditor(null); setSelectedWord(null); }} onApply={apply} onPendingChange={setDialoguePending}
          onSelect={clipId => setDialogueEditor(previous => ({ clipId, objectId: previous?.objectId ?? selected, token: (previous?.token ?? 0) + (clipId ? 0 : 1) }))}
          onRecordStop={() => setPlaying(false)}
          onRecordStart={atUs => {
            setClean(true); setCameraView(false); setChoreography(false); setPathPlanning(false);
            setPlayClock("source"); setTimelineClock("source"); setSourceTime(atUs);
            setFrame(Math.floor(atUs * currentFps / 1e6)); setPlaying(true); setTimelineCollapsed(false);
          }} />}
        {!dialogueEditor && !terrainActive && panelVisible && !replanActive && <aside inert={cinemapBusy} className={`stage-properties stage-floating-panel${panelOpen ? "" : " is-collapsed"}`} data-testid="stage-properties" aria-label={panelTitle}>
          <header className="stage-floating-header">
            <button aria-expanded={panelOpen} aria-controls="stage-properties-content" onClick={() => {
              if (settingsOpen) setSettingsOpen(false);
              else setPropertiesOpen(value => !value);
            }}>
              {panelOpen ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}<span>{panelTitle}</span>
            </button>
          </header>
          <div className="stage-floating-body" id="stage-properties-content" inert={!panelOpen}>
          {!settingsOpen && <>
          {tab === "lights" && selectedLight && <LightProperties key={selectedLight.id} light={selectedLight} apply={apply} tr={tr} />}
          {tab === "objects" &&
            (selectedObject ? (
              <ObjectProperties
                key={selectedObject.id}
                object={selectedObject}
                shot={currentWhiteModelShot}
                scene={scene}
                timeUs={timeUs}
                update={updateObject}
                onDelete={() => deleteEntity({ op: "object.delete", objectId: selectedObject.id })}
                apply={apply}
                tr={tr}
                disabled={sampleBusy || playing || sceneBusy}
                movement={<>{selectedObject.kind === "character" && <SurfaceContactCheck
                  scope={{ projectId: view.projectId, branchId: view.branchId, nodeId: focus.nodeId, sceneId: scene.sceneId }}
                  scene={scene} timeUs={timeUs} actorId={selectedObject.id}
                  shotId={currentWhiteModelShot && timeUs >= currentWhiteModelShot.inUs && timeUs < currentWhiteModelShot.outUs
                    ? currentWhiteModelShot.id : undefined}
                  pause={() => setPlaying(false)} tr={tr}
                />}<ObjectMovementPanel onBlockingApply={apply} object={selectedObject} scene={scene} language={language}
                  currentTimeUs={timeUs} pathPlanning={pathPlanning} disabled={sampleBusy || playing || sceneBusy}
                  pathDisabledReason={selectedObject.binding ? tr("请先解除道具绑定", "Unbind this prop first") : undefined}
                  onPathToggle={togglePathPlanning}
                  onSeekKey={seekObjectKey}
                  onRetimePositionKey={(fromUs, toUs) => retimePathKey(selectedObject.id, fromUs, toUs)}
                  onDeletePositionKey={async keyTime => {
                    setPathPlanning(false);
                    try {
                      return await apply([{ op: "object.update", objectId: selectedObject.id,
                        patch: { keyframes: removePositionKey(selectedObject, keyTime) } }]);
                    } catch (error) { setNotice(String(error)); return false; }
                  }}
                  onAddPositionKey={selectedObject.binding ? undefined : async () => {
                    setPathPlanning(false);
                    try {
                      const object = evaluateScene(scene, timeUs).objects.find(object => object.id === selectedObject.id)!;
                      const keyframes = positionKeyframesAtWorld(scene, selectedObject.id, timeUs, object.world.position);
                      return await apply([{ op: "object.update", objectId: selectedObject.id, patch: { keyframes } }]);
                    } catch (error) { setNotice(String(error)); return false; }
                  }}
                />
                <JointCurvePanel object={selectedObject} timeUs={timeUs} disabled={sampleBusy || playing || sceneBusy}
                  tr={tr} onApply={apply} onSeek={seekObjectKey} /></>}
              />
            ) : (
              <p className="stage-help">
                {tr(
                  "选择物体或人物，查看与规划它的动线。",
                  "Select an object or performer to review and plan its route.",
                )}
              </p>
            ))}
          {cameraInspector}
          {tab === "regions" &&
            (drawPoints ? (
              <p className="stage-help">
                {tr(
                  "单击加点，拖动顶点调整。撤回上一点和重做只影响当前草稿；闭合轮廓后才保存区域。",
                  "Click to add points and drag vertices to adjust. Undo and redo affect only this draft; close the polygon to save the region.",
                )}
              </p>
            ) : selectedRegion ? (
              <RegionProperties
                region={selectedRegion}
                apply={apply}
                tr={tr}
                editing={boundaryEditing && !clean}
                toggleEditing={() => {
                  setClean(false);
                  setBoundaryEditing((value) => !value);
                  setSelected(null);
                  if (!boundaryEditing && entered) {
                    setEntered(null);
                    setEnterToken((x) => x + 1);
                  }
                }}
                enter={() => {
                  setClean(false);
                  setBoundaryEditing(false);
                  setEntered(selectedRegion.id);
                  setEnterToken((x) => x + 1);
                }}
              />
            ) : (
              <p className="stage-help">
                {tr(
                  "创建矩形区域后拖动边界，或从俯视图逐点绘制多边形。",
                  "Create a rectangle and drag its boundaries, or draw polygon vertices from above.",
                )}
              </p>
            ))}
          </>}
          {settingsOpen && <>
          <div className="stage-settings-actions">
        <button className="btn secondary sm" data-testid="stage-layout-reset" onClick={() => { layout.reset(); setTimelineCollapsed(false); setBrowserOpen(false); setPropertiesOpen(false); }}
          title={tr("拖动分隔线调整面板；双击分隔线或此按钮恢复布局", "Drag dividers to resize; double-click a divider or use this button to reset")}
        >{tr("恢复布局", "Reset layout")}</button>
        {canInitializeSample(scene) && <button className="btn secondary sm" data-testid="stage-sample"
          disabled={sampleBusy}
          onClick={() => {
            setSampleBusy(true);
            void ensureSampleOnce(sampleKey!, scene, apply, { force: true })
              .catch(error => setNotice(String(error)))
              .finally(() => setSampleBusy(false));
          }}
        >{sampleBusy ? tr("布置样例中…", "Setting up sample…") : tr("布置测试样例", "Set up sample")}</button>}
          </div>
          <details className="stage-shortcuts">
            <summary>{tr("快捷键", "Keyboard shortcuts")}</summary>
            <p>{tr("先点击 3D 画面。按 V 开启触控板漫游，单指轻滑转向，双指平移，捏合推拉。键鼠可按住右键转向、中键拖动平移。", "Click the 3D view first. Press V for trackpad navigation. Slide one finger to look, two to pan, and pinch to dolly. With a mouse, hold RMB to look or drag MMB to pan.")}</p>
            <dl>
              <dt>V / Esc</dt><dd>{tr("再按 V 保留构图并退出漫游。Esc 退出漫游并取消本次未记录的机位调整", "Press V again to keep the framing and leave navigation. Esc exits and discards the current unrecorded filming-camera adjustment")}</dd>
              <dt>WASD / Q / E</dt><dd>{tr("漫游或按住右键时移动，Q 下降、E 上升，按 Shift 立即提速，按得越久加速度越大", "Move during navigation or while holding RMB. Q descends, E rises, and Shift boosts speed immediately. Hold it for increasing acceleration")}</dd>
              <dt>F / Home</dt><dd>{tr("聚焦对象（机位模式下记录关键帧） / 默认视角", "Focus object (record a key in Camera mode) / reset view")}</dd>
              <dt>W / E / R</dt><dd>{tr("移动 / 旋转 / 缩放", "Move / rotate / scale")}</dd>
              <dt>Delete</dt><dd>{tr("删除选中的对象、机位、灯光或区域，可撤销", "Delete the selected object, camera, light or region (undoable)")}</dd>
              <dt>P / Esc</dt><dd>{tr("切换拍摄画面 / 返回编辑", "Toggle Program / return to editing")}</dd>
              <dt>Space</dt><dd>{tr("触控板漫游中开始或停止巡航。默认向前，按住移动键再按空格可锁定该方向，松手后用触控板转向。普通编辑时播放或暂停。", "In trackpad navigation, start or stop cruising. Cruise forward by default, or hold a movement key and tap Space to keep that direction. Release the keys and steer with the pad. In normal editing, play or pause.")}</dd>
              <dt>← / →</dt><dd>{tr("前后逐帧，Shift 跳 12 帧", "Step frames; Shift steps 12 frames")}</dd>
            </dl>
          </details>
      <details className="stage-export-settings" inert={sampleBusy}>
        <summary>{tr("画幅与导出", "Format and export")}</summary>
        <div className="stage-export">
        <Select
          label={tr("画幅", "Aspect")}
          value={
            scene.exportSettings.width > scene.exportSettings.height
              ? "landscape"
              : "portrait"
          }
          options={[
            ["landscape", "16:9"],
            ["portrait", "9:16"],
          ]}
          onChange={(aspect) =>
            void apply([
              {
                op: "exportSettings.set",
                settings: {
                  ...scene.exportSettings,
                  width: aspect === "landscape" ? 1280 : 720,
                  height: aspect === "landscape" ? 720 : 1280,
                },
              },
            ])
          }
        />
        <FrameRateControl value={scene.exportSettings.fps} language={language} output
          disabled={frameRateBusy || sampleBusy || sceneBusy || cameraBusy} testId="stage-settings-fps"
          onChange={fps => void changeFrameRate(fps)} />
        <span className="grow" />
        {jobs.slice(-2).map((job) => (
          <span className="stage-job" key={String(job.jobId)}>
            {String(job.state)}
            {job.state === "succeeded" && !!(job.outputFile || job.outputDirectory || job.assetHash) && <button onClick={() => {
              const reveal = job.outputFile || job.outputDirectory ? dx().timeline.reveal(String(job.outputFile || job.outputDirectory)) : dx().assets.reveal(String(job.assetHash));
              void reveal.catch(error => setNotice(String(error)));
            }}>{tr("显示文件", "Show file")}</button>}
            {["queued", "rendering"].includes(String(job.state)) && (
              <button
                onClick={() =>
                  void send(view, "previs.cancel", { jobId: job.jobId })
                }
              >
                {tr("取消", "Cancel")}
              </button>
            )}
          </span>
        ))}
        <button
          className="btn secondary sm"
          data-testid="stage-snapshot"
          onClick={() => void exportJob("previs.preview")}
        >
          {tr("检查样帧", "Sample frame")}
        </button>
        <button
          className="btn sm"
          data-testid="stage-export"
          disabled={!scene.shots.length}
          onClick={() => void exportJob("previs.export")}
        >
          {tr("导出白模视频", "Export whitebox")}
        </button>
        <button className="btn secondary sm" data-testid="stage-export-audio" disabled={!scene.dialogue?.some(clip => clip.audio && !clip.muted)}
          onClick={() => void exportJob("previs.export", undefined, "audio")}>{tr("导出音频", "Export audio")}</button>
        {scene.referenceVideo && <button className="btn secondary sm" data-testid="stage-export-reconstruction-bundle" disabled={!scene.shots.length}
          onClick={() => void exportJob("previs.export", undefined, "reconstruction-bundle")}>{tr("导出重建包", "Export reconstruction ZIP")}</button>}
        <button className="btn secondary sm" data-testid="stage-export-package" disabled={!scene.shots.length}
          onClick={() => void exportJob("previs.export", undefined, "package")}>{tr("导出结构化包", "Export package")}</button>
        <details className="stage-inspector-group"><summary>{tr("三维模型 · GLB","3D model · GLB")}</summary>
          <SceneGlbExportControl key={scene.sceneId} language={language} disabled={meshesPending} onSave={saveGlb}/>
        </details>
      </div>
      </details>
          </>}
          </div>
          {panelOpen && <StageResizeGrip layout={layout} panel="properties" label={tr("调整面板宽度", "Resize panel")} />}
        </aside>}
        </div>
      </div>
      {notice && (
        <div className="stage-notice" role="status">
          {notice}
          <button
            aria-label={tr("关闭提示", "Dismiss")}
            onClick={() => setNotice("")}
          >
            ×
          </button>
        </div>
      )}

    </section>
  );
}

type Tr = (zh: string, en: string) => string;
function Field({
  label,
  value,
  onCommit,
  multiline = false,
}: {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  multiline?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const props = {
    "aria-label": label,
    value: draft,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDraft(e.target.value),
    onBlur: () => {
      if (draft !== value) onCommit(draft);
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !multiline)
        e.currentTarget.blur();
    },
  };
  return (
    <label className="stage-field">
      <span>{label}</span>
      {multiline ? <textarea {...props} rows={3} /> : <input {...props} />}
    </label>
  );
}
function Numeric({
  label,
  value,
  onCommit,
  min,
  max,
  step = 0.1,
  scrub = false,
  testId,
  disabled,
  onPreview,
}: {
  label: string;
  value: number;
  onCommit: (value: number, previousValue: number) => void;
  min?: number;
  max?: number;
  step?: number;
  scrub?: boolean;
  testId?: string;
  disabled?: boolean;
  onPreview?: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const editing = useRef<{ from: number; original: string; text: string } | null>(null);
  useEffect(() => { if (!editing.current) setDraft(String(value)); }, [value]);
  const valid = (text: string) => text.trim() && Number.isFinite(Number(text)) &&
    (min === undefined || Number(text) >= min) && (max === undefined || Number(text) <= max);
  const change = (text: string) => {
    editing.current = { ...(editing.current ?? { from: value, original: String(value) }), text };
    setDraft(text);
    if (onPreview) onPreview(valid(text) ? Number(text) : editing.current.from);
  };
  const cancel = () => {
    const previous = editing.current;
    editing.current = null;
    setDraft(String(previous?.from ?? value));
    if (previous) onPreview?.(previous.from);
    return !!previous && previous.text !== previous.original;
  };
  const finish = (text = editing.current?.text) => {
    const previous = editing.current;
    if (!previous || text === undefined) return;
    if (!valid(text)) { cancel(); return; }
    const next = Number(text);
    editing.current = null; setDraft(String(next));
    if (next !== previous.from) onCommit(next, previous.from);
  };
  const inputProps = {
    type: "number", "aria-label": label, "data-testid": testId, value: draft, min, max, step, disabled,
    onFocus: () => { editing.current = { from: value, original: draft, text: draft }; },
    onBlur: () => finish(),
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); cancel(); event.currentTarget.blur(); }
    },
  };
  return (
    <label className="stage-field stage-number">
      <span>{label}</span>
      {scrub ? <NumericScrubInput {...inputProps} onChange={change}
        title="左右拖动调整 · Shift 精调 · 单击输入 / Drag horizontally · Shift for fine adjustment · Click to type"
        onScrubEnd={(cancelled, text) => { if (cancelled) cancel(); else finish(text); }}
        onHistoryRequest={() => cancel()} />
        : <input {...inputProps} onChange={event => change(event.target.value)} />}
    </label>
  );
}
/** Lens drafts preview immediately, while blur/Enter produces one normal scene edit. */
function CameraLensControls({ fov, previewFov, aspect, tr, onCommit, onPreview, onFocus, keyframe = false, testId }: {
  fov: number; previewFov?: number; aspect: number; tr: Tr; keyframe?: boolean; testId: string;
  onCommit(fov: number): void | Promise<boolean | void>;
  onPreview(fov: number | null): void; onFocus?(): void;
}) {
  type LensField = "fov" | "focal";
  type Draft = { field: LensField; text: string; original: string };
  const [draft, setDraft] = useState<Draft | null>(null), active = useRef<Draft | null>(null);
  const preview = useRef(onPreview); preview.current = onPreview;
  useEffect(() => () => preview.current(null), []);
  const format = (value: number) => String(Number(value.toFixed(3)));
  const read = (field: LensField, text: string): number | null => {
    const number = Number(text);
    if (!text.trim() || !Number.isFinite(number) || number <= 0) return null;
    const next = field === "fov" ? number : focalLengthToFov(number, aspect);
    return next >= CAMERA_FOV_MIN - 1e-9 && next <= CAMERA_FOV_MAX + 1e-9
      ? Math.min(CAMERA_FOV_MAX, Math.max(CAMERA_FOV_MIN, next)) : null;
  };
  const liveFov = draft ? read(draft.field, draft.text) ?? fov : previewFov ?? fov;
  const finish = (field: LensField) => {
    const editing = active.current;
    if (!editing || editing.field !== field) return;
    active.current = null; setDraft(null); onPreview(null);
    const next = read(field, editing.text);
    if (editing.text !== editing.original && next !== null && Math.abs(next - fov) > 1e-9) void onCommit(next);
  };
  const cancel = () => {
    const previous = active.current;
    active.current = null; setDraft(null); onPreview(null);
    return !!previous && previous.text !== previous.original;
  };
  return <div className="stage-inline" data-testid={testId}
    title={tr(`焦距按 ${CAMERA_FILM_GAUGE_MM} mm 全画幅宽度和当前画幅换算，与垂直视野联动。`,
      `Focal length is equivalent to a ${CAMERA_FILM_GAUGE_MM} mm full-frame width at the output aspect and is linked to vertical FOV.`)}>
    {(["fov", "focal"] as const).map(field => {
      const label = field === "fov" ? (keyframe ? tr("关键视野 °", "Key FOV °") : tr("视野 °", "FOV °"))
        : (keyframe ? tr("关键焦距 mm", "Key focal length mm") : tr("焦距 mm", "Focal length mm"));
      const display = field === "fov" ? liveFov : fovToFocalLength(liveFov, aspect);
      return <label className="stage-field stage-number" key={field}><span>{label}</span><NumericScrubInput type="number"
        aria-label={label} data-testid={`${testId}-${field}`} value={draft?.field === field ? draft.text : format(display)}
        min={field === "fov" ? CAMERA_FOV_MIN : fovToFocalLength(CAMERA_FOV_MAX, aspect)}
        max={field === "fov" ? CAMERA_FOV_MAX : fovToFocalLength(CAMERA_FOV_MIN, aspect)} step={field === "fov" ? 1 : .1}
        aria-invalid={draft?.field === field && read(field, draft.text) === null}
        onFocus={event => {
          onFocus?.(); const next = { field, text: event.target.value, original: event.target.value };
          active.current = next; setDraft(next);
        }}
        title={tr("左右拖动调整 · Shift 精调 · 单击输入", "Drag horizontally · Shift for fine adjustment · Click to type")}
        onChange={text => {
          const next = { field, text, original: active.current?.original ?? format(display) };
          active.current = next; setDraft(next); onPreview(read(field, next.text));
        }}
        onScrubEnd={(cancelled, text) => {
          if (cancelled) { cancel(); return; }
          if (active.current) active.current.text = text;
          finish(field);
        }} onHistoryRequest={() => cancel()}
        onBlur={() => finish(field)} onKeyDown={event => {
          if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
          if (event.key === "Escape") {
            event.preventDefault(); event.stopPropagation(); cancel(); event.currentTarget.blur();
          }
        }} /></label>;
    })}
  </div>;
}

function Vector({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: Vec3;
  onCommit: (value: Vec3) => void;
}) {
  return (
    <fieldset className="stage-vector">
      <legend>{label}</legend>
      {value.map((v, i) => (
        <Numeric
          key={i}
          label={`${label} ${"XYZ"[i]}`}
          value={Math.round(v * 10000) / 10000}
          onCommit={(next) => {
            const out = [...value] as Vec3;
            out[i] = next;
            onCommit(out);
          }}
        />
      ))}
    </fieldset>
  );
}
function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<readonly [string, string]>;
  onChange: (value: string) => void;
}) {
  return (
    <label className="stage-field">
      <span>{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
function RegionSelect({
  scene,
  value,
  onChange,
}: {
  scene: SceneDocument;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  return (
    <Select
      label="区域 / Region"
      value={value ?? ""}
      options={[
        ["", "全场 / Whole stage"],
        ...scene.regions.map((r) => [r.id, r.name] as const),
      ]}
      onChange={(v) => onChange(v || undefined)}
    />
  );
}
function JsonField({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: unknown;
  onCommit: (value: unknown) => void;
}) {
  const [draft, setDraft] = useState(JSON.stringify(value, null, 2));
  const [error, setError] = useState("");
  useEffect(() => setDraft(JSON.stringify(value, null, 2)), [value]);
  return (
    <details className="stage-json">
      <summary>{label}</summary>
      <textarea
        aria-label={label}
        value={draft}
        rows={6}
        onChange={(e) => setDraft(e.target.value)}
      />
      <button
        className="btn secondary sm"
        onClick={() => {
          try {
            onCommit(JSON.parse(draft));
            setError("");
          } catch (e) {
            setError(String(e));
          }
        }}
      >
        应用 / Apply
      </button>
      {error && <small role="alert">{error}</small>}
    </details>
  );
}

function CameraKeys({
  camera: c,
  scene,
  timeUs,
  update,
  onSeek,
  onLensPreview,
  tr,
}: {
  camera: StageCamera;
  scene: SceneDocument;
  timeUs: number;
  update: (patch: Partial<Omit<StageCamera, "id">>) => Promise<boolean>;
  onSeek(timeUs: number): void;
  onLensPreview(timeUs: number, fov: number | null): void;
  tr: Tr;
}) {
  const [error, setError] = useState("");
  const mounted = useRef(false);
  const seekContext = useRef({ sceneId: scene.sceneId, cameraId: c.id, timeUs });
  if (seekContext.current.sceneId !== scene.sceneId || seekContext.current.cameraId !== c.id || seekContext.current.timeUs !== timeUs)
    seekContext.current = { sceneId: scene.sceneId, cameraId: c.id, timeUs };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const keys = c.motion.keyframes ?? [];
  const set = (keyframes: NonNullable<StageCamera["motion"]["keyframes"]>) =>
    update({ motion: { ...c.motion, keyframes,
      startUs: Math.min(c.motion.startUs, ...keyframes.map(key => key.timeUs)),
      endUs: Math.max(c.motion.endUs, ...keyframes.map(key => key.timeUs)) } });
  return (
    <section className="stage-prop-section" data-testid="stage-camera-keys">
      <h4>{tr("机位关键帧", "Camera keyframes")}</h4>
      {keys.map((key, index) => (
        <div className="stage-key" key={key.timeUs} data-time-us={key.timeUs}>
          <button type="button" data-testid="stage-camera-key-seek" data-time-us={key.timeUs}
            aria-pressed={key.timeUs === timeUs} title={tr("查看此关键帧", "View this keyframe")}
            onClick={() => onSeek(key.timeUs)}>{sec(key.timeUs)} s</button>
          <Numeric
            label={tr("机位时间 s", "Camera key time s")}
            value={sec(key.timeUs)}
            min={0}
            max={86400}
            step={1 / scene.exportSettings.fps}
            scrub
            onCommit={async value => {
              const context = seekContext.current;
              const next = snapTimelineTime(micro(value), scene.exportSettings.fps);
              if (keys.some((other, i) => i !== index && other.timeUs === next)) {
                setError(tr("该时间已有机位关键帧", "A camera key already exists at this time")); return;
              }
              setError("");
              if (next !== key.timeUs && await set(keys.map((other, i) => i === index ? { ...other, timeUs: next } : other)
                .sort((a, b) => a.timeUs - b.timeUs)) && mounted.current && seekContext.current === context) onSeek(next);
            }}
          />
          <CameraLensControls key={`${scene.revision}:${key.timeUs}`} keyframe fov={key.fov ?? c.fov}
            aspect={scene.exportSettings.width / scene.exportSettings.height} tr={tr} testId="stage-camera-key-lens"
            onFocus={() => onSeek(key.timeUs)} onPreview={fov => onLensPreview(key.timeUs, fov)}
            onCommit={fov => set(keys.map((other, i) => i === index ? { ...other, fov } : other))} />
          <button onClick={() => set(keys.filter((_, i) => i !== index))}>
            {tr("删除机位关键帧", "Remove camera key")}
          </button>
        </div>
      ))}
      <button
        data-testid="stage-camera-property-add-key"
        onClick={async () => {
          const context = seekContext.current;
          const at = snapTimelineTime(timeUs, scene.exportSettings.fps);
          try {
            setError("");
            const sampled = evaluateScene(scene, at).cameras.find(camera => camera.id === c.id)!;
            if (await update(cameraPosePatch(scene, c.id, at, sampled, "pose")) && mounted.current && seekContext.current === context) onSeek(at);
          } catch (cause) { if (mounted.current && seekContext.current === context) setError(String(cause)); }
        }}
      >
        + {tr("当前时间添加关键帧", "Add key at current time")}
      </button>
      {error && <p className="stage-help" role="alert">{error}</p>}
    </section>
  );
}

function IKConstraintsPanel({ actor, scene, timeUs, apply, tr, disabled }: {
  actor: StageObject; scene: SceneDocument; timeUs: number; apply: Apply; tr: Tr; disabled: boolean;
}) {
  const joints = actor.skeleton?.joints ?? [];
  const byId = new Map(joints.map(joint => [joint.id, joint]));
  const limbNames: Record<string, readonly [string, string]> = {
    leftHand: ["左手", "Left hand"], rightHand: ["右手", "Right hand"],
    leftFoot: ["左脚", "Left foot"], rightFoot: ["右脚", "Right foot"],
    torso: ["胸廓", "Chest"], leftShoulder: ["左肩", "Left shoulder"], rightShoulder: ["右肩", "Right shoulder"],
    pelvis: ["骨盆", "Pelvis"], head: ["头部", "Head"], root: ["角色根节点", "Character root"],
  };
  const name = (id: string) => limbNames[id] ? tr(...limbNames[id]!) : id;
  const ends = joints.filter(joint => joint.parentId && byId.get(joint.parentId)?.parentId);
  const [selected, select] = useState("");
  const end = byId.get(selected || ends.find(joint => joint.id === "rightHand")?.id || ends[0]?.id || "");
  if (!end) return null;
  const constraints = actor.ikConstraints ?? [];
  const frame = (time: number) => evaluateScene(scene, time);
  const ref = (anchor: IKAnchor) => anchor.space === "BONE" ? `bone:${anchor.jointId}`
    : anchor.space === "OBJECT" ? `object:${anchor.objectId}` : "world";
  function anchorTransform(anchor: IKAnchor, time: number) {
    const evaluated = frame(time);
    if (anchor.space === "BONE") return evaluated.objects.find(o => o.id === actor.id)?.joints.find(j => j.id === anchor.jointId)?.world;
    if (anchor.space === "OBJECT") return evaluated.objects.find(o => o.id === anchor.objectId)?.world;
    return undefined;
  }
  function followsChain(jointId: string, upperId: string | null | undefined) {
    for (let joint = byId.get(jointId); joint; joint = joint.parentId ? byId.get(joint.parentId) : undefined)
      if (joint.id === upperId) return true;
    return false;
  }
  const set = (constraint: IKConstraint) => void apply([{ op: "pose.ikConstraint.set", objectId: actor.id, constraint }]);
  function create() {
    if (!end) return;
    const startUs = snapTimelineTime(timeUs, scene.exportSettings.fps);
    const endUs = Math.min(86_400_000_000, startUs + 1_000_000);
    if (startUs >= endUs) return;
    const sampled = frame(startUs).objects.find(o => o.id === actor.id)!;
    const target = sampled.joints.find(j => j.id === end.id);
    const mid = sampled.joints.find(j => j.id === end.parentId);
    if (!target || !mid) return;
    const upperId = byId.get(mid.id)?.parentId;
    const chest = sampled.joints.find(j => j.id === "torso" && !followsChain(j.id, upperId));
    const anchor = chest ?? sampled.joints.find(j => !followsChain(j.id, upperId));
    const point = (position: Vec3): IKAnchor => anchor
      ? { space: "BONE", jointId: anchor.id, point: localPoint(position, anchor.world) }
      : { space: "WORLD", point: position };
    const pole = worldPoint([0, 0, .15], mid.world);
    const blendUs = Math.min(125_000, Math.floor((endUs - startUs) / 4));
    set({ id: newPrevisId(), endJointId: end.id, startUs, endUs, target: point(target.position), pole: point(pole),
      blendInUs: blendUs, blendOutUs: blendUs });
  }
  function renderAnchor(c: IKConstraint, field: "target" | "pole") {
    const a = c[field], upper = byId.get(byId.get(c.endJointId)?.parentId ?? "")?.parentId;
    const options: Array<readonly [string, string]> = [
      ["world", tr("世界", "World")],
      ...joints.filter(j => !followsChain(j.id, upper)).map(j => [`bone:${j.id}`, `${tr("骨骼", "Bone")} · ${name(j.id)}`] as const),
      ...scene.objects.filter(o => o.id !== actor.id && (o.binding?.characterId !== actor.id || !followsChain(o.binding.jointId, upper)))
        .map(o => [`object:${o.id}`, `${tr("对象", "Object")} · ${o.name}`] as const),
    ];
    const label = field === "target" ? tr("目标", "Target") : tr("肘／膝朝向", "Elbow/knee direction");
    return <div className="stage-prop-section">
      <Select label={label} value={ref(a)} options={options} onChange={value => {
        const id = value.slice(value.indexOf(":") + 1);
        const next: IKAnchor = value.startsWith("bone:") ? { space: "BONE", jointId: id, point: a.point }
          : value.startsWith("object:") ? { space: "OBJECT", objectId: id, point: a.point }
          : { space: "WORLD", point: a.point };
        const convert = (point: Vec3, at: number) => {
          const from = anchorTransform(a, at), to = anchorTransform(next, at);
          const world = from ? worldPoint(point, from) : point;
          return to ? localPoint(world, to) : world;
        };
        next.point = convert(a.point, c.startUs);
        if (a.keys) next.keys = a.keys.map(k => ({ ...k, point: convert(k.point, k.timeUs) }));
        set({ ...c, [field]: next });
      }} />
      <div className="stage-inline">
        {["X", "Y", "Z"].map((axis, i) => <Numeric key={axis} label={`${label} ${axis} (m)`}
          value={Number(a.point[i]!.toFixed(4))} step={.01} min={-100_000} max={100_000} onCommit={value => {
            const point = [...a.point] as Vec3;
            point[i] = value;
            set({ ...c, [field]: { ...a, point } });
          }} />)}
      </div>
      {!!a.keys?.length && <small>{tr(`${a.keys.length} 个偏移关键帧`, `${a.keys.length} offset keys`)}</small>}
    </div>;
  }
  return <details className="stage-object-associations" data-testid="stage-ik-constraints">
    <summary>{tr("持续 IK", "Live IK")}{constraints.length ? ` · ${constraints.length}` : ""}</summary>
    <fieldset disabled={disabled}>
      <Select label={tr("约束肢体", "Limb to constrain")} value={end.id} options={ends.map(j => [j.id, name(j.id)])} onChange={select} />
      <button className="btn secondary sm" onClick={create}>{tr("从当前时间添加目标", "Add target at current time")}</button>
      {constraints.map(c => <details key={c.id} className="stage-prop-section">
        <summary>{name(c.endJointId)} · {sec(c.startUs)}–{sec(c.endUs)} s</summary>
        <div className="stage-inline">
          <Numeric label={tr("开始 (s)", "Start (s)")} value={sec(c.startUs)} min={0} max={sec(c.endUs - 1)}
            onCommit={value => set({ ...c, startUs: micro(value) })} />
          <Numeric label={tr("结束 (s)", "End (s)")} value={sec(c.endUs)} min={sec(c.startUs + 1)} max={86400}
            onCommit={value => set({ ...c, endUs: micro(value) })} />
          <Numeric label={tr("权重", "Influence")} value={c.weight ?? 1} min={0} max={1} step={.05}
            onCommit={weight => set({ ...c, weight })} />
        </div>
        <div className="stage-inline">
          <Numeric label={tr("进入过渡 (s)", "Blend in (s)")} value={sec(c.blendInUs ?? 0)} min={0} step={.025}
            max={sec(c.endUs - c.startUs - (c.blendOutUs ?? 0))} onCommit={value => set({ ...c, blendInUs: micro(value) })} />
          <Numeric label={tr("释放过渡 (s)", "Blend out (s)")} value={sec(c.blendOutUs ?? 0)} min={0} step={.025}
            max={sec(c.endUs - c.startUs - (c.blendInUs ?? 0))} onCommit={value => set({ ...c, blendOutUs: micro(value) })} />
        </div>
        {renderAnchor(c, "target")}{renderAnchor(c, "pole")}
        <button className="btn secondary sm" onClick={() => void apply([{ op: "pose.ikConstraint.delete", objectId: actor.id, constraintId: c.id }])}>
          {tr("移除持续 IK 目标", "Remove live IK target")}
        </button>
      </details>)}
    </fieldset>
  </details>;
}

function ObjectProperties({
  object: o, shot, scene, timeUs, update, onDelete, apply, tr, movement, disabled,
}: {
  object: StageObject;
  shot?: Shot;
  scene: SceneDocument;
  timeUs: number;
  update: (patch: Partial<Omit<StageObject, "id">>) => void;
  onDelete: () => Promise<void>;
  apply: Apply;
  tr: Tr;
  movement: ReactNode;
  disabled: boolean;
}) {
  const [bindCharacter, setBindCharacter] = useState(scene.objects.find(item => item.kind === "character")?.id ?? "");
  const [bindJoint, setBindJoint] = useState("rightHand");
  const actor = scene.objects.find(item => item.id === bindCharacter);
  const joints = actor?.skeleton?.joints ?? [];
  const selectedJoint = joints.find(joint => joint.id === bindJoint)?.id
    ?? joints.find(joint => joint.id === "rightHand")?.id ?? joints[0]?.id ?? "";
  const jointNames: Record<string, [string, string]> = {
    root: ["身体", "Body"], pelvis: ["腰部", "Waist"], torso: ["胸前", "Chest"], head: ["头部", "Head"],
    leftUpperArm: ["左上臂", "Left upper arm"], leftLowerArm: ["左前臂", "Left forearm"], leftHand: ["左手", "Left hand"],
    rightUpperArm: ["右上臂", "Right upper arm"], rightLowerArm: ["右前臂", "Right forearm"], rightHand: ["右手", "Right hand"],
    leftThigh: ["左腿", "Left thigh"], leftShin: ["左小腿", "Left shin"], leftFoot: ["左脚", "Left foot"],
    rightThigh: ["右腿", "Right thigh"], rightShin: ["右小腿", "Right shin"], rightFoot: ["右脚", "Right foot"],
  };
  const jointName = (id: string, index: number) => jointNames[id] ? tr(...jointNames[id]!) : tr(`挂点 ${index + 1}`, `Attachment ${index + 1}`);
  const propAsset = getPropAsset(o.assetId);
  return <div className="stage-object-inspector" data-testid="stage-object-inspector">
    <fieldset className="stage-object-identity" disabled={disabled}>
      <Field label={tr("名称", "Name")} value={o.name} onCommit={name => update({ name })} />
      {o.kind === "character" && isMotionCompatibleCharacter(o) && <label className="stage-field">
        <span>{tr("当前镜头白模精度", "White model in current shot")}</span>
        <select aria-label={tr("当前镜头白模精度", "White model in current shot")} data-testid="stage-shot-tier"
          disabled={!shot} value={shot ? shotWhiteModelTier(scene, shot.id, o.id) : ""}
          onChange={event => {
            const tier = event.target.value;
            if (shot && isWhiteModelTier(tier))
              void apply([{ op: "character.tier.set", shotId: shot.id, objectId: o.id, tier }]);
          }}>
          {!shot && <option value="">{tr("请先添加镜头", "Add a shot first")}</option>}
          <option value="L0">{tr("L0 · 圆柱与球", "L0 · Cylinder and sphere")}</option>
          <option value="L1">{tr("L1 · 圆柱四肢", "L1 · Cylindrical limbs")}</option>
          <option value="L2">{tr("L2 · Alpha 人偶", "L2 · Alpha mannequin")}</option>
        </select>
        {shot && <small>{shot.name}</small>}
      </label>}
      {o.kind === "character" && <div className="stage-character-color" role="group" aria-label={tr("角色颜色", "Character color")}>
        <span>{tr("角色颜色", "Character color")}</span>
        {[
          ["#5b8fd6", tr("蓝", "Blue")], ["#c66d63", tr("红", "Red")], ["#6b9f64", tr("绿", "Green")],
          ["#bc923f", tr("黄", "Yellow")], ["#9177bd", tr("紫", "Purple")], ["#4b9999", tr("青", "Teal")],
        ].map(([color, name]) => <button key={color} type="button" style={{ backgroundColor: color }}
          aria-label={`${tr("角色颜色", "Character color")} · ${name}`} title={name}
          aria-pressed={characterColors(scene.objects)[o.id] === color} onClick={() => update({ color })} />)}
        <button type="button" className="stage-character-auto" title={tr("恢复自动区分角色", "Restore automatic character colors")}
          onClick={() => void apply([{ op: "object.update", objectId: o.id, patch: { color: null } }])}>{tr("自动", "Auto")}</button>
      </div>}
      <div className="stage-inline">
        <label><input type="checkbox" checked={o.visible} onChange={event => update({ visible: event.target.checked })} />{tr("在场中显示", "Show in scene")}</label>
        <span className="grow" />
        <button className="ib" title={tr("复制对象", "Duplicate object")} aria-label={tr("复制对象", "Duplicate object")}
          onClick={() => void apply([{ op: "object.duplicate", objectId: o.id }])}><Copy size={14} /></button>
        <button className="ib" title={tr("删除对象 (Delete)", "Delete object (Delete)")} aria-label={tr("删除对象", "Delete object")}
          aria-keyshortcuts="Delete" onClick={() => void onDelete()}><Trash2 size={14} /></button>
      </div>
    </fieldset>
    {propAsset && <details className="stage-prop-credits">
      <summary>{tr("模型来源与授权", "Model credits and license")}</summary>
      <p>{propAsset.attribution}</p>
      <p>{propAsset.licenseUrl}</p>
    </details>}
    {movement}
    {o.kind === "character" && <IKConstraintsPanel key={o.id} actor={o} scene={scene} timeUs={timeUs} apply={apply} tr={tr} disabled={disabled} />}
    <details className="stage-object-associations">
      <summary>{tr("关联", "Connections")}</summary>
      <fieldset disabled={disabled}>
        <Select label={tr("所属对象", "Parent object")} value={o.parentId ?? ""}
          options={[["", tr("无", "None")], ...scene.objects.filter(item => item.id !== o.id).map(item => [item.id, item.name] as const)]}
          onChange={parentId => void apply([{ op: "object.update", objectId: o.id, patch: { parentId: parentId || null } }])} />
        {o.kind !== "character" && <section className="stage-prop-section">
          <h4>{tr("道具携带", "Carry prop")}</h4>
          {o.binding ? <>
            <p className="stage-help">{tr("由", "Carried by")} {scene.objects.find(item => item.id === o.binding!.characterId)?.name ?? "—"}</p>
            <button className="btn secondary sm" onClick={() => void apply([{ op: "object.unbind", objectId: o.id, timeUs }])}>
              {tr("解除携带", "Release prop")}
            </button>
          </> : <>
            <Select label={tr("携带角色", "Performer")} value={actor?.id ?? ""}
              options={[["", tr("选择角色", "Choose performer")], ...scene.objects.filter(item => item.kind === "character").map(item => [item.id, item.name] as const)]}
              onChange={setBindCharacter} />
            <Select label={tr("携带部位", "Attachment point")} value={selectedJoint}
              options={joints.map((joint, index) => [joint.id, jointName(joint.id, index)])} onChange={setBindJoint} />
            <button className="btn secondary sm" disabled={!actor || !selectedJoint}
              onClick={() => void apply([{ op: "object.bind", objectId: o.id, characterId: actor!.id,
                jointId: selectedJoint, offset: identityTransform() }])}>{tr("让角色携带", "Attach to performer")}</button>
          </>}
        </section>}
      </fieldset>
    </details>
  </div>;
}

function CameraProperties({
  camera: c,
  scene,
  timeUs,
  onSeek,
  onLensPreview,
  apply,
  tr,
}: {
  camera: StageCamera;
  scene: SceneDocument;
  timeUs: number;
  onSeek(timeUs: number): void;
  onLensPreview(timeUs: number, fov: number | null): void;
  apply: Apply;
  tr: Tr;
}) {
  const [error, setError] = useState("");
  const sampled = evaluateScene(scene, timeUs).cameras.find(camera => camera.id === c.id)!;
  const orientationLocked = !!c.followObjectId || c.motion.type === "orbit";
  const update = (patch: Partial<Omit<StageCamera, "id">>) =>
    apply([{ op: "camera.update", cameraId: c.id, patch }]);
  const updatePose = async (pose: Partial<{ position: Vec3; target: Vec3; fov: number }>, mode: "translate" | "rotate" | "pose") => {
    try {
      setError("");
      const patch = cameraPosePatch(scene, c.id, timeUs, { position: sampled.position, target: sampled.target, fov: sampled.fov, ...pose }, mode);
      return await apply([{ op: "camera.update", cameraId: c.id, patch }]);
    } catch (reason) { setError(String(reason)); return false; }
  };
  return (
    <>
      <Field
        label={tr("机位名称", "Camera name")}
        value={c.name}
        onCommit={(name) => update({ name })}
      />
      <p className="stage-help">{tr("移动会整体平移机位和运镜轨迹；关键帧机位的朝向编辑记录在当前时间。", "Moving translates the whole camera path; keyframed orientation edits affect the current time.")}</p>
      {error && <p className="stage-help" role="alert">{error}</p>}
      {orientationLocked && <p className="stage-help">{c.followObjectId
        ? tr("朝向跟随所选对象；解除下方跟随后可自由旋转。", "Orientation follows the subject; clear Follow object below to rotate freely.")
        : tr("朝向由环绕中心控制，可在下方调整中心和角度。", "The orbit centre controls orientation; adjust its centre and angles below.")}</p>}
      <CameraFocusControls focus={sampled.focus} scene={scene} update={focus=>void update(cameraFocusPatch(c,timeUs,focus))} tr={tr}/>
      <CameraLensControls key={`${scene.revision}:${timeUs}`} fov={sampled.fov}
        aspect={scene.exportSettings.width / scene.exportSettings.height} tr={tr} testId="stage-camera-property-lens"
        onPreview={fov => onLensPreview(timeUs, fov)}
        onCommit={fov => updatePose({ fov }, c.motion.type === "keyframes" ? "pose" : "translate")} />
      <Select
        label={tr("跟随对象", "Follow object")}
        value={c.followObjectId ?? ""}
        options={[
          ["", tr("固定目标", "Fixed target")],
          ...scene.objects.map((o) => [o.id, o.name] as const),
        ]}
        onChange={(followObjectId) =>
          update({ followObjectId: followObjectId || undefined })
        }
      />
      <Select
        label={tr("运镜类型", "Camera movement")}
        value={c.motion.type}
        options={Object.entries(CAMERA_MOVEMENT_LABELS).map(([type, label]) => [type, tr(...label)])}
        onChange={(type) =>
          update({
            motion: {
              ...c.motion,
              type: type as StageCamera["motion"]["type"],
              from: c.motion.from ?? c.position,
              to: c.motion.to ?? [
                c.position[0] - 1,
                c.position[1],
                c.position[2],
              ],
              center: c.motion.center ?? c.target,
              radius: c.motion.radius ?? 3,
              startAngle: c.motion.startAngle ?? 0,
              endAngle: c.motion.endAngle ?? Math.PI / 2,
              keyframes: c.motion.keyframes ?? [
                { timeUs: 0, position: c.position, target: c.target },
                {
                  timeUs: 2_000_000,
                  position: [c.position[0] - 1, c.position[1], c.position[2]],
                  target: c.target,
                },
              ],
            },
          })
        }
      />
      <div className="stage-inline">
        <Numeric
          label={tr("开始 s", "Start s")}
          value={sec(c.motion.startUs)}
          onCommit={(v) =>
            update({ motion: { ...c.motion, startUs: micro(v) } })
          }
        />
        <Numeric
          label={tr("结束 s", "End s")}
          value={sec(c.motion.endUs)}
          onCommit={(v) => update({ motion: { ...c.motion, endUs: micro(v) } })}
        />
      </div>
      {(c.motion.type === "dolly" || c.motion.type === "truck") && (
        <>
          <Vector
            label={tr("轨迹起点", "Path from")}
            value={c.motion.from ?? c.position}
            onCommit={(from) => update({ motion: { ...c.motion, from } })}
          />
          <Vector
            label={tr("轨迹终点", "Path to")}
            value={c.motion.to ?? c.position}
            onCommit={(to) => update({ motion: { ...c.motion, to } })}
          />
        </>
      )}
      {c.motion.type === "orbit" && (
        <>
          <Vector
            label={tr("环绕中心", "Orbit centre")}
            value={c.motion.center ?? c.target}
            onCommit={(center) => update({ motion: { ...c.motion, center } })}
          />
          <Numeric
            label={tr("半径 m", "Radius m")}
            value={c.motion.radius ?? 3}
            onCommit={(radius) => update({ motion: { ...c.motion, radius } })}
          />
          <Numeric
            label={tr("起始角 rad", "Start angle rad")}
            value={c.motion.startAngle ?? 0}
            onCommit={(startAngle) =>
              update({ motion: { ...c.motion, startAngle } })
            }
          />
          <Numeric
            label={tr("结束角 rad", "End angle rad")}
            value={c.motion.endAngle ?? Math.PI / 2}
            onCommit={(endAngle) =>
              update({ motion: { ...c.motion, endAngle } })
            }
          />
        </>
      )}
      {c.motion.type === "keyframes" && (
        <CameraKeys camera={c} scene={scene} timeUs={timeUs} update={update} tr={tr}
          onSeek={onSeek} onLensPreview={onLensPreview} />
      )}
      <button
        className="btn secondary sm"
        onClick={() => void apply([{ op: "camera.delete", cameraId: c.id }])}
      >
        {tr("删除机位", "Delete camera")}
      </button>
    </>
  );
}

function RegionProperties({
  region: r,
  apply,
  tr,
  enter,
  editing,
  toggleEditing,
}: {
  region: Region;
  apply: Apply;
  tr: Tr;
  enter: () => void;
  editing: boolean;
  toggleEditing: () => void;
}) {
  const update = (patch: Partial<Omit<Region, "id">>) =>
    void apply([{ op: "region.update", regionId: r.id, patch }]);
  return (
    <>
      <button
        className="btn secondary sm stage-region-edit"
        data-testid="stage-edit-region"
        aria-pressed={editing}
        onClick={toggleEditing}
      >
        {editing
          ? tr("完成边界编辑", "Finish boundary editing")
          : tr("编辑边界", "Edit boundary")}
      </button>
      {editing && (
        <p className="stage-help">
          {tr(
            "拖动顶点或边中点调整轮廓，拖动顶部和底部把手修改高度。松手保存一次，撤销可恢复。",
            "Drag vertices or edge midpoints to reshape the boundary; drag the top and bottom handles to change height. Each completed drag is one undoable edit.",
          )}
        </p>
      )}
      <Field
        label={tr("区域名称", "Region name")}
        value={r.name}
        onCommit={(name) => update({ name })}
      />
      <Field
        label={tr("用途描述", "Description")}
        value={r.description}
        multiline
        onCommit={(description) => update({ description })}
      />
      <Numeric
        label={tr("底部高度 m", "Bottom m")}
        value={r.minY}
        onCommit={(minY) => update({ minY })}
      />
      <Numeric
        label={tr("顶部高度 m", "Top m")}
        value={r.maxY}
        onCommit={(maxY) => update({ maxY })}
      />
      <h4>{tr("XZ 轮廓顶点", "XZ vertices")}</h4>
      {r.vertices.map(([x, z], i) => (
        <div className="stage-inline" key={i}>
          <Numeric
            label={`${i + 1} X`}
            value={x}
            onCommit={(x) =>
              update({
                vertices: r.vertices.map((v, j) => (j === i ? [x, v[1]] : v)),
              })
            }
          />
          <Numeric
            label={`${i + 1} Z`}
            value={z}
            onCommit={(z) =>
              update({
                vertices: r.vertices.map((v, j) => (j === i ? [v[0], z] : v)),
              })
            }
          />
        </div>
      ))}
      <JsonField
        label={tr("编辑全部顶点", "Edit all vertices")}
        value={r.vertices}
        onCommit={(v) => update({ vertices: v as Vec2[] })}
      />
      <button
        className="btn secondary sm"
        data-testid="stage-enter-region"
        onClick={enter}
      >
        {tr("进入区域", "Enter region")}
      </button>
      <div className="stage-inline">
        <button
          onClick={() =>
            void apply([{ op: "region.duplicate", regionId: r.id }])
          }
        >
          {tr("复制区域", "Duplicate")}
        </button>
        <button
          onClick={() => void apply([{ op: "region.delete", regionId: r.id }])}
        >
          {tr("删除区域", "Delete")}
        </button>
      </div>
    </>
  );
}

function LightProperties({ light, apply, tr }: { light: StageLight; apply: Apply; tr: Tr }) {
  const update = (patch: Partial<Omit<StageLight, "id">>) => void apply([{ op: "light.update", lightId: light.id, patch }]);
  return <section data-testid="stage-light-properties">
    <Field label={tr("灯光名称", "Light name")} value={light.name} onCommit={name => update({ name })} />
    <Select label={tr("光源种类", "Light type")} value={light.type} options={lightTypeOptions(tr)} onChange={type => update({ type: type as StageLight["type"] })} />
    <Numeric label={tr("光源强度", "Intensity")} value={light.intensity} min={0} max={100} step={0.1} scrub
      testId="stage-light-intensity" onCommit={intensity => update({ intensity })} />
    {light.type === "spot" && <>
      <Numeric label={tr("光束角度 (°)", "Beam angle (°)")} value={light.coneAngleDeg ?? LIGHT_SHAPE.coneAngleDeg.default}
        min={LIGHT_SHAPE.coneAngleDeg.min} max={LIGHT_SHAPE.coneAngleDeg.max} step={1} scrub onCommit={coneAngleDeg => update({ coneAngleDeg })} />
      <Numeric label={tr("边缘柔和度 (%)", "Edge softness (%)")} value={Math.round((light.penumbra ?? LIGHT_SHAPE.penumbra.default) * 100)}
        min={0} max={100} step={1} scrub onCommit={percent => update({ penumbra: percent / 100 })} />
    </>}
    {light.type === "area" && <>
      <Numeric label={tr("灯面宽度 (米)", "Panel width (m)")} value={light.areaWidth ?? LIGHT_SHAPE.areaWidth.default}
        min={LIGHT_SHAPE.areaWidth.min} max={LIGHT_SHAPE.areaWidth.max} step={.05} scrub onCommit={areaWidth => update({ areaWidth })} />
      <Numeric label={tr("灯面高度 (米)", "Panel height (m)")} value={light.areaHeight ?? LIGHT_SHAPE.areaHeight.default}
        min={LIGHT_SHAPE.areaHeight.min} max={LIGHT_SHAPE.areaHeight.max} step={.05} scrub onCommit={areaHeight => update({ areaHeight })} />
      <Numeric label={tr("灯面自转 (°)", "Panel roll (°)")} value={light.areaRollDeg ?? LIGHT_SHAPE.areaRollDeg.default}
        min={-180} max={180} step={1} scrub onCommit={areaRollDeg => update({ areaRollDeg })} />
    </>}
    <label className="stage-field"><span>{tr("光源颜色", "Light colour")}</span>
      <input type="color" aria-label={tr("光源颜色", "Light colour")} value={light.color} onChange={event => update({ color: event.target.value })} />
    </label>
    {light.type === "spot" && <p className="stage-help">{tr("拖动光锥底圈上的白点，调整光束宽窄。", "Drag a white point on the cone rim to widen or narrow the beam.")}</p>}
    {light.type === "area" && <p className="stage-help">{tr("拖动灯面边上的白点调整宽或高，拖动角点可同时调整宽高。", "Drag a white point on an edge to change width or height. Drag a corner to change both.")}</p>}
    <p className="stage-help">{canAimLight(light.type)
      ? tr("按 E，拖动旋转环调整照射方向。按 W 切回移动。", "Press E and drag a ring to aim the light. Press W to move it.")
      : light.type === "point"
        ? tr("点光源向四周发光。按 W 可移动它，切换为聚光灯可调整照射方向。", "A point light shines in all directions. Press W to move it, or choose Spotlight to aim it.")
        : tr("环境光均匀照亮整个场景。要调整照射方向，请切换为聚光灯。", "Ambient light illuminates the whole scene evenly. Choose Spotlight to aim the light.")}</p>
    <button className="btn secondary sm" onClick={() => void apply([{ op: "light.delete", lightId: light.id }])}>
      <Trash2 size={14} />{tr("删除灯光", "Delete light")}</button>
  </section>;
}

function EnvironmentColor({ label, value, onCommit }: {
  label: string;
  value: string;
  onCommit: (color: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) input.current.value = value;
  }, [value]);
  useEffect(() => {
    const picker = input.current!;
    // A native change is the accepted colour. Intermediate input events while dragging
    // in the palette must not create undo entries or race scene revisions.
    const confirm = () => {
      const color = picker.value;
      picker.value = value;
      if (color !== value.toLowerCase()) onCommit(color);
    };
    picker.addEventListener("change", confirm);
    return () => picker.removeEventListener("change", confirm);
  }, [onCommit, value]);
  return <label className="stage-field">
    <span>{label}</span>
    <input ref={input} type="color" defaultValue={value} />
  </label>;
}

function EnvironmentProperties({
  scene,
  apply,
  tr,
}: {
  scene: SceneDocument;
  apply: Apply;
  tr: Tr;
}) {
  return (
    <>
      <EnvironmentColor
        label={tr("背景颜色", "Background colour")}
        value={scene.environment.background}
        onCommit={(background) =>
          void apply([{ op: "environment.set", environment: { background } }])
        }
      />
      <EnvironmentColor
        label={tr("地面颜色", "Ground colour")}
        value={scene.environment.groundColor}
        onCommit={(groundColor) =>
          void apply([{ op: "environment.set", environment: { groundColor } }])
        }
      />
      <Numeric
        label={tr("地面尺寸 m", "Ground size m")}
        value={scene.environment.groundSize}
        onCommit={(groundSize) =>
          void apply([{ op: "environment.set", environment: { groundSize } }])
        }
      />
      <label>
        <input
          type="checkbox"
          checked={scene.environment.groundVisible}
          onChange={(e) =>
            void apply([
              {
                op: "environment.set",
                environment: { groundVisible: e.target.checked },
              },
            ])
          }
        />
        {tr("显示地面", "Show ground")}
      </label>
    </>
  );
}
