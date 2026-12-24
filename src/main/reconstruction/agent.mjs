// The input observations are plain data. No scripts, asset URLs or paths are followed.
import { basename } from 'node:path';
import { findTools } from '../media/tools.mjs';
import { W, H, inspect, analyze } from './vision.mjs';
import { actorFromMark, cameraError, cameraFromFlow, clamp, coincident, environment, floorFor,
  forward, limitVisibility, parallel, rolledUp, round, vec } from './geometry.mjs';
import { validateProgram } from './validate.mjs';
import { shareSceneSpace } from './shared-space.mjs';
export { validateProgram };

const seconds = us => Number.isFinite(us) ? us / 1e6 : undefined;
const time = key => key.t ?? seconds(key.timeUs);
const startOf = s => s.start ?? s.start_time ?? seconds(s.startUs);
const endOf = s => s.end ?? s.end_time ?? seconds(s.endUs);
const positive = x => Number.isFinite(x) && x > 0;
const nameOf = (name, fallback) => typeof name === 'string' && name.length ? name : fallback;

function observations(input, video, repairs) {
  if (!input || typeof input !== 'object') throw new Error('Expected JSON observations');
  if (input.version != null && input.version !== 1) throw new Error('Unsupported program version');
  const source = input.source ?? input;
  const groups = input.scenes ?? [{ shots: Array.isArray(input) ? input : input.shots ?? input.caption_v3?.shots,
    objects: input.objects, name: input.sceneName }];
  if (!Array.isArray(groups) || !groups.length) throw new Error('Expected scenes');
  const rows = [];
  for (const group of groups) {
    let list = group?.shots;
    if (!list && (input.camera || input.cameraKeys)) list = [{ ...input, start: 0 }];
    if (!Array.isArray(list) || !list.length) throw new Error('Expected shots or camera observations');
    for (const shot of list) {
      if (!shot || typeof shot !== 'object' || Array.isArray(shot)) throw new Error('Expected a shot object');
      // Frame numbers in local timing sheets include their last frame.
      if (Number.isInteger(shot.local_in_1based) && Number.isInteger(shot.local_out_1based) && positive(input.fps)) {
        rows.push({ group, shot: { ...shot, start: (shot.local_in_1based - 1) / input.fps, end: shot.local_out_1based / input.fps } });
      } else rows.push({ group, shot });
    }
  }
  const info = video ?? {
    duration: source.duration ?? seconds(source.durationUs) ?? endOf(rows.at(-1).shot),
    width: source.width ?? 1280, height: source.height ?? 720, fps: source.fps ?? 24,
  };
  if (!Object.values(info).every(positive)) throw new Error('Invalid dimensions, duration or fps');
  const slots = [];
  for (const [i, { group, shot }] of rows.entries()) {
    const start = slots.at(-1)?.end ?? 0;
    const given = startOf(shot) ?? start;
    const stop = endOf(shot) ?? (rows[i + 1] ? startOf(rows[i + 1].shot) : info.duration);
    const end = i === rows.length - 1 ? info.duration : stop;
    if (![given, stop, end].every(Number.isFinite) || given < 0 || end <= start ||
      Math.abs(given - start) > .051 || Math.abs(stop - end) > .051) {
      throw new Error('Discontinuous or invalid observation at shot ' + (i + 1));
    }
    if (given !== start || stop !== end) repairs.push({ shot: i + 1, field: 'interval', before: [given, stop], after: [start, end] });
    slots.push({ group, shot, start, end });
  }
  return { info, slots };
}

function restoreCamera(raw, slot, repairs, index) {
  const list = Array.isArray(raw) ? raw : [raw];
  return list.map((k, i) => {
    if (!vec(k?.position) || !vec(k?.target)) throw new Error('Invalid observed camera pose in shot ' + index);
    const key = { t: time(k) ?? (i === 0 ? slot.start : undefined), position: k.position, target: k.target, fov: k.fov ?? 45 };
    function fix(field, value) {
      repairs.push({ shot: index, key: i, field, before: key[field] ?? null, after: value });
      key[field] = value;
    }
    if (!Number.isFinite(key.t) || !Number.isFinite(key.fov)) throw new Error('Invalid camera time or fov');
    if (key.t < slot.start || key.t > slot.end) fix('t', clamp(key.t, slot.start, slot.end));
    if (key.fov <= 0 || key.fov >= 180) fix('fov', clamp(key.fov, 5, 150));
    if (coincident(key.position, key.target)) fix('target', [key.position[0], key.position[1], key.position[2] - 1]);
    if (k.gateOffset != null) key.gateOffset = k.gateOffset;
    if (k.orthoHeight != null) key.orthoHeight = k.orthoHeight;
    if (k.up != null) key.up = k.up;
    else if (Number.isFinite(k.rollDeg)) key.up = rolledUp(key, k.rollDeg);
    if (!vec(key.up ?? [0, 1, 0])) throw new Error('Invalid camera up');
    if (parallel(forward(key), key.up ?? [0, 1, 0])) fix('up', rolledUp(key, 0));
    return key;
  });
}

