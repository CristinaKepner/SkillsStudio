// Opt-in only. The caller supplies an authorized local file and a configured makeClient.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { createMessage, textOf } from './llm.mjs';
import { traceScope } from './trace.mjs';
import { floorFor, round } from './reconstruction/geometry.mjs';
import { validateProgram } from './reconstruction/validate.mjs';
import { types, system, decode } from './reconstruction/vision-observations.mjs';
import { fit, shiftCamera, backdrop } from './reconstruction/vision-fit.mjs';

const run = promisify(execFile);
const batchSize = 4;
const supplied = o => o.kind === 'person' || o.shared || !['assumed', 'edge-layout', 'motion-residual', 'vision'].includes(o.source);

function plan(program, preserveProgram) {
  if (!validateProgram(program).ok) throw new Error('Invalid whitebox draft');
  const shots = program.scenes.flatMap(scene => scene.shots);
  if (shots.length > 12 || program.duration > 120) throw new Error('Vision supports up to 12 shots and 120 seconds');
  const frames = [];
  for (const [index, shot] of shots.entries()) {
    const scene = program.scenes.find(s => s.shots.includes(shot));
    const origin = program.provenance?.trace?.find?.(s => s.shotId === shot.id)?.camera;
    const auto = !preserveProgram && ['flow', 'fixed-prior'].includes(origin) && !scene.objects.some(supplied)
      && shot.camera[0].position[1] === 1.6
      && shot.camera.every(k => !k.orthoHeight && !k.up && !k.gateOffset && k.position[1] === k.target[1]
        && k.position[0] === k.target[0] && k.position[2] === 5 && k.target[2] === 0);
    const first = Math.ceil(shot.start * program.fps - 1e-6);
    const count = Math.max(1, Math.ceil(shot.end * program.fps - 1e-6) - first);
    const n = Math.min(3, count);
    for (let i = 0; i < n; i++) {
      const t = Math.max(shot.start, (first + Math.floor((i + .5) * count / n)) / program.fps);
      frames.push({ f: frames.length + 1, shot, index, auto, main: i === Math.floor(n / 2), t: t < shot.end ? t : shot.start });
    }
  }
  return frames;
}

