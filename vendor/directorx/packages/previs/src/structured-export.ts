import { withLightShape } from "./lights";
import { evaluateProgram, evaluateScene, sceneDurationUs, sceneShotAt } from "./evaluate";
import { resolveProgramRange } from "./export-range";
import { effectiveCharacterSkeleton, getMotionRigData, listMotionAssets } from "./motion-library";
import { getPropAsset, getPropMesh } from "./prop-library";
import { quaternion, transformMatrix, worldPoint } from "./math";
import { withSceneTimeline } from "./scene-timeline";
import { dialogueWords, timedWord, wordAlignmentCurrent, wordAnchorUs } from "./word-alignment";
import type { DialogueClip, EvaluatedObject, ProgramFrameRange, SceneDocument, Vec3 } from "./types";

/** A missing field never means a negative label, silence, or a failed physical check. */
export interface ExportMissing extends Record<string, unknown> { field: string; status: "missing" | "not_computed" | "partial"; reason: string; objectId?: string; clipId?: string }
export interface StructuredExportOptions {
  namespace: string; fps?: number; width?: number; height?: number; range?: ProgramFrameRange;
  baselineScene?: SceneDocument;
  edit?: { startUs: number; endUs: number; objectIds?: string[]; baselineHead?: string; currentHead?: string; intervalSource?: "explicit" | "export_range" };
  checkCancelled?: () => void;
}
export interface StructuredExportResult {
  files: Record<string, string>; missing: ExportMissing[];
  summary: { keyframeRecords: number; sampleRecords: number; anchorCount: number; frameCount: number };
  resources: { audio: Array<{ hash: string; path: string }>; meshes: Array<{ hash: string; path: string }> };
}
interface Anchor {
  id: string; kind: "sentence_start" | "sentence_end" | "gesture_apex"; time_us: number;
  object_id: string | null; pose_refs: string[]; source: Record<string, unknown>;
}
const pretty = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
const jsonl = (values: unknown[]) => values.map(value => JSON.stringify(value)).join("\n") + (values.length ? "\n" : "");
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const idPart = (value: string) => encodeURIComponent(value);
const resourceKey = (hash: string) => idPart(hash.replace(/^sha256:/, ""));
const MAX_POSE_RECORDS = 60_000, MAX_JOINT_RECORDS = 500_000, MAX_FRAMES = 18_000;

function alignmentStatus(clip: DialogueClip) {
  if (!clip.wordAlignmentEnabled) return "disabled";
  if (!clip.wordAlignment) return "missing";
  if (!wordAlignmentCurrent(clip)) return "stale";
  return clip.wordAlignment.words.every(timedWord) ? "current" : "partial";
}

/** Complete sentence spans only. Clip edges are deliberately never substituted for speech boundaries. */
function sentenceAnchors(scene: SceneDocument, prefix: string, missing: ExportMissing[]): Anchor[] {
  const anchors: Anchor[] = [];
  for (const clip of scene.dialogue ?? []) {
    const status = alignmentStatus(clip);
    if (status === "disabled" || status === "missing" || status === "stale") {
      if (clip.text.trim()) missing.push({ field: "sentence_anchors", status: "missing", reason: `word_alignment_${status}`, clipId: clip.id });
      continue;
    }
    for (const part of new Intl.Segmenter("zh", { granularity: "sentence" }).segment(clip.text)) {
      const words = clip.wordAlignment!.words.filter(w => w.charStart >= part.index && w.charEnd <= part.index + part.segment.length);
      const expectedWords = dialogueWords(clip.text).filter(w => w.charStart >= part.index && w.charEnd <= part.index + part.segment.length);
      const covered = expectedWords.every(w => words.some(timed => timed.charStart <= w.charStart && timed.charEnd >= w.charEnd));
      if (!words.length || !covered || !words.every(timedWord)) {
        missing.push({ field: "sentence_anchors", status: "partial", reason: `sentence_has_untimed_words:${part.index}`, clipId: clip.id }); continue;
      }
      const forced = clip.wordAlignment!.method === "ctc" && !!clip.audio && words.every(w => w.timing === "aligned");
      if (!forced) missing.push({ field: "forced_sentence_alignment", status: "partial", reason: "sentence_uses_manual_word_times", clipId: clip.id });
      const source = { clip_id: clip.id, text: part.segment, char_start: part.index, char_end: part.index + part.segment.length,
        word_ids: words.map(w => w.id), method: forced ? "forced_word_alignment" : "manual_word_timing", model: clip.wordAlignment!.model ?? null,
        scratch_audio_hash: clip.audio?.hash ?? null, audible: !!clip.audio && !clip.muted && clip.gain > 0,
        timestamp_origin: "scene", boundary_definition: "first_word_start_and_last_word_end" };
      for (const [kind, relative] of [["sentence_start", words[0]!.startUs!], ["sentence_end", words.at(-1)!.endUs!]] as const)
        anchors.push({ id: `${prefix}/anchor/${idPart(clip.id)}/${part.index}/${kind}`, kind,
          time_us: clip.startUs + relative, object_id: clip.objectId ?? null, pose_refs: [], source });
    }
  }
  return anchors;
}