function restoreObject(obj, id, repairs) {
  function transform(src) {
    const out = { position: src.position };
    if (src.size != null) out.size = src.size;
    if (src.rotation != null) {
      const norm = vec(src.rotation, 4) ? Math.hypot(...src.rotation) : 0;
      if (!(norm > 0)) throw new Error('Invalid rotation for ' + id);
      out.rotation = src.rotation;
      if (Math.abs(norm - 1) > 1e-6) {
        out.rotation = src.rotation.map(v => v / norm);
        repairs.push({ id, field: 'rotation', before: src.rotation, after: out.rotation });
      }
    }
    if (src.visible !== undefined) out.visible = src.visible;
    return out;
  }
  const object = { id, name: nameOf(obj.name, id), kind: obj.kind, ...transform(obj), source: 'provided' };
  if (obj.color != null) object.color = obj.color;
  if (obj.keys != null) object.keys = obj.keys.map(k => ({ ...transform(k), t: time(k) }));
  return object;
}

function metrics(samples) {
  let matches = 0, before = 0, after = 0, corrected = 0;
  for (const s of samples) {
    matches += s.matches;
    before += s.before;
    after += s.after;
    if (s.after < s.before) corrected++;
  }
  return { matches, corrected, fixedViewPx: matches ? round(before / matches) : null,
    fittedPx: matches ? round(after / matches) : null };
}

