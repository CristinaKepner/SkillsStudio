import { defaultReferenceSet, placeReferenceSet } from "./reference-set";
import { assignNewCharacterColors } from "./character-colors";
import { createCamera, createObject, createScene, newPrevisId } from "./defaults";
import { createPropObject, listPropAssets } from "./prop-library";
import { isStageMeshHash } from "./mesh-assets";
import { evaluateCamera, sceneShotAt } from "./evaluate";
import { distance, normalize, sub } from "./math";
import { applyReferencePerformances, referencePostureAt, referenceRootPosition, type ReferencePerformance } from "./reference-performance";
import type {
  DialogueClip, ReferenceAudioSource, ReferenceDialogueCue, ReferenceMotionSample, ReferenceSetProp, ReferenceSegment,
  ReferenceShotPlan, ReferenceSource, ReferenceVideo, SceneDocument, Shot, ShotWhiteModel, StageCamera, StageObject, TransformKeyframe, Vec3,
} from "./types";
import { ensure, validateScene, validateVec } from "./validate";
import { MAX_STAGE_OBJECT_KEYS, REFERENCE_GESTURE_ASSETS, REFERENCE_JOINT_LANDMARKS } from "./types";

const framing = {
  wide: { fov: 48, height: 0.42, center: 0.92 },
  medium: { fov: 37, height: 0.86, center: 1.16 },
  close: { fov: 29, height: 1.8, center: 1.48 },
};

/** Regular editable geometry. Each piece is only visible on the shot it dresses. */
function addSetPiece(scene: SceneDocument, name: string, position: Vec3, size: Vec3, color: string, shot: Shot) {
  const object = createObject("box", name);
  object.transform.position = position;
  object.size = size;
  object.color = color;
  object.visible = false;
  object.keyframes = [{ timeUs: shot.inUs, visible: true }, { timeUs: shot.outUs, visible: false }];
  scene.objects.push(object);
}

const libraryProps = { table: "Trestle table", cabinet: "Hall cabinet", bookcase: "Bookcase", lamp: "Pendant light" } as const;
const propIdsByName = new Map(listPropAssets().map(asset => [asset.nameEn, asset.id]));
const depthFactors = { foreground: .67, middle: 1, background: 1.47 } as const;

function placeReferenceProp(scene: SceneDocument, prop: ReferenceSetProp, plan: ReferenceShotPlan, shot: Shot, camera: StageCamera, aspect: number) {
  ensure(Object.hasOwn(depthFactors, prop.depth) && Number.isFinite(prop.x) && prop.x >= 0 && prop.x <= 1, "invalid-reference-prop-position");
  const lens = framing[plan.framing], factor = depthFactors[prop.depth];
  const frameHeight = 1.8 / lens.height;
  const x = (prop.x - .5) * frameHeight * factor * aspect;
  const z = (1 - factor) * frameHeight / (2 * Math.tan(lens.fov * Math.PI / 360));
  let root: StageObject;
  if (prop.kind === "chair" || prop.kind === "sofa") {
    root = createObject("group", prop.name);
    const sofa = prop.kind === "sofa", w = sofa ? 1.9 : .5, d = sofa ? .8 : .5;
    const part = (name: string, size: Vec3, offset: Vec3) => {
      const piece = createObject("box", name);
      piece.parentId = root.id;
      piece.transform.position = offset;
      piece.size = size;
      scene.objects.push(piece);
    };
    part("Seat", [w, sofa ? .34 : .08, d], [0, sofa ? .32 : .44, 0]);
    part("Back", [w, .53, .1], [0, .69, -d/2+.05]);
    if (sofa) {
      for (const side of [-1,1]) part("Arm", [.13,.3,d], [side*(w/2-.065),.52,0]);
      part("Base", [w-.14,.16,d-.14], [0,.08,0]);
    } else {
      for (const a of [-1,1]) for (const b of [-1,1]) part("Leg", [.055,.4,.055],[a*.2,.2,b*.2]);
    }
  } else if (prop.kind === "box") {
    root = createObject("box", prop.name);
    root.size = [.7,.55,.6];
    root.transform.position[1] = root.size[1]/2;
  } else {
    const asset = propIdsByName.get(libraryProps[prop.kind]);
    ensure(asset, "unknown-reference-prop");
    root = createPropObject(asset, prop.name);
    if (prop.kind === "lamp") root.transform.position[1] = 2.5;
  }
  root.visible = false;
  root.transform.position[0] = x;
  root.transform.position[2] = z;
  if (plan.cameraKeys?.length) {
    // Props are marked in the middle reference image. Resolve their horizontal screen coordinate
    // at the chosen depth while leaving the asset at its authored floor or hanging height.
    const view = evaluateCamera(camera, (shot.inUs + shot.outUs) / 2);
    const forward = normalize(sub(view.target, view.position));
    const horizontal = Math.hypot(forward[0], forward[2]);
    const rightX = horizontal ? -forward[2] / horizontal : 1;
    const rightZ = horizontal ? forward[0] / horizontal : 0;
    const depth = distance(view.position, view.target) * factor;
    const dy = root.transform.position[1] - view.position[1];
    const travel = horizontal ? (depth - dy * forward[1]) / horizontal : 0;
    const side = (2 * prop.x - 1) * depth * Math.tan(view.fov * Math.PI / 360) * aspect;
    root.transform.position[0] = view.position[0] + rightZ * travel + rightX * side;
    root.transform.position[2] = view.position[2] - rightX * travel + rightZ * side;
  }
  root.keyframes = [{ timeUs: shot.inUs, visible: true },{ timeUs: shot.outUs, visible: false }];
  scene.objects.push(root);
}