function poseRecord(object: EvaluatedObject, scene: SceneDocument, timeUs: number, id: string, extras: Record<string, unknown>) {
  return { id, scene_id: scene.sceneId, revision: scene.revision, object_id: object.id, time_us: timeUs, ...extras,
    visible: object.visible, visibility_meaning: "authored_and_inherited_visibility_not_camera_occlusion",
    world_matrix: object.worldMatrix, world_position: object.world.position, world_quaternion_xyzw: quaternion(object.world.rotation),
    world_scale: object.world.scale, world_shear: object.world.shear ?? [0, 0, 0],
    rig_id: object.skeleton ? `rig/${idPart(object.id)}` : null,
    joints: object.joints.map(j => ({ joint_id: j.id, parent_joint_id: j.parentId, world_matrix: transformMatrix(j.world),
      world_position: j.world.position, world_quaternion_xyzw: quaternion(j.world.rotation), radius_m: j.radius })),
    source_event_ids: (object.actionEvents ?? []).filter(e => e.startUs <= timeUs && timeUs < e.endUs).map(e => e.id),
    ...(object.ikConstraintSamples?.length ? { source_ik_constraint_ids: object.ikConstraintSamples.map(c => c.id) } : {}),
    source_transition_ids: (object.motionTransitions ?? []).filter(t => t.startUs <= timeUs && timeUs < t.endUs).map(t => t.id) };
}

function keyTimes(scene: SceneDocument, startUs: number, endUs: number, anchors: Anchor[], edit?: StructuredExportOptions["edit"]) {
  const times = new Map<number, Set<string>>();
  const add = (time: number, reason: string) => {
    if (time < startUs || time > endUs || !Number.isSafeInteger(time)) return;
    if (!times.has(time)) times.set(time, new Set()); times.get(time)!.add(reason);
  };
  add(startUs, "export_start"); add(endUs, "export_end_boundary_not_video_frame");
  for (const object of scene.objects) {
    for (const k of object.keyframes) add(k.timeUs, `transform_key:${object.id}`);
    for (const k of object.poseKeyframes ?? []) add(k.timeUs, `pose_key:${object.id}`);
    for (const curve of object.jointCurves ?? []) {
      for (const key of curve.keys) add(key.timeUs, `joint_curve_key:${object.id}:${curve.jointId}:${curve.axis}:${curve.layer}`);
    }
    for (const c of object.ikConstraints ?? []) {
      add(c.startUs, `ik_start:${object.id}:${c.id}`);
      add(c.endUs, `ik_end:${object.id}:${c.id}`);
      for (const anchor of [c.target, c.pole]) {
        for (const key of anchor.keys ?? []) add(key.timeUs, `ik_anchor_key:${object.id}:${c.id}`);
      }
    }
    for (const e of object.actionEvents ?? []) {
      add(e.startUs, `action_start:${e.id}`); add(e.endUs, `action_end:${e.id}`);
      if (e.apex) add(e.startUs + e.apex.offsetUs, `action_apex:${e.id}`);
      for (const curve of e.motion?.timeMap ?? []) {
        add(e.startUs + curve.startUs, `retime_start:${e.id}`); add(e.startUs + curve.endUs, `retime_end:${e.id}`);
      }
    }
    for (const t of object.motionTransitions ?? []) { add(t.startUs, `transition_start:${t.id}`); add(t.endUs, `transition_end:${t.id}`); }
  }
  for (const c of scene.cameras) {
    add(c.motion.startUs, `camera_start:${c.id}`); add(c.motion.endUs, `camera_end:${c.id}`);
    for (const k of c.motion.keyframes ?? []) add(k.timeUs, `camera_key:${c.id}`);
  }
  for (const shot of scene.shots) { add(shot.inUs, `shot_start:${shot.id}`); add(shot.outUs, `shot_end:${shot.id}`); }
  for (const a of anchors) add(a.time_us, `anchor:${a.id}`);
  if (edit) { add(edit.startUs, "edit_start"); add(edit.endUs, "edit_end"); }
  return [...times].sort((a, b) => a[0] - b[0]);
}