function build(info, schedule, analysis, title, repairs, notify, signal, explicitScenes, deferSpace = false) {
  const aspect = info.width / info.height;
  const scenes = [], trace = [];
  const ids = new Set();
  function identify(supplied, prefix) {
    const base = nameOf(supplied, prefix);
    let id = base, suffix = 1;
    while (ids.has(id)) id = base + '-' + (++suffix);
    if (supplied && supplied !== id) repairs.push({ field: 'id', before: supplied, after: id });
    ids.add(id);
    return id;
  }
  let group, scene;
  const slots = schedule ?? analysis.shots;
  for (const [i, slot] of slots.entries()) {
    signal?.throwIfAborted();
    const visual = analysis?.shots[i];
    const { start, end } = slot, data = slot.shot ?? {};
    // Compare adjacent shots only. Returning to a similar location does not
    // reorder the timeline or merge non-contiguous scene intervals.
    if (!scene || (schedule ? group !== slot.group : visual.similarity < .6)) {
      group = slot.group;
      const id = identify(group?.id, 'scene-' + (scenes.length + 1));
      scene = { id, name: nameOf(group?.name, '场次 ' + (scenes.length + 1)), objects: [], shots: [] };
      scenes.push(scene);
      for (const obj of group?.objects ?? []) {
        scene.objects.push(restoreObject(obj, identify(obj.id, id + '-object-' + (scene.objects.length + 1)), repairs));
      }
    }
    const id = identify(data.id, 'shot-' + (i + 1));
    const raw = typeof data.camera === 'string' ? data.cameraKeys : data.camera ?? data.cameraKeys;
    const supplied = raw && (!Array.isArray(raw) || raw.length);
    const samples = visual?.samples ?? [];
    const camera = supplied ? restoreCamera(raw, slot, repairs, i + 1) : cameraFromFlow(samples, start, aspect);
    const cameraName = typeof data.camera === 'string' ? data.camera : null;
    const shot = { id, name: nameOf(data.name ?? cameraName, '镜头 ' + (i + 1)), start, end, camera };
    if (typeof (data.description ?? data.notes) === 'string') shot.description = data.description ?? data.notes;
    scene.shots.push(shot);
    const marks = data.actors ?? data.people ?? [];
    const explicit = group?.objects !== undefined;
    const objects = marks.map(mark => actorFromMark(mark, shot, aspect));
    for (const obj of objects) {
      obj.id = identify(null, id + '-track-' + (scene.objects.length + 1));
      scene.objects.push(limitVisibility(obj, start, end, scene.shots[0].start));
    }
    if (scene.shots.length === 1 && !explicit && visual) {
      for (const obj of environment(shot, visual.layout, aspect)) {
        obj.id = identify(null, scene.id + '-mass-' + (scene.objects.length + 1));
        scene.objects.push(obj);
      }
    }
    trace.push({ shotId: id, interval: [start, end], timing: schedule ? 'provided' : 'frame-change',
      camera: supplied ? 'provided' : samples.some(s => s.after < s.before) ? 'flow' : 'fixed-prior',
      tracks: objects.map(o => o.id), ...(visual && {
        similarity: visual.similarity, boundary: visual.boundary, layout: visual.layout,
        flowError: metrics(samples), heldOut: cameraError(camera, samples, aspect),
        samples: samples.map(({ boxes, heldOut, ...s }) => ({ ...s, regions: boxes.length, checkCount: heldOut.length })),
      }) });
    if (!explicit && (i + 1 === slots.length || (schedule ? slots[i + 1].group !== group : slots[i + 1].similarity < .6))) {
      scene.objects.unshift({ id: identify(null, scene.id + '-floor'), ...floorFor(scene.shots) });
    }
  }
  const provenance = {
    sceneGrouping: explicitScenes ? 'provided' : 'automatic',
    mode: analysis ? schedule ? 'video+observations' : 'video' : 'observations',
    assumptions: [
      'Single-view size and depth are ambiguous. Flow uses a 5 m reference plane, 45 degree initial vertical FOV and optical zoom.',
      'Edge masses and floor are estimates. Only supplied actor marks or objects represent people.',
      'Actor marks without world coordinates use an assumed height and their screen centre.',
    ],
    ...(analysis && { measurement: { raster: [W, H], frames: analysis.frames, fps: analysis.rate, motionStride: analysis.step,
      error: 'flowError measures the image fit on training matches, capped at 3 raster pixels. heldOut measures uncapped mean endpoint error on every fifth match using the output camera and a 5 m plane. Neither measures true 3D accuracy.' } }),
    trace, repairs,
  };
  let program = { version: 1, title, ...info, scenes, provenance };
  // Visual observations are in the original per-shot frame. Only register
  // after the last estimator, so transformed cameras aren't fitted twice.
  if (!deferSpace && analysis) program = shareSceneSpace(program);
  notify('validate', .97);
  const result = validateProgram(program);
  if (!result.ok) throw new Error('Invalid program. ' + JSON.stringify(result.issues.slice(0, 5)));
  program.provenance.validation = result;
  signal?.throwIfAborted();
  notify('done', 1);
  return program;
}

export function reconstructObservations(input, { title, onProgress, signal } = {}) {
  signal?.throwIfAborted();
  const notify = (stage, progress) => onProgress?.({ stage, progress });
  notify('build', .9);
  const repairs = [];
  const { info, slots } = observations(input, null, repairs);
  return build(info, slots, null, nameOf(title ?? input.title ?? input.name, 'Reconstruction'), repairs, notify, signal,
    Array.isArray(input.scenes));
}

export async function reconstructVideo(file, { ffmpeg, signal, onProgress, observations: input, title, deferSpace = false } = {}) {
  signal?.throwIfAborted();
  const notify = (stage, progress) => onProgress?.({ stage, progress });
  notify('probe', 0);
  if (typeof file !== 'string' || !file) throw new Error('Expected a local video file');
  ffmpeg ??= findTools().ffmpeg;
  if (!ffmpeg) throw new Error('ffmpeg not found');
  const info = await inspect(ffmpeg, file, signal);
  const repairs = [];
  const slots = input == null ? null : observations(input, info, repairs).slots;
  const analysis = await analyze(ffmpeg, file, info, slots, signal, f => notify('analyze', .03 + .85 * f));
  notify('build', .9);
  return build(info, slots, analysis, nameOf(title ?? input?.title, basename(file)), repairs, notify, signal,
    Array.isArray(input?.scenes), deferSpace);
}