export function createReferenceShotCamera(plan: ReferenceShotPlan, start: number, end: number) {
  const lens = framing[plan.framing];
  const camera = createCamera(plan.name);
  if (plan.cameraKeys !== undefined) {
    const keys = plan.cameraKeys;
    ensure(Array.isArray(keys) && keys.length > 0 && keys.length <= 2048, "invalid-reference-camera-track");
    let previous = -1;
    const remapped = keys.map(key => {
      ensure(key && Number.isSafeInteger(key.timeUs) && key.timeUs > previous &&
        key.timeUs >= plan.startUs && key.timeUs <= plan.endUs, "invalid-reference-camera-time");
      validateVec(key.position, "camera.position");
      validateVec(key.target, "camera.target");
      ensure(key.position.some((v, axis) => v !== key.target[axis]), "invalid-reference-camera-target");
      previous = key.timeUs;
      return { ...structuredClone(key), timeUs: start + key.timeUs - plan.startUs };
    });
    const first = remapped[0]!;
    camera.position = [...first.position];
    camera.target = [...first.target];
    camera.fov = first.fov ?? lens.fov;
    camera.motion = { type: "keyframes", startUs: start, endUs: end, keyframes: remapped };
    return camera;
  }
  const screenHeight = 1.8 / lens.height;
  const distance = screenHeight / (2 * Math.tan(lens.fov * Math.PI / 360));
  camera.position = [0, lens.center, distance];
  camera.target = [0, lens.center, 0];
  camera.fov = lens.fov;
  camera.motion = { type: "fixed", startUs: start, endUs: end };
  if (plan.movement !== "fixed") {
    const lateral = plan.movement === "truckLeft" ? -1 : plan.movement === "truckRight" ? 1 : 0;
    const deltaZ = plan.movement === "push" ? -distance * .2 : plan.movement === "pull" ? distance * .2 : 0;
    const dx = lateral * screenHeight * .25;
    const pan = plan.movement === "panLeft" ? -1 : plan.movement === "panRight" ? 1 : 0;
    const aimX = dx + pan * screenHeight * .35;
    // The sampled composition is the middle of the proposed motion.
    camera.motion = {
      type: "keyframes", startUs: start, endUs: end,
      keyframes: [-.5, .5].map((factor, index) => ({
        timeUs: index ? end : start,
        position: [dx === 0 ? 0 : factor * dx, lens.center, distance + factor * deltaZ],
        target: [aimX === 0 ? 0 : factor * aimX, lens.center, 0],
        fov: lens.fov,
      })),
    };
  }
  return camera;
}

const normalized = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1;
const landmarkIds = new Set<string>(REFERENCE_JOINT_LANDMARKS);

