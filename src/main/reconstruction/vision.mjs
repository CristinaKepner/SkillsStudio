// All measurements are in a fixed, normalized raster. Only a few frames are live at once.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseProbe } from '../media/analyze.mjs';
import { run } from '../media/tools.mjs';

import { W, H, histogram, distance, difference, flow, fit, layout } from './vision-core.mjs';
export { W, H };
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
      last.samples.push({ t, ...motion });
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
