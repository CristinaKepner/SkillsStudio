import type { StageMeshAsset } from "./mesh-assets";

/** Metres, radians and integer microseconds. Runtime helpers never mutate a document. */
export type Vec3 = [number, number, number];
export type Vec2 = [number, number];
export interface Transform {
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  /** XY, XZ, YZ affine shear, retained when baking a non-uniform hierarchy. */ shear?: Vec3;
}
export type Ease = "linear" | "smooth" | "hold";
export const MAX_POSITION_PATH_POINTS = 1024;
export const MAX_STAGE_OBJECT_KEYS = 2048;
export interface BlockingNode {
  id: string;
  gait?: "sneak" | "stroll" | "walk" | "brisk" | "run";
  mood?: "alert" | "relaxed" | "dejected";
  lookAt?: string;
  lookCamera?: string;
  holdUs?: number;
  seat?: { height: number; heading: number };
  /** Seconds on the scene clock are derived from this other actor's stable node ID. */
  cue?: { actorId: string; nodeId: string; delayUs: number };
}
export interface TransformKeyframe {
  blocking?: BlockingNode;
  timeUs: number;
  position?: Vec3;
  /** Parent-local intermediate points from the previous position key to this endpoint.
   * Their timing comes only from the two position keys; retiming preserves the drawn shape. */
  positionPath?: Vec3[];
  /** Editor contact points on the picked surface, in the same parent-local coordinates.
   * Motion uses the clearance-adjusted position/positionPath; contacts only draw guides. */
  positionContact?: { point: Vec3; path?: Vec3[]; normal?: Vec3 };
  rotation?: Vec3;
  scale?: Vec3;
  visible?: boolean;
  ease?: Ease;
}
export interface PoseKeyframe {
  timeUs: number;
  pose: Record<string, Vec3>;
  ease?: Ease;
}
/** A point in world space, in this performer's bone space, or in another object's local space. */
export type IKAnchor = { point: Vec3; keys?: { timeUs: number; point: Vec3; ease?: Ease }[] } & (
  | { space: "WORLD" }
  | { space: "BONE"; jointId: string }
  | { space: "OBJECT"; objectId: string }
);
/** A live two-bone position constraint on a half-open scene-time interval. */
export interface IKConstraint {
  id: string;
  endJointId: string;
  startUs: number;
  endUs: number;
  target: IKAnchor;
  pole: IKAnchor;
  weight?: number;
  blendInUs?: number;
  blendOutUs?: number;
}
export interface IKConstraintSample {
  id: string;
  endJointId: string;
  weight: number;
  status: "solved" | "collapsed" | "collinear";
  requestedWorld: Vec3;
  achievedWorld: Vec3;
  residualMeters: number;
}
export interface Joint {
  id: string;
  parentId: string | null;
  position: Vec3;
  axis: Vec3;
  rotation: Vec3;
  radius: number;
}
export interface Skeleton {
  type: string;
  version: number;
  joints: Joint[];
}
export interface Binding {
  characterId: string;
  jointId: string;
  offset: Transform;
}
export interface ActionReference {
  assetId: string;
  sourceSkeleton: string;
  retargetMap: Record<string, string>;
  inUs: number;
  outUs: number;
}
export interface CharacterMotion {
  /** Stable library identity, independent of its current local or future remote delivery. */
  assetId: string;
  playback: "loop" | "stretch";
  /** Source playback multiplier in loop mode; stretch fits one cycle to the event interval. */
  speed: number;
  /** Local event time -> unwrapped source-clip time; absent intervals retain legacy playback. */
  timeMap?: MotionCurve[];
}
/** Quintic Bezier controls in source microseconds (time maps), metres or quaternion components. */
export interface MotionCurve { startUs: number; endUs: number; controls: number[]; domain?: [number, number] }
export interface MotionTransition {
  id: string; startUs: number; endUs: number; eventIds: string[];
  joints: Record<string, { position: number[][]; quaternion: number[][] }>;
}
export interface MotionReplanRequest {
  objectId: string; startUs: number; endUs: number;
  targets: Array<{ eventId: string; targetUs?: number }>;
  blendUs?: number;
}
/** Authored choreography in scene time, optionally backed by a deterministic skeletal motion. */
export interface CharacterActionEvent {
  id: string;
  startUs: number;
  endUs: number;
  description: string;
  motion?: CharacterMotion;
  /** Authored expressive moment, measured from the event start. */
  apex?: { offsetUs: number; binding?: { clipId: string; wordId: string; anchor: "start" | "center" | "end"; offsetUs: number } };
}
export const MAX_CHARACTER_ACTION_EVENTS = 512;
/** Points are metres from the object's pivot in the original mesh frame. */
export interface StagePathRecipe {
  widths?: number[];
  supports?: import("./road-engineering").RoadSupportSpan[];
  gaps?: [number, number][];
  presetId: string;
  points: Vec3[];
  size: Vec3;
  width: number;
  wallHeight?: number;
}
export interface StageObject {
  id: string;
  name: string;
  kind: "box" | "sphere" | "cylinder" | "character" | "ground" | "group";
  motionTransitions?: MotionTransition[];
  transform: Transform;
  size: Vec3;
  visible: boolean;
  collision: boolean;
  parentId?: string;
  assetId?: string;
  /** Provenance for objects authored by the terrain scatter brush, retained if the source is later deleted. */
  terrainScatter?: { sourceObjectId: string };
  /** Offline prefab used to place this asset with a landscape brush. */
  terrainCompanion?: string;
  stagePath?: StagePathRecipe;
  color?: string;
  keyframes: TransformKeyframe[];
  skeleton?: Skeleton;
  pose?: Record<string, Vec3>;
  poseKeyframes?: PoseKeyframe[];
  jointCurves?: import("./joint-curves").JointCurve[];
  ikConstraints?: IKConstraint[];
  binding?: Binding;
  action?: ActionReference;
  actionEvents?: CharacterActionEvent[];
}
export interface CameraKeyframe {
  /** Bank about the camera-local +Z axis in degrees. */
  rollDeg?: number;
  /** Recorded optical focus for this pose; missing values inherit the camera setting. */
  focus?: CameraFocus;
  timeUs: number;
  position: Vec3;
  target: Vec3;
  fov?: number;
  ease?: Ease;
}
export interface CameraMotion {
  type: "fixed" | "dolly" | "truck" | "orbit" | "keyframes";
  startUs: number;
  endUs: number;
  from?: Vec3;
  to?: Vec3;
  center?: Vec3;
  radius?: number;
  startAngle?: number;
  endAngle?: number;
  keyframes?: CameraKeyframe[];
}
export interface CameraFocus {
  mode: "off" | "center" | "distance" | "subject";
  distanceM: number;
  fStop: number;
  subjectId?: string;
}
export interface StageCamera {
  focus?: CameraFocus;
  id: string;
  name: string;
  position: Vec3;
  target: Vec3;
  fov: number;
  near: number;
  far: number;
  followObjectId?: string;
  motion: CameraMotion;
}
/** Camera-use intervals on the scene timeline, out exclusive. Legacy scenes concatenate these intervals. */
export type CutStyle = "balanced" | "fast" | "calm" | "reaction";
export interface MulticamEdition {
  id: string;
  name: string;
  style: CutStyle;
  segments: { startUs: number; endUs: number; cameraId: string }[];
}
export interface Shot {
  id: string;
  name: string;
  cameraId: string;
  inUs: number;
  outUs: number;
  speed: number;
  regionId?: string;
}
export interface Region {
  id: string;
  name: string;
  description: string;
  vertices: Vec2[];
  minY: number;
  maxY: number;
}
export const STAGE_LIGHT_TYPES = ["ambient", "directional", "point", "spot", "area"] as const;
export interface StageLight {
  id: string;
  name: string;
  type: (typeof STAGE_LIGHT_TYPES)[number];
  coneAngleDeg?: number;
  penumbra?: number;
  areaWidth?: number;
  areaHeight?: number;
  areaRollDeg?: number;
  position: Vec3;
  target: Vec3;
  intensity: number;
  color: string;
}
export type StageWeather = "clear" | "cloudy" | "overcast" | "rain" | "storm" | "snow" | "fog";
export interface StageAtmosphere {
  enabled: boolean;
  /** Initial solar hour. Playback advances this many solar hours per scene second. */
  hour: number;
  hoursPerSecond: number;
  weather: StageWeather;
  amount: number;
  windSpeed: number;
  windHeading: number;
  backdrop: "open" | "hills" | "city";
  wetness?: number;
  snowCover?: number;
  mist?: number;
}
export interface Environment {
  atmosphere?: StageAtmosphere;
  background: string;
  groundColor: string;
  groundVisible: boolean;
  groundSize: number;
}
export interface PlanningBeat {
  id: string;
  text: string;
  timeUs: number;
  regionId?: string;
}
export interface ProductionCard {
  id: string;
  kind: "world" | "character" | "place" | "shot" | "reference" | "task";
  title: string;
  notes: string;
  objectId?: string;
  shotId?: string;
  regionId?: string;
  referenceHash?: string;
  relatedIds?: string[];
  done?: boolean;
}
export interface Planning {
  cards?: ProductionCard[];
  goal: string;
  beats: PlanningBeat[];
  shotArrangement: string;
  regionId?: string;
}
export interface StageTask {
  id: string;
  title: string;
  description: string;
  regionId?: string;
  objectIds: string[];
  shotIds: string[];
}
export interface TaskReceipt {
  taskId: string;
  commandId: string;
  state: "succeeded" | "failed" | "cancelled";
  at: string;
  detail: string;
}
export interface ExportSettings {
  width: number;
  height: number;
  fps: number;
}
/** Frames on the edited program at the export FPS; start inclusive, end exclusive. */
export interface ProgramFrameRange {
  startFrame: number;
  endFrame: number;
}
export interface TakeSlate {
  sceneName: string;
  timeUs: number;
  shotId?: string;
  cameraId?: string;
  shotNames: string[];
  cast: string[];
  events: string[];
  framing: string[];
  movements: string[];
}
export interface ExportRecord {
  createdAt?: string;
  slate?: TakeSlate;
  jobId: string;
  sceneId: string;
  revision: number;
  state: "queued" | "rendering" | "succeeded" | "failed" | "cancelled";
  kind?: "preview" | "export";
  format?: "video" | "audio" | "package" | "reconstruction-bundle";
  progress?: number;
  outputDirectory?: string;
  outputFile?: string;
  missingCount?: number;
  range?: ProgramFrameRange;
  fps?: number;
  assetHash?: string;
  error?: string;
}
export interface Initialization {
  sceneId: string;
  revision: number;
  shotId?: string;
  frame?: number;
  timeUs: number;
}
/** Dialogue text and audio move together. The clock field is retained for legacy documents. */
export interface DialogueClip {
  partnerId?: string;
  id: string;
  objectId?: string;
  text: string;
  clock: "source" | "program";
  startUs: number;
  durationUs: number;
  audio?: { hash: string; durationUs: number; offsetUs: number; peaks: number[]; sourceMix?: true };
  gain: number;
  muted: boolean;
  spatial: boolean;
  refDistance: number;
  rolloff: number;
  wordAlignmentEnabled?: boolean;
  /** Keep individual word times tied to forced audio alignment until explicitly unlocked. */
  wordTimingLocked?: boolean;
  wordAlignment?: DialogueWordAlignment;
}
export interface DialogueWord {
  id: string; text: string; charStart: number; charEnd: number;
  startUs: number | null; endUs: number | null;
  /** Acoustic score is a review hint, not a calibrated probability. */
  score?: number; timing: "aligned" | "manual" | "missing";
}
export interface DialogueWordAlignment {
  text: string; audioHash?: string; audioOffsetUs: number; durationUs: number;
  method: "manual" | "ctc"; model?: string; words: DialogueWord[];
}
/** Stored media identity and exact source clock. Screen positions are normalized in planning drafts. */
export interface ReferenceSource {
  assetHash: string;
  name: string;
  durationUs: number;
  width: number;
  height: number;
  fps: number;
}
/** A shot-local editable set piece. Root coordinates use world metres; children use their parent's frame. */
export interface ReferenceSetObject {
  key: string;
  parent?: string;
  kind: "group" | "box" | "sphere" | "cylinder";
  name: string;
  position?: Vec3;
  rotation?: Vec3;
  size?: Vec3;
  color?: string;
  visible?: boolean;
  keys?: Array<Pick<TransformKeyframe, "timeUs" | "position" | "rotation" | "scale" | "visible" | "ease">>;
}
export interface ReferenceSetProp {
  kind: "chair" | "table" | "sofa" | "cabinet" | "bookcase" | "lamp" | "box";
  name: string;
  x: number;
  depth: "foreground" | "middle" | "background";
}
export interface ReferenceScreenPoint {
  x: number;
  y: number;
}
/** Film coordinates use width and height as units. Cropped joints may lie outside [0, 1]. */
export interface ReferenceImageTarget extends ReferenceScreenPoint {
  /** Distance along the camera's forward axis in metres, when authored or calibrated. */
  depthM?: number;
}
export const REFERENCE_JOINT_LANDMARKS = ["head", "headTop", ...(["left", "right"] as const).flatMap(side => [
  ...(["Hand", "LowerArm", "UpperArm", "Foot", "Shin", "Thigh"] as const).map(joint => `${side}${joint}` as const),
  ...(["Thumb", "Index", "Middle", "Ring", "Pinky"] as const).flatMap(finger =>
    (["3", "4"] as const).map(part => `${side}${finger}${part}` as const)),
])] as const;
export type ReferenceJointLandmark = typeof REFERENCE_JOINT_LANDMARKS[number];
/** Upper-body actions with a known shape that can supply a starting depth for film landmarks. */
export const REFERENCE_GESTURE_ASSETS = ["builtin.salute.v1", "builtin.offer-coffee.v1",
  "builtin.hand-to-heart.v1", "builtin.indicate-table.v1"] as const;