function samplesInShot(samples: ReferenceMotionSample[] | undefined, plan: ReferenceShotPlan): ReferenceMotionSample[] {
  ensure((samples?.length ?? 0) <= MAX_STAGE_OBJECT_KEYS, "reference-motion-sample-limit",
    { shot: plan.name, limit: MAX_STAGE_OBJECT_KEYS, samples: samples?.length });
  const observed = new Map<number, ReferenceMotionSample>();
  for (const sample of samples ?? []) {
    if (!Number.isSafeInteger(sample.timeUs) || sample.timeUs < plan.startUs || sample.timeUs >= plan.endUs || observed.has(sample.timeUs)) continue;
    const root = sample.root;
    const joints = sample.joints?.filter(p => landmarkIds.has(p.id) && Number.isFinite(p.x) && Number.isFinite(p.y))
      .map(({ id, x, y, depthM }) => ({ id, x, y, ...(Number.isFinite(depthM) && depthM! > 0 ? { depthM } : {}) }));
    observed.set(sample.timeUs, {
      timeUs: sample.timeUs,
      ...(Number.isFinite(sample.facingDeg) ? { facingDeg: sample.facingDeg } : {}),
      ...(typeof sample.visible === "boolean" ? { visible: sample.visible } : {}),
      ...(sample.gesture && REFERENCE_GESTURE_ASSETS.includes(sample.gesture.assetId) && normalized(sample.gesture.phase)
        ? { gesture: sample.gesture } : {}),
      ...(root && Number.isFinite(root.x) && Number.isFinite(root.y) && (root.height === undefined
        || (root.height > 0 && root.height <= 10)) ? { root: {
          x: root.x, y: root.y, height: root.height,
          ...(Array.isArray(root.position) && root.position.length === 3 && root.position.every(Number.isFinite) ? {position: root.position} : {}),
          ...(Number.isFinite(root.floorY) ? {floorY: root.floorY} : {}),
          ...(Number.isFinite(root.depthM) && root.depthM! > 0 ? { depthM: root.depthM } : {}),
          ...(root.airborne && normalized(root.airborne.footY) && normalized(root.airborne.groundY) && root.airborne.groundY > root.airborne.footY
            ? { airborne: root.airborne } : {}),
        } } : {}),
      ...(joints?.length ? { joints } : {}),
    });
  }
  return [...observed.values()].sort((a, b) => a.timeUs - b.timeUs);
}

