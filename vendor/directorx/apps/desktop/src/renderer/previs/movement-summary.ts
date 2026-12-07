import { evaluateScene, type SceneDocument, type StageObject, type Vec3 } from "@dx/previs";

export interface MovementNode {
  /** Zero is the start; subsequent nodes are Point 1, Point 2, … */
  index: number;
  timeUs: number;
  /** An implicit time-zero start can be sought, but cannot be deleted or retimed. */
  authored: boolean;
}
export interface MovementSegment {
  index: number;
  fromIndex: number;
  toIndex: number;
  startUs: number;
  endUs: number;
  durationUs: number;
  distanceMeters: number;
  drawn: boolean;
  hold: boolean;
  /** Discontinuous jumps are not presented as walking distance. */
  jumpDistanceMeters: number;
  approximate: boolean;
}
export interface MovementSummary {
  nodes: MovementNode[];
  segments: MovementSegment[];
  segmentCount: number;
  distanceMeters: number;
  durationUs: number;
  approximate: boolean;
  bound: boolean;
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => a.map((value, axis) => value + (b[axis]! - value) * t) as Vec3;
const transformed = (point: Vec3, matrix: number[]): Vec3 => [
  matrix[0]! * point[0] + matrix[4]! * point[1] + matrix[8]! * point[2] + matrix[12]!,
  matrix[1]! * point[0] + matrix[5]! * point[1] + matrix[9]! * point[2] + matrix[13]!,
  matrix[2]! * point[0] + matrix[6]! * point[1] + matrix[10]! * point[2] + matrix[14]!,
];

/** Build a cumulative arc-length table once, rather than rescanning a long stroke per sample. */
function route(points: Vec3[]) {
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) cumulative.push(cumulative[i - 1]! + distance(points[i - 1]!, points[i]!));
  const length = cumulative.at(-1)!;
  return {
    ratios: cumulative.map(value => length ? value / length : 0),
    sample(t: number): Vec3 {
      if (t <= 0 || length < 1e-10) return points[0]!;
      if (t >= 1) return points.at(-1)!;
      const target = t * length;
      let low = 1, high = points.length - 1;
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (cumulative[middle]! < target) low = middle + 1; else high = middle;
      }
      const span = cumulative[low]! - cumulative[low - 1]!;
      return mix(points[low - 1]!, points[low]!, span ? (target - cumulative[low - 1]!) / span : 0);
    },
  };
}
function inverseSmooth(value: number) {
  let low = 0, high = 1;
  for (let i = 0; i < 28; i++) {
    const middle = (low + high) / 2;
    if (middle * middle * (3 - 2 * middle) < value) low = middle; else high = middle;
  }
  return (low + high) / 2;
}

/** Read-only authored movement: exact for fixed ancestry, sampled world length for animated ancestry.
 * Callers should memoize by scene/object, not by the moving playhead. No coordinates leave this model. */
