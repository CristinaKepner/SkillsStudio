import { cross, dot, normalize, sub } from "./math";
import { evaluatePreview, sceneShotAt } from "./evaluate";
import type { ExportSettings, ProgramFrameRange, SceneDocument, TakeSlate } from "./types";

/** Cast includes performers with cues in this interval and actors in the camera frame at the sample. */
function segmentSlate(scene: SceneDocument, timeUs: number, endUs: number, cameraId?: string): TakeSlate {
  const overlaps = (start: number, end: number) => start < endUs && end > timeUs;
  const shots = scene.shots.filter(
    (s) => overlaps(s.inUs, s.outUs) && (!cameraId || s.cameraId === cameraId),
  );
  const active = sceneShotAt(scene, timeUs);
  const camera = cameraId ?? active?.cameraId ?? shots[0]?.cameraId;
  const cameraIds = new Set(shots.map((s) => s.cameraId));
  if (camera) cameraIds.add(camera);
  const cast = new Set<string>(),
    events = new Set<string>(),
    framing = new Set<string>(),
    movements = new Set<string>();
  for (const clip of scene.dialogue ?? [])
    if (overlaps(clip.startUs, clip.startUs + clip.durationUs)) {
      if (clip.text) events.add(clip.text);
      const actor = scene.objects.find((o) => o.id === clip.objectId);
      if (actor) cast.add(actor.name);
    }
  for (const actor of scene.objects.filter((o) => o.kind === "character")) {
    for (const event of actor.actionEvents ?? [])
      if (overlaps(event.startUs, event.endUs)) {
        events.add(event.description);
        cast.add(actor.name);
      }
  }
  for (const beat of scene.planning.beats)
    if (beat.timeUs >= timeUs && beat.timeUs < endUs) events.add(beat.text);
  for (const id of cameraIds) {
    const at = Math.max(timeUs, shots.find((s) => s.cameraId === id)?.inUs ?? timeUs);
    const sample = evaluatePreview(scene, { timeUs: at, cameraId: id });
    const pose = sample.camera,
      axis = sub(pose.target, pose.position),
      forward = normalize(axis);
    const right = normalize(cross(forward, Math.abs(forward[1]) > 0.999 ? [0, 0, 1] : [0, 1, 0]));
    const up = cross(right, forward),
      halfFov = Math.tan((pose.fov * Math.PI) / 360);
    const height = 2 * Math.hypot(...axis) * halfFov;
    framing.add(height < 1.1 ? "close" : height < 2.5 ? "medium" : "wide");
    movements.add(pose.motion.type);
    const aspect = scene.exportSettings.width / scene.exportSettings.height;
    for (const actor of sample.objects.filter((o) => o.visible && o.kind === "character")) {
      if (
        actor.id === pose.followObjectId ||
        actor.joints.some((j) => {
          const v = sub(j.world.position, pose.position),
            depth = dot(v, forward);
          return (
            depth > pose.near &&
            depth < pose.far &&
            Math.abs(dot(v, right)) <= depth * halfFov * aspect &&
            Math.abs(dot(v, up)) <= depth * halfFov
          );
        })
      )
        cast.add(actor.name);
    }
  }
  return {
    sceneName: scene.name,
    timeUs,
    cameraId: camera,
    shotId: shots.find((s) => s.id === active?.id)?.id ?? shots[0]?.id,
    shotNames: shots.map((s) => s.name),
    events: [...events],
    cast: [...cast],
    framing: [...framing],
    movements: [...movements],
  };
}

export interface TakeSample {
  kind: "preview" | "export";
  settings: ExportSettings;
  range?: ProgramFrameRange;
  timeUs?: number;
  frame?: number;
  cameraId?: string;
  shotId?: string;
}
/** Always inspect the job snapshot. Legacy films can revisit non-contiguous scene intervals in any order. */
export function takeSlate(source: SceneDocument, sample: TakeSample): TakeSlate {
  const scene = { ...source, exportSettings: sample.settings };
  if (sample.kind === "preview") {
    const first = evaluatePreview(
      scene,
      sample.timeUs === undefined
        ? { frame: sample.frame ?? 0, cameraId: sample.cameraId }
        : { timeUs: sample.timeUs, cameraId: sample.cameraId },
    );
    return segmentSlate(
      scene,
      first.timeUs,
      first.timeUs + 1,
      scene.cameras.some((c) => c.id === first.camera.id) ? first.camera.id : undefined,
    );
  }
  const start = ((sample.range?.startFrame ?? 0) * 1e6) / sample.settings.fps;
  const end = ((sample.range?.endFrame ?? Infinity) * 1e6) / sample.settings.fps;
  const shot = scene.shots.find((s) => s.id === sample.shotId);
  if (shot || scene.timelineMode === "scene") {
    return segmentSlate(shot ? { ...scene, shots: [shot] } : scene, Math.round(start), end, shot?.cameraId);
  }
  let cursor = 0;
  const pieces: TakeSlate[] = [];
  for (const s of scene.shots) {
    const duration = (s.outUs - s.inUs) / s.speed,
      a = Math.max(start, cursor),
      b = Math.min(end, cursor + duration);
    if (b > a)
      pieces.push(
        segmentSlate(
          { ...scene, shots: [s] },
          Math.round(s.inUs + (a - cursor) * s.speed),
          s.inUs + (b - cursor) * s.speed,
          s.cameraId,
        ),
      );
    cursor += duration;
  }
  const first = pieces[0] ?? segmentSlate(scene, 0, 1);
  const merge = (key: "shotNames" | "events" | "cast" | "framing" | "movements") => [
    ...new Set(pieces.flatMap((p) => p[key])),
  ];
  return {
    ...first,
    shotNames: merge("shotNames"),
    events: merge("events"),
    cast: merge("cast"),
    framing: merge("framing"),
    movements: merge("movements"),
  };
}