function writeActorPath({mark, actor, samples, camera, shot, referenceStartUs}: ReferencePerformance, aspect: number) {
  const initialPosture = referencePostureAt(mark, referenceStartUs);
  const start = referenceRootPosition(camera, (shot.inUs + shot.outUs) / 2,
    { x: mark.x, y: mark.y ?? .5, height: mark.height }, aspect, initialPosture === "seated");
  const locomotion = mark.whiteModel?.locomotion;
  let route = samples.flatMap(({timeUs, root}) => {
    if (!root) return [];
    const explicitPlacement = root.position !== undefined || root.floorY !== undefined;
    const seated = referencePostureAt(mark, timeUs) === "seated";
    if (!explicitPlacement && ((!locomotion && root.depthM === undefined) || seated)) return [];
    const at = shot.inUs + timeUs - referenceStartUs;
    const point = locomotion === "other" ? root : { ...root, airborne: undefined };
    return [{ timeUs: at, position: referenceRootPosition(camera, at, point, aspect, seated) }];
  });
  const origin = route[0]?.position;
  if (!samples.some(sample => sample.root?.depthM !== undefined || sample.root?.position !== undefined || sample.root?.floorY !== undefined)
    && (!origin || !route.some(point => distance(point.position, origin) > .08))) route = [];
  let heading = actor.transform.rotation[1];
  const initial = route[0]?.position ?? start;
  const alongPath = locomotion === "walk" || locomotion === "run";
  function facing(a: Vec3, b: Vec3) {
    const dx = b[0] - a[0], dz = b[2] - a[2];
    if (alongPath && Math.hypot(dx, dz) > .018) heading = Math.atan2(dx, dz);
    return [0, heading, 0] as Vec3;
  }
  const initialRotation = facing(initial, route[1]?.position ?? initial);
  const stance = (posture: string | undefined) => posture === "seated" ? { blocking: { id: newPrevisId(), seat: { height: .48, heading } } } : {};
  if (!actor.keyframes.length) actor.transform.position = [...initial];
  const firstKey: TransformKeyframe = { timeUs: shot.inUs, position: initial, rotation: initialRotation, visible: samples[0]?.visible ?? true, ease: "hold", ...stance(initialPosture) };
  const keys = new Map<number, TransformKeyframe>([[shot.inUs, firstKey]]);
  const points = new Map(route.map(point => [point.timeUs, { ...point, posture: undefined as string | undefined }]));
  for (const key of (mark.postureKeys ?? []).slice(0, 16)) {
    const at = shot.inUs + key.timeUs - referenceStartUs;
    if (!Number.isSafeInteger(at) || at <= shot.inUs || at >= shot.outUs || (key.posture !== "standing" && key.posture !== "seated")) continue;
    points.set(at, { timeUs: at, position: route.findLast(point => point.timeUs <= at)?.position ?? initial, posture: key.posture });
  }
  const ordered = [...points.values()].filter(point => point.timeUs > shot.inUs).sort((a, b) => a.timeUs - b.timeUs);
  ordered.forEach((point, i) => {
    keys.set(point.timeUs, { timeUs: point.timeUs, position: point.position, rotation: facing(point.position, ordered[i + 1]?.position ?? point.position),
      ease: point.posture ? "hold" : "linear", ...stance(point.posture),
    });
  });
  const firstFacing = samples.find(sample => sample.facingDeg !== undefined);
  if (firstFacing) {
    // Inferred travel direction yields to observed facing, even when the actor walks backwards.
    const from = shot.inUs + firstFacing.timeUs - referenceStartUs;
    for (const key of keys.values()) if (key.timeUs >= from) delete key.rotation;
  }
  for (const sample of samples) {
    if (sample.facingDeg === undefined && sample.visible === undefined) continue;
    const timeUs = shot.inUs + sample.timeUs - referenceStartUs;
    const key = keys.get(timeUs) ?? { timeUs, ease: "linear" };
    if (sample.visible !== undefined) key.visible = sample.visible;
    if (sample.facingDeg !== undefined) {
      const lens = evaluateCamera(camera, timeUs);
      const angle = Math.atan2(lens.position[0] - lens.target[0], lens.position[2] - lens.target[2]);
      key.rotation = [0, angle + sample.facingDeg * Math.PI / 180, 0];
      if (key.blocking?.seat) key.blocking.seat.heading = key.rotation[1];
    }
    keys.set(timeUs, key);
  }
  actor.keyframes.push(...[...keys.values()].sort((a, b) => a.timeUs - b.timeUs));
}

