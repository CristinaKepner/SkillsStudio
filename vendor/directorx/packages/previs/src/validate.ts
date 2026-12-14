import { STAGE_WEATHER } from "./atmosphere";
import { resolveBlockingCues } from "./blocking-cues";
import type {
  Region,
  CameraFocus,
  CharacterActionEvent,
  SceneDocument,
  StageDocument,
  Transform,
  Vec2,
  Vec3,
} from "./types";
import { LIGHT_SHAPE } from "./lights";
import { STAGE_LIGHT_TYPES, MAX_CHARACTER_ACTION_EVENTS, MAX_POSITION_PATH_POINTS, MAX_STAGE_OBJECT_KEYS } from "./types";
import { effectiveCharacterSkeleton, getMotionAsset, isMotionCompatibleCharacter } from "./motion-library";
import { bezier } from "./motion-curves";
import { getPropAsset } from "./prop-library";
import { MAX_STAGE_PATH_POINTS, getStagePathPreset } from "./stage-path";
import { isStageMeshHash } from "./mesh-assets";
import { isWhiteModelTier } from "./white-model";
import { ikChain, ikJointDescendsFrom, MAX_IK_ANCHOR_KEYS, MAX_IK_CONSTRAINTS } from "./persistent-ik";
import { JOINT_CURVE_AXES, JOINT_CURVE_LAYERS, JOINT_CURVE_MODES } from "./joint-curves";