/** World AABB of the stage proxy, not a detailed skin or a collision certificate. */
function objectBounds(object: EvaluatedObject): { min: Vec3; max: Vec3 } | null {
  if (object.kind === "group" || !object.visible) return null;
  const points: Vec3[] = [];
  if (object.joints.length) {
    // CharacterRigMesh uses body ellipsoids wider than the diagnostic joint capsules.
    // Its widest half-width (.165 m) plus largest endpoint extension (.055 m) is a
    // conservative radius around the joint segments. Match its pelvis-derived scale.
    const mannequinPadding = .22 * Math.max(1e-6, (object.joints.find(j => j.id === "pelvis")?.radius ?? .13) / .13);
    for (const joint of object.joints) {
      const parent = object.joints.find(j => j.id === joint.parentId);
      const radius = Math.max(joint.radius, mannequinPadding);
      for (const center of parent ? [joint.position, parent.position] : [joint.position]) for (const sign of [-1, 1])
        points.push(center.map(v => v + sign * radius) as Vec3);
    }
  } else {
    for (const x of [-.5, .5]) for (const y of [-.5, .5]) for (const z of [-.5, .5])
      points.push(worldPoint([x * object.size[0], y * object.size[1], z * object.size[2]], object.world));
  }
  // Root capsule/body may include a center even for a rig with no positive-radius limbs.
  if (!points.length) points.push(object.world.position);
  return { min: [0, 1, 2].map(axis => Math.min(...points.map(p => p[axis]!))) as Vec3,
    max: [0, 1, 2].map(axis => Math.max(...points.map(p => p[axis]!))) as Vec3 };
}

function boundaryState(scene: SceneDocument, timeUs: number, objectIds: string[]) {
  const dtUs = 1_000, center = evaluateScene(scene, timeUs), left = evaluateScene(scene, Math.max(0, timeUs - dtUs)), right = evaluateScene(scene, timeUs + dtUs);
  const vector = (o: EvaluatedObject) => [...o.world.position, ...quaternion(o.world.rotation),
    ...o.joints.flatMap(j => [...j.world.position, ...quaternion(j.world.rotation)])];
  return { time_us: timeUs, method: "central_finite_difference", step_us: dtUs,
    coordinates: "world_translation_metres_and_quaternion_xyzw_components; derivatives_per_second; not_generalized_joint_coordinates",
    objects: center.objects.filter(o => objectIds.includes(o.id)).map(o => {
      const l = left.objects.find(x => x.id === o.id), r = right.objects.find(x => x.id === o.id), q = vector(o);
      if (!l || !r || timeUs < dtUs) return { object_id: o.id, q, joint_ids: o.joints.map(j => j.id), qdot: null, qddot: null, derivative_status: "missing_centered_stencil" };
      const a = vector(l), b = vector(r);
      // Quaternion q and -q describe the same pose; align neighboring representations before differencing.
      for (let start = 3; start < q.length; start += 7) for (const other of [a, b]) {
        if (q.slice(start, start + 4).reduce((n, v, i) => n + v * other[start + i]!, 0) < 0)
          for (let k = start; k < start + 4; k++) other[k] = -other[k]!;
      }
      return { object_id: o.id, joint_ids: o.joints.map(j => j.id), q,
        qdot: q.map((_, i) => (b[i]! - a[i]!) / .002), qddot: q.map((v, i) => (b[i]! - 2 * v + a[i]!) / .000001),
        derivative_status: "numerical_estimate_not_a_physical_state_cache" };
    }) };
}

