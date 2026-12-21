// Optional, local, shot-local mannequin pass. The host supplies the trusted
// application worker path, never a path from the reconstruction document.
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { cameraAt, clamp, lift, round } from './geometry.mjs';
import { validateProgram } from './validate.mjs';

const MAX_FRAMES = 100;
const HEIGHT = 1.72, FACE_HEIGHT = .22;
const SOURCE = 'yunet';

function run(executable, args, signal, request) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    // Wait for exit before removing the frame directory, including on abort.
    const kill = () => child.kill('SIGKILL');
    const child = execFile(executable, args, {
      windowsHide: true, timeout: 120000, killSignal: 'SIGKILL', maxBuffer: 4 * 1024 * 1024,
      env: request ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : process.env,
    }, (err, stdout) => {
      signal?.removeEventListener('abort', kill);
      if (err) reject(err);
      else resolve(stdout);
    });
    signal?.addEventListener('abort', kill, { once: true });
    child.stdin?.on('error', kill);
    child.stdin?.end(request && JSON.stringify(request));
  });
}

function visibleDuring(o, shot) {
  if (!o.keys?.length) return o.visible !== false;
  let visible = o.visible ?? true;
  for (const k of o.keys) {
    if (k.t >= shot.end) break;
    if (k.t > shot.start && visible) return true;
    visible = k.visible ?? visible;
  }
  return visible;
}

// Spend the budget on the most sparsely sampled shots first. Sample centres
// on the same constant-rate timeline as the motion pass, not across cuts.
function plan(program, rate) {
  const jobs = [];
  for (const scene of program.scenes) {
    const people = scene.objects.filter(o => o.kind === 'person');
    for (const shot of scene.shots) {
      if (people.some(o => visibleDuring(o, shot))) continue;
      const first = Math.ceil(shot.start * rate - .0001);
      const frames = Math.ceil(shot.end * rate - .0001) - first;
      if (frames < 1) continue;
      const duration = shot.end - shot.start;
      jobs.push({ shot, first, frames, duration, count: 0, limit: Math.min(frames, Math.ceil(duration * 4)) });
    }
  }
  for (let i = 0; i < MAX_FRAMES; i++) {
    let best, priority = 0;
    for (const job of jobs) {
      if (job.count >= job.limit) continue;
      const p = job.duration / (job.count || .001);
      if (p > priority) { priority = p; best = job; }
    }
    if (!best) break;
    best.count++;
  }
  return jobs.flatMap(({ shot, first, frames, count }) =>
    Array.from({ length: count }, (_, i) => {
      const frame = first + Math.floor((i + .5) * frames / count);
      return { shotId: shot.id, frame, t: Math.max(shot.start, round(frame / rate)) };
    }));
}

