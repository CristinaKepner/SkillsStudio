// All measurements are in a fixed, normalized raster. Only a few frames are live at once.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseProbe } from '../media/analyze.mjs';
import { run } from '../media/tools.mjs';

export const W = 128, H = 80;
const N = W * H;
const input = file => ['-nostdin', '-hide_banner', '-protocol_whitelist', 'file',
  '-format_whitelist', 'mov,matroska,webm,avi,mpeg,mpegts,flv,asf,ogg,gif,rawvideo,m4v,h264,hevc,yuv4mpegpipe',
  '-threads', '3', '-i', resolve(file)];

export async function inspect(ffmpeg, file, signal) {
  signal?.throwIfAborted();
  if (!(await stat(file)).isFile()) throw new Error('Expected a local video file');
  const { stderr } = await run(ffmpeg, input(file), { signal, allowFail: true, timeoutMs: 30000 });
  signal?.throwIfAborted();
  const { width, height, fps, duration } = parseProbe(stderr);
  if (!(width && height && duration && fps)) throw new Error('Cannot read video dimensions, duration or frame rate');
  return { width, height, fps, duration };
}

async function* frames(ffmpeg, file, rate, signal) {
  signal?.throwIfAborted();
  const child = spawn(ffmpeg, [...input(file), '-loglevel', 'error', '-map', '0:v:0', '-an',
    '-filter_threads', '1', '-vf', `setpts=PTS-STARTPTS,fps=${rate}:round=near:eof_action=pass,scale=${W}:${H}:flags=area`,
    '-pix_fmt', 'yuv420p', '-threads', '1', '-f', 'rawvideo', 'pipe:1'],
  { signal, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const done = once(child, 'close').catch(e => [null, e]);
  let error = '', tail = Buffer.alloc(0);
  child.stderr.on('data', buf => { error = (error + buf).slice(-512); });
  const bytes = N * 1.5;
  try {
    for await (const chunk of child.stdout) {
      tail = tail.length ? Buffer.concat([tail, chunk]) : chunk;
      while (tail.length >= bytes) {
        signal?.throwIfAborted();
        yield tail.subarray(0, bytes);
        tail = tail.subarray(bytes);
      }
    }
    const [code, reason] = await done;
    signal?.throwIfAborted();
    if (code !== 0 || tail.length) throw reason instanceof Error ? reason : new Error('Video decode failed. ' + error);
  } finally {
    if (child.exitCode === null) child.kill('SIGKILL');
  }
}

// Smoothed Y, Cb, Cr histograms. Each channel has unit mass before weighting.
function histogram(frame) {
  const bins = new Float32Array(51);
  for (let i = 0; i < N * 1.5; i += 2) {
    const channel = i < N ? 0 : i < N * 1.25 ? 1 : 2;
    const index = channel * 17 + (frame[i] >> 4);
    const weight = (channel ? 2 : 1) / N;
    const part = (frame[i] & 15) / 16;
    bins[index] += weight * (1 - part);
    bins[index + 1] += weight * part;
  }
  return bins;
}

function distance(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / 2;
}

function difference(a, b) {
  let sum = 0;
  for (let i = 0; i < N; i += 3) sum += Math.abs(a[i] - b[i]);
  return sum * 3 / N;
}

function patchCost(a, b, i, j) {
  let cost = 0;
  for (let v = -3; v <= 3; v += 2) {
    for (let u = -3; u <= 3; u += 2) {
      const k = v * W + u;
      cost += Math.abs(a[i + k] - b[j + k]);
    }
  }
  return cost;
}

// Sparse block matching with a small displacement penalty for repetitive textures.
function flow(a, b) {
  const matches = [];
  for (let y = 12; y < H - 11; y += 9) {
    for (let x = 12; x < W - 11; x += 9) {
      const i = y * W + x;
      if (patchCost(a, a, i - 1 - W, i + 1 + W) < 85) continue;
      let best = patchCost(a, b, i, i), dx = 0, dy = 0;
      if (best > 20) {
        for (let v = -8; v <= 8; v++) {
          for (let u = -8; u <= 8; u++) {
            const score = patchCost(a, b, i, i + v * W + u) + 1.5 * (Math.abs(u) + Math.abs(v));
            if (score < best) { best = score; dx = u; dy = v; }
          }
        }
      }
      if (best < 280) matches.push({ x: x - W / 2, y: y - H / 2, dx, dy });
    }
  }
  return matches;
}

const median = values => values.sort((a, b) => a - b)[values.length >> 1];
const residual = (p, dx, dy, zoom) => Math.hypot(p.dx - dx - zoom * p.x, p.dy - dy - zoom * p.y);

// Minimize clipped endpoint error over translation and isotropic expansion.
// Reject local consensus (e.g. one moving car against a flat sky) as camera evidence.
function fit(all) {
  // A deterministic subset checks generalization to blocks not used by the estimator.
  const heldOut = all.filter((_, i) => i % 5 === 4);
  const matches = all.filter((_, i) => i % 5 !== 4);
  const score = (x, y, z) => matches.reduce((sum, p) => sum + Math.min(3, residual(p, x, y, z)), 0);
  const before = score(0, 0, 0);
  let dx = 0, dy = 0, zoom = 0, after = before;
  if (matches.length >= 8 && before > 0) {
    for (let i = -12; i <= 12; i++) {
      const z = i / 100;
      const x = median(matches.map(p => p.dx - p.x * z));
      const y = median(matches.map(p => p.dy - p.y * z));
      const error = score(x, y, z);
      if (error >= after - 0.01 * matches.length) continue;
      const support = matches.filter(p => residual(p, x, y, z) <= 1.5);
      const cells = new Set(support.map(p => (p.x < 0 ? 1 : 0) + (p.y < 0 ? 2 : 0)));
      if (cells.size >= 3 && support.length >= matches.length * 0.52) {
        dx = x; dy = y; zoom = z; after = error;
      }
    }
  }
  return { dx, dy, zoom, matches: matches.length, before, after, heldOut };
}

// Components of changed pixels after compensating the camera. Keep the current
// high-contrast footprint where possible, rather than the vacated silhouette.
function foreground(a, b, { dx, dy, zoom }) {
  const cols = W / 4, rows = H / 4;
  const counts = new Uint8Array(cols * rows);
  const edges = new Uint8Array(counts.length);
  for (let y = 1; y < H - 1; y++) {
    const py = Math.round((y - H / 2 - dy) / (1 + zoom) + H / 2);
    if (py < 0 || py >= H) continue;
    for (let x = 1; x < W - 1; x++) {
      const px = Math.round((x - W / 2 - dx) / (1 + zoom) + W / 2);
      const i = y * W + x;
      if (px < 0 || px >= W || Math.abs(a[py * W + px] - b[i]) < 24) continue;
      const cell = (y >> 2) * cols + (x >> 2);
      counts[cell]++;
      if (Math.abs(b[i + 1] - b[i - 1]) + Math.abs(b[i + W] - b[i - W]) > 20) edges[cell]++;
    }
  }
  const boxes = [];
  for (let k = 0; k < counts.length; k++) {
    if (counts[k] < 4) continue;
    const queue = [k];
    counts[k] = 0;
    let left = cols, right = 0, top = rows, bottom = 0, contrast = 0;
    for (const c of queue) {
      const x = c % cols, y = Math.floor(c / cols);
      left = Math.min(left, x); top = Math.min(top, y);
      right = Math.max(right, x + 1); bottom = Math.max(bottom, y + 1);
      contrast += edges[c];
      for (const n of [c - 1, c + 1, c - cols, c + cols]) {
        if (counts[n] >= 4 && Math.abs(n % cols - x) <= 1) { queue.push(n); counts[n] = 0; }
      }
    }
    if (queue.length < 3 || right - left > cols * .75 || bottom - top > rows * .9) continue;
    boxes.push({ x: (left + right) / (2 * cols), y: (top + bottom) / (2 * rows),
      w: (right - left) / cols, h: (bottom - top) / rows, score: queue.length + contrast });
  }
  return boxes.sort((a, b) => b.score - a.score).slice(0, 4);
}

// Candidate background masses between strong vertical edges in the opening view.
function layout(frame) {
  const columns = [];
  for (let x = 2; x < W - 2; x++) {
    let strength = 0;
    for (let y = 8; y < H - 8; y++) strength += Math.abs(frame[y * W + x - 1] - frame[y * W + x + 1]);
    if (strength > 600) columns.push({ x, strength });
  }
  const bounds = [0, W];
  for (const { x } of columns.sort((a, b) => b.strength - a.strength)) {
    if (bounds.every(v => Math.abs(v - x) >= 13)) bounds.push(x);
    if (bounds.length >= 7) break;
  }
  bounds.sort((a, b) => a - b);
  return bounds.slice(1).map((end, i) => {
    const start = bounds[i];
    let light = 0, row = H / 2, peak = 0;
    for (let y = 4; y < H - 4; y++) {
      let edge = 0;
      for (let x = start; x < end; x++) {
        light += frame[y * W + x];
        edge += Math.abs(frame[y * W + x] - frame[(y - 1) * W + x]);
      }
      if (edge > peak) { peak = edge; row = y; }
    }
    return { x: (start + end) / (2 * W), w: (end - start) / W, edgeY: row / H,
      luma: Math.round(light / ((end - start) * (H - 8))) };
  });
}

export async function analyze(ffmpeg, file, info, schedule, signal, progress) {
  const rate = Math.min(info.fps, 30);
  const step = Math.max(1, Math.round(rate / 6));
  let previous, previousHist, anchor, last, index = 0, baseline = 0;
  const shots = [];
  for await (const frame of frames(ffmpeg, file, rate, signal)) {
    const t = Number((index / rate).toFixed(6));
    if (t >= info.duration) break;
    const hist = histogram(frame);
    const change = previous ? difference(previous, frame) : 0;
    const delta = previousHist ? distance(previousHist, hist) : 0;
    const cut = t - (last?.start ?? 0) > .18 && info.duration - t > .1 &&
      ((change > Math.max(15, baseline * 2.2) && (delta > .10 || change > 40 || change > Math.max(23, baseline * 4))) || delta > .48);
    if (!last || (schedule ? t >= last.end : cut)) {
      do {
        const slot = schedule?.[shots.length];
        if (last && !schedule) last.end = t;
        const similarity = last ? 1 - distance(last.hist, hist) : null;
        const covered = !slot || t < slot.end;
        last = { start: slot?.start ?? t, end: slot?.end ?? info.duration, similarity, hist,
          boundary: covered ? { change, delta } : null, layout: covered ? layout(frame) : [], samples: [] };
        shots.push(last);
        anchor = frame;
        baseline = 0;
      } while (schedule && t >= last.end && shots.length < schedule.length);
    }
    if (!last.samples.length || index % step === 0) {
      const motion = fit(anchor === frame ? [] : flow(anchor, frame));
      const boxes = anchor === frame ? [] : foreground(anchor, frame, motion);
      last.samples.push({ t, ...motion, boxes });
      anchor = frame;
    }
    previous = frame;
    previousHist = hist;
    baseline = .8 * baseline + .2 * change;
    if (index++ % Math.ceil(rate) === 0) progress(t / info.duration);
  }
  if (!shots.length) throw new Error('No video frames decoded');
  return { shots, rate, step, frames: index };
}
