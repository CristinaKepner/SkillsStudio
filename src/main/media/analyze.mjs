// Local video analysis with ffmpeg only (no ffprobe needed): probe, shot cuts, keyframes,
// loudness. The output feeds the reverse-engineering prompt and the review UI.

import fs from 'node:fs';
import path from 'node:path';
import { run } from './tools.mjs';

export function parseProbe(stderr) {
  const out = { duration: null, width: null, height: null, fps: null, hasAudio: false, videoCodec: null, audioCodec: null };
  const d = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (d) out.duration = Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]);
  const v = stderr.match(/Stream #\S+.*?Video:\s*([a-z0-9_]+)[^\n]*?,\s*(\d{2,5})x(\d{2,5})[^\n]*/);
  if (v) {
    out.videoCodec = v[1];
    out.width = Number(v[2]);
    out.height = Number(v[3]);
    const f = v[0].match(/([\d.]+)\s*fps/) || v[0].match(/([\d.]+)\s*tbr/);
    if (f) out.fps = Number(f[1]);
    const rot = stderr.match(/rotation of (-?\d+(?:\.\d+)?) degrees|rotate\s*:\s*(-?\d+)/);
    if (rot) {
      const deg = Math.abs(Number(rot[1] ?? rot[2])) % 180;
      if (deg === 90) [out.width, out.height] = [out.height, out.width];
    }
  }
  const a = stderr.match(/Stream #\S+.*?Audio:\s*([a-z0-9_]+)/);
  if (a) {
    out.hasAudio = true;
    out.audioCodec = a[1];
  }
  return out;
}

export function parseSceneTimes(stderr) {
  const times = [];
  const re = /pts_time:\s*([\d.]+)/g;
  let m;
  while ((m = re.exec(stderr))) times.push(Number(m[1]));
  return [...new Set(times)].sort((a, b) => a - b);
}

/** Turn cut times into shots, folding flash cuts (< minLen) into the previous shot. */
export function shotsFromCuts(cuts, duration, minLen = 0.45) {
  const bounds = [0, ...cuts.filter((t) => t > 0 && t < duration), duration];
  const shots = [];
  let pendingStart = null; // a tiny opening segment waiting to join the next shot
  for (let i = 0; i < bounds.length - 1; i++) {
    const start = pendingStart ?? bounds[i];
    const end = bounds[i + 1];
    if (end - start < minLen) {
      if (shots.length) shots[shots.length - 1].end = end;
      else pendingStart = start;
      continue;
    }
    shots.push({ start, end });
    pendingStart = null;
  }
  if (pendingStart !== null) shots.push({ start: pendingStart, end: duration });
  return shots.map((s, i) => ({ idx: i + 1, start: round(s.start), end: round(s.end), dur: round(s.end - s.start) }));
}

function round(x) {
  return Math.round(x * 100) / 100;
}

/** Pick keyframe timestamps: one per shot (middle), extra start/end frames for long shots. */
export function pickFrames(shots, maxFrames = 24) {
  let chosen = shots;
  if (shots.length > maxFrames) {
    chosen = [];
    for (let i = 0; i < maxFrames; i++) chosen.push(shots[Math.floor((i * shots.length) / maxFrames)]);
  }
  const frames = chosen.map((s) => ({ shot: s.idx, t: round(s.start + s.dur / 2), role: 'mid' }));
  let budget = maxFrames - frames.length;
  const long = [...chosen].filter((s) => s.dur >= 3).sort((a, b) => b.dur - a.dur);
  for (const s of long) {
    if (budget < 2) break;
    frames.push({ shot: s.idx, t: round(s.start + Math.min(0.3, s.dur * 0.1)), role: 'start' });
    frames.push({ shot: s.idx, t: round(Math.max(s.start, s.end - Math.min(0.3, s.dur * 0.1))), role: 'end' });
    budget -= 2;
  }
  return frames.sort((a, b) => a.t - b.t);
}

export async function probe(ffmpeg, file) {
  const r = await run(ffmpeg, ['-hide_banner', '-i', file], { allowFail: true, timeoutMs: 60000 });
  const info = parseProbe(r.stderr);
  if (!info.duration) throw new Error('ffmpeg could not read this file as a video.');
  return info;
}

export async function analyzeVideo({ ffmpeg, file, outDir, maxFrames = 24, threshold = 0.3, signal, onProgress }) {
  fs.mkdirSync(path.join(outDir, 'frames'), { recursive: true });
  const info = await probe(ffmpeg, file);
  if (!info.width) throw new Error('No video stream found.');
  onProgress && onProgress('probe');

  const sc = await run(
    ffmpeg,
    ['-hide_banner', '-nostats', '-i', file, '-an', '-vf', `scale=320:-2,select='gt(scene,${threshold})',showinfo`, '-f', 'null', '-'],
    { signal, allowFail: true, timeoutMs: 20 * 60 * 1000 },
  );
  let cuts = parseSceneTimes(sc.stderr);
  let shots = shotsFromCuts(cuts, info.duration);
  // Very busy edits: retry with a stricter threshold to keep shot lists readable.
  if (shots.length > 120 && threshold < 0.5) {
    const sc2 = await run(ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-an', '-vf', `scale=320:-2,select='gt(scene,0.5)',showinfo`, '-f', 'null', '-'], { signal, allowFail: true });
    cuts = parseSceneTimes(sc2.stderr);
    shots = shotsFromCuts(cuts, info.duration);
  }
  onProgress && onProgress('shots');

  const frames = pickFrames(shots, maxFrames);
  await extractFrames({ ffmpeg, file, outDir, subdir: 'frames', frames, landscape: info.width >= info.height, signal });
  onProgress && onProgress('frames');

  let audio = null;
  if (info.hasAudio) {
    const vd = await run(ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'volumedetect,silencedetect=n=-40dB:d=0.6', '-f', 'null', '-'], { signal, allowFail: true });
    const mean = vd.stderr.match(/mean_volume:\s*(-?[\d.]+) dB/);
    const max = vd.stderr.match(/max_volume:\s*(-?[\d.]+) dB/);
    let silent = 0;
    const re = /silence_duration:\s*([\d.]+)/g;
    let m;
    while ((m = re.exec(vd.stderr))) silent += Number(m[1]);
    audio = { mean_db: mean ? Number(mean[1]) : null, max_db: max ? Number(max[1]) : null, silent_ratio: info.duration ? round(Math.min(1, silent / info.duration)) : null };
  }

  const durs = shots.map((s) => s.dur);
  const analysis = {
    schema: 'sslab.analysis/1',
    file: path.basename(file),
    ...info,
    duration: round(info.duration),
    aspect: aspectLabel(info.width, info.height),
    shot_count: shots.length,
    avg_shot_s: shots.length ? round(info.duration / shots.length) : null,
    median_shot_s: durs.length ? round([...durs].sort((a, b) => a - b)[Math.floor(durs.length / 2)]) : null,
    cuts_per_min: info.duration ? round((Math.max(0, shots.length - 1) * 60) / info.duration) : null,
    shots,
    frames: frames.filter((f) => f.file),
    audio,
    scene_threshold: threshold,
  };
  fs.writeFileSync(path.join(outDir, 'analysis.json'), JSON.stringify(analysis, null, 2));
  return analysis;
}

/** Write one JPEG per frame entry ({shot, t}) into outDir/subdir; sets f.file on success. */
export async function extractFrames({ ffmpeg, file, outDir, subdir, frames, landscape = true, signal }) {
  fs.mkdirSync(path.join(outDir, subdir), { recursive: true });
  const width = landscape ? 768 : 432;
  const jobs = frames.map((f, i) => async () => {
    const name = `f${String(i + 1).padStart(2, '0')}_s${f.shot}_${f.t.toFixed(2)}.jpg`;
    const out = path.join(outDir, subdir, name);
    await run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(f.t), '-i', file, '-frames:v', '1', '-vf', `scale=${width}:-2`, '-q:v', '4', out], { signal, timeoutMs: 120000 });
    f.file = `${subdir}/${name}`;
  });
  await pool(jobs, 4);
  return frames.filter((f) => f.file);
}

export function aspectLabel(w, h) {
  if (!w || !h) return null;
  const r = w / h;
  const known = [
    ['9:16', 9 / 16], ['3:4', 3 / 4], ['1:1', 1], ['4:3', 4 / 3], ['16:9', 16 / 9], ['1.85:1', 1.85], ['2.39:1', 2.39], ['2.33:1', 2.33], ['4:5', 0.8],
  ];
  let best = known[0];
  for (const k of known) if (Math.abs(k[1] - r) < Math.abs(best[1] - r)) best = k;
  return Math.abs(best[1] - r) < 0.03 ? best[0] : `${(r).toFixed(2)}:1`;
}

async function pool(jobs, n) {
  const queue = [...jobs];
  const workers = Array.from({ length: Math.min(n, queue.length) }, async () => {
    while (queue.length) {
      const j = queue.shift();
      try {
        await j();
      } catch {
        // a missing frame is not fatal; it is simply left out
      }
    }
  });
  await Promise.all(workers);
}
