import { LIGHT_SHAPE } from "./lights";
import type {
  PrevisOperation,
  SceneDocument,
  StageDocument,
  StageObject,
} from "./types";
import { createScene, createTemplate, newPrevisId } from "./defaults";
import { evaluateScene, lastLayoutSample } from "./evaluate";
import { bindActionToWord, hasAudioWordAlignment, syncWordBindings, wordTimingLocked } from "./word-alignment";
import { resolveBlockingCues } from "./blocking-cues";
import { planMotionReplan, syncMotionEdits } from "./motion-replan";
import { ensure, PrevisError, validateStage } from "./validate";
import { applyObjectTransform } from "./object-transform";
import { effectiveCharacterSkeleton } from "./motion-library";
import { mul } from "./math";
import { applyAgentPose, validateIKSelfCollision, type AgentPoseOperation } from "./agent-pose";
import { editJointCurve } from "./joint-curves";
import { resolveTimelineEdit } from "./timeline-edit";
import { replaceTerrain } from "./terrain-operation";
import { clipWhiteModelPrompts, isWhiteModelTier, shotWhiteModelTier } from "./white-model";
import { dropIKTargetReferences } from "./persistent-ik";

/** Bake local layout and pose, preserving hierarchy and bindings with fresh instance IDs. */
export function initializeScene(
  stage: StageDocument,
  afterSceneId: string | undefined,
  name: string,
  sceneId = newPrevisId(),
): SceneDocument {
  const next = createScene(name, sceneId);
  if (!afterSceneId) return next;
  const source = stage.scenes.find((s) => s.sceneId === afterSceneId);
  ensure(source, "unknown-source-scene", { sceneId: afterSceneId });
  const sample = lastLayoutSample(source),
    evaluated = evaluateScene(source, sample.timeUs),
    ids = new Map(source.objects.map((o) => [o.id, newPrevisId()]));
  if (source.meshAssets) next.meshAssets = structuredClone(source.meshAssets);
  next.objects = evaluated.objects.map((o) => {
    const original = source.objects.find((x) => x.id === o.id)!;
    const copy: StageObject = {
      ...structuredClone(original),
      id: ids.get(o.id)!,
      transform: structuredClone(o.transform),
      visible: o.visible,
      keyframes: [],
    };
    if (original.parentId) copy.parentId = ids.get(original.parentId)!;
    if (original.kind === "character") {
      // New instance IDs must not change a returning performer's automatic screen color.
      copy.color = o.color;
      copy.skeleton = structuredClone(o.skeleton);
      copy.pose = structuredClone(o.pose ?? {});
      copy.poseKeyframes = [];
      delete copy.ikConstraints;
      delete copy.jointCurves;
      delete copy.action;
      delete copy.actionEvents;
      delete copy.motionTransitions;
    }
    if (original.binding)
      copy.binding = {
        ...structuredClone(original.binding),
        characterId: ids.get(original.binding.characterId)!,
      };
    return copy;
  });
  next.regions = source.regions.map((r) => ({
    ...structuredClone(r),
    id: newPrevisId(),
  }));
  next.initialization = {
    sceneId: source.sceneId,
    revision: source.revision,
    ...sample,
  };
  return next;
}
function find<T extends { id: string }>(
  items: T[],
  id: string,
  label: string,
): T {
  const item = items.find((x) => x.id === id);
  ensure(item, `unknown-${label}`, { id });
  return item;
}
function patch<T extends { id: string }>(
  items: T[],
  id: string,
  p: unknown,
  label: string,
): void {
  ensure(p && typeof p === "object" && !Array.isArray(p), "invalid-patch");
  ensure(!("id" in p), "immutable-id");
  const fields: Record<string, string[]> = {
    object: [
      "name",
      "kind",
      "transform",
      "size",
      "visible",
      "collision",
      "parentId",
      "assetId",
      "stagePath",
      "color",
      "keyframes",
      "skeleton",
      "pose",
      "poseKeyframes",
      "binding",
      "action",
      "actionEvents",
    ],
    camera: [
      "focus",
      "name",
      "position",
      "target",
      "fov",
      "near",
      "far",
      "followObjectId",
      "motion",
    ],
    shot: ["name", "cameraId", "inUs", "outUs", "speed", "regionId"],
    region: ["name", "description", "vertices", "minY", "maxY"],
    light: ["name", "type", "position", "target", "intensity", "color", ...Object.keys(LIGHT_SHAPE)],
    task: ["title", "description", "regionId", "objectIds", "shotIds"],
    "action-event": ["startUs", "endUs", "description", "motion", "apex"],
    dialogue: ["partnerId", "objectId", "text", "clock", "startUs", "durationUs", "audio", "gain", "muted", "spatial", "refDistance", "rolloff", "wordAlignmentEnabled", "wordTimingLocked", "wordAlignment"],
  };
  for (const key of Object.keys(p))
    ensure(fields[label]?.includes(key), "unknown-patch-field", { field: key });
  const target = find(items, id, label) as Record<string, unknown>;
  if (label === "object" && "assetId" in p && p.assetId !== target.assetId && !("stagePath" in p)) delete target.stagePath;
  const optional: Record<string, string[]> = {
    object: [
      "parentId",
      "assetId",
      "stagePath",
      "color",
      "skeleton",
      "pose",
      "poseKeyframes",
      "action",
      "actionEvents",
    ],
    camera: ["followObjectId", "focus"],
    light: Object.keys(LIGHT_SHAPE),
    shot: ["regionId"],
    task: ["regionId"],
    "action-event": ["motion", "apex"],
    dialogue: ["partnerId", "objectId", "audio", "wordAlignmentEnabled", "wordTimingLocked", "wordAlignment"],
  };
  for (const [key, value] of Object.entries(structuredClone(p))) {
    if (
      (value === null || value === undefined) &&
      optional[label]?.includes(key)
    )
      delete target[key];
    else target[key] = value;
  }
}
function remove<T extends { id: string }>(
  items: T[],
  id: string,
  label: string,
): T[] {
  find(items, id, label);
  return items.filter((x) => x.id !== id);
}
function reorder<T>(items: T[], ids: string[], id: (x: T) => string): T[] {
  ensure(
    Array.isArray(ids) &&
      ids.length === items.length &&
      new Set(ids).size === items.length &&
      ids.every((x) => items.some((i) => id(i) === x)),
    "invalid-order",
  );
  return ids.map((x) => items.find((i) => id(i) === x)!);
}
function clearRegion(scene: SceneDocument, id: string): void {
  for (const x of [
    scene.planning,
    ...scene.planning.beats,
    ...scene.shots,
    ...scene.tasks,
  ])
    if (x.regionId === id) delete x.regionId;
}
/** One batch, one revision increment per changed scene. Failure never mutates the input. */
export function applyStageOperations(
  stage: StageDocument,
  sceneId: string,
  operations: PrevisOperation[],
): StageDocument {
  validateStage(stage);
  ensure(
    Array.isArray(operations) &&
      operations.length > 0 &&
      operations.length <= 256,
    "invalid-operations",
  );
  // Reject hostile keys before assigning a patch: inspecting a resulting object is too late for __proto__.
  const scan = (value: unknown, depth = 0): void => {
    ensure(depth < 32, "operations-too-deep");
    if (value && typeof value === "object")
      for (const [k, v] of Object.entries(value)) {
        ensure(
          !["__proto__", "constructor", "prototype"].includes(k),
          "unsafe-property",
        );
        scan(v, depth + 1);
      }
    else if (typeof value === "number")
      ensure(Number.isFinite(value), "nonfinite-number");
  };
  scan(operations);
  ensure(
    JSON.stringify(operations).length <= 2_000_000,
    "operations-too-large",
  );
  const next = structuredClone(stage),
    s = next.scenes.find((x) => x.sceneId === sceneId);
  ensure(
    s || operations.every((o) => o.op === "scene.create"),
    "unknown-scene",
    { sceneId },
  );
  const replan = operations.find(o => o.op === "motion.replan");
  if (replan?.op === "motion.replan") {
    ensure(operations.length === 1 && s, "motion-replan-must-be-separate");
    const planned = planMotionReplan(s, replan.request).scene;
    planned.revision++;
    next.scenes[next.scenes.indexOf(s)] = planned;
    validateStage(next);
    return next;
  }
  const construction=operations.find(o=>o.op==="construction.grade");
  if (construction?.op==="construction.grade") {
    ensure(s && operations.length===1 && construction.ground?.op==="terrain.replace","invalid-construction-grade");
    ensure(Array.isArray(construction.paths) && construction.paths.length>0 && construction.paths.every(o=>
      o?.op==="mesh.add" || o?.op==="mesh.delete" || o?.op==="object.add" || o?.op==="object.update"),"invalid-construction-paths");
    // Apply the terrain delta to the private snapshot first. The normal path
    // operation batch validates the result and advances its revision exactly once.
    replaceTerrain(s,construction.ground);
    return applyStageOperations(next,sceneId,construction.paths);
  }
  const terrain = operations.find(o => o.op === "terrain.replace");
  if (terrain?.op === "terrain.replace") {
    ensure(operations.length === 1 && s, "terrain-replace-must-be-separate");
    replaceTerrain(s, terrain);
    s.revision++;
    validateStage(next);
    return next;
  }
  // Deletion targets the batch's current scene and is intentionally not mixed
  // with edits whose destination would disappear partway through the batch.
  if (operations.some((operation) => operation?.op === "scene.delete")) {
    ensure(operations.length === 1, "scene-delete-must-be-separate");
    ensure(s, "unknown-scene", { sceneId });
    next.scenes = next.scenes.filter((scene) => scene.sceneId !== sceneId);
    if (!next.scenes.length) {
      const blank = createScene();
      // This is an intentional user edit, not first-entry sample initialization.
      blank.revision = 1;
      next.scenes.push(blank);
    }
    // Initialization metadata records historical provenance; inherited layouts
    // are independent snapshots, so deleting their source leaves them intact.
    validateStage(next);
    return next;
  }
  if (operations.some((operation) => operation?.op === "scene.import")) {
    ensure(operations.length === 1 && operations[0]?.op === "scene.import", "scene-import-must-be-separate");
    ensure(s, "unknown-scene", { sceneId });
    const source = operations[0].scene;
    ensure(source && !source.exports?.length && !source.receipts?.length, "scene-import-executor-records");
    ensure(operations[0].mode === undefined || operations[0].mode === "replace" || operations[0].mode === "append", "scene-import-mode");
    if (operations[0].mode === "append") {
      ensure(!next.scenes.some(scene => scene.sceneId === source.sceneId), "duplicate-scene", { sceneId: source.sceneId });
      const imported = { ...structuredClone(source), revision: 1 };
      next.scenes.splice(next.scenes.indexOf(s) + 1, 0, imported);
      validateStage(next);
      return next;
    }
    const imported = { ...structuredClone(source), sceneId: s.sceneId, revision: s.revision + 1,
      exports: s.exports, receipts: s.receipts };
    next.scenes[next.scenes.indexOf(s)] = imported;
    validateStage(next);
    return next;
  }
  let changed = false;
  const strictIK: Extract<AgentPoseOperation, { op: "pose.ik" }>[] = [];
  for (const operation of operations) {
    ensure(
      operation &&
        typeof operation === "object" &&
        typeof operation.op === "string",
      "invalid-operation",
    );
    const o = s ? resolveTimelineEdit(s, operation) : operation;
    if (!o) continue;
    if (o.op === "scene.create") {
      const after = o.afterSceneId ?? s?.sceneId;
      const index = after
        ? next.scenes.findIndex((x) => x.sceneId === after)
        : -1;
      ensure(!after || index >= 0, "unknown-source-scene");
      const created = initializeScene(stage, after, o.name, o.sceneId);
      created.revision = 1;
      next.scenes.splice(index + 1, 0, created);
      continue;
    }
    ensure(s, "unknown-scene");
    if (o.op === "scene.reorder") {
      next.scenes = reorder(next.scenes, o.sceneIds, (x) => x.sceneId);
      continue;
    }
    if (o.op === "timeline.unify" && s.timelineMode === "scene") continue;
    if (o.op === "character.tier.set") {
      find(s.shots, o.shotId, "shot");
      ensure(find(s.objects, o.objectId, "object").kind === "character", "white-model-tier-requires-character");
      ensure(isWhiteModelTier(o.tier), "invalid-white-model-tier");
      if (shotWhiteModelTier(s, o.shotId, o.objectId) === o.tier) continue;
    }
    changed = true;
    switch (o.op) {
      case "timeline.unify":
        s.timelineMode = "scene";
        s.shots.forEach(shot => { shot.speed = 1; });
        s.dialogue?.forEach(clip => { clip.clock = "source"; });
        break;
      case "scene.rename":
        s.name = o.name;
        break;
      case "template.apply": {
        const template = createTemplate(s.sceneId);
        delete s.meshAssets;
        delete s.dialogue;
        delete s.referenceVideo;
        delete s.whiteModelShots;
        Object.assign(s, template, { name: s.name, revision: s.revision });
        break;
      }
      case "mesh.add":
        s.meshAssets = [...(s.meshAssets ?? []), structuredClone(o.asset)];
        break;
      case "mesh.delete":
        ensure(s.meshAssets?.some(asset => asset.id === o.assetId), "unknown-mesh-asset");
        ensure(!s.objects.some(object => object.assetId === o.assetId), "mesh-in-use");
        s.meshAssets = s.meshAssets!.filter(asset => asset.id !== o.assetId);
        break;
      case "object.transform":
        applyObjectTransform(s, o);
        break;
      case "character.tier.set": {
        const rows = s.whiteModelShots ??= [];
        let row = rows.find(shot => shot.shotId === o.shotId);
        if (!row) {
          row = { shotId: o.shotId, actors: [], prompts: [] };
          rows.push(row);
        }
        const index = row.actors.findIndex(actor => actor.objectId === o.objectId);
        const entry = { objectId: o.objectId, tier: o.tier };
        if (index < 0) row.actors.push(entry);
        else row.actors[index] = entry;
        break;
      }
      case "character.reshape": {
        const object = s.objects.find(item => item.id === o.objectId);
        ensure(object?.kind === "character", "character-reshape-requires-character");
        const { statureFactor = 1, buildFactor = 1 } = o;
        ensure([statureFactor, buildFactor].every(f => Number.isFinite(f) && f > 0) &&
          (statureFactor !== 1 || buildFactor !== 1), "invalid-character-shape-factor");
        if (statureFactor !== 1) {
          object.transform.scale = mul(object.transform.scale, statureFactor);
          for (const key of object.keyframes) if (key.scale) key.scale = mul(key.scale, statureFactor);
        }
        if (buildFactor !== 1) {
          const skeleton = effectiveCharacterSkeleton(object);
          ensure(skeleton, "character-reshape-requires-skeleton");
          object.skeleton = { ...skeleton, joints: skeleton.joints.map(joint => ({
            ...joint, radius: joint.radius * buildFactor,
          })) };
        }
        break;
      }
      case "pose.rotate":
      case "pose.ik":
        applyAgentPose(s, o);
        if (o.op === "pose.ik" && o.selfCollision === "reject") strictIK.push(o);
        break;
      case "pose.ikConstraint.set":
      case "pose.ikConstraint.delete": {
        const object = find(s.objects, o.objectId, "object");
        ensure(object.kind === "character", "pose-needs-character", { objectId: o.objectId });
        const constraints = object.ikConstraints ??= [];
        if (o.op === "pose.ikConstraint.delete") {
          const remaining = remove(constraints, o.constraintId, "ik-constraint");
          if (remaining.length) object.ikConstraints = remaining;
          else delete object.ikConstraints;
        } else {
          ensure(o.constraint && typeof o.constraint === "object", "invalid-ik-constraint");
          const index = constraints.findIndex(c => c.id === o.constraint.id);
          if (index < 0) constraints.push(structuredClone(o.constraint));
          else constraints[index] = structuredClone(o.constraint);
        }
        break;
      }
      case "pose.curve.edit":
        editJointCurve(find(s.objects, o.objectId, "object"), o.edit);
        break;
      case "object.add":
        s.objects.push(structuredClone(o.object));
        break;
      case "dialogue.add":
        (s.dialogue ??= []).push(structuredClone(o.clip));
        break;
      case "dialogue.update": {
        const previous = structuredClone(find(s.dialogue ?? [], o.clipId, "dialogue"));
        patch(s.dialogue ?? [], o.clipId, o.patch, "dialogue");
        const clip = find(s.dialogue ?? [], o.clipId, "dialogue");
        if (o.patch.partnerId === undefined && clip.partnerId && (clip.clock !== "source"
          || clip.partnerId === clip.objectId || s.objects.find(actor => actor.id === clip.objectId)?.kind !== "character")) delete clip.partnerId;
        const wordTimes = (value: typeof clip) => JSON.stringify(Array.isArray(value.wordAlignment?.words)
          ? value.wordAlignment.words.map(word => [word.id, word.startUs, word.endUs, word.timing]) : value.wordAlignment?.words);
        const timingChanged = wordTimes(previous) !== wordTimes(clip);
        // An explicit acoustic replacement can refresh a locked clip. Manual edits must unlock it.
        const audioResult = o.patch.wordTimingLocked === true && !!o.patch.wordAlignment && hasAudioWordAlignment(clip);
        ensure(!wordTimingLocked(previous) || !timingChanged || o.patch.wordTimingLocked === false || audioResult,
          "word-timing-locked", { clipId: clip.id });
        // Full inspector saves echo the old alignment even when a new source makes it stale.
        if (o.patch.wordTimingLocked === true && (!wordTimingLocked(previous) || timingChanged))
          ensure(hasAudioWordAlignment(clip), "word-lock-needs-audio-alignment", { clipId: clip.id });
        break;
      }
      case "dialogue.delete":
        s.dialogue = remove(s.dialogue ?? [], o.clipId, "dialogue");
        break;
      case "object.update":
        patch(s.objects, o.objectId, o.patch, "object");
        break;
      case "object.delete": {
        find(s.objects, o.objectId, "object");
        const deleted = new Set([o.objectId]);
        let size = 0;
        while (deleted.size !== size) {
          size = deleted.size;
          for (const x of s.objects)
            if (x.parentId && deleted.has(x.parentId)) deleted.add(x.id);
        }
        const evaluated = evaluateScene(s, 0);
        for (const x of s.objects)
          if (x.binding && deleted.has(x.binding.characterId)) {
            x.transform = structuredClone(
              evaluated.objects.find((e) => e.id === x.id)!.world,
            );
            delete x.binding;
          }
        s.objects = s.objects.filter((x) => !deleted.has(x.id));
        dropIKTargetReferences(s.objects, deleted);
        for (const clip of s.dialogue ?? []) if (deleted.has(clip.partnerId!) || deleted.has(clip.objectId!)) delete clip.partnerId;
        for (const actor of s.objects) for (const key of actor.keyframes) {
          if (key.blocking?.lookAt && deleted.has(key.blocking.lookAt)) delete key.blocking.lookAt;
        }
        // Preserve recorded takes as narration when their emitter is removed.
        for (const clip of s.dialogue ?? []) if (clip.objectId && deleted.has(clip.objectId)) {
          delete clip.objectId;
          clip.spatial = false;
        }
        for (const c of s.cameras) {
          if (c.followObjectId && deleted.has(c.followObjectId)) delete c.followObjectId;
          for (const key of c.motion.keyframes ?? []) {
            const focus = key.focus;
            if (focus?.subjectId && deleted.has(focus.subjectId))
              key.focus = { mode: "distance", distanceM: focus.distanceM, fStop: focus.fStop };
          }
          if (c.focus?.subjectId && deleted.has(c.focus.subjectId)) {
            const sampled = evaluated.cameras.find(item => item.id === c.id);
            c.focus = {mode:"distance", distanceM:sampled?.focusDistanceM ?? c.focus.distanceM, fStop:c.focus.fStop};
          }
        }
        for (const t of s.tasks)
          t.objectIds = t.objectIds.filter((id) => !deleted.has(id));
        break;
      }
      case "object.duplicate": {
        find(s.objects, o.objectId, "object");
        const copied = new Set([o.objectId]);
        let n = 0;
        while (n !== copied.size) {
          n = copied.size;
          for (const x of s.objects)
            if (
              (x.parentId && copied.has(x.parentId)) ||
              (x.binding && copied.has(x.binding.characterId))
            )
              copied.add(x.id);
        }
        const ids = new Map(
          [...copied].map((id) => [
            id,
            id === o.objectId ? (o.newId ?? newPrevisId()) : newPrevisId(),
          ]),
        );
        const copies = s.objects
          .filter((x) => copied.has(x.id))
          .map((x) => {
            const c = structuredClone(x);
            c.id = ids.get(x.id)!;
            c.name = `${x.name} copy`;
            for (const { blocking } of c.keyframes) {
              if (blocking?.lookAt && ids.has(blocking.lookAt)) blocking.lookAt = ids.get(blocking.lookAt)!;
              if (blocking?.cue && ids.has(blocking.cue.actorId)) blocking.cue.actorId = ids.get(blocking.cue.actorId)!;
            }
            const eventIds = new Map(c.actionEvents?.map(event => [event.id, newPrevisId()]));
            if (c.actionEvents) c.actionEvents = c.actionEvents.map(event => ({ ...event, id: eventIds.get(event.id)!,
              ...(event.apex ? { apex: { offsetUs: event.apex.offsetUs } } : {}) }));
            if (c.motionTransitions) c.motionTransitions = c.motionTransitions.map(t => ({ ...t, eventIds: t.eventIds.map(id => eventIds.get(id)!) }));
            if (c.parentId && ids.has(c.parentId))
              c.parentId = ids.get(c.parentId)!;
            if (c.binding && ids.has(c.binding.characterId))
              c.binding.characterId = ids.get(c.binding.characterId)!;
            for (const constraint of c.ikConstraints ?? []) for (const anchor of [constraint.target, constraint.pole])
              if (anchor.space === "OBJECT") anchor.objectId = ids.get(anchor.objectId) ?? anchor.objectId;
            return c;
          });
        s.objects.push(...copies);
        for (const shot of s.whiteModelShots ?? []) {
          shot.actors.push(...shot.actors.filter(actor => ids.has(actor.objectId))
            .map(actor => ({ objectId: ids.get(actor.objectId)!, tier: actor.tier })));
        }
        break;
      }
      case "actionEvent.add":
      case "actionEvent.update":
      case "actionEvent.delete": {
        const character = find(s.objects, o.objectId, "object");
        ensure(character.kind === "character", "action-events-need-character");
        const events = character.actionEvents ??= [];
        if (o.op === "actionEvent.add") events.push(structuredClone(o.event));
        else if (o.op === "actionEvent.update") patch(events, o.eventId, o.patch, "action-event");
        else character.actionEvents = remove(events, o.eventId, "action-event");
        break;
      }
      case "actionEvent.bindWord":
      case "actionEvent.unbindWord": {
        const character = find(s.objects, o.objectId, "object");
        ensure(character.kind === "character", "action-events-need-character");
        const event = find(character.actionEvents ?? [], o.eventId, "action-event");
        if (o.op === "actionEvent.unbindWord") {
          if (event.apex) delete event.apex.binding;
        } else {
          const clip = find(s.dialogue ?? [], o.clipId, "dialogue");
          ensure(!clip.objectId || clip.objectId === character.id, "word-binding-character-mismatch");
          ensure(event.motion, "word-binding-needs-motion");
          ensure(o.anchor === undefined || ["start", "center", "end"].includes(o.anchor), "invalid-word-anchor");
          event.apex = bindActionToWord(event, clip, o.wordId, o.anchor ?? "center").apex;
          event.apex!.binding!.offsetUs = o.offsetUs ?? 0;
        }
        break;
      }
      case "object.bind": {
        const x = find(s.objects, o.objectId, "object");
        x.binding = {
          characterId: o.characterId,
          jointId: o.jointId,
          offset: structuredClone(o.offset),
        };
        delete x.parentId;
        x.keyframes = [];
        break;
      }
      case "object.unbind": {
        const x = find(s.objects, o.objectId, "object");
        ensure(x.binding, "object-not-bound");
        ensure(Number.isSafeInteger(o.timeUs) && o.timeUs >= 0, "invalid-time");
        const e = evaluateScene(s, o.timeUs).objects.find(
          (v) => v.id === x.id,
        )!;
        x.transform = structuredClone(e.world);
        delete x.binding;
        delete x.parentId;
        x.keyframes = [];
        break;
      }
      case "camera.add":
        s.cameras.push(structuredClone(o.camera));
        break;
      case "camera.update":
        patch(s.cameras, o.cameraId, o.patch, "camera");
        break;
      case "camera.delete": {
        s.cameras = remove(s.cameras, o.cameraId, "camera");
        for (const actor of s.objects) for (const key of actor.keyframes)
          if (key.blocking?.lookCamera === o.cameraId) delete key.blocking.lookCamera;
        const removed = new Set(
          s.shots.filter((x) => x.cameraId === o.cameraId).map((x) => x.id),
        );
        s.shots = s.shots.filter((x) => !removed.has(x.id));
        for (const t of s.tasks)
          t.shotIds = t.shotIds.filter((id) => !removed.has(id));
        break;
      }
      case "multicam.store": {
        const editions = s.multicamEditions ??= [];
        const at = editions.findIndex(e => e.id === o.edition.id);
        if (at < 0) editions.push(structuredClone(o.edition));
        else editions[at] = structuredClone(o.edition);
        break;
      }
      case "multicam.remove":
        s.multicamEditions = remove(s.multicamEditions ?? [], o.editionId, "multicam-edition");
        break;
      case "shot.add":
        s.shots.push(structuredClone(o.shot));
        break;
      case "shot.update": {
        const shot = find(s.shots, o.shotId, "shot");
        const { inUs, outUs } = shot;
        patch(s.shots, o.shotId, o.patch, "shot");
        const whiteModel = s.whiteModelShots?.find(row => row.shotId === shot.id);
        if (whiteModel && (inUs !== shot.inUs || outUs !== shot.outUs)) {
          // Reference playback stretches the source segment across the new shot range.
          // Keep the prompt on its same source frames through cuts and timeline moves.
          const remap = (timeUs: number) => shot.inUs + Math.round((timeUs - inUs) * (shot.outUs - shot.inUs) / (outUs - inUs));
          whiteModel.prompts = whiteModel.prompts.map(prompt => ({
            ...prompt, startUs: remap(prompt.startUs), endUs: remap(prompt.endUs),
          })).filter(prompt => prompt.startUs < prompt.endUs);
        }
        break;
      }
      case "shot.delete":
        s.shots = remove(s.shots, o.shotId, "shot");
        for (const t of s.tasks)
          t.shotIds = t.shotIds.filter((id) => id !== o.shotId);
        break;
      case "shot.reorder":
        s.shots = reorder(s.shots, o.shotIds, (x) => x.id);
        break;
      case "region.add":
        s.regions.push(structuredClone(o.region));
        break;
      case "region.update":
        patch(s.regions, o.regionId, o.patch, "region");
        break;
      case "region.duplicate": {
        const r = structuredClone(find(s.regions, o.regionId, "region"));
        r.id = o.newId ?? newPrevisId();
        r.name += " copy";
        s.regions.push(r);
        break;
      }
      case "region.delete":
        s.regions = remove(s.regions, o.regionId, "region");
        clearRegion(s, o.regionId);
        break;
      case "light.add":
        s.lights.push(structuredClone(o.light));
        break;
      case "light.update":
        patch(s.lights, o.lightId, o.patch, "light");
        break;
      case "light.delete":
        s.lights = remove(s.lights, o.lightId, "light");
        break;
      case "environment.set":
        for (const key of Object.keys(o.environment))
          ensure(
            [
              "background",
              "groundColor",
              "groundVisible",
              "groundSize",
              "atmosphere",
            ].includes(key),
            "unknown-patch-field",
            { field: key },
          );
        Object.assign(s.environment, structuredClone(o.environment));
        break;
      case "planning.set":
        s.planning = { ...(s.planning.cards ? { cards: s.planning.cards } : {}), ...structuredClone(o.planning) };
        break;
      case "production.card.put": {
        const cards = s.planning.cards ??= [];
        const index = cards.findIndex(card => card.id === o.card.id);
        if (index < 0) cards.push(structuredClone(o.card));
        else cards[index] = structuredClone(o.card);
        break;
      }
      case "production.card.remove":
        s.planning.cards = remove(s.planning.cards ?? [], o.id, "production-card");
        for (const card of s.planning.cards) if (card.relatedIds) card.relatedIds = card.relatedIds.filter(id => id !== o.id);
        break;
      case "task.add":
        s.tasks.push(structuredClone(o.task));
        break;
      case "task.update":
        patch(s.tasks, o.taskId, o.patch, "task");
        break;
      case "task.delete":
        s.tasks = remove(s.tasks, o.taskId, "task");
        break;
      case "exportSettings.set":
        s.exportSettings = structuredClone(o.settings);
        break;
      default:
        throw new PrevisError("unknown-operation", {
          operation: (o as { op: string }).op,
        });
    }
  }
  if (changed && s) {
    if (s.referenceVideo) {
      const shotIds = new Set(s.shots.map(shot => shot.id));
      s.referenceVideo.segments = s.referenceVideo.segments.filter(segment => shotIds.has(segment.shotId));
    }
    if (s.whiteModelShots) {
      const shots = new Map(s.shots.map(shot => [shot.id, shot]));
      const actors = new Set(s.objects.filter(object => object.kind === "character").map(object => object.id));
      s.whiteModelShots = s.whiteModelShots.flatMap(row => {
        const shot = shots.get(row.shotId);
        if (!shot) return [];
        const survivingActors = row.actors.filter(actor => actors.has(actor.objectId));
        const prompts = clipWhiteModelPrompts(row.prompts, shot);
        return survivingActors.length || prompts.length ? [{ ...row, actors: survivingActors, prompts }] : [];
      });
      if (!s.whiteModelShots.length) delete s.whiteModelShots;
    }
    resolveBlockingCues(s, stage.scenes.find(scene => scene.sceneId === sceneId));
    syncWordBindings(stage.scenes.find(scene => scene.sceneId === sceneId)!, s);
    syncMotionEdits(stage.scenes.find(scene => scene.sceneId === sceneId)!, s);
    for (const op of strictIK) validateIKSelfCollision(s, op);
    s.revision++;
  }
  validateStage(next);
  return next;
}