function addCast(
  scene: SceneDocument, cast: Map<string, StageObject>, plan: ReferenceShotPlan, shot: Shot, camera: StageCamera,
  aspect: number, smartWhiteModel: boolean,
): ReferencePerformance[] {
  const visible = new Set<string>();
  const entries: ReferencePerformance[] = [];
  for (const mark of plan.actors) {
    const name = mark.name.trim();
    ensure(name && !visible.has(name) && name.length <= 256, "invalid-reference-actor-name");
    visible.add(name);
    ensure(normalized(mark.x) && normalized(mark.y ?? .5), "invalid-reference-actor-placement");
    if (mark.height !== undefined) ensure(Number.isFinite(mark.height) && mark.height > 0 && mark.height <= 10, "invalid-reference-actor-height");
    ensure(mark.posture === undefined || mark.posture === "standing" || mark.posture === "seated", "invalid-reference-actor-posture");
    let actor = cast.get(name);
    if (!actor) {
      actor = createObject("character", name);
      actor.visible = false;
      cast.set(name, actor);
      scene.objects.push(actor);
    }
    if (mark.color !== undefined) {
      ensure(/^#[0-9a-f]{6}$/i.test(mark.color), "invalid-reference-actor-color");
      actor.color ??= mark.color;
    }
    const entry: ReferencePerformance = {
      actor, mark, shot, camera, referenceStartUs: plan.startUs, samples: samplesInShot(mark.whiteModel?.samples, plan),
      tier: smartWhiteModel ? mark.whiteModel?.tier ?? "L0" : "L2",
    };
    entries.push(entry);
    writeActorPath(entry, aspect);
  }
  for (const [name, actor] of cast) {
    if (!visible.has(name) && actor.keyframes.findLast(key => key.visible !== undefined)?.visible) {
      actor.keyframes.push({ timeUs: shot.inUs, visible: false });
    }
  }
  return entries;
}

function shotPrompts(plan: ReferenceShotPlan, shot: Shot): ShotWhiteModel["prompts"] {
  const notes = plan.notes?.trim() || "";
  const actions = plan.actors.map(({name, posture, whiteModel}) => {
    if (whiteModel?.prompt?.trim()) return `${name}: ${whiteModel.prompt.trim()}`;
    if (whiteModel?.locomotion === "walk" || whiteModel?.locomotion === "run") return `${name} ${whiteModel.locomotion}s.`;
    return posture ? `${name} is ${posture}.` : "";
  }).filter(Boolean);
  const places = [plan.setting === "unspecified" ? "" : `${plan.setting} setting`,
    plan.props?.map(prop => prop.name).join(", "),
    plan.actors.length ? `Cast: ${plan.actors.map(actor => actor.name).join(", ")}` : ""].filter(Boolean);
  const cameraMotion = { fixed: "static camera", push: "camera pushes in", pull: "camera pulls back", truckLeft: "camera trucks left",
    truckRight: "camera trucks right", panLeft: "camera pans left", panRight: "camera pans right" }[plan.movement];
  const fallback = [`${plan.framing} shot, ${cameraMotion}.`, ...places.map(place => `${place}.`), notes, ...actions].filter(Boolean).join(" ").slice(0, 2000);
  const result: ShotWhiteModel["prompts"] = [];
  let previousEnd = plan.startUs;
  function append(start: number, end: number, text: string) {
    if (end <= start) return;
    result.push({ startUs: shot.inUs + start - plan.startUs, endUs: shot.inUs + end - plan.startUs, text });
  }
  const rows = (plan.prompts ?? []).slice(0, 16).filter(row => Number.isSafeInteger(row.startUs)
    && Number.isSafeInteger(row.endUs) && row.endUs > row.startUs && row.text.trim());
  for (const row of rows.sort((a, b) => a.startUs - b.startUs)) {
    const start = Math.max(previousEnd, row.startUs), end = Math.min(plan.endUs, row.endUs);
    if (end <= start) continue;
    append(previousEnd, start, fallback);
    append(start, end, row.text.trim().slice(0, 2000));
    previousEnd = end;
  }
  append(previousEnd, plan.endUs, fallback);
  return result;
}

function assembleDialogue(
  cues: ReferenceDialogueCue[], plans: ReferenceShotPlan[], shots: Shot[], cast: Map<string, StageObject>, durationUs: number, audio?: ReferenceAudioSource,
): DialogueClip[] {
  if (audio) {
    ensure(isStageMeshHash(audio.hash) && Number.isSafeInteger(audio.durationUs) && audio.durationUs > 0
      && audio.durationUs <= 86_400_000_000 && Array.isArray(audio.peaks) && audio.peaks.length <= 256
      && audio.peaks.every(p => Number.isFinite(p) && p >= 0 && p <= 1), "invalid-reference-audio");
  }
  const clips: DialogueClip[] = [];
  for (const cue of cues) {
    ensure(Number.isSafeInteger(cue.startUs) && Number.isSafeInteger(cue.endUs) && cue.startUs >= 0
      && cue.endUs <= durationUs && cue.endUs > cue.startUs, "invalid-reference-dialogue-range");
    if (!cue.text.trim()) continue;
    const actor = cue.speaker ? cast.get(cue.speaker.trim()) : undefined;
    let previous: DialogueClip | undefined;
    let previousSourceEnd = -1;
    function appendRange(start: number, end: number, startUs: number, withAudio: boolean) {
      if (previous && start === previousSourceEnd && startUs === previous.startUs + previous.durationUs
          && !!previous.audio === withAudio) {
        previous.durationUs += end - start;
      } else {
        previous = { id: newPrevisId(), ...(actor ? { objectId: actor.id } : {}), text: cue.text, clock: "source",
          startUs, durationUs: end - start, gain: 1, muted: false, spatial: !!actor && !withAudio, refDistance: 1, rolloff: 1 };
        if (withAudio && audio) previous.audio = {
          hash: audio.hash, durationUs: audio.durationUs, offsetUs: start, peaks: [...audio.peaks], sourceMix: true,
        };
        clips.push(previous);
      }
      previousSourceEnd = end;
    }
    plans.forEach((plan, index) => {
      const start = Math.max(plan.startUs, cue.startUs), end = Math.min(plan.endUs, cue.endUs);
      if (end <= start) return;
      const startUs = shots[index]!.inUs + start - plan.startUs;
      const audioEnd = audio ? Math.min(audio.durationUs, end) : start;
      if (audioEnd > start) appendRange(start, audioEnd, startUs, true);
      const silentStart = Math.max(start, audioEnd);
      if (end > silentStart) appendRange(silentStart, end, startUs + silentStart - start, false);
    });
  }
  return clips.sort((a, b) => a.startUs - b.startUs);
}

/** Append the returned document using one scene.import transaction. Source intervals may be non-contiguous. */
export function createReferenceScene(
  source: ReferenceSource, plans: ReferenceShotPlan[], name?: string, cues: ReferenceDialogueCue[] = [],
  audio?: ReferenceAudioSource, options: { smartWhiteModel?: boolean } = {},
): SceneDocument {
  ensure(Array.isArray(plans) && plans.length > 0 && plans.length <= 128, "reference-shot-count");
  const scene = createScene(name?.trim() || source.name.slice(0, 256));
  scene.timelineMode = "scene";
  scene.cameras = [];
  scene.referenceVideo = {
    assetHash: source.assetHash, name: source.name, durationUs: source.durationUs, width: source.width,
    height: source.height, fps: source.fps, segments: [],
  };
  validateScene(scene);
  const scale = Math.min(1, 3840 / Math.max(source.width, source.height));
  const even = (size: number) => Math.max(16, 2 * Math.round(size * scale / 2));
  scene.exportSettings = { width: even(source.width), height: even(source.height), fps: Math.min(60, Math.max(1, Math.round(source.fps))) };
  const cast = new Map<string, StageObject>();
  const performances: ReferencePerformance[] = [];
  const aspect = source.width / source.height;
  const smartWhiteModel = options.smartWhiteModel === true;
  scene.whiteModelShots = [];
  let nextUs = 0;
  for (const plan of plans) {
    ensure(Number.isSafeInteger(plan.startUs) && Number.isSafeInteger(plan.endUs)
      && plan.startUs >= 0 && plan.endUs > plan.startUs && plan.endUs <= source.durationUs, "invalid-reference-source-range");
    ensure(Object.hasOwn(framing, plan.framing) && ["fixed","push","pull","truckLeft","truckRight","panLeft","panRight"].includes(plan.movement)
      && ["interior","exterior","unspecified"].includes(plan.setting), "invalid-reference-shot-plan");
    const endUs = nextUs + plan.endUs - plan.startUs;
    const camera = createReferenceShotCamera(plan, nextUs, endUs);
    const shot = { id: newPrevisId(), name: plan.name, cameraId: camera.id, inUs: nextUs, outUs: endUs, speed: 1 };
    scene.cameras.push(camera);
    scene.shots.push(shot);
    scene.referenceVideo.segments.push({ shotId: shot.id, sourceInUs: plan.startUs, sourceOutUs: plan.endUs });
    if (plan.notes?.trim()) scene.planning.beats.push({ id: newPrevisId(), text: plan.notes, timeUs: nextUs });
    const color = plan.color ?? "#c8c9ca";
    if (!nextUs) scene.environment.background = color;
    if (plan.setObjects !== undefined) {
      placeReferenceSet(scene, plan.setObjects, plan.startUs, shot);
    } else {
      for (const part of defaultReferenceSet(plan)) {
        addSetPiece(scene, part.name, part.position!, part.size!, color, shot);
      }
    }
    ensure(Array.isArray(plan.props ?? []) && (plan.props?.length ?? 0) <= 32, "reference-prop-count");
    for (const prop of plan.props ?? []) placeReferenceProp(scene, prop, plan, shot, camera, aspect);
    const entries = addCast(scene, cast, plan, shot, camera, aspect, smartWhiteModel);
    performances.push(...entries);
    scene.whiteModelShots.push({ shotId: shot.id, actors: entries.map(({ actor, mark, tier }) => ({
      objectId: actor.id, tier,
      ...(smartWhiteModel ? { reason: mark.whiteModel?.reason?.trim().slice(0, 500) || "参考画面证据不足 / Insufficient visual evidence" } : {}),
    })), prompts: shotPrompts(plan, shot) });
    nextUs = endUs;
  }
  for (const actor of cast.values()) ensure(actor.keyframes.length <= MAX_STAGE_OBJECT_KEYS, "reference-character-transform-key-limit",
    { actor: actor.name, limit: MAX_STAGE_OBJECT_KEYS, keys: actor.keyframes.length });
  assignNewCharacterColors([...cast.values()]);
  applyReferencePerformances(scene, performances, aspect);
  if (cues.length) scene.dialogue = assembleDialogue(cues, plans, scene.shots, cast, source.durationUs, audio);
  scene.environment.groundVisible = false;
  validateScene(scene);
  return scene;
}

function mappedShotTime(shot: Shot, segment: ReferenceSegment, sceneUs: number): number {
  const fraction = (sceneUs - shot.inUs) / (shot.outUs - shot.inUs);
  const start = segment.fractionIn ?? 0, end = segment.fractionOut ?? 1;
  return Math.round(segment.sourceInUs + (fraction - start) / (end - start) * (segment.sourceOutUs - segment.sourceInUs));
}

export function referenceSegmentAt(reference: ReferenceVideo, shot: Shot, sceneUs: number) {
  const fraction = (sceneUs - shot.inUs) / (shot.outUs - shot.inUs);
  return reference.segments.find(seg => seg.shotId === shot.id && fraction >= (seg.fractionIn ?? 0) && fraction < (seg.fractionOut ?? 1));
}

/** Uses the editor's active-shot priority. A gap or an unrelated inserted shot has no source frame. */
export function referenceTimeAt(scene: SceneDocument, timeUs: number, shotId?: string): number | null {
  const ref = scene.referenceVideo;
  if (!ref) return null;
  const shot = shotId ? scene.shots.find(candidate => candidate.id === shotId) : sceneShotAt(scene, timeUs);
  if (!shot || timeUs < shot.inUs || timeUs >= shot.outUs) return null;
  const segment = referenceSegmentAt(ref, shot, timeUs);
  return segment ? Math.min(segment.sourceOutUs - 1, mappedShotTime(shot, segment, timeUs)) : null;
}

/** Copy the source comparison onto a new multicamera edition even when its cuts straddle reference cuts. */
export function remapReferenceVideo(source: SceneDocument, newShots: Shot[]): ReferenceVideo | undefined {
  const ref = source.referenceVideo;
  if (!ref) return;
  const boundaries = new Set(source.shots.flatMap(s => [s.inUs, s.outUs]));
  for (const segment of ref.segments) {
    const shot = source.shots.find(s => s.id === segment.shotId);
    if (!shot) continue;
    for (const fraction of [segment.fractionIn ?? 0, segment.fractionOut ?? 1]) {
      boundaries.add(Math.round(shot.inUs + fraction * (shot.outUs - shot.inUs)));
    }
  }
  const segments: ReferenceSegment[] = [];
  for (const shot of newShots) {
    const duration = shot.outUs - shot.inUs;
    const cuts = [shot.inUs, ...[...boundaries].filter(t => t > shot.inUs && t < shot.outUs).sort((a,b) => a-b), shot.outUs];
    for (let i = 1; i < cuts.length; i++) {
      const start = cuts[i-1]!, end = cuts[i]!, middle = (start + end) / 2;
      const prior = sceneShotAt(source, middle);
      if (!prior || middle < prior.inUs || middle >= prior.outUs) continue;
      const original = referenceSegmentAt(ref, prior, middle);
      if (!original) continue;
      const sourceInUs = Math.max(original.sourceInUs, mappedShotTime(prior, original, start));
      const sourceOutUs = Math.min(original.sourceOutUs, mappedShotTime(prior, original, end));
      if (sourceOutUs > sourceInUs) segments.push({
        shotId: shot.id, sourceInUs, sourceOutUs, fractionIn: (start-shot.inUs)/duration, fractionOut: (end-shot.inUs)/duration,
      });
    }
  }
  return { ...ref, segments };
}