export interface ReferenceMotionSample {
  gesture?: { assetId: (typeof REFERENCE_GESTURE_ASSETS)[number]; phase: number };
  /** Observed timestamp in the original video, in microseconds. */
  timeUs: number;
  /** Horizontal orientation relative to the camera: 0 toward camera, +90 toward image right. */
  facingDeg?: number;
  /** Visibility switches at this sample. Leave absent for ordinary occlusion by geometry. */
  visible?: boolean;
  root?: ReferenceImageTarget & {
    /** Explicit world-space foot pivot in metres. Takes precedence over image-based placement. */
    position?: Vec3;
    /** Support surface in world Y metres when placing a performer from the image. */
    floorY?: number;
    height?: number;
    /** Visible sole and ground-point rows in the source frame, when both feet are visibly clear. */
    airborne?: { footY: number; groundY: number };
  };
  /** These points name the performer's own sides. Missing or occluded landmarks are absent. */
  joints?: Array<ReferenceImageTarget & { id: ReferenceJointLandmark }>;
}
export interface ReferenceActorMark {
  /** Optional identity colour shared across all shots of this film. */
  color?: string;
  name: string;
  x: number;
  y?: number;
  height?: number;
  posture?: "standing" | "seated";
  postureKeys?: Array<{ timeUs: number; posture: "standing" | "seated" }>;
  whiteModel?: {
    tier: WhiteModelTier;
    reason: string;
    /** Locomotion confirmed in the source, independently of apparent camera motion. */
    locomotion?: "walk" | "run" | "other";
    prompt?: string;
    samples?: ReferenceMotionSample[];
  };
}
export interface ReferencePrompt {
  /** Absolute, half-open interval in the original video. */
  startUs: number;
  endUs: number;
  text: string;
}
export interface ReferenceShotPlan {
  /** Explicit dressing, including the floor. Absent plans retain the automatic set. */
  setObjects?: ReferenceSetObject[];
  /** Camera poses in stage metres (Y up). Times are absolute source microseconds; FOV is vertical in degrees. */
  cameraKeys?: CameraKeyframe[];
  props?: ReferenceSetProp[];
  prompts?: ReferencePrompt[];
  startUs: number;
  endUs: number;
  name: string;
  framing: "wide" | "medium" | "close";
  movement: "fixed" | "push" | "pull" | "truckLeft" | "truckRight" | "panLeft" | "panRight";
  setting: "interior" | "exterior" | "unspecified";
  actors: ReferenceActorMark[];
  color?: string;
  notes?: string;
}
export interface ReferenceAudioSource {
  hash: string;
  durationUs: number;
  peaks: number[];
}
export interface ReferenceDialogueCue {
  startUs: number;
  endUs: number;
  text: string;
  speaker?: string;
}
export interface ReferenceSegment {
  shotId: string;
  sourceInUs: number;
  sourceOutUs: number;
  /** An alternate camera edit can cross several original reference cuts. */
  fractionIn?: number;
  fractionOut?: number;
}
export interface ReferenceVideo extends ReferenceSource {
  segments: ReferenceSegment[];
}
export type WhiteModelTier = "L0" | "L1" | "L2";
export interface ShotWhiteModelActor {
  objectId: string;
  tier: WhiteModelTier;
  reason?: string;
}
export interface ShotWhiteModelPrompt {
  /** Half-open scene-time interval within the owning shot. */
  startUs: number;
  endUs: number;
  text: string;
}
export interface ShotWhiteModel {
  shotId: string;
  actors: ShotWhiteModelActor[];
  prompts: ShotWhiteModelPrompt[];
}
export interface SceneDocument {
  referenceVideo?: ReferenceVideo;
  /** Absent only in legacy projects: shots then used a separate concatenated clock. */
  timelineMode?: "scene";
  sceneId: string;
  revision: number;
  name: string;
  objects: StageObject[];
  dialogue?: DialogueClip[];
  /** Deduplicated project geometry references; mesh arrays never enter event snapshots. */
  meshAssets?: StageMeshAsset[];
  cameras: StageCamera[];
  shots: Shot[];
  whiteModelShots?: ShotWhiteModel[];
  multicamEditions?: MulticamEdition[];
  regions: Region[];
  lights: StageLight[];
  environment: Environment;
  planning: Planning;
  tasks: StageTask[];
  receipts: TaskReceipt[];
  exports: ExportRecord[];
  exportSettings: ExportSettings;
  initialization?: Initialization;
}
export interface StageDocument {
  schemaVersion: 1;
  scenes: SceneDocument[];
}
/** JSON transports use null to remove optional fields; binding removal uses object.unbind. */
export type PrevisPatch<T> = {
  [K in keyof T]?: K extends "binding"
    ? T[K]
    : undefined extends T[K]
      ? T[K] | null
      : T[K];
};
/** Immutable geometry replacements made by one terrain brush gesture. */
export interface TerrainMeshReplacement {
  objectId: string; assetId: string; expectedHash: string;
  asset: StageMeshAsset; size: Vec3; transform: Transform;
}
export interface TerrainReplaceOperation {
  op: "terrain.replace";
  changes: TerrainMeshReplacement[];
  additions?: Array<{ object: StageObject; asset: StageMeshAsset }>;
  removals?: Array<{ objectId: string; assetId: string; expectedHash: string }>;
  scatter?: { additions: StageObject[]; removals: string[] };
  companions?: { additions: Array<{ object: StageObject; asset: StageMeshAsset }>; heights: Array<{ objectId: string; y: number }> };
}
export type PrevisOperation =
  | import("./timeline-edit").TimelineEditOperation
  | import("./object-transform").ObjectTransformOperation
  | import("./agent-pose").AgentPoseOperation
  | import("./joint-curves").JointCurveOperation
  | { op: "pose.ikConstraint.set"; objectId: string; constraint: IKConstraint }
  | { op: "pose.ikConstraint.delete"; objectId: string; constraintId: string }
  | { op: "multicam.store"; edition: MulticamEdition }
  | { op: "multicam.remove"; editionId: string }
  | { op: "timeline.unify" }
  | {
      op: "scene.create";
      name: string;
      sceneId?: string;
      afterSceneId?: string;
    }
  | { op: "scene.rename"; name: string }
  | { op: "scene.delete" }
  | { op: "scene.reorder"; sceneIds: string[] }
  | { op: "template.apply" }
  | { op: "scene.import"; scene: SceneDocument; mode?: "replace" | "append" }
  | { op: "mesh.add"; asset: StageMeshAsset }
  | { op: "mesh.delete"; assetId: string }
  | TerrainReplaceOperation
  | { op: "construction.grade"; ground: TerrainReplaceOperation; paths: PrevisOperation[] }
  | { op: "dialogue.add"; clip: DialogueClip }
  | { op: "dialogue.update"; clipId: string; patch: PrevisPatch<Omit<DialogueClip, "id">> }
  | { op: "dialogue.delete"; clipId: string }
  | { op: "object.add"; object: StageObject }
  | { op: "character.tier.set"; shotId: string; objectId: string; tier: WhiteModelTier }
  | { op: "character.reshape"; objectId: string; statureFactor?: number; buildFactor?: number }
  | {
      op: "object.update";
      objectId: string;
      patch: PrevisPatch<Omit<StageObject, "id">>;
    }
  | { op: "object.delete"; objectId: string }
  | { op: "object.duplicate"; objectId: string; newId?: string }
  | { op: "actionEvent.add"; objectId: string; event: CharacterActionEvent }
  | { op: "actionEvent.update"; objectId: string; eventId: string; patch: PrevisPatch<Omit<CharacterActionEvent, "id">> }
  | { op: "actionEvent.delete"; objectId: string; eventId: string }
  | { op: "actionEvent.bindWord"; objectId: string; eventId: string; clipId: string; wordId: string; anchor?: "start" | "center" | "end"; offsetUs?: number }
  | { op: "actionEvent.unbindWord"; objectId: string; eventId: string }
  | { op: "motion.replan"; request: MotionReplanRequest }
  | {
      op: "object.bind";
      objectId: string;
      characterId: string;
      jointId: string;
      offset: Transform;
    }
  | { op: "object.unbind"; objectId: string; timeUs: number }
  | { op: "camera.add"; camera: StageCamera }
  | {
      op: "camera.update";
      cameraId: string;
      patch: PrevisPatch<Omit<StageCamera, "id">>;
    }
  | { op: "camera.delete"; cameraId: string }
  | { op: "shot.add"; shot: Shot }
  | { op: "shot.update"; shotId: string; patch: PrevisPatch<Omit<Shot, "id">> }
  | { op: "shot.delete"; shotId: string }
  | { op: "shot.reorder"; shotIds: string[] }
  | { op: "region.add"; region: Region }
  | {
      op: "region.update";
      regionId: string;
      patch: PrevisPatch<Omit<Region, "id">>;
    }
  | { op: "region.duplicate"; regionId: string; newId?: string }
  | { op: "region.delete"; regionId: string }
  | { op: "light.add"; light: StageLight }
  | {
      op: "light.update";
      lightId: string;
      patch: PrevisPatch<Omit<StageLight, "id">>;
    }
  | { op: "light.delete"; lightId: string }
  | { op: "environment.set"; environment: Partial<Environment> }
  | { op: "planning.set"; planning: Planning }
  | { op: "production.card.put"; card: ProductionCard }
  | { op: "production.card.remove"; id: string }
  | { op: "task.add"; task: StageTask }
  | {
      op: "task.update";
      taskId: string;
      patch: PrevisPatch<Omit<StageTask, "id">>;
    }
  | { op: "task.delete"; taskId: string }
  | { op: "exportSettings.set"; settings: ExportSettings };