async function detect(file, ffmpeg, worker, rate, samples, signal, notify) {
  const dir = await mkdtemp(join(tmpdir(), 'studio-actors-'));
  try {
    const selection = samples.map(s => 'eq(n,' + s.frame + ')').join('+');
    const filter = `setpts=PTS-STARTPTS,fps=${rate}:round=near:eof_action=pass,select='${selection}',scale=640:640:force_original_aspect_ratio=decrease`;
    await run(ffmpeg, ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file',
      '-format_whitelist', 'mov,matroska,webm,avi,mpeg,mpegts,flv,asf,ogg,gif,rawvideo,m4v,h264,hevc,yuv4mpegpipe',
      '-threads', '3', '-i', resolve(file), '-map', '0:v:0', '-an', '-filter_threads', '1',
      '-vf', filter, '-vsync', '0', '-frames:v', String(samples.length), '-threads', '1',
      '-q:v', '2', join(dir, '%03d.jpg')], signal);
    signal?.throwIfAborted();
    const paths = (await readdir(dir)).filter(p => /^\d{3}\.jpg$/.test(p)).sort().map(p => join(dir, p));
    if (!paths.length) return null;
    notify(.35);
    const result = JSON.parse(await run(process.execPath, [worker], signal, { kind: 'faces', paths }));
    if (!Array.isArray(result) || result.length !== paths.length || !result.every(Array.isArray)) return null;
    return result;
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

// Greedy one-to-one association by centre and apparent size. No embeddings,
// identity or association across a cut. Allow one missed sample.
function associate(frames) {
  const tracks = [];
  for (const [i, { t, boxes }] of frames.entries()) {
    const pairs = [];
    const points = boxes.map(({ x, y, w, h }) => ({ x: x + w / 2, y: y + h / 2, w, h, t }));
    for (const track of tracks) {
      if (i - track.last > 2) continue;
      const p = track.points.at(-1);
      for (const q of points) {
        const ratio = Math.abs(Math.log(p.h / q.h));
        const cost = Math.hypot(p.x - q.x, p.y - q.y) + .12 * ratio;
        if (ratio < .65 && cost < clamp(.8 * p.h, .10, .3)) pairs.push({ track, q, cost });
      }
    }
    const used = new Set();
    for (const { track, q } of pairs.sort((a, b) => a.cost - b.cost)) {
      if (used.has(q) || track.last === i) continue;
      track.points.push(q);
      track.last = i;
      used.add(q);
    }
    for (const q of points) if (!used.has(q)) tracks.push({ first: i, last: i, points: [q] });
  }
  return tracks.filter(track => track.points.length >= 2);
}

function mannequin(track, shot, sceneStart, frames, aspect, id, name) {
  const keys = track.points.map(p => {
    const camera = cameraAt(shot.camera, p.t);
    const depth = camera.orthoHeight ? 5 : FACE_HEIGHT / (2 * p.h * Math.tan(camera.fov * Math.PI / 360));
    const position = lift(camera, aspect, p.x, p.y, depth);
    // Object origin is the body centre. Keep the estimated face at the
    // observed image location, without assuming a known floor contact.
    position[1] = round(position[1] - (HEIGHT - FACE_HEIGHT) / 2);
    return { t: p.t, position, visible: true };
  });
  const first = keys[0], last = keys.at(-1);
  const start = track.first === 0 ? shot.start : (frames[track.first - 1].t + first.t) / 2;
  const end = track.last === frames.length - 1 ? shot.end : (frames[track.last + 1].t + last.t) / 2;
  if (start < first.t) keys.unshift({ ...first, t: start });
  if (sceneStart < start) keys.unshift({ ...first, t: sceneStart, visible: false });
  keys.push({ ...last, t: end, visible: false });
  return { id, name, source: SOURCE, kind: 'person', size: [.5, HEIGHT, .36], color: '#dfc6ae',
    position: first.position, keys, imageTrack: track.points };
}

function overlaps(box, actors, step, aspect) {
  // Only suppress a generated residual when most of its samples fall inside
  // the estimated head/torso region at the same time.
  const points = box.imageTrack;
  if (box.source !== 'motion-residual' || !points?.length) return false;
  const hits = points.filter(p => actors.some(a => a.imageTrack.some(q =>
    Math.abs(p.t - q.t) <= step * .65 && Math.abs(p.x - q.x) <= 1.35 * q.h / aspect &&
    p.y >= q.y - q.h * .75 && p.y <= q.y + q.h * 5)));
  return hits.length > points.length / 2;
}

function augment(program, samples, detections) {
  const aspect = program.width / program.height;
  const groups = new Map();
  const report = { detector: 'YuNet', sampledFrames: detections.length, detections: 0, tracks: 0,
    assumedHeightM: HEIGHT, assumedFaceHeightM: FACE_HEIGHT,
    method: 'Anonymous within-shot tracks from repeated face boxes. Depth, body centre and stature are estimates. No identity or ground contact inferred.',
    shots: [] };
  for (const [i, boxes] of detections.entries()) {
    const { shotId, t } = samples[i];
    if (!groups.has(shotId)) groups.set(shotId, []);
    const valid = boxes.filter(b => b && [b.x, b.y, b.w, b.h].every(Number.isFinite) &&
      b.x >= 0 && b.y >= 0 && b.w > 0 && b.h > 0 && b.x + b.w <= 1.00001 && b.y + b.h <= 1.00001);
    groups.get(shotId).push({ t, boxes: valid });
    report.detections += valid.length;
  }
  const result = structuredClone(program);
  const meta = result.provenance ??= {};
  const ids = new Set(result.scenes.flatMap(s => [s.id, ...s.shots.map(k => k.id), ...s.objects.map(o => o.id)]));
  for (const scene of result.scenes) for (const shot of scene.shots) {
    const frames = groups.get(shot.id);
    if (!frames) continue;
    const actors = associate(frames).map((track, i) => {
      let id = shot.id + '-actor-' + (i + 1);
      while (ids.has(id)) id += '-local';
      ids.add(id);
      return mannequin(track, shot, scene.shots[0].start, frames, aspect, id, '匿名人物 ' + (++report.tracks));
    });
    const removed = [];
    if (actors.length) {
      const step = (shot.end - shot.start) / frames.length;
      scene.objects = scene.objects.filter(o => {
        if (!overlaps(o, actors, step, aspect) || !o.imageTrack.every(p => p.t >= shot.start && p.t < shot.end)) return true;
        removed.push(o.id);
        return false;
      });
      scene.objects.push(...actors);
      const trace = meta.trace?.find(s => s.shotId === shot.id);
      if (trace?.tracks) trace.tracks = [...trace.tracks.filter(id => !removed.includes(id)), ...actors.map(o => o.id)];
    }
    report.shots.push({ shotId: shot.id, sampledFrames: frames.length, tracks: actors.map(o => o.id), removed });
  }
  meta.actors = report;
  if (report.tracks && Array.isArray(meta.assumptions)) {
    meta.assumptions = meta.assumptions.map(s => s === 'Edge masses, floor and motion boxes are proxies. Only supplied actor marks or objects identify people.'
      ? 'Edge masses, floor and motion boxes are proxies. Anonymous mannequins are estimated from repeated face detections.' : s);
  }
  const validation = validateProgram(result);
  if (!validation.ok) return program;
  meta.validation = validation;
  return result;
}

export async function addLocalActors(program, { file, ffmpeg, worker, signal, onProgress } = {}) {
  signal?.throwIfAborted();
  if (!file || !ffmpeg || !worker || !isAbsolute(worker) || program.duration > 120 ||
      program.provenance?.actors?.detector === 'YuNet' || !validateProgram(program).ok) return program;
  const rate = Math.min(program.fps, 30);
  const samples = plan(program, rate);
  if (!samples.length) return program;
  const notify = progress => onProgress?.({ stage: 'actors', progress });
  let detections;
  try {
    if (!(await stat(worker)).isFile() || !(await stat(file)).isFile()) return program;
    notify(0);
    detections = await detect(file, ffmpeg, worker, rate, samples, signal, notify);
  } catch {
    // Optional native runtime, worker or model may be unavailable.
    signal?.throwIfAborted();
    return program;
  }
  signal?.throwIfAborted();
  if (!detections) return program;
  const result = augment(program, samples, detections);
  notify(1);
  return result;
}