export function movementSummary(scene: SceneDocument, object: StageObject): MovementSummary {
  const summary: MovementSummary = { nodes: [], segments: [], segmentCount: 0, distanceMeters: 0, durationUs: 0, approximate: false, bound: !!object.binding };
  // A bound prop's position keys are ignored by the evaluator; do not invent an independent route.
  if (object.binding) return summary;
  const authored = object.keyframes.filter(key => key.position).slice().sort((a, b) => a.timeUs - b.timeUs);
  if (!authored.length) return summary;
  const implicit = authored[0]!.timeUs > 0;
  const keys = implicit ? [{ timeUs: 0, position: object.transform.position }, ...authored] : authored;
  summary.nodes = keys.map((key, index) => ({ index, timeUs: key.timeUs, authored: !implicit || index !== 0 }));

  // Only ancestors and binding dependencies can affect the object's root world position.
  // Evaluating this small projection avoids repeatedly traversing unrelated actors and strokes.
  const dependencies = new Map<string, StageObject>();
  const collect = (id?: string) => {
    if (!id || dependencies.has(id)) return;
    const parent = scene.objects.find(item => item.id === id);
    if (!parent) return;
    dependencies.set(id, parent);
    collect(parent.binding?.characterId ?? parent.parentId);
  };
  collect(object.parentId);
  const ancestors = [...dependencies.values()];
  const dynamic = ancestors.some(parent => parent.keyframes.some(key => key.timeUs > 0 && (key.position || key.rotation || key.scale))
    || parent.poseKeyframes?.some(key => key.timeUs > 0));
  const parentScene: SceneDocument = { ...scene, objects: ancestors, cameras: [], lights: [] };
  const matrices = new Map<number, number[]>();
  const parentMatrix = (timeUs: number) => {
    const time = dynamic ? Math.round(timeUs) : 0;
    let matrix = matrices.get(time);
    if (!matrix) {
      matrix = evaluateScene(parentScene, time).objects.find(item => item.id === object.parentId)!.worldMatrix;
      matrices.set(time, matrix);
    }
    return matrix;
  };
  const world = (point: Vec3, timeUs: number) => object.parentId ? transformed(point, parentMatrix(timeUs)) : point;
  const ancestorKeys = ancestors.flatMap(parent => [...parent.keyframes, ...(parent.poseKeyframes ?? [])]);
  const jumps = new Set(ancestorKeys.filter(key => key.ease === "hold").map(key => key.timeUs));

  for (let index = 1; index < keys.length; index++) {
    const start = keys[index - 1]!, end = keys[index]!;
    const points = [start.position!, ...(end.positionPath ?? []), end.position!];
    const segment: MovementSegment = { index, fromIndex: index - 1, toIndex: index,
      startUs: start.timeUs, endUs: end.timeUs, durationUs: end.timeUs - start.timeUs,
      distanceMeters: 0, drawn: !!end.positionPath?.length, hold: end.ease === "hold", jumpDistanceMeters: 0, approximate: dynamic };
    if (!dynamic) {
      if (segment.hold) segment.jumpDistanceMeters = distance(world(start.position!, start.timeUs), world(end.position!, end.timeUs));
      else for (let i = 1; i < points.length; i++) segment.distanceMeters += distance(world(points[i - 1]!, start.timeUs), world(points[i]!, end.timeUs));
    } else {
      const curve = route(points);
      const count = Math.min(256, Math.max(16, Math.ceil(segment.durationUs * scene.exportSettings.fps / 1e6)));
      const times = new Set<number>(Array.from({ length: count + 1 }, (_, i) => Math.round(start.timeUs + segment.durationUs * i / count)));
      // Include authored corners and ancestor change boundaries, even for long spans.
      if (!segment.hold) for (const ratio of curve.ratios) times.add(Math.round(start.timeUs + segment.durationUs * (end.ease === "smooth" ? inverseSmooth(ratio) : ratio)));
      for (const key of ancestorKeys) if (key.timeUs > start.timeUs && key.timeUs <= end.timeUs) {
        times.add(key.timeUs);
        if (jumps.has(key.timeUs)) times.add(Math.max(start.timeUs, key.timeUs - 1));
      }
      let previous: Vec3 | undefined, previousTime = start.timeUs;
      for (const time of [...times].sort((a, b) => a - b)) {
        const t = segment.durationUs ? (time - start.timeUs) / segment.durationUs : 1;
        const point = world(segment.hold ? start.position! : curve.sample(end.ease === "smooth" ? t * t * (3 - 2 * t) : t), time);
        if (previous) {
          const delta = distance(previous, point);
          if (jumps.has(time) && previousTime === time - 1) segment.jumpDistanceMeters += delta;
          else segment.distanceMeters += delta;
        }
        previous = point; previousTime = time;
      }
      if (segment.hold) segment.jumpDistanceMeters += distance(world(start.position!, end.timeUs), world(end.position!, end.timeUs));
    }
    summary.segments.push(segment);
    summary.distanceMeters += segment.distanceMeters;
    summary.durationUs += segment.durationUs;
    summary.approximate ||= segment.approximate;
  }
  summary.segmentCount = summary.segments.length;
  return summary;
}