function inferMotionEditInterval(scene: SceneDocument, baseline: SceneDocument): [number, number] | null {
  const withoutRetiming = (s: SceneDocument) => ({ ...s, revision: 0, exports: [], receipts: [], initialization: undefined,
    objects: s.objects.map(o => ({ ...o, motionTransitions: undefined, actionEvents: o.actionEvents?.map(e => ({ ...e, apex: undefined,
      motion: e.motion ? { ...e.motion, timeMap: undefined } : undefined })) })) });
  if (!equal(withoutRetiming(scene), withoutRetiming(baseline))) return null;
  const times: number[] = [];
  for (const o of scene.objects) {
    const before = baseline.objects.find(b => b.id === o.id)!;
    for (const event of o.actionEvents ?? []) {
      const old = before.actionEvents?.find(e => e.id === event.id)!;
      if (!equal(old.motion?.timeMap, event.motion?.timeMap)) for (const e of [old, event]) for (const c of e.motion?.timeMap ?? [])
        times.push(e.startUs + c.startUs, e.startUs + c.endUs);
      if (!equal(old.apex, event.apex)) for (const e of [old, event]) if (e.apex) times.push(e.startUs + e.apex.offsetUs);
    }
    if (!equal(before.motionTransitions, o.motionTransitions)) for (const t of [...before.motionTransitions ?? [], ...o.motionTransitions ?? []]) times.push(t.startUs, t.endUs);
  }
  return times.length && Math.max(...times) > Math.min(...times) ? [Math.min(...times), Math.max(...times)] : null;
}