export class PrevisError extends Error {
  constructor(
    readonly reason: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(reason);
    this.name = "PrevisError";
  }
}
const fail = (reason: string, details: Record<string, unknown> = {}): never => {
  throw new PrevisError(reason, details);
};
export function ensure(
  condition: unknown,
  reason: string,
  details: Record<string, unknown> = {},
): asserts condition {
  if (!condition) fail(reason, details);
}
function text(v: unknown, label: string, max = 256): asserts v is string {
  ensure(
    typeof v === "string" && v.length <= max && v.trim().length > 0,
    "invalid-text",
    { field: label },
  );
}
function str(v: unknown, label: string, max = 8000): void {
  ensure(typeof v === "string" && v.length <= max, "invalid-text", {
    field: label,
  });
}
function num(
  v: unknown,
  label: string,
  min = -100_000,
  max = 100_000,
): asserts v is number {
  ensure(
    typeof v === "number" && Number.isFinite(v) && v >= min && v <= max,
    "invalid-number",
    { field: label },
  );
}
function time(v: unknown): void {
  num(v, "timeUs", 0, 86_400_000_000);
  ensure(Number.isSafeInteger(v), "noninteger-time");
}
function arr(v: unknown, label: string, max: number): asserts v is unknown[] {
  ensure(Array.isArray(v) && v.length <= max, "invalid-array", {
    field: label,
    max,
  });
}
function record(
  v: unknown,
  label: string,
): asserts v is Record<string, unknown> {
  ensure(v && typeof v === "object" && !Array.isArray(v), "invalid-object", {
    field: label,
  });
}
function known(v: object, fields: string[]): void {
  for (const key of Object.keys(v))
    ensure(fields.includes(key), "unknown-field", { field: key });
}
export function validateVec(v: unknown, label = "vector", heightLimit = 100_000): asserts v is Vec3 {
  arr(v, label, 3);
  ensure(v.length === 3, "invalid-vector", { field: label });
  v.forEach((x, axis) => axis === 1 ? num(x, label, -heightLimit, heightLimit) : num(x, label));
}
function transform(t: unknown): asserts t is Transform {
  record(t, "transform");
  validateVec(t.position);
  validateVec(t.rotation);
  validateVec(t.scale);
  if (t.shear !== undefined) validateVec(t.shear);
  ensure(
    t.scale.every((x) => x > 0.0001 && x < 1000),
    "invalid-scale",
  );
}
function bool(v: unknown): void {
  ensure(typeof v === "boolean", "invalid-boolean");
}
function unique(items: { id: string }[], label: string): void {
  const ids = new Set<string>();
  items.forEach((x) => {
    record(x, label);
    text(x.id, label, 128);
    ensure(!ids.has(x.id), "duplicate-id", { id: x.id });
    ids.add(x.id);
  });
}
function validateFocus(focus: CameraFocus, objects: ReadonlyMap<string, unknown>) {
  record(focus, "camera.focus");
  known(focus, ["mode", "distanceM", "fStop", "subjectId"]);
  ensure(["off", "center", "distance", "subject"].includes(focus.mode), "invalid-camera-focus-mode");
  num(focus.distanceM, "camera.focus.distanceM", .05, 100000);
  num(focus.fStop, "camera.focus.fStop", .7, 32);
  if (focus.mode === "subject") ensure(focus.subjectId && objects.has(focus.subjectId), "unknown-focus-target");
  else ensure(focus.subjectId === undefined, "unexpected-focus-target");
}
function ordered(keys: { timeUs: number }[]): void {
  let last = -1;
  for (const k of keys) {
    record(k, "keyframe");
    time(k.timeUs);
    ensure(k.timeUs > last, "keyframes-not-ordered");
    last = k.timeUs;
  }
}
function ease(v: unknown): void {
  ensure(
    v === undefined || ["linear", "smooth", "hold"].includes(v as string),
    "invalid-easing",
  );
}
export const orient = (a: Vec2, b: Vec2, c: Vec2): number =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export function pointOnSegment(p: Vec2, a: Vec2, b: Vec2): boolean {
  return (
    Math.abs(orient(a, b, p)) < 1e-8 &&
    p[0] >= Math.min(a[0], b[0]) - 1e-8 &&
    p[0] <= Math.max(a[0], b[0]) + 1e-8 &&
    p[1] >= Math.min(a[1], b[1]) - 1e-8 &&
    p[1] <= Math.max(a[1], b[1]) + 1e-8
  );
}
export function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o1 = orient(a, b, c),
    o2 = orient(a, b, d),
    o3 = orient(c, d, a),
    o4 = orient(c, d, b);
  return (
    (o1 * o2 < 0 && o3 * o4 < 0) ||
    pointOnSegment(a, c, d) ||
    pointOnSegment(b, c, d) ||
    pointOnSegment(c, a, b) ||
    pointOnSegment(d, a, b)
  );
}
export function polygonArea(vertices: Vec2[]): number {
  return (
    vertices.reduce((n, a, i) => {
      const b = vertices[(i + 1) % vertices.length]!;
      return n + a[0] * b[1] - b[0] * a[1];
    }, 0) / 2
  );
}
export function pointInPolygon(p: Vec2, vertices: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const a = vertices[j]!,
      b = vertices[i]!;
    if (pointOnSegment(p, a, b)) return true;
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
    )
      inside = !inside;
  }
  return inside;
}
export function validateRegion(r: Region): void {
  record(r, "region");
  known(r, ["id", "name", "description", "vertices", "minY", "maxY"]);
  text(r.id, "region.id", 128);
  text(r.name, "region.name");
  str(r.description, "region.description");
  arr(r.vertices, "vertices", 128);
  ensure(r.vertices.length >= 3, "polygon-too-small");
  for (const p of r.vertices) {
    arr(p, "vertex", 2);
    ensure(p.length === 2, "invalid-vertex");
    p.forEach((v) => num(v, "vertex"));
  }
  for (let i = 0; i < r.vertices.length; i++)
    for (let j = i + 1; j < r.vertices.length; j++)
      ensure(
        Math.hypot(
          r.vertices[i]![0] - r.vertices[j]![0],
          r.vertices[i]![1] - r.vertices[j]![1],
        ) > 1e-6,
        "duplicate-vertex",
      );
  for (let i = 0; i < r.vertices.length; i++)
    for (let j = i + 1; j < r.vertices.length; j++) {
      if (j === i + 1 || (i === 0 && j === r.vertices.length - 1)) continue;
      ensure(
        !segmentsIntersect(
          r.vertices[i]!,
          r.vertices[(i + 1) % r.vertices.length]!,
          r.vertices[j]!,
          r.vertices[(j + 1) % r.vertices.length]!,
        ),
        "self-intersecting-region",
      );
    }
  ensure(Math.abs(polygonArea(r.vertices)) > 1e-6, "zero-area-region");
  num(r.minY, "minY");
  num(r.maxY, "maxY");
  ensure(r.maxY - r.minY > 0.001, "inverted-region-height");
}
function color(v: unknown): void {
  ensure(typeof v === "string" && /^#[\da-f]{6}$/i.test(v), "invalid-color");
}

export function validateCharacterActionEvent(event: CharacterActionEvent): void {
  record(event, "actionEvent");
  known(event, ["id", "startUs", "endUs", "description", "motion", "apex"]);
  text(event.id, "actionEvent.id", 128);
  time(event.startUs);
  time(event.endUs);
  ensure(event.endUs > event.startUs, "invalid-action-event-window");
  text(event.description, "actionEvent.description", 2000);
  if (event.apex !== undefined) {
    record(event.apex, "actionEvent.apex"); known(event.apex, ["offsetUs", "binding"]);
    time(event.apex.offsetUs); ensure(event.apex.offsetUs < event.endUs - event.startUs, "apex-outside-action");
    if (event.apex.binding !== undefined) {
      const b = event.apex.binding;
      record(b, "apex.binding"); known(b, ["clipId", "wordId", "anchor", "offsetUs"]);
      text(b.clipId, "binding.clipId", 128); text(b.wordId, "binding.wordId", 128);
      ensure(["start", "center", "end"].includes(b.anchor), "invalid-word-anchor");
      ensure(Number.isSafeInteger(b.offsetUs) && Math.abs(b.offsetUs) <= 86_400_000_000, "invalid-word-offset");
    }
  }
  if (event.motion !== undefined) {
    record(event.motion, "actionEvent.motion");
    known(event.motion, ["assetId", "playback", "speed", "timeMap"]);
    text(event.motion.assetId, "motion.assetId", 128);
    ensure(getMotionAsset(event.motion.assetId), "unknown-motion-asset", { assetId: event.motion.assetId });
    ensure(event.motion.playback === "loop" || event.motion.playback === "stretch", "invalid-motion-playback");
    num(event.motion.speed, "motion.speed", 0.1, 4);
    if (event.motion.timeMap !== undefined) {
      arr(event.motion.timeMap, "motion.timeMap", 256);
      let end = 0;
      for (const c of event.motion.timeMap) {
        record(c, "motion.curve"); known(c, ["startUs", "endUs", "controls", "domain"]); time(c.startUs); time(c.endUs);
        if (c.domain !== undefined) {
          arr(c.domain, "motion.domain", 2); ensure(c.domain.length === 2, "invalid-motion-domain");
          c.domain.forEach(time); ensure(c.domain[0] <= c.startUs && c.domain[1] >= c.endUs, "invalid-motion-domain");
        }
        ensure(c.startUs >= end && c.endUs > c.startUs && c.endUs <= event.endUs - event.startUs, "invalid-motion-time-map");
        arr(c.controls, "motion.controls", 6); ensure(c.controls.length === 6, "invalid-motion-controls");
        c.controls.forEach((v, i) => { num(v, "motion.sourceTime", 0, 345_600_000_000); ensure(!i || v >= c.controls[i - 1]!, "nonmonotone-motion-map"); });
        end = c.endUs;
      }
    }
  }
}

function validateIKConstraints(objects: SceneDocument["objects"], byId: ReadonlyMap<string, SceneDocument["objects"][number]>): void {
  for (const object of objects) {
    if (object.ikConstraints === undefined) continue;
    ensure(object.kind === "character" && object.skeleton, "pose-needs-character", { objectId: object.id });
    arr(object.ikConstraints, "ikConstraints", MAX_IK_CONSTRAINTS);
    unique(object.ikConstraints, "ikConstraints");
    const joints = new Map(object.skeleton.joints.map(j => [j.id, j]));
    const rows = object.ikConstraints.map(constraint => {
      known(constraint, ["id", "endJointId", "startUs", "endUs", "target", "pole", "weight", "blendInUs", "blendOutUs"]);
      const chain = ikChain(joints, constraint.endJointId);
      ensure(chain, "ik-needs-two-bones", { endJointId: constraint.endJointId });
      time(constraint.startUs); time(constraint.endUs);
      const span = constraint.endUs - constraint.startUs;
      ensure(span > 0, "ik-empty-range");
      if (constraint.weight !== undefined) num(constraint.weight, "ik.weight", 0, 1);
      if (constraint.blendInUs !== undefined) time(constraint.blendInUs);
      if (constraint.blendOutUs !== undefined) time(constraint.blendOutUs);
      ensure((constraint.blendInUs ?? 0) + (constraint.blendOutUs ?? 0) <= span, "ik-blend-outside-range");
      const bones: string[] = [];
      for (const anchor of [constraint.target, constraint.pole]) {
        record(anchor, "ik.anchor");
        if (anchor.space === "BONE") {
          known(anchor, ["space", "jointId", "point", "keys"]);
          ensure(joints.has(anchor.jointId), "unknown-ik-anchor-joint", { jointId: anchor.jointId });
          ensure(!ikJointDescendsFrom(joints, anchor.jointId, chain.upper.id), "ik-anchor-driven-by-chain");
          bones.push(anchor.jointId);
        } else if (anchor.space === "OBJECT") {
          known(anchor, ["space", "objectId", "point", "keys"]);
          ensure(byId.has(anchor.objectId) && anchor.objectId !== object.id, "unknown-ik-anchor-object", { objectId: anchor.objectId });
          const binding = byId.get(anchor.objectId)?.binding;
          if (binding?.characterId === object.id) {
            ensure(!ikJointDescendsFrom(joints, binding.jointId, chain.upper.id), "ik-anchor-driven-by-chain");
            bones.push(binding.jointId);
          }
        } else {
          known(anchor, ["space", "point", "keys"]);
          ensure(anchor.space === "WORLD", "invalid-ik-anchor-space");
        }
        validateVec(anchor.point, "ik.anchor.point");
        if (anchor.keys !== undefined) {
          arr(anchor.keys, "ik.anchor.keys", MAX_IK_ANCHOR_KEYS);
          ordered(anchor.keys);
          for (const key of anchor.keys) {
            known(key, ["timeUs", "point", "ease"]);
            ensure(key.timeUs > constraint.startUs && key.timeUs <= constraint.endUs, "ik-anchor-key-outside-range");
            validateVec(key.point, "ik.anchor.key.point");
            ease(key.ease);
          }
        }
      }
      return { constraint, upper: chain.upper.id, bones };
    });
    for (const [i, a] of rows.entries()) for (const b of rows.slice(i + 1)) {
      if (a.constraint.endUs <= b.constraint.startUs || b.constraint.endUs <= a.constraint.startUs) continue;
      ensure(![b.upper, ...b.bones].some(id => ikJointDescendsFrom(joints, id, a.upper)) &&
        ![a.upper, ...a.bones].some(id => ikJointDescendsFrom(joints, id, b.upper)),
        "overlapping-ik-chains", { first: a.constraint.id, second: b.constraint.id });
    }
  }
  if (!objects.some(o => o.ikConstraints?.length)) return;
  const visited = new Set<string>(), visiting = new Set<string>();
  const check = (id: string) => {
    if (visited.has(id)) return;
    ensure(!visiting.has(id), "ik-object-cycle", { objectId: id });
    visiting.add(id);
    const object = byId.get(id)!;
    const parent = object.binding?.characterId ?? object.parentId;
    if (parent) check(parent);
    for (const constraint of object.ikConstraints ?? []) {
      for (const a of [constraint.target, constraint.pole]) {
        if (a.space === "OBJECT" && byId.get(a.objectId)?.binding?.characterId !== id) check(a.objectId);
      }
    }
    visiting.delete(id);
    visited.add(id);
  };
  for (const object of objects) check(object.id);
}

export function validateScene(s: SceneDocument): void {
  record(s, "scene");
  ensure(s.timelineMode === undefined || s.timelineMode === "scene", "invalid-timeline-mode");
  text(s.sceneId, "sceneId", 128);
  text(s.name, "scene.name");
  num(s.revision, "revision", 0, Number.MAX_SAFE_INTEGER);
  ensure(Number.isSafeInteger(s.revision), "invalid-revision");
  arr(s.objects, "objects", 4096);
  const meshIds = new Set<string>();
  if (s.meshAssets !== undefined) {
    arr(s.meshAssets, "meshAssets", 2048);
    for (const asset of s.meshAssets) {
      record(asset, "meshAsset");
      known(asset, ["id", "hash", "name", "source", "terrain"]);
      text(asset.id, "meshAsset.id", 128);
      text(asset.name, "meshAsset.name");
      ensure(isStageMeshHash(asset.hash), "invalid-mesh-hash");
      ensure(!meshIds.has(asset.id) && !getPropAsset(asset.id), "duplicate-mesh-id", { id: asset.id });
      if (asset.source !== undefined) str(asset.source, "meshAsset.source", 2048);
      if (asset.terrain !== undefined) {
        record(asset.terrain, "meshAsset.terrain");
        known(asset.terrain, ["kind", "groupId"]);
        ensure(asset.terrain.kind === "ground" || asset.terrain.kind === "water", "invalid-terrain-kind");
        text(asset.terrain.groupId, "terrain.groupId", 128);
      }
      meshIds.add(asset.id);
    }
  }
  arr(s.cameras, "cameras", 128);
  arr(s.shots, "shots", 512);
  arr(s.regions, "regions", 128);
  arr(s.lights, "lights", 64);
  arr(s.tasks, "tasks", 256);
  arr(s.receipts, "receipts", 1024);
  arr(s.exports, "exports", 1024);
  for (const [label, items] of [
    ["objects", s.objects],
    ["cameras", s.cameras],
    ["shots", s.shots],
    ["regions", s.regions],
    ["lights", s.lights],
    ["tasks", s.tasks],
  ] as const)
    unique(items, label);
  const objs = new Map(s.objects.map((x) => [x.id, x]));
  if (s.dialogue !== undefined) {
    arr(s.dialogue, "dialogue", 512);
    unique(s.dialogue, "dialogue");
    for (const clip of s.dialogue) {
      known(clip, ["id", "partnerId", "objectId", "text", "clock", "startUs", "durationUs", "audio", "gain", "muted", "spatial", "refDistance", "rolloff", "wordAlignmentEnabled", "wordTimingLocked", "wordAlignment"]);
      if (clip.partnerId !== undefined) ensure(clip.clock === "source" && clip.partnerId !== clip.objectId
        && objs.get(clip.partnerId)?.kind === "character" && objs.get(clip.objectId!)?.kind === "character", "invalid-dialogue-partner");
      str(clip.text, "dialogue.text", 8000);
      ensure(clip.clock === "source" || clip.clock === "program", "invalid-dialogue-clock");
      time(clip.startUs); time(clip.durationUs); time(clip.startUs + clip.durationUs);
      ensure(clip.durationUs > 0, "empty-dialogue");
      if (clip.objectId !== undefined) ensure(objs.has(clip.objectId), "unknown-dialogue-object");
      ensure(typeof clip.muted === "boolean" && typeof clip.spatial === "boolean", "invalid-dialogue-mode");
      ensure(!clip.spatial || !!clip.objectId, "spatial-dialogue-needs-object");
      num(clip.gain, "dialogue.gain", 0, 2);
      num(clip.refDistance, "dialogue.refDistance", 0.1, 1000);
      num(clip.rolloff, "dialogue.rolloff", 0, 10);
      if (clip.wordAlignmentEnabled !== undefined) bool(clip.wordAlignmentEnabled);
      if (clip.wordTimingLocked !== undefined) bool(clip.wordTimingLocked);
      if (clip.wordAlignment !== undefined) {
        const a = clip.wordAlignment;
        record(a, "wordAlignment"); known(a, ["text", "audioHash", "audioOffsetUs", "durationUs", "method", "model", "words"]);
        str(a.text, "wordAlignment.text", 8000); time(a.audioOffsetUs); time(a.durationUs);
        ensure(a.durationUs > 0 && ["manual", "ctc"].includes(a.method), "invalid-word-alignment");
        if (a.audioHash !== undefined) ensure(/^sha256:[0-9a-f]{64}$/.test(a.audioHash), "invalid-alignment-audio");
        if (a.model !== undefined) text(a.model, "alignment.model", 200);
        arr(a.words, "alignment.words", 2048); unique(a.words, "alignment.words");
        let charEnd = 0, previousEnd = 0;
        for (const word of a.words) {
          known(word, ["id", "text", "charStart", "charEnd", "startUs", "endUs", "score", "timing"]);
          text(word.text, "word.text", 8000);
          ensure(Number.isInteger(word.charStart) && Number.isInteger(word.charEnd) && word.charStart >= charEnd &&
            word.charEnd > word.charStart && word.charEnd <= a.text.length && a.text.slice(word.charStart, word.charEnd) === word.text, "invalid-word-span");
          charEnd = word.charEnd;
          ensure(["aligned", "manual", "missing"].includes(word.timing), "invalid-word-timing");
          ensure((word.startUs === null) === (word.endUs === null), "incomplete-word-range");
          if (word.startUs !== null && word.endUs !== null) {
            time(word.startUs); time(word.endUs);
            ensure(word.endUs > word.startUs && word.startUs >= previousEnd && word.endUs <= a.durationUs, "invalid-word-range");
            previousEnd = word.endUs;
          } else ensure(word.timing === "missing", "missing-word-range");
          if (word.score !== undefined) num(word.score, "word.score", 0, 1);
        }
      }
      if (clip.audio !== undefined) {
        known(clip.audio, ["hash", "durationUs", "offsetUs", "peaks", "sourceMix"]);
        ensure(clip.audio.sourceMix === undefined || clip.audio.sourceMix === true, "invalid-dialogue-source-mix");
        ensure(/^sha256:[0-9a-f]{64}$/.test(clip.audio.hash), "invalid-audio-hash");
        time(clip.audio.durationUs); time(clip.audio.offsetUs);
        ensure(clip.audio.durationUs > 0 && clip.audio.offsetUs + clip.durationUs <= clip.audio.durationUs, "dialogue-audio-range");
        arr(clip.audio.peaks, "dialogue.peaks", 256);
        clip.audio.peaks.forEach(peak => num(peak, "dialogue.peak", 0, 1));
      }
    }
  }
  const cameras = new Set(s.cameras.map((x) => x.id));
  const regions = new Set(s.regions.map((x) => x.id));
  const shots = new Set(s.shots.map((x) => x.id));
  const eventIds = new Set<string>();
  const region = (id: unknown) => {
    if (id !== undefined)
      ensure(typeof id === "string" && regions.has(id), "unknown-region", {
        id,
      });
  };
  for (const o of s.objects) {
    known(o, [
      "id",
      "name",
      "kind",
      "transform",
      "size",
      "visible",
      "collision",
      "parentId",
      "assetId",
      "terrainScatter",
      "terrainCompanion",
      "stagePath",
      "color",
      "keyframes",
      "skeleton",
      "pose",
      "poseKeyframes",
      "ikConstraints",
      "jointCurves",
      "binding",
      "action",
      "actionEvents",
      "motionTransitions",
    ]);
    text(o.name, "object.name");
    ensure(
      ["box", "sphere", "cylinder", "character", "ground", "group"].includes(
        o.kind,
      ),
      "invalid-object-kind",
    );
    transform(o.transform);
    validateVec(o.size);
    ensure(
      o.size.every((v) => v > 0.0001),
      "invalid-size",
    );
    bool(o.visible);
    bool(o.collision);
    if (o.assetId !== undefined) {
      text(o.assetId, "assetId");
      ensure(o.kind === "box" && (getPropAsset(o.assetId) || meshIds.has(o.assetId)), "unknown-mesh-asset", { assetId: o.assetId });
    }
    if (o.stagePath !== undefined) {
      const path = o.stagePath;
      record(path, "stagePath");
      known(path, ["presetId", "width", "wallHeight", "size", "points", "gaps","supports","widths"]);
      const preset = getStagePathPreset(path.presetId);
      ensure(preset && o.kind === "box" && o.assetId && meshIds.has(o.assetId), "invalid-stage-path");
      num(path.width, "stagePath.width", preset.kind === "wall" ? .1 : .5, preset.kind === "wall" ? 5 : 64);
      if (preset.kind === "wall") num(path.wallHeight, "stagePath.wallHeight", .2, 12);
      else ensure(path.wallHeight === undefined, "unexpected-stage-path-height");
      validateVec(path.size, "stagePath.size");
      ensure(path.size.every(v => v > .0001), "invalid-stage-path-size");
      arr(path.points, "stagePath.points", MAX_STAGE_PATH_POINTS);
      ensure(path.points.length >= 2, "invalid-stage-path-points");
      if(path.widths!==undefined) {
        arr(path.widths,"road.widths",MAX_STAGE_PATH_POINTS);
        ensure(preset.kind==="road" && path.widths.length===path.points.length,"invalid-road-width-profile");
        path.widths.forEach(w=>num(w,"road.width",.5,64));
      }
      if(path.supports!==undefined) {
        ensure(preset.kind==="road","supports-require-road");arr(path.supports,"road.supports",512);
        let count=0;
        for(const span of path.supports) {
          record(span,"road.support");known(span,["kind","stations"]);
          ensure(span.kind==="bridge"||span.kind==="wall","invalid-road-support");
          arr(span.stations,"road.stations",1026);
          ensure(span.stations.length>=2,"invalid-road-stations");
          let previous=-1;
          for(const row of span.stations) {
            ensure(Array.isArray(row)&&row.length===4,"invalid-road-station");
            num(row[0],"station.control",0,path.points.length-1);
            ensure(row[0]>previous,"unordered-road-station");previous=row[0];
            row.slice(1).forEach(v=>num(v,"station.drop",-100000,100000));
          }
          count+=span.stations.length;
        }
        ensure(count<=3072,"road-support-budget");
      }
      if (path.gaps !== undefined) {
        arr(path.gaps,"stagePath.gaps",512);
        let end = -1;
        for (const gap of path.gaps) {
          ensure(Array.isArray(gap) && gap.length===2,"invalid-path-gap");
          num(gap[0],"gap.start",0,path.points.length-1); num(gap[1],"gap.end",0,path.points.length-1);
          ensure(gap[0]>end && gap[1]>gap[0],"invalid-path-gap"); end=gap[1];
        }
      }
      for (const p of path.points) validateVec(p, "stagePath.point");
    }
    if (o.terrainCompanion !== undefined) {
      text(o.terrainCompanion, "terrainCompanion", 128);
      ensure(o.kind === "box" && o.assetId !== undefined, "invalid-terrain-companion");
    }
    if (o.terrainScatter !== undefined) {
      record(o.terrainScatter, "terrainScatter"); known(o.terrainScatter, ["sourceObjectId"]);
      text(o.terrainScatter.sourceObjectId, "terrainScatter.sourceObjectId", 128);
      ensure(o.kind === "box" && o.assetId !== undefined, "invalid-terrain-scatter-object");
    }
    if (o.color !== undefined) color(o.color);
    if (o.actionEvents !== undefined) {
      ensure(o.kind === "character", "action-events-need-character");
      arr(o.actionEvents, "actionEvents", MAX_CHARACTER_ACTION_EVENTS);
      for (const event of o.actionEvents) {
        validateCharacterActionEvent(event);
        ensure(!eventIds.has(event.id), "duplicate-action-event-id", { id: event.id });
        eventIds.add(event.id);
      }
      const motions = o.actionEvents.filter(event => event.motion).sort((a, b) => a.startUs - b.startUs);
      if (motions.length) ensure(isMotionCompatibleCharacter(o), "incompatible-motion-skeleton", { objectId: o.id });
      for (let i = 1; i < motions.length; i++)
        ensure(motions[i]!.startUs >= motions[i - 1]!.endUs, "overlapping-character-motions", { objectId: o.id });
    }
    if (o.motionTransitions !== undefined) {
      ensure(isMotionCompatibleCharacter(o), "incompatible-motion-skeleton");
      arr(o.motionTransitions, "motionTransitions", 256);
      const joints = new Set(effectiveCharacterSkeleton(o)!.joints.map(j => j.id));
      let end = 0;
      for (const t of o.motionTransitions) {
        record(t, "motionTransition"); known(t, ["id", "startUs", "endUs", "eventIds", "joints"]);
        text(t.id, "transition.id", 128); time(t.startUs); time(t.endUs);
        ensure(t.startUs >= end && t.endUs > t.startUs && t.endUs - t.startUs <= 30_000_000, "invalid-motion-transition");
        arr(t.eventIds, "transition.events", 64);
        t.eventIds.forEach(id => ensure(o.actionEvents?.some(e => e.id === id && e.motion), "unknown-transition-event"));
        record(t.joints, "transition.joints");
        ensure(Object.keys(t.joints).length === joints.size, "invalid-transition-joints");
        for (const [id, j] of Object.entries(t.joints)) {
          ensure(joints.has(id), "unknown-transition-joint"); record(j, "transition.joint"); known(j, ["position", "quaternion"]);
          for (const [key, count] of [["position", 3], ["quaternion", 4]] as const) {
            arr(j[key], "transition.channel", count); ensure(j[key].length === count, "invalid-transition-channel");
            j[key].forEach(c => { arr(c, "transition.controls", 6); ensure(c.length === 6, "invalid-transition-controls"); c.forEach(v => num(v, "transition.control", -100, 100)); });
          }
          for (let k = 0; k <= 20; k++) ensure(Math.hypot(...j.quaternion.map(c => bezier(c, k / 20))) > .2, "invalid-transition-quaternion");
        }
        end = t.endUs;
      }
    }
    arr(o.keyframes, "keyframes", MAX_STAGE_OBJECT_KEYS);
    ordered(o.keyframes);
    for (const k of o.keyframes) {
      if (k.blocking !== undefined) {
        const b = k.blocking;
        record(b, "blocking"); known(b, ["id", "gait", "mood", "lookAt", "lookCamera", "holdUs", "cue", "seat"]); text(b.id, "blocking.id", 128);
        ensure(o.kind === "character" && !!k.position, "blocking-needs-character-position");
        if (b.gait !== undefined) ensure(["sneak", "stroll", "walk", "brisk", "run"].includes(b.gait), "invalid-blocking-gait");
        if (b.mood !== undefined) ensure(["alert", "relaxed", "dejected"].includes(b.mood), "invalid-blocking-mood");
        if (b.lookAt !== undefined) ensure(b.lookAt !== o.id && objs.has(b.lookAt) && !b.lookCamera, "invalid-blocking-look-target");
        if (b.lookCamera !== undefined) ensure(cameras.has(b.lookCamera), "invalid-blocking-camera");
        if (b.holdUs !== undefined) {
          time(b.holdUs); time(k.timeUs + b.holdUs);
          const next = o.keyframes.find(other => other.position && other.timeUs > k.timeUs);
          ensure(!next || k.timeUs + b.holdUs < next.timeUs, "blocking-hold-overlaps-next-arrival");
        }
        if (b.seat !== undefined) {
          record(b.seat, "blocking.seat"); known(b.seat, ["height", "heading"]);
          num(b.seat.height, "blocking.seat.height", .2, 1); num(b.seat.heading, "blocking.seat.heading", -10, 10);
        }
        if (b.cue !== undefined) {
          record(b.cue, "blocking.cue"); known(b.cue, ["actorId", "nodeId", "delayUs"]);
          text(b.cue.actorId, "blocking.cue.actorId", 128); text(b.cue.nodeId, "blocking.cue.nodeId", 128); time(b.cue.delayUs);
        }
      }
      if (k.position) validateVec(k.position);
      if (k.positionPath !== undefined) {
        ensure(k.position !== undefined, "position-path-without-position");
        validateVec(k.position!);
        arr(k.positionPath, "positionPath", MAX_POSITION_PATH_POINTS);
        for (const point of k.positionPath) validateVec(point, "positionPath.point");
      }
      if (k.positionContact !== undefined) {
        ensure(k.position !== undefined, "position-contact-without-position");
        record(k.positionContact, "positionContact");
        validateVec(k.positionContact.point, "positionContact.point");
        if (k.positionContact.normal !== undefined) {
          validateVec(k.positionContact.normal, "positionContact.normal");
          ensure(Math.abs(Math.hypot(...k.positionContact.normal) - 1) < 1e-5, "position-contact-normal-not-unit");
        }
        if (k.positionContact.path !== undefined) {
          arr(k.positionContact.path, "positionContact.path", MAX_POSITION_PATH_POINTS);
          ensure(k.positionContact.path.length === (k.positionPath?.length ?? 0), "position-contact-path-length");
          for (const point of k.positionContact.path) validateVec(point, "positionContact.path.point");
        }
      }
      if (k.rotation) validateVec(k.rotation);
      if (k.scale) {
        validateVec(k.scale);
        ensure(
          k.scale.every((v) => v > 0.0001),
          "invalid-scale",
        );
      }
      if (k.visible !== undefined) bool(k.visible);
      ease(k.ease);
    }
    if (o.parentId !== undefined) {
      ensure(objs.has(o.parentId), "unknown-parent", { id: o.parentId });
      ensure(!o.binding, "bound-object-parent");
    }
    if (o.kind === "character") {
      record(o.skeleton, "skeleton");
      text(o.skeleton.type, "skeleton.type");
      num(o.skeleton.version, "skeleton.version", 1, 100);
      arr(o.skeleton.joints, "joints", 128);
      unique(o.skeleton.joints, "joints");
      ensure(o.skeleton.joints.length >= 1, "empty-skeleton");
      const js = new Map(o.skeleton.joints.map((j) => [j.id, j]));
      for (const j of o.skeleton.joints) {
        validateVec(j.position);
        validateVec(j.axis);
        ensure(Math.hypot(...j.axis) > 0.0001, "invalid-joint-axis");
        validateVec(j.rotation);
        num(j.radius, "joint.radius", 0, 2);
        if (j.parentId !== null)
          ensure(js.has(j.parentId), "unknown-joint-parent");
        const seen = new Set<string>();
        let p: typeof j | undefined = j;
        while (p) {
          ensure(!seen.has(p.id), "skeleton-cycle");
          seen.add(p.id);
          p = p.parentId ? js.get(p.parentId) : undefined;
        }
      }
      const pose = (p: unknown) => {
        record(p, "pose");
        for (const [id, v] of Object.entries(p)) {
          ensure(js.has(id), "unknown-joint", { id });
          validateVec(v);
        }
      };
      pose(o.pose ?? {});
      arr(o.poseKeyframes ?? [], "poseKeyframes", MAX_STAGE_OBJECT_KEYS);
      ordered(o.poseKeyframes ?? []);
      for (const k of o.poseKeyframes ?? []) {
        pose(k.pose);
        ease(k.ease);
      }
      if (o.jointCurves !== undefined) {
        arr(o.jointCurves, "jointCurves", js.size * JOINT_CURVE_AXES.length * JOINT_CURVE_LAYERS.length);
        const channels = new Set<string>();
        for (const curve of o.jointCurves) {
          record(curve, "jointCurve");
          known(curve, ["jointId", "axis", "layer", "keys"]);
          ensure(js.has(curve.jointId), "unknown-joint-curve-joint", { jointId: curve.jointId });
          ensure(JOINT_CURVE_AXES.includes(curve.axis) && JOINT_CURVE_LAYERS.includes(curve.layer),
            "invalid-joint-curve-channel");
          const channel = JSON.stringify([curve.jointId, curve.axis, curve.layer]);
          ensure(!channels.has(channel), "duplicate-joint-curve-channel");
          channels.add(channel);
          arr(curve.keys, "jointCurve.keys", MAX_STAGE_OBJECT_KEYS);
          ensure(curve.keys.length > 0, "empty-joint-curve");
          ordered(curve.keys);
          for (const key of curve.keys) {
            known(key, ["timeUs", "value", "interpolation", "inSlope", "outSlope"]);
            ensure(JOINT_CURVE_MODES.includes(key.interpolation), "invalid-joint-curve-interpolation");
            num(key.value, "jointCurve.value");
            if (key.inSlope !== undefined) num(key.inSlope, "jointCurve.inSlope");
            if (key.outSlope !== undefined) num(key.outSlope, "jointCurve.outSlope");
          }
        }
      }
    } else
      ensure(
        !o.skeleton && !o.poseKeyframes && !o.pose && o.jointCurves === undefined,
        "pose-needs-character",
      );
    if (o.binding !== undefined) {
      ensure(
        o.kind !== "character" && o.kind !== "group",
        "invalid-bound-object",
      );
      record(o.binding, "binding");
      const c = objs.get(o.binding.characterId);
      ensure(
        c?.kind === "character" &&
          c.skeleton?.joints.some((j) => j.id === o.binding!.jointId),
        "unknown-binding-joint",
      );
      transform(o.binding.offset);
      ensure(!o.keyframes.length, "bound-object-keyframes");
    }
    if (o.action) {
      record(o.action, "action");
      text(o.action.assetId, "action.assetId");
      text(o.action.sourceSkeleton, "action.sourceSkeleton");
      time(o.action.inUs);
      time(o.action.outUs);
      ensure(o.action.outUs > o.action.inUs, "invalid-action-window");
      record(o.action.retargetMap, "retargetMap");
    }
    const seen = new Set<string>();
    let current: typeof o | undefined = o;
    while (current) {
      ensure(!seen.has(current.id), "object-cycle");
      seen.add(current.id);
      current = objs.get(
        current.binding?.characterId ?? current.parentId ?? "",
      );
    }
  }
  validateIKConstraints(s.objects, objs);
  resolveBlockingCues(s);
  for (const c of s.cameras) {
    known(c, [
      "focus",
      "id",
      "name",
      "position",
      "target",
      "fov",
      "near",
      "far",
      "followObjectId",
      "motion",
    ]);
    text(c.name, "camera.name");
    validateVec(c.position, "camera.position", Infinity);
    validateVec(c.target, "camera.target", Infinity);
    num(c.fov, "fov", 5, 150);
    num(c.near, "near", 0.005, 10);
    num(c.far, "far", 1, Infinity);
    ensure(c.far > c.near, "invalid-clipping");
    if (c.focus !== undefined) validateFocus(c.focus, objs);
    if (c.followObjectId !== undefined)
      ensure(objs.has(c.followObjectId), "unknown-follow-target");
    record(c.motion, "motion");
    ensure(
      ["fixed", "dolly", "truck", "orbit", "keyframes"].includes(c.motion.type),
      "invalid-motion",
    );
    time(c.motion.startUs);
    time(c.motion.endUs);
    ensure(c.motion.endUs >= c.motion.startUs, "invalid-motion-window");
    for (const k of ["from", "to", "center"] as const)
      if (c.motion[k]) validateVec(c.motion[k], "camera.motion." + k, Infinity);
    if (c.motion.radius !== undefined)
      num(c.motion.radius, "radius", 0.01, 10_000);
    for (const k of ["startAngle", "endAngle"] as const)
      if (c.motion[k] !== undefined) num(c.motion[k], k);
    arr(c.motion.keyframes ?? [], "camera.keyframes", 2048);
    ordered(c.motion.keyframes ?? []);
    for (const k of c.motion.keyframes ?? []) {
      validateVec(k.position, "camera.key.position", Infinity);
      validateVec(k.target, "camera.key.target", Infinity);
      if (k.fov !== undefined) num(k.fov, "fov", 5, 150);
      if (k.rollDeg !== undefined) num(k.rollDeg, "camera.key.rollDeg", -180, 180);
      if (k.focus !== undefined) validateFocus(k.focus, objs);
      ease(k.ease);
    }
  }
  if (s.referenceVideo !== undefined) {
    const ref = s.referenceVideo;
    record(ref, "referenceVideo");
    known(ref, ["assetHash", "name", "durationUs", "width", "height", "fps", "segments"]);
    ensure(isStageMeshHash(ref.assetHash), "invalid-reference-video-hash");
    text(ref.name, "referenceVideo.name", 512);
    time(ref.durationUs);
    ensure(ref.durationUs > 0, "empty-reference-video");
    for (const dim of [ref.width, ref.height]) {
      num(dim, "referenceVideo.dimension", 1, 65536);
      ensure(Number.isInteger(dim), "noninteger-reference-dimension");
    }
    num(ref.fps, "referenceVideo.fps", 0.001, 1000);
    arr(ref.segments, "referenceVideo.segments", 8192);
    const shotIds = new Set(s.shots.map(shot => shot.id));
    const lastEnd = new Map<string, number>();
    for (const segment of ref.segments) {
      record(segment, "referenceVideo.segment");
      known(segment, ["shotId", "sourceInUs", "sourceOutUs", "fractionIn", "fractionOut"]);
      ensure(shotIds.has(segment.shotId), "unknown-reference-shot");
      time(segment.sourceInUs); time(segment.sourceOutUs);
      ensure(segment.sourceInUs < segment.sourceOutUs && segment.sourceOutUs <= ref.durationUs, "invalid-reference-source-range");
      const start = segment.fractionIn ?? 0, end = segment.fractionOut ?? 1;
      num(start, "referenceVideo.fractionIn", 0, 1); num(end, "referenceVideo.fractionOut", 0, 1);
      ensure(start >= (lastEnd.get(segment.shotId) ?? 0) && end > start, "invalid-reference-shot-range");
      lastEnd.set(segment.shotId, end);
    }
  }
  if (s.multicamEditions !== undefined) {
    arr(s.multicamEditions, "multicam.editions", 32); unique(s.multicamEditions, "multicam.editions");
    for (const edition of s.multicamEditions) {
      known(edition, ["id", "name", "style", "segments"]); text(edition.name, "multicam.name", 128);
      ensure(["balanced", "fast", "calm", "reaction"].includes(edition.style), "invalid-multicam-style");
      arr(edition.segments, "multicam.segments", 512); ensure(edition.segments.length, "empty-multicam-edition");
      let end = 0;
      for (const segment of edition.segments) {
        known(segment, ["startUs", "endUs", "cameraId"]); time(segment.startUs); time(segment.endUs); text(segment.cameraId, "multicam.camera", 128);
        ensure(segment.startUs === end && segment.endUs > end, "invalid-multicam-segment"); end = segment.endUs;
      }
    }
  }
  for (const shot of s.shots) {
    known(shot, [
      "id",
      "name",
      "cameraId",
      "inUs",
      "outUs",
      "speed",
      "regionId",
    ]);
    text(shot.name, "shot.name");
    ensure(cameras.has(shot.cameraId), "unknown-camera", { id: shot.cameraId });
    time(shot.inUs);
    time(shot.outUs);
    ensure(shot.outUs > shot.inUs, "invalid-shot-window");
    num(shot.speed, "speed", 0.05, 20);
    region(shot.regionId);
  }
  if (s.whiteModelShots !== undefined) {
    arr(s.whiteModelShots, "whiteModelShots", 512);
    const shots = new Map(s.shots.map(shot => [shot.id, shot]));
    const seenShots = new Set<string>();
    for (const entry of s.whiteModelShots) {
      record(entry, "whiteModelShot");
      known(entry, ["shotId", "actors", "prompts"]);
      const shot = shots.get(entry.shotId);
      ensure(shot && !seenShots.has(entry.shotId), "invalid-white-model-shot", { shotId: entry.shotId });
      seenShots.add(entry.shotId);
      arr(entry.actors, "whiteModelShot.actors", 4096);
      const seenActors = new Set<string>();
      for (const actor of entry.actors) {
        record(actor, "whiteModelActor");
        known(actor, ["objectId", "tier", "reason"]);
        ensure(objs.get(actor.objectId)?.kind === "character" && !seenActors.has(actor.objectId),
          "invalid-white-model-actor", { objectId: actor.objectId });
        seenActors.add(actor.objectId);
        ensure(isWhiteModelTier(actor.tier), "invalid-white-model-tier");
        if (actor.reason !== undefined) text(actor.reason, "whiteModelActor.reason", 2000);
      }
      arr(entry.prompts, "whiteModelShot.prompts", 256);
      let previousEnd = shot.inUs;
      for (const prompt of entry.prompts) {
        record(prompt, "whiteModelPrompt");
        known(prompt, ["startUs", "endUs", "text"]);
        time(prompt.startUs);
        time(prompt.endUs);
        ensure(previousEnd <= prompt.startUs && prompt.startUs < prompt.endUs && prompt.endUs <= shot.outUs,
          "invalid-white-model-prompt-range", { shotId: shot.id });
        previousEnd = prompt.endUs;
        text(prompt.text, "whiteModelPrompt.text", 8000);
      }
    }
  }
  s.regions.forEach(validateRegion);
  for (const l of s.lights) {
    known(l, [
      "id",
      "name",
      "type",
      "position",
      "target",
      "intensity",
      "color",
      ...Object.keys(LIGHT_SHAPE),
    ]);
    text(l.name, "light.name");
    ensure(
      STAGE_LIGHT_TYPES.includes(l.type),
      "invalid-light-type",
    );
    validateVec(l.position);
    validateVec(l.target);
    num(l.intensity, "intensity", 0, 100);
    color(l.color);
    for (const key of Object.keys(LIGHT_SHAPE) as (keyof typeof LIGHT_SHAPE)[]) {
      if (l[key] !== undefined) num(l[key], "light." + key, LIGHT_SHAPE[key].min, LIGHT_SHAPE[key].max);
    }
  }
  record(s.environment, "environment");
  color(s.environment.background);
  color(s.environment.groundColor);
  bool(s.environment.groundVisible);
  num(s.environment.groundSize, "groundSize", 0.1, 10_000);
  const atmosphere = s.environment.atmosphere;
  if (atmosphere !== undefined) {
    record(atmosphere, "atmosphere");
    known(atmosphere, ["enabled", "hour", "hoursPerSecond", "weather", "amount", "windSpeed", "windHeading", "backdrop", "wetness", "snowCover", "mist"]);
    bool(atmosphere.enabled);
    num(atmosphere.hour, "hour", 0, 24);
    num(atmosphere.hoursPerSecond, "hoursPerSecond", 0, 24);
    ensure(STAGE_WEATHER.includes(atmosphere.weather), "invalid-weather");
    ensure(["open", "hills", "city"].includes(atmosphere.backdrop), "invalid-backdrop");
    num(atmosphere.amount, "amount", 0, 1);
    num(atmosphere.windSpeed, "windSpeed", 0, 30);
    num(atmosphere.windHeading, "windHeading", 0, 360);
    for (const key of ["wetness", "snowCover", "mist"] as const)
      if (atmosphere[key] !== undefined) num(atmosphere[key], key, 0, 1);
  }
  record(s.planning, "planning");
  str(s.planning.goal, "goal");
  str(s.planning.shotArrangement, "shotArrangement");
  region(s.planning.regionId);
  if (s.planning.cards !== undefined) {
    arr(s.planning.cards, "production.cards", 512);
    unique(s.planning.cards, "production.card");
    for (const card of s.planning.cards) {
      known(card, ["id", "kind", "title", "notes", "objectId", "shotId", "regionId", "referenceHash", "relatedIds", "done"]);
      ensure(["world", "character", "place", "shot", "reference", "task"].includes(card.kind), "invalid-card-kind");
      text(card.title, "card.title"); str(card.notes, "card.notes");
      for (const link of [card.objectId, card.shotId, card.regionId]) if (link !== undefined) text(link, "card.link", 128);
      if (card.referenceHash !== undefined) ensure(isStageMeshHash(card.referenceHash), "invalid-reference-hash");
      if (card.done !== undefined) bool(card.done);
      if (card.relatedIds !== undefined) {
        arr(card.relatedIds, "card.relatedIds", 512);
        for (const id of card.relatedIds) { text(id, "relatedCard", 128); ensure(id !== card.id, "self-card-link"); }
      }
    }
  }
  arr(s.planning.beats, "beats", 512);
  unique(s.planning.beats, "beats");
  for (const b of s.planning.beats) {
    str(b.text, "beat.text");
    time(b.timeUs);
    region(b.regionId);
  }
  for (const t of s.tasks) {
    known(t, [
      "id",
      "title",
      "description",
      "regionId",
      "objectIds",
      "shotIds",
    ]);
    text(t.title, "task.title");
    str(t.description, "task.description");
    region(t.regionId);
    arr(t.objectIds, "task.objects", 500);
    arr(t.shotIds, "task.shots", 512);
    for (const id of t.objectIds) ensure(objs.has(id), "unknown-task-object");
    for (const id of t.shotIds) ensure(shots.has(id), "unknown-task-shot");
  }
  for (const r of s.receipts) {
    record(r, "receipt");
    text(r.taskId, "taskId");
    text(r.commandId, "commandId");
    ensure(
      ["succeeded", "failed", "cancelled"].includes(r.state),
      "invalid-receipt-state",
    );
    str(r.detail, "receipt.detail");
    text(r.at, "receipt.at");
  }
  for (const r of s.exports) {
    record(r, "export");
    text(r.jobId, "jobId");
    ensure(r.sceneId === s.sceneId, "foreign-export");
    num(r.revision, "export.revision", 0, Number.MAX_SAFE_INTEGER);
    ensure(
      ["queued", "rendering", "succeeded", "failed", "cancelled"].includes(
        r.state,
      ),
      "invalid-export-state",
    );
  }
  record(s.exportSettings, "exportSettings");
  const e = s.exportSettings;
  for (const n of [e.width, e.height]) {
    num(n, "dimension", 16, 3840);
    ensure(
      Number.isInteger(n) && n % 2 === 0,
      "even-export-dimension-required",
    );
  }
  num(e.fps, "fps", 1, 60);
  ensure(Number.isInteger(e.fps), "integer-fps-required");
  if (s.initialization) {
    record(s.initialization, "initialization");
    text(s.initialization.sceneId, "initialization.sceneId");
    num(
      s.initialization.revision,
      "initialization.revision",
      0,
      Number.MAX_SAFE_INTEGER,
    );
    time(s.initialization.timeUs);
    if (s.initialization.frame !== undefined)
      num(
        s.initialization.frame,
        "initialization.frame",
        0,
        Number.MAX_SAFE_INTEGER,
      );
  }
}
/** Size and finite-number checks run before detailed validation, bounding untrusted agent input. */
export function validateStage(value: unknown): asserts value is StageDocument {
  const seen = new Set<object>();
  let budget = 0;
  const walk = (v: unknown, depth: number) => {
    ensure(depth < 32, "document-too-deep");
    if (typeof v === "number") ensure(Number.isFinite(v), "nonfinite-number");
    if (v && typeof v === "object") {
      ensure(!seen.has(v as object), "cyclic-document");
      seen.add(v as object);
      for (const [k, x] of Object.entries(v)) {
        ensure(
          !["__proto__", "constructor", "prototype"].includes(k),
          "unsafe-property",
        );
        budget += k.length;
        walk(x, depth + 1);
      }
      seen.delete(v as object);
    } else if (typeof v === "string") budget += v.length;
    ensure(budget < 2_000_000, "document-too-large");
  };
  walk(value, 0);
  record(value, "stage");
  ensure(value.schemaVersion === 1, "unsupported-schema");
  arr(value.scenes, "scenes", 64);
  const ids = new Set<string>();
  for (const s of value.scenes as SceneDocument[]) {
    validateScene(s);
    ensure(!ids.has(s.sceneId), "duplicate-scene-id");
    ids.add(s.sceneId);
  }
  ensure(JSON.stringify(value).length <= 2_000_000, "document-too-large");
}