async function extract(frames, { file, ffmpeg, signal, onProgress }) {
  if (typeof file !== 'string' || !isAbsolute(file) || !(await stat(file).catch(() => null))?.isFile()) {
    throw new Error('Expected a local video file');
  }
  const dir = await mkdtemp(join(tmpdir(), 'whitebox-'));
  try {
    const output = join(dir, 'frame.jpg');
    for (const frame of frames) {
      onProgress?.({ stage: 'vision-frames', progress: .3 * (frame.f - 1) / frames.length });
      signal?.throwIfAborted();
      try {
        await run(ffmpeg, ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file',
          '-format_whitelist', 'mov,matroska,webm,avi,mpeg,mpegts,flv,asf,ogg,gif',
          '-ss', frame.t.toFixed(6), '-threads', '2', '-i', file, '-map', '0:v:0', '-an', '-sn',
          '-frames:v', '1', '-filter_threads', '1', '-vf',
          'scale=768:768:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1',
          '-threads', '1', '-q:v', '4', '-map_metadata', '-1', '-y', output],
        { signal, windowsHide: true, timeout: 20000, killSignal: 'SIGKILL' });
        const jpeg = await readFile(output);
        await rm(output); // No stale frame if a later seek reaches EOF.
        if (!jpeg.length || jpeg.length > 1024 * 1024) throw new Error();
        frame.data = jpeg.toString('base64');
      } catch {
        signal?.throwIfAborted();
        throw new Error('Could not extract video frame ' + frame.f);
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function toPrompt({ box: [l, t, r, b], ...item }) {
  return { ...item, box_2d: [t, l, b, r].map(x => Math.round(1000 * x)) };
}

function prompt(frames, references, catalog, correction) {
  const content = [];
  const text = value => content.push({ type: 'text', text: JSON.stringify(value) });
  const image = frame => content.push({ type: 'image',
    source: { type: 'base64', media_type: 'image/jpeg', data: frame.data } });
  text({ known: Object.fromEntries(catalog), correction });
  for (const { frame, items, location } of references) {
    text({ reference: frame.f, location, items: items.map(toPrompt) });
    image(frame);
  }
  for (const frame of frames) {
    text({ target: frame.f, shot: frame.index + 1, mode: frame.main ? 'MAIN' : 'TRACK', seconds: round(frame.t) });
    image(frame);
  }
  return content;
}

async function request({ client, model, signal }, content) {
  signal?.throwIfAborted();
  const timeout = AbortSignal.timeout(300000);
  const opts = { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, maxRetries: 0 };
  const params = { model, system, max_tokens: 16384, messages: [{ role: 'user', content }] };
  if (client.__provider === 'gemini') params.__jsonHint = 'Return a JSON object with a frames array.';
  try {
    // Never persist raw replies in conversation traces. Disable SDK retries and
    // stop the compatible adapter's automatic HTTP retries at the first error.
    const result = await traceScope.exit(() => {
      if (!client.__provider || client.__provider === 'anthropic') return client.messages.create(params, opts);
      return createMessage({ ...client, __fetch: async (...args) => {
        const response = await client.__fetch(...args);
        if (!response.ok) {
          await response.body?.cancel();
          throw new Error();
        }
        return response;
      } }, params, opts);
    });
    return textOf(result);
  } catch {
    signal?.throwIfAborted();
    throw new Error(timeout.aborted ? 'Vision request timed out' : 'Vision request failed. Check the configured image model.');
  }
}

// Only re-partition automatic drafts. Explicit scene boundaries, edited
// assets and legacy programs keep their original coordinate systems.
function groupLocations(out, observations, ids) {
  const { sceneGrouping, mode } = out.provenance ?? {};
  if (sceneGrouping !== 'automatic' && !(sceneGrouping == null && mode === 'video')) return false;
  const fixtures = new Map();
  for (const { frame, items, location } of observations) {
    if (location) frame.shot.location = location;
    if (!fixtures.has(frame.shot)) fixtures.set(frame.shot, new Map());
    for (const { type, id } of items) {
      if (types[type][3] && type !== 'set') fixtures.get(frame.shot).set(id, type);
    }
  }
  const groups = [];
  let previous, location;
  for (const scene of out.scenes) {
    const locked = scene.space || scene.objects.some(o =>
      o.shared || o.keys || o.kind === 'person' || !['edge-layout', 'assumed'].includes(o.source));
    for (const shot of scene.shots) {
      const sameScene = previous?.scene === scene;
      let join = sameScene;
      if (previous && !locked && !previous.locked) {
        const prior = fixtures.get(previous.shot);
        const shared = new Set();
        for (const [id, type] of fixtures.get(shot) ?? []) {
          if (prior?.get(id) === type) shared.add(type);
        }
        // Locations take precedence. Without a pair of location labels,
        // require multiple distinct fixtures to override a local cut.
        if (location && shot.location) join = location === shot.location;
        else if (shared.size >= 2) join = true;
      }
      if (!join) {
        groups.push({ scene, shots: [] });
        location = undefined;
      }
      groups.at(-1).shots.push(shot);
      location ??= shot.location;
      previous = { scene, shot, locked };
    }
  }
  function unique(base) {
    let id = base;
    while (ids.has(id)) id += '-v';
    ids.add(id);
    return id;
  }
  let changed = false;
  out.scenes = groups.map(({ scene, shots }, i) => {
    if (shots[0] === scene.shots[0] && shots.length === scene.shots.length) {
      if (/^场次 \d+$/.test(scene.name)) scene.name = '场次 ' + (i + 1);
      return scene;
    }
    changed = true;
    const id = shots[0] === scene.shots[0] ? scene.id : unique('vision-scene-' + (i + 1));
    const objects = [{ id: unique(id + '-floor'), ...floorFor(shots) }];
    // Restore the local background in any uncovered portion without
    // copying another space's backdrop or discarding its fallback layout.
    for (const source of out.scenes) {
      const overlap = shots.filter(shot => source.shots.includes(shot));
      if (!overlap.length) continue;
      for (const obj of source.objects.filter(o => o.source === 'edge-layout')) {
        const copy = { ...obj, id: unique(id + '-' + obj.id) };
        if (overlap.length < shots.length) {
          copy.keys = shots.map(s => ({ t: s.start, position: obj.position, visible: overlap.includes(s) }));
        }
        objects.push(copy);
      }
    }
    return { id, name: '场次 ' + (i + 1), shots, objects };
  });
  return changed;
}

function makeObject(points, frames, sceneStart, id) {
  const { item, position, size, rotation, frame: { shot } } = points[0];
  const [label, kind] = types[item.type];
  const keys = [];
  const key = (t, p, visible) => keys.push({ t, position: p.position, size: p.size, rotation: p.rotation, visible });
  const samples = frames.filter(f => f.shot === shot);
  // Hold a sample until halfway to the first missing observation. A hidden
  // key at scene start prevents pre-roll. Never interpolate across cuts.
  let previous;
  if (types[item.type][3] || item.type === 'vehicle' && points.length === 1) {
    if (sceneStart < shot.start) key(sceneStart, points[0], false);
    key(shot.start, points[0], true);
    key(shot.end, points[0], false);
  } else for (const [i, sample] of samples.entries()) {
    const p = points.find(p => p.frame === sample);
    const boundary = i ? (samples[i - 1].t + sample.t) / 2 : shot.start;
    if (p && !previous) {
      if (!keys.length && sceneStart < boundary) key(sceneStart, p, false);
      if (boundary < sample.t) key(boundary, p, true);
    }
    if (p) key(sample.t, p, true);
    else if (previous) key(boundary, previous, false);
    previous = p;
  }
  if (previous) key(shot.end, previous, false);
  return {
    id, name: label + ' ' + item.id, kind, position, size, rotation, keys, source: 'vision', trackId: item.id, role: item.type,
    color: types[item.type][3] ? '#cccccc' : '#b0cadd',
    observations: points.map(({ frame, item: { id, type, ...fields }, error }) =>
      ({ t: frame.t, ...fields, projectionError: error })),
  };
}

function mergeTracks(scene, additions, trace, preserveProgram) {
  const changed = new Set(scene.shots.filter(s => additions.has(s)));
  if (!changed.size) return;
  const removed = new Set();
  scene.objects = scene.objects.filter(o => {
    if (preserveProgram || supplied(o) || o.source === 'assumed') return true;
    if (o.source === 'edge-layout') {
      o.keys = scene.shots.map(s => ({ t: s.start, position: o.position,
        visible: !changed.has(s) && o.keys?.find(k => k.t === s.start)?.visible !== false }));
      if (o.keys.some(k => k.visible)) return true;
    } else {
      const start = o.keys?.find(k => k.visible !== false)?.t ?? scene.shots[0].start;
      const end = o.keys?.at(-1)?.visible === false ? o.keys.at(-1).t : scene.shots.at(-1).end;
      const shot = scene.shots.find(s => start >= s.start && end <= s.end);
      if (!changed.has(shot)) return true;
    }
    removed.add(o.id);
    return false;
  });
  for (const shot of changed) {
    const objects = additions.get(shot);
    scene.objects.push(...objects);
    const row = trace?.find?.(s => s.shotId === shot.id);
    if (Array.isArray(row?.tracks)) row.tracks = [...row.tracks.filter(id => !removed.has(id)), ...objects.map(o => o.id)];
  }
}

function selectReferences(observations) {
  // Carry the newest MAIN over the batch boundary even if its set is bare.
  const latest = observations.find(o => o.frame.main && (o.location || o.items.length));
  const selected = latest ? [latest] : [];
  const ids = new Set(latest?.items.map(o => o.id));
  let best, max = 0;
  for (const obs of observations) {
    if (obs === latest) continue;
    const score = (obs.location && obs.location !== latest?.location ? 2 : 0) +
      obs.items.reduce((sum, item) => sum + (ids.has(item.id) ? 0 :
        item.confidence * (types[item.type][3] ? 2 : 1)), 0);
    if (score > max) { best = obs; max = score; }
  }
  if (best) selected.push(best);
  return selected;
}

async function solve(frames, references, catalog, aspect, opts, trace) {
  let best, correction;
  const attempts = [];
  for (let pass = 0; pass < 2; pass++) {
    opts.onProgress?.({ stage: pass ? 'vision-repair' : 'vision-track',
      batch: trace.batches.length + 1, batches: trace.totalBatches,
      progress: .3 + .65 * (trace.batches.length + pass / 2) / trace.totalBatches });
    opts.signal?.throwIfAborted();
    const content = prompt(frames, references, catalog, correction);
    trace.requests++;
    trace.imagesSent += frames.length + references.length;
    let text;
    try {
      text = await request(opts, content);
    } catch (error) {
      opts.signal?.throwIfAborted();
      if (!best) throw error;
      attempts.push({ issues: [{ code: 'correction-request-failed' }] });
      break;
    }
    opts.signal?.throwIfAborted();
    const parsed = decode(text, frames, catalog);
    const candidate = parsed.observations ? fit(parsed, aspect, catalog) : parsed;
    const { count, meanError, issues } = candidate;
    attempts.push({ issues, ...(count != null && { count, meanError }) });
    // Do not let a retry "fix" an inconsistent track by dropping its evidence.
    const improved = best && count >= best.count && (issues.length < best.issues.length ||
      (issues.length === best.issues.length && meanError < best.meanError));
    if (candidate.observations && (!best || improved)) {
      best = { ...candidate, pass };
    }
    if (!issues.length) break;
    correction = { issues: issues.slice(0, 24), prior: candidate.observations?.map(({ frame, items, location }) => ({ f: frame.f, location, items: items.map(toPrompt) })) };
  }
  if (!best) throw new Error('Invalid vision observations after correction (' + attempts.at(-1).issues[0].code + ')');
  const locations = new Map(best.observations.map(o => [o.frame.f, o.location]));
  trace.batches.push({
    frames: frames.map(({ f, index, t }) => ({ f, shot: index + 1, t,
      ...(locations.get(f) && { location: locations.get(f) }) })),
    references: references.map(({ frame }) => frame.f), attempts, selected: best.pass,
  });
  return best;
}

export async function refineWhitebox(program, { file, ffmpeg, client, model, signal, onProgress, preserveProgram = false }) {
  signal?.throwIfAborted();
  if (!client?.messages?.create || typeof model !== 'string' || !model.trim()) throw new Error('Configure an image model first');
  const out = structuredClone(program);
  const frames = plan(out, preserveProgram);
  const opts = { file, ffmpeg, client, model, signal, onProgress };
  await extract(frames, opts);
  const ids = new Set(out.scenes.flatMap(s => [s.id, ...s.shots.map(x => x.id), ...s.objects.map(x => x.id)]));
  const trace = {
    frames: frames.length, requests: 0, imagesSent: 0, batches: [],
    totalBatches: Math.ceil((frames.at(-1).index + 1) / batchSize),
    assumptions: [
      'Sampled locations and cross-cut object matches are model estimates. Confidence is self-reported.',
      'Depth uses assumed sizes, supports and relative layers. Only estimated cameras may change elevation and translation scale.',
      'Projection error compares inferred centres and apparent heights, in image heights. It is not ground truth.',
    ],
  };
  const additions = new Map(), observations = [], tracks = [];
  let references = [], catalog = new Map(), failure;
  for (let i = 0; i < trace.totalBatches; i++) {
    const batch = frames.filter(frame => Math.floor(frame.index / batchSize) === i);
    let result;
    try {
      result = await solve(batch, references, catalog, out.width / out.height, opts, trace);
    } catch (error) {
      signal?.throwIfAborted();
      failure = error;
      trace.batches.push({ frames: batch.map(({ f, index, t }) => ({ f, shot: index + 1, t })),
        references: references.map(({ frame }) => frame.f), attempts: [], selected: null, failed: true });
      // Transport failure: do not send more footage. Keep all unprocessed shots.
      if (!error.message.startsWith('Invalid vision observations')) break;
      continue;
    }
    for (const [shot, shift] of result.offsets) shot.camera = shot.camera.map(k => shiftCamera(k, shift));
    catalog = result.known;
    references = selectReferences([...result.observations].reverse().concat(references));
    observations.push(...result.observations);
    tracks.push(...result.tracks.values());
  }
  if (failure && !tracks.length && !observations.some(o => o.location)) throw failure;
  trace.regrouped = !preserveProgram && groupLocations(out, observations, ids);
  for (const points of tracks) {
    const { frame, item } = points[0];
    const scene = out.scenes.find(s => s.shots.includes(frame.shot));
    let id = 'vision-' + (frame.index + 1) + '-' + item.id;
    while (ids.has(id)) id += '-v';
    ids.add(id);
    if (!additions.has(frame.shot)) additions.set(frame.shot, []);
    additions.get(frame.shot).push(makeObject(points, frames, scene.shots[0].start, id));
  }
  for (const { shot, main, auto, index } of frames) {
    if (!main || !auto || !additions.has(shot)) continue;
    let id = 'vision-' + (index + 1) + '-backdrop';
    while (ids.has(id)) id += '-v';
    const scene = out.scenes.find(s => s.shots.includes(shot));
    const objects = additions.get(shot);
    const wall = backdrop(shot, objects, out.width / out.height, id, scene.shots[0].start);
    if (wall) { objects.push(wall); ids.add(id); }
  }
  for (const scene of out.scenes) mergeTracks(scene, additions, out.provenance?.trace, preserveProgram);
  const covered = new Set(additions.keys());
  if (trace.regrouped) for (const { frame, location } of observations) if (location) covered.add(frame.shot);
  trace.enhancedShots = covered.size;
  out.provenance = { ...out.provenance, vision: trace };
  out.provenance.validation = validateProgram(out);
  if (!out.provenance.validation.ok) throw new Error('Invalid refined whitebox');
  onProgress?.({ stage: 'done', progress: 1 });
  signal?.throwIfAborted();
  return out;
}