function localEdit(scene: SceneDocument, baseline: SceneDocument, options: StructuredExportOptions, sampleTimes: number[], missing: ExportMissing[]) {
  const inferred = options.edit?.intervalSource === "export_range" ? inferMotionEditInterval(scene, baseline) : null;
  const startUs = inferred?.[0] ?? options.edit?.startUs ?? sampleTimes[0] ?? 0, endUs = inferred?.[1] ?? options.edit?.endUs ?? sampleTimes.at(-1) ?? 0;
  if (!Number.isSafeInteger(startUs) || !Number.isSafeInteger(endUs) || startUs < 0 || endUs <= startUs) throw new Error("invalid-structured-edit-range");
  const authoredChanged = [...new Set([...scene.objects.map(o => o.id), ...baseline.objects.map(o => o.id)])]
    .filter(id => !equal(scene.objects.find(o => o.id === id), baseline.objects.find(o => o.id === id)));
  const changed = new Set(authoredChanged);
  // Parent/binding descendants have modified world-space bodies even if their authored keys did not change.
  for (let pass = 0; pass < scene.objects.length + baseline.objects.length; pass++) for (const object of [...scene.objects, ...baseline.objects])
    if ((object.parentId && changed.has(object.parentId)) || (object.binding && changed.has(object.binding.characterId))) changed.add(object.id);
  const modified = [...changed].sort();
  if (options.edit?.objectIds?.some(id => ![...scene.objects, ...baseline.objects].some(o => o.id === id))) throw new Error("unknown-structured-edit-object");
  // A caller selection is provenance, not permission to drop other changed bodies from the edit mask.
  const times = [...new Set([startUs, endUs, ...sampleTimes.filter(t => t >= startUs && t <= endUs)])].sort((a, b) => a - b);
  const volumes: unknown[] = [];
  for (const timeUs of times) {
    options.checkCancelled?.();
    const a = evaluateScene(baseline, timeUs), b = evaluateScene(scene, timeUs);
    for (const objectId of modified) {
      const before = a.objects.find(o => o.id === objectId), after = b.objects.find(o => o.id === objectId);
      const oldBounds = before ? objectBounds(before) : null, newBounds = after ? objectBounds(after) : null;
      if (!oldBounds && !newBounds) continue;
      const both = [oldBounds, newBounds].filter(x => x !== null);
      volumes.push({ object_id: objectId, time_us: timeUs, before: oldBounds, after: newBounds,
        union_aabb: { min: [0, 1, 2].map(i => Math.min(...both.map(x => x.min[i]!))), max: [0, 1, 2].map(i => Math.max(...both.map(x => x.max[i]!))) } });
    }
  }
  const outsideTimes = sampleTimes.filter(t => t < startUs || t > endUs);
  const state = (s: SceneDocument, t: number) => {
    const frame = evaluateScene(s, t), shot = sceneShotAt(s, t);
    const camera = frame.cameras.find(c => c.id === shot?.cameraId) ?? frame.cameras[0];
    return { objects: frame.objects.map(o => ({ id: o.id, kind: o.kind, size: o.size, color: o.color, assetId: o.assetId,
      world: o.worldMatrix, visible: o.visible, joints: o.joints })), meshAssets: frame.meshAssets,
      camera: camera ? { position: camera.position, target: camera.target, rollDeg: camera.rollDeg, fov: camera.fov, near: camera.near, far: camera.far, focus:camera.focus, focusDistanceM:camera.focusDistanceM } : null,
      lights: frame.lights, environment: frame.environment };
  };
  const outsideUnchanged = outsideTimes.every(t => { options.checkCancelled?.(); return equal(state(scene, t), state(baseline, t)); });
  missing.push({ field: "local_edit.continuous_swept_volume", status: "partial", reason: "sampled_proxy_aabbs_only; no_continuous_sweep_guarantee_between_samples" },
    { field: "local_edit.diffusion_trajectory", status: "missing", reason: "downstream_generator_state_not_stored_by_director" },
    { field: "local_edit.latent_masks", status: "not_computed", reason: "model_specific_projection_dilation_and_audio_latent_mapping_are_downstream" });
  return { volumes, document: { schema: "moss.previs.local-edit/1", baseline: { scene_id: baseline.sceneId, revision: baseline.revision, head: options.edit?.baselineHead ?? null, path: "baseline_scene.json" },
    current: { scene_id: scene.sceneId, revision: scene.revision, head: options.edit?.currentHead ?? null },
    interval: { start_us: startUs, end_us: endUs, source: inferred ? "inferred_union_of_changed_motion_curves_transitions_and_apexes" : options.edit?.intervalSource === "export_range" || !options.edit ? "export_range_conservative_not_inferred_edit" : "explicit" },
    authored_modified_object_ids: authoredChanged, modified_body_ids: modified, requested_object_ids: options.edit?.objectIds ?? null,
    camera_changed: !equal(scene.cameras, baseline.cameras) || !equal(scene.shots, baseline.shots), dialogue_changed: !equal(scene.dialogue, baseline.dialogue),
    scene_appearance_changed: !equal(scene.environment, baseline.environment) || !equal(scene.lights, baseline.lights),
    volume: { path: "edit_volumes.jsonl", representation: "before_and_after_sampled_proxy_aabbs", unit: "metres", frame: "world",
      sample_times_us: times, continuous_coverage_guaranteed: false, body_shape: "joint_segment_bounds_padded_for_mannequin_body_or_transformed_object_size_box",
      mannequin_padding: "max(joint_radius,0.22*max(0.000001,pelvis_radius/0.13))_metres_at_each_joint_and_segment_endpoint; pelvis_radius_defaults_to_0.13" },
    boundary_states: { before: [boundaryState(baseline, startUs, modified), boundaryState(baseline, endUs, modified)], after: [boundaryState(scene, startUs, modified), boundaryState(scene, endUs, modified)] },
    outside_interval: { status: outsideTimes.length ? (outsideUnchanged ? "sampled_equal" : "sampled_different") : "not_checked_no_outside_samples",
      checked_sample_count: outsideTimes.length, bit_identical_continuous_guarantee: false, downstream_preservation_guaranteed: false,
      scope: "evaluated_proxy_objects_camera_lights_environment_at_export_frame_times; audio_not_checked" },
    audio_edit_interval: { start_us: startUs, end_us: endUs, source: "edit_interval; downstream_must_map_to_audio_latents" } } };
}

