// Render a footage cut: every piece of the timeline to a short file on one format (30 fps, the
// film's frame, PCM sound so nothing shifts at the joins), then one pass that joins them and lays
// the package over: subtitles, title and chapter cards (ASS through libass), a colour look, a
// logo, music ducked under the talk, and loudness.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { FPS } from './roughcut.mjs';
import { toAss, toSrt, defaultFont } from './package.mjs';

function ff(ffmpeg, args, { cwd, signal } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ['-v', 'error', '-nostdin', '-y', ...args], { cwd, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let err = '';
    p.stderr.on('data', (b) => { err += b; if (err.length > 20000) err = err.slice(-10000); });
    const stop = () => p.kill('SIGKILL');
    signal?.addEventListener('abort', stop, { once: true });
    p.on('error', reject);
    p.on('close', (code) => {
      signal?.removeEventListener('abort', stop);
      if (signal?.aborted) return reject(new Error('aborted'));
      if (code === 0) resolve();
      else reject(new Error(err.trim().split('\n').slice(-3).join(' ').slice(0, 400) || `ffmpeg exited ${code}`));
    });
  });
}

const filterCache = new Map();
/** Whether this ffmpeg was built with a filter (libass is not in every static build). */
export function hasFilter(ffmpeg, name) {
  const key = `${ffmpeg}|${name}`;
  if (!filterCache.has(key)) {
    filterCache.set(key, new Promise((resolve) => {
      const p = spawn(ffmpeg, ['-hide_banner', '-filters'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
      let out = '';
      p.stdout.on('data', (b) => { out += b; });
      p.on('error', () => resolve(false));
      p.on('close', () => resolve(new RegExp(`^\\s*\\S+\\s+${name}\\s`, 'm').test(out)));
    }));
  }
  return filterCache.get(key);
}

/** Fit a picture into the frame: fill and crop, or (when the shapes differ a lot) whole over a blurred copy. */
export function fitChain(w, h, W, H, label, out) {
  const ar = w && h ? w / h : W / H;
  const pad = Math.max(ar / (W / H), (W / H) / ar) > 1.5;
  if (!pad) return `${label}fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,format=yuv420p${out}`;
  const bw = Math.round(W / 4);
  const bh = Math.round(H / 4);
  return `${label}fps=${FPS},split[bg0${out.slice(1, -1)}][fg0${out.slice(1, -1)}];[bg0${out.slice(1, -1)}]scale=${bw}:${bh}:force_original_aspect_ratio=increase,crop=${bw}:${bh},boxblur=12:2,scale=${W}:${H}[bg${out.slice(1, -1)}];[fg0${out.slice(1, -1)}]scale=${W}:${H}:force_original_aspect_ratio=decrease[fg${out.slice(1, -1)}];[bg${out.slice(1, -1)}][fg${out.slice(1, -1)}]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p${out}`;
}

const fr = (t) => Math.round(t * FPS);
const sm = (t) => Math.round(t * FPS) * (48000 / FPS);
const UNIT = (dur) => ['-t', dur.toFixed(4), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2'];

/** One piece of the timeline to a file. */
export async function renderItem(ffmpeg, item, clips, { W, H, dst, signal }) {
  const f = clips.get(item.clip);
  const t0 = item.ranges[0].s;
  const t1 = item.ranges[item.ranges.length - 1].e;
  const args = ['-ss', t0.toFixed(4), '-t', (t1 - t0 + 0.2).toFixed(4), '-i', f.path];
  const K = item.ranges.length;
  let g = '';
  if (item.kind === 'broll') {
    const d = item.dur;
    if (!f.audio) args.push('-f', 'lavfi', '-t', d.toFixed(4), '-i', 'anullsrc=r=48000:cl=stereo');
    g += `${fitChain(f.w, f.h, W, H, '[0:v]', '[vf]')};[vf]trim=end_frame=${fr(d)},setpts=PTS-STARTPTS[v];`;
    // A clip's own sound under a quiet stretch: kept low, faded in and out.
    g += f.audio ? `[0:a]aresample=48000,apad=whole_dur=${(d + 0.1).toFixed(3)},atrim=end_sample=${sm(d)},asetpts=PTS-STARTPTS,volume=-9dB,afade=t=in:d=0.25,afade=t=out:st=${Math.max(0, d - 0.3).toFixed(4)}:d=0.3[a]` : '[1:a]anull[a]';
  } else {
    // Each kept range of the sentence, with a 10 ms fade at both ends of its sound: no clicks.
    g += `${fitChain(f.w, f.h, W, H, '[0:v]', '[vf]')};[vf]split=${K}${item.ranges.map((_, k) => `[vs${k}]`).join('')};[0:a]aresample=48000,apad=whole_dur=${(t1 - t0 + 0.1).toFixed(3)},asplit=${K}${item.ranges.map((_, k) => `[as${k}]`).join('')};`;
    for (const [k, r] of item.ranges.entries()) {
      // Whole frames and the samples under them (1600 a frame): picture and sound stay equal.
      const a = r.s - t0;
      const b = r.e - t0;
      const d = b - a;
      g += `[vs${k}]trim=start_frame=${fr(a)}:end_frame=${fr(b)},setpts=PTS-STARTPTS[v${k}];[as${k}]atrim=start_sample=${sm(a)}:end_sample=${sm(b)},asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st=${Math.max(0, d - 0.01).toFixed(4)}:d=0.01[a${k}];`;
    }
    g += `${item.ranges.map((_, k) => `[v${k}][a${k}]`).join('')}concat=n=${K}:v=1:a=1[vb][a]`;
    if (item.cover) {
      const c = clips.get(item.cover.clip);
      args.push('-ss', item.cover.s.toFixed(4), '-t', (item.cover.e - item.cover.s).toFixed(4), '-i', c.path);
      // The other picture over the talk; when it runs out, the talk's own picture shows again.
      g += `;${fitChain(c.w, c.h, W, H, '[1:v]', '[cv0]')};[cv0]setpts=PTS-STARTPTS[cv];[vb][cv]overlay=eof_action=pass:repeatlast=0[v]`;
    } else g += ';[vb]null[v]';
  }
  await ff(ffmpeg, [...args, '-filter_complex', g, '-map', '[v]', '-map', '[a]', ...UNIT(item.dur), dst], { signal });
  return dst;
}

/** An intro or outro clip from a package, whole, on the same format. */
async function renderWhole(ffmpeg, file, info, { W, H, dst, signal }) {
  const args = ['-i', file];
  if (!info.audio) args.push('-f', 'lavfi', '-t', info.duration.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo');
  const g = `${fitChain(info.w, info.h, W, H, '[0:v]', '[v]')};${info.audio ? `[0:a]aresample=48000,apad=whole_dur=${info.duration.toFixed(3)}[a]` : '[1:a]anull[a]'}`;
  await ff(ffmpeg, [...args, '-filter_complex', g, '-map', '[v]', '-map', '[a]', ...UNIT(info.duration), dst], { signal });
  return dst;
}

/**
 * Render the cut with its package. footage: the project's clips (with paths); timeline from
 * buildTimeline; spec from resolveSpec. probe(file) for intro/outro. Writes final, ASS and SRT.
 * Returns {file, srt, total, burned} — burned is false when this ffmpeg has no libass (the
 * subtitles then go in as a track the player can turn on).
 */
export async function renderCut({ ffmpeg, footage, timeline, spec, title, keywords, W, H, dir, out, music, probe, signal, onProgress, platform = process.platform }) {
  fs.mkdirSync(dir, { recursive: true });
  const clips = new Map((footage || []).map((f) => [f.id, f]));
  const units = [];
  let offset = 0;
  if (spec.intro && probe) {
    const info = await probe(spec.intro);
    units.push(await renderWhole(ffmpeg, spec.intro, info, { W, H, dst: path.join(dir, 'intro.mkv'), signal }));
    offset = info.duration;
  }
  for (const [i, item] of timeline.items.entries()) {
    onProgress?.({ step: 'piece', i: i + 1, of: timeline.items.length });
    units.push(await renderItem(ffmpeg, item, clips, { W, H, dst: path.join(dir, `u${String(i + 1).padStart(3, '0')}.mkv`), signal }));
  }
  let outroLen = 0;
  if (spec.outro && probe) {
    const info = await probe(spec.outro);
    units.push(await renderWhole(ffmpeg, spec.outro, info, { W, H, dst: path.join(dir, 'outro.mkv'), signal }));
    outroLen = info.duration;
  }
  if (!units.length) throw new Error('没有可剪的内容。');
  fs.writeFileSync(path.join(dir, 'list.txt'), units.map((u) => `file '${path.basename(u)}'`).join('\n') + '\n');
  const total = offset + timeline.total + outroLen;
  const ass = toAss({ W, H, cues: timeline.cues, title, chapters: timeline.chapters, keywords, spec, font: spec.subtitle.font || defaultFont(platform), offset });
  fs.writeFileSync(path.join(dir, 'cut.ass'), ass);
  const srtFile = out.replace(/\.mp4$/, '.srt');
  fs.writeFileSync(srtFile, toSrt(timeline.cues, { maxChars: spec.subtitle.maxChars, offset }));
  const wantText = spec.subtitle.show || spec.title.show || spec.chapters.show;
  const burned = wantText && (await hasFilter(ffmpeg, 'ass'));
  onProgress?.({ step: 'package' });
  // Final pass. Inputs: 0 the joined pieces; then logo, music as present. Files the filters read
  // (ASS, LUT) are given by bare name, with ffmpeg running in the folder: no path escaping.
  const args = ['-f', 'concat', '-safe', '0', '-i', 'list.txt'];
  let n = 1;
  let v = '[0:v]';
  let g = '';
  if (spec.lut) { fs.copyFileSync(spec.lut, path.join(dir, 'look.cube')); g += `${v}lut3d=file=look.cube[vl];`; v = '[vl]'; }
  if (burned) { g += `${v}ass=cut.ass[vs];`; v = '[vs]'; }
  if (spec.logo?.file) {
    args.push('-i', spec.logo.file);
    const lw = Math.round(Math.min(W, H) * (spec.logo.scale || 0.12));
    const m = Math.round(Math.min(W, H) * 0.04);
    const pos = { tl: `${m}:${m}`, tr: `W-w-${m}:${m}`, bl: `${m}:H-h-${m}`, br: `W-w-${m}:H-h-${m}` }[spec.logo.position || 'tr'] || `W-w-${m}:${m}`;
    g += `[${n}:v]scale=${lw}:-1,format=rgba,colorchannelmixer=aa=${Math.max(0.1, Math.min(1, spec.logo.opacity ?? 0.9))}[lg];${v}[lg]overlay=${pos}[vo];`;
    v = '[vo]';
    n++;
  }
  if (v === '[0:v]') { g += '[0:v]null[vn];'; v = '[vn]'; }
  const loud = `loudnorm=I=${spec.loudness ?? -14}:TP=-1.5:LRA=11`;
  if (music) {
    args.push('-stream_loop', '-1', '-i', music);
    const vol = spec.music?.volume ?? 0.32;
    g += `[${n}:a]aresample=48000,atrim=0:${total.toFixed(3)},asetpts=N/SR/TB,afade=t=in:d=1.2,afade=t=out:st=${Math.max(0, total - 2.5).toFixed(3)}:d=2.5,volume=${vol}[bg];`;
    if (spec.music?.duck !== false) g += '[0:a]asplit=2[talk][key];[bg][key]sidechaincompress=threshold=0.02:ratio=10:attack=15:release=350[duck];[talk][duck]';
    else g += '[0:a][bg]';
    g += `amix=inputs=2:duration=first:normalize=0,${loud}[a]`;
  } else g += `[0:a]${loud}[a]`;
  const subTrack = wantText && !burned && spec.subtitle.show;
  if (subTrack) args.push('-i', srtFile);
  await ff(ffmpeg, [...args, '-filter_complex', g, '-map', v, '-map', '[a]', ...(subTrack ? ['-map', `${music ? n + 1 : n}:s`, '-c:s', 'mov_text', '-metadata:s:s:0', 'language=chi'] : []),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out], { cwd: dir, signal });
  for (const u of units) fs.rmSync(u, { force: true });
  return { file: out, srt: srtFile, total, burned, offset };
}