export interface EvaluatedJoint {
  id: string;
  parentId: string | null;
  position: Vec3;
  rotation: Vec3;
  world: Transform;
  radius: number;
}
export interface EvaluatedObject extends StageObject {
  whiteModelTier?: WhiteModelTier;
  world: Transform;
  worldMatrix: number[];
  joints: EvaluatedJoint[];
  ikConstraintSamples?: IKConstraintSample[];
}
export interface EvaluatedCamera extends StageCamera {
  /** Bank about the camera-local +Z axis in degrees. */
  rollDeg?: number;
  /** Optical-axis distance. Center autofocus reads the rendered depth buffer. */
  focusDistanceM?: number;
  position: Vec3;
  target: Vec3;
}
export interface EvaluatedScene {
  sceneId: string;
  revision: number;
  timeUs: number;
  objects: EvaluatedObject[];
  meshAssets?: StageMeshAsset[];
  cameras: EvaluatedCamera[];
  lights: StageLight[];
  environment: Environment;
}
export interface ProgramFrame extends EvaluatedScene {
  frame: number;
  shotId: string | null;
  camera: EvaluatedCamera;
  totalFrames: number;
}
/** A cut-program frame or an explicit scene-time sample. The two clocks are never combined. */
export interface PreviewSample {
  frame?: number;
  timeUs?: number;
  cameraId?: string;
  shotId?: string;
}
export interface Collision {
  characterId: string;
  part: string;
  objectId: string;
  objectName: string;
  depth: number;
  heldObjectId?: string;
}
export interface Diagnostics {
  sceneId: string;
  revision: number;
  timeUs: number;
  collisions: Collision[];
}
export interface ViewPose {
  /** Bank about the camera-local +Z axis in degrees. */
  rollDeg?: number;
  position: Vec3;
  target: Vec3;
  fov: number;
  aspect: number;
  near: number;
  far?: number;
}