/** Deterministic, side-effect-free Stage-1 handoff. Media IO and archive integrity belong to the export job. */
export function buildStructuredExport(inputScene: SceneDocument, options: StructuredExportOptions): StructuredExportResult {
  if (!options.namespace || options.namespace.length > 256) throw new Error("invalid-structured-export-namespace");
  const scene = { ...withSceneTimeline(inputScene), exports: [], receipts: [] }, fps = options.fps ?? scene.exportSettings.fps;
  const width = options.width ?? scene.exportSettings.width, height = options.height ?? scene.exportSettings.height;
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0 && n <= 8192)) throw new Error("invalid-structured-export-resolution");
  const range = resolveProgramRange(scene, options.range, fps), count = range.endFrame - range.startFrame;
  if (count > MAX_FRAMES) throw new Error("structured-export-too-many-frames");
  const startUs = Math.round(range.startFrame * 1e6 / fps), endUs = Math.round(range.endFrame * 1e6 / fps);
  const prefix = `${idPart(options.namespace)}/${idPart(scene.sceneId)}/r${scene.revision}`;
  const poseId = (objectId: string, timeUs: number, kind: "key" | "sample") => `${prefix}/pose/${kind}/${timeUs}/${idPart(objectId)}`;
  const missing: ExportMissing[] = [
    { field: "character_appearance_references", status: "missing", reason: "no_authored_reference_image_fields_in_scene" },
    { field: "target_voice_references", status: "missing", reason: "scratch_recordings_are_not_target_voice_references" },
    { field: "prosody_envelope", status: "not_computed", reason: "downstream_stage_2_extraction; no_f0_energy_voicing_analysis_performed" },
    { field: "physical_validation", status: "not_computed", reason: "no_joint_limit_self_collision_foot_contact_or_dynamics_certification" },
    { field: "motion_atom_semantics", status: "partial", reason: "prefabricated_clips_and_authored_apexes; no_paper_17_atom_taxonomy_or_preparation_stroke_retraction_labels" },
  ];
  let anchors = sentenceAnchors(scene, prefix, missing);
  for (const object of scene.objects) for (const event of object.actionEvents ?? []) {
    if (!event.apex) { missing.push({ field: "gesture_apex", status: "missing", reason: `event_has_no_authored_apex:${event.id}`, objectId: object.id }); continue; }
    const binding = event.apex.binding, clip = binding ? scene.dialogue?.find(c => c.id === binding.clipId) : undefined;
    anchors.push({ id: `${prefix}/anchor/${idPart(event.id)}/apex`, kind: "gesture_apex", time_us: event.startUs + event.apex.offsetUs,
      object_id: object.id, pose_refs: [], source: { event_id: event.id, method: "authored_gesture_apex", motion_asset_id: event.motion?.assetId ?? null,
        binding: binding ?? null, binding_status: !binding ? "unbound" : clip && wordAnchorUs(clip, binding.wordId, binding.anchor) !== null ? "active" : "suspended" } });
  }
  anchors = anchors.filter(a => a.time_us >= startUs && a.time_us <= endUs).sort((a, b) => a.time_us - b.time_us || a.id.localeCompare(b.id));
  for (const a of anchors) a.pose_refs = (a.object_id ? scene.objects.filter(o => o.id === a.object_id) : scene.objects)
    .map(o => poseId(o.id, a.time_us, "key"));
  const times = keyTimes(scene, startUs, endUs, anchors, options.edit);
  const records = (times.length + count) * scene.objects.length;
  const joints = scene.objects.reduce((sum, o) => sum + (effectiveCharacterSkeleton(o)?.joints.length ?? 0), 0) * (times.length + count);
  if (records > MAX_POSE_RECORDS || joints > MAX_JOINT_RECORDS) throw new Error("structured-export-pose-limit; export_a_shorter_range");
  const keyRecords: unknown[] = [], sampleRecords: unknown[] = [], cameraRecords: unknown[] = [], sampleTimes: number[] = [];
  for (const [timeUs, reasons] of times) {
    options.checkCancelled?.();
    for (const o of evaluateScene(scene, timeUs).objects) keyRecords.push(poseRecord(o, scene, timeUs, poseId(o.id, timeUs, "key"), { reasons: [...reasons].sort() }));
  }
  for (let frame = range.startFrame; frame < range.endFrame; frame++) {
    options.checkCancelled?.(); const state = evaluateProgram(scene, frame, fps); sampleTimes.push(state.timeUs);
    for (const o of state.objects) sampleRecords.push(poseRecord(o, scene, state.timeUs, poseId(o.id, state.timeUs, "sample"), { frame, output_frame: frame - range.startFrame }));
    cameraRecords.push({ frame, output_frame: frame - range.startFrame, time_us: state.timeUs, shot_id: state.shotId, active_camera_id: state.camera.id,
      active_camera: state.camera, cameras: state.cameras, intrinsics: { projection: "perspective", vertical_fov_degrees: state.camera.fov, aspect: width / height,
        near_m: state.camera.near, far_m: state.camera.far, width, height } });
  }
  const resourceScenes = [scene, ...options.baselineScene ? [options.baselineScene] : []];
  const resources: StructuredExportResult["resources"] = { audio: [...new Set(resourceScenes.flatMap(s => (s.dialogue ?? []).flatMap(c => c.audio ? [c.audio.hash] : [])))].sort().map(hash => ({ hash, path: `resources/audio/${resourceKey(hash)}` })),
    meshes: [...new Set(resourceScenes.flatMap(s => (s.meshAssets ?? []).map(a => a.hash)))].sort().map(hash => ({ hash, path: `resources/meshes/${resourceKey(hash)}.json` })) };
  for (const c of scene.dialogue ?? []) if (!c.audio) missing.push({ field: "scratch_audio", status: "missing", reason: "dialogue_has_no_audio_attachment", clipId: c.id });
  if (!(scene.dialogue ?? []).length) missing.push({ field: "script", status: "missing", reason: "scene_has_no_dialogue" });
  const files: Record<string, string> = {
    "scene.json": pretty({ ...scene, lights: scene.lights.map(withLightShape) }),
    "objects.json": pretty({ objects: scene.objects.map(o => ({ id: o.id, name: o.name, kind: o.kind, parent_id: o.parentId ?? null, binding: o.binding ?? null, size_m: o.size,
      asset_id: o.assetId ?? null, rig_id: o.skeleton ? `rig/${idPart(o.id)}` : null })),
      rigs: scene.objects.filter(o => o.skeleton).map(o => ({ id: `rig/${idPart(o.id)}`, object_id: o.id, ...effectiveCharacterSkeleton(o) })),
      default_white_model_tier: "L2",
      ...(scene.whiteModelShots?.length ? { white_model_shots: scene.whiteModelShots.map(row => ({
        shot_id: row.shotId, actors: row.actors.map(actor => ({ object_id: actor.objectId, tier: actor.tier, reason: actor.reason })),
        prompts: row.prompts.map(prompt => ({ start_us: prompt.startUs, end_us: prompt.endUs, text: prompt.text })),
      })) } : {}),
    }),
    "script.json": pretty({ planning: scene.planning, clips: (scene.dialogue ?? []).map(c => ({ ...c, audio: c.audio ? { ...c.audio, peaks: undefined, path: `resources/audio/${resourceKey(c.audio.hash)}` } : null,
      word_alignment_status: alignmentStatus(c), audio_status: !c.audio ? "missing" : c.muted || c.gain === 0 ? "muted" : "referenced",
      score_semantics: "acoustic_review_hint_not_calibrated_probability" })) }),
    "anchors.json": pretty({ anchors, semantics: "authored_gesture_apexes_and_current_word_timing_sentence_boundaries; manual_and_forced_sources_distinguished" }),
    "pose_keyframes.jsonl": jsonl(keyRecords), "pose_samples.jsonl": jsonl(sampleRecords), "cameras.jsonl": jsonl(cameraRecords),
  };
  const usedMotions = [...new Set(resourceScenes.flatMap(s => s.objects.flatMap(o => (o.actionEvents ?? []).flatMap(e => e.motion ? [e.motion.assetId] : []))))];
  const motionResources = usedMotions.map(id => {
    const rig = getMotionRigData(id), path = `resources/motions/${idPart(id)}.json`;
    if (rig) files[path] = pretty(rig); else missing.push({ field: "motion_resource", status: "missing", reason: `unknown_motion_asset:${id}` });
    return { id, path: rig ? path : null, metadata: listMotionAssets().find(m => m.id === id) ?? null };
  });
  const propResources = [...new Set(resourceScenes.flatMap(s => s.objects.flatMap(o => o.assetId && getPropAsset(o.assetId) ? [o.assetId] : [])))].map(id => {
    const path = `resources/props/${idPart(id)}.json`;
    files[path] = pretty({ metadata: getPropAsset(id), geometry: getPropMesh(id), geometry_space: "normalized_centered_y_up; multiply_by_object_size_then_world_matrix" });
    return { id, path };
  });
  if (options.baselineScene) {
    if (options.baselineScene.sceneId !== scene.sceneId) throw new Error("structured-baseline-scene-mismatch");
    const baseline = { ...withSceneTimeline(options.baselineScene), exports: [], receipts: [] };
    const edit = localEdit(scene, baseline, { ...options, fps, edit: options.edit ?? { startUs, endUs, intervalSource: "export_range" } }, sampleTimes, missing);
    files["baseline_scene.json"] = pretty({ ...baseline, lights: baseline.lights.map(withLightShape) }); files["local_edit.json"] = pretty(edit.document); files["edit_volumes.jsonl"] = jsonl(edit.volumes);
  } else missing.push({ field: "local_edit", status: "missing", reason: "baseline_revision_not_provided; changed_bodies_and_edit_volumes_not_invented" });
  const summary = { keyframeRecords: keyRecords.length, sampleRecords: sampleRecords.length, anchorCount: anchors.length, frameCount: count };
  files["manifest.json"] = pretty({ schema: "moss.previs.generation-package/1", namespace: options.namespace,
    source: { scene_id: scene.sceneId, revision: scene.revision, timeline_normalized_from_legacy: inputScene.timelineMode !== "scene" },
    time: { unit: "microseconds", origin: "scene", start_us: startUs, end_us: endUs, interval: "start_inclusive_end_exclusive",
      sample_rule: "round(frame * 1000000 / fps)", fps: { numerator: fps, denominator: 1 }, range, duration_us: endUs - startUs,
      scene_duration_us: sceneDurationUs(scene), boundary_keyframes_may_include_exclusive_end: true },
    space: { length_unit: "metres", handedness: "right", up_axis: "Y", euler_order: "XYZ", angle_unit: "radians", camera_fov_unit: "degrees", camera_roll_unit: "degrees_about_local_positive_Z",
      matrices: { order: "column_major", direction: "local_to_world", authoritative: true }, quaternion_order: "xyzw", shear: "XY_XZ_YZ" },
    image: { width, height, pixel_origin: "top_left" }, summary,
    media: { proxy_video: { status: "pending", path: "proxy.mp4" }, scratch_audio: { status: "pending", path: "scratch_audio.wav" } },
    resources: { ...resources, motions: motionResources, props: propResources }, local_edit: { status: options.baselineScene ? "available_with_limitations" : "missing", path: options.baselineScene ? "local_edit.json" : null },
    missing, provenance: "deterministic_stage_1_proxy_data; not_ground_truth_for_photorealistic_generated_video",
    pose_policy: "evaluated_world_state_with_parent_bindings_skeletal_clips_retiming_and_transitions; keyframes_at_union_of_authored_and_anchor_times; samples_at_each_export_frame",
    limits: { max_pose_records: MAX_POSE_RECORDS, max_joint_records: MAX_JOINT_RECORDS, max_frames: MAX_FRAMES } });
  return { files, missing, summary, resources };
}
