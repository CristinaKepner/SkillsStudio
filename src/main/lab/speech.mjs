// Where people talk in a clip, to the hundredth of a second, and what they say.
//
// Cut points come from the sound itself, never from a model's guess at a time: the track is
// decoded to 16 kHz mono, its loudness measured every 10 ms, and the stretches where someone is
// talking found against the clip's own noise floor. A model only writes down the words of each
// stretch (and says which are just "嗯", breaths or noise), so a cut can never land mid-word.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const RATE = 16000;
export const HOP = 0.01;

/** Decode a stretch of a clip's sound to 16 kHz mono samples. */
export function readPcm(ffmpeg, file, { from = 0, dur = 2400, signal } = {}) {
  return new Promise((resolve, reject) => {
    const args = ['-v', 'error', '-nostdin', '-ss', String(from), '-i', file, '-t', String(dur), '-vn', '-ac', '1', '-ar', String(RATE), '-af', 'highpass=f=80,lowpass=f=7000', '-f', 's16le', '-'];
    const p = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const out = [];
    let err = '';
    p.stdout.on('data', (b) => out.push(b));
    p.stderr.on('data', (b) => { err += b; });
    const stop = () => p.kill('SIGKILL');
    signal?.addEventListener('abort', stop, { once: true });
    p.on('error', reject);
    p.on('close', (code) => {
      signal?.removeEventListener('abort', stop);
      if (signal?.aborted) return reject(new Error('aborted'));
      const buf = Buffer.concat(out);
      if (code !== 0 && !buf.length) return reject(new Error(err.trim().slice(-300) || `ffmpeg exited ${code}`));
      resolve(new Int16Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 2)));
    });
  });
}

/** Loudness in dBFS of each 10 ms frame. */
export function envelope(pcm, rate = RATE, hop = HOP) {
  const n = Math.max(1, Math.round(rate * hop));
  const frames = Math.floor(pcm.length / n);
  const db = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * n, end = i + n; i < end; i++) sum += pcm[i] * pcm[i];
    const rms = Math.sqrt(sum / n) / 32768;
    db[f] = rms > 1e-5 ? 20 * Math.log10(rms) : -100;
  }
  return db;
}

const pct = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))))];
const r2 = (x) => Math.round(x * 100) / 100;

/**
 * Stretches of sound well above the clip's noise floor, as [{s, e, peak, weak}] in seconds.
 * floor: 10th percentile of frame loudness; level: 95th (the voice). The threshold sits about
 * two fifths of the way up, with hysteresis, so a pause between words stays inside a stretch while a
 * pause to breathe ends it. A stretch much quieter than the voice (a breath, a rustle) is weak.
 */
export function detectSpeech(db, { hop = HOP, mergeGap = 0.12, minLen = 0.08, weakBelow = 16 } = {}) {
  // Digital silence (padding, a muted stretch) says nothing about the room: leave it out.
  const sorted = Float32Array.from(db).filter((x) => x > -90).sort();
  if (sorted.length < 10) return { islands: [], floor: -100, level: -100, threshold: 0 };
  const floor = pct(sorted, 0.1);
  const level = pct(sorted, 0.95);
  const range = level - floor;
  // A silent or flat track (constant noise, music bed) has no speech to find.
  if (level < -50 || range < 8) return { islands: [], floor, level, threshold: 0 };
  const high = floor + Math.max(7, range * 0.42);
  const low = high - Math.min(6, range * 0.15);
  const raw = [];
  let on = -1;
  let peak = -100;
  for (let i = 0; i <= db.length; i++) {
    const v = i < db.length ? db[i] : -100;
    if (on < 0) {
      if (v >= high) { on = i; peak = v; }
    } else if (v < low) {
      raw.push({ a: on, b: i, peak });
      on = -1;
    } else if (v > peak) peak = v;
  }
  // Let each stretch start a little earlier while the sound is already rising past low (soft
  // consonants come in under the threshold).
  for (const x of raw) { while (x.a > 0 && db[x.a - 1] >= low) x.a--; }
  const merged = [];
  for (const x of raw) {
    const last = merged[merged.length - 1];
    if (last && (x.a - last.b) * hop < mergeGap) { last.b = x.b; last.peak = Math.max(last.peak, x.peak); } else merged.push({ ...x });
  }
  const islands = merged
    .filter((x) => (x.b - x.a) * hop >= minLen)
    .map((x) => ({ s: r2(x.a * hop), e: r2(x.b * hop), peak: Math.round(x.peak * 10) / 10, weak: x.peak < level - weakBelow }));
  return { islands, floor: Math.round(floor * 10) / 10, level: Math.round(level * 10) / 10, threshold: Math.round(high * 10) / 10 };
}

/** How tight to cut the pauses. pre/post: room kept before and after talk; gap: longest pause kept whole. */
export const TIGHTEN = {
  natural: { pre: 0.12, post: 0.22, gap: 0.5 },
  tight: { pre: 0.08, post: 0.15, gap: 0.28 },
  max: { pre: 0.05, post: 0.1, gap: 0.15 },
};

/**
 * The stretches of a clip to keep for some talk: every spoken island inside [from, to], padded a
 * little, with pauses longer than the preset's gap closed down to the padding. Islands marked as
 * not speech (breath, filler, noise) are left out, which is what cutting the 气口 means.
 */
export function keepRanges(islands, { from = 0, to = Infinity, clipLen = Infinity } = {}, preset = 'tight') {
  const t = TIGHTEN[preset] || TIGHTEN.tight;
  const talk = islands.filter((x) => x.e > from && x.s < to && !x.weak && (!x.kind || x.kind === 'speech'));
  const out = [];
  for (const [i, x] of talk.entries()) {
    const prev = talk[i - 1];
    const next = talk[i + 1];
    let s = Math.max(0, Math.max(from, x.s) - t.pre);
    let e = Math.min(clipLen, Math.min(to, x.e) + t.post);
    // Never pad into the neighbour's talk.
    if (prev) s = Math.max(s, (prev.e + x.s) / 2);
    if (next) e = Math.min(e, (x.e + next.s) / 2);
    const last = out[out.length - 1];
    // A short pause stays whole: no cut at all.
    if (last && prev && x.s - prev.e <= t.gap) last.e = Math.max(last.e, e);
    else if (last && s <= last.e + 0.04) last.e = Math.max(last.e, e);
    else out.push({ s, e });
  }
  return out.filter((r) => r.e - r.s >= 0.12).map((r) => ({ s: r2(r.s), e: r2(r.e) }));
}

/** Seconds of talk kept by some ranges. */
export const spanOf = (ranges) => r2(ranges.reduce((a, r) => a + r.e - r.s, 0));

/** Group islands into chunks of at most `max` seconds for a model to transcribe. */
export function chunkIslands(islands, max = 30) {
  const out = [];
  let cur = null;
  for (const [i, x] of islands.entries()) {
    if (!cur || x.e - cur.s > max) { cur = { s: x.s, e: x.e, idx: [] }; out.push(cur); }
    cur.e = x.e;
    cur.idx.push(i);
  }
  return out;
}

const KINDS = new Set(['speech', 'filler', 'breath', 'laugh', 'noise', 'unclear']);
const SYSTEM = '你在给口播/对话录音逐段写字幕。只写听到的原话，不润色、不改写、不补全；中文用简体，数字照说的写。';

/**
 * Write down what is said in each island of a clip. Chunks of up to 30 s of sound go to a model
 * that can listen, with the islands' times; it returns the words of each island and what kind of
 * sound it is. Islands it does not mention stay 'unclear'.
 */
export async function transcribe({ moss, models, ffmpeg, file, islands, dir, signal, onChunk }) {
  const out = islands.map((x) => ({ ...x, text: '', kind: x.weak ? 'breath' : 'unclear', end: false }));
  const chunks = chunkIslands(islands);
  fs.mkdirSync(dir, { recursive: true });
  let k = 0;
  let model = null;
  await Promise.all(Array.from({ length: Math.min(3, chunks.length) }, async () => {
    while (k < chunks.length) {
      const c = chunks[k++];
      const from = Math.max(0, c.s - 0.3);
      const wav = path.join(dir, `talk-${Math.round(from * 100)}.wav`);
      await new Promise((resolve, reject) => {
        const p = spawn(ffmpeg, ['-v', 'error', '-y', '-nostdin', '-ss', String(from), '-i', file, '-t', String(c.e - from + 0.3), '-vn', '-ac', '1', '-ar', String(RATE), wav], { stdio: 'ignore', windowsHide: true });
        p.on('error', reject);
        p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
      });
      const list = c.idx.map((i, j) => `${j + 1}. ${(islands[i].s - from).toFixed(2)}–${(islands[i].e - from).toFixed(2)}s${islands[i].weak ? '（很轻）' : ''}`).join('\n');
      const user = `这段录音 ${(c.e - from + 0.3).toFixed(1)} 秒。我按音量切出了下面这些发声片段（秒，从这段录音开头算）：\n${list}\n\n逐个片段写出听到的原话，并标类型：speech 说话 / filler 只有「嗯、啊、呃、那个」这类语气词 / breath 呼吸声 / laugh 笑声 / noise 别的声音（脚步、风、音乐、碰撞）/ unclear 听不清。end 表示这个片段说完了一句话。\n回复 JSON：{"segments":[{"i":1,"text":"原话","kind":"speech","end":true}]}`;
      const audio = fs.readFileSync(wav).toString('base64');
      let json = null;
      let lastErr = null;
      for (const m of models) {
        try { ({ json } = await moss.chatJSON({ model: m, system: SYSTEM, user, audio, maxTokens: 4000, signal })); model = m; break; } catch (e) {
          if (signal?.aborted) throw e;
          lastErr = e;
        }
      }
      fs.rmSync(wav, { force: true });
      if (!json) throw lastErr || new Error('没有能听声音的模型');
      for (const seg of Array.isArray(json.segments) ? json.segments : []) {
        const i = c.idx[Number(seg.i) - 1];
        if (i == null) continue;
        const kind = KINDS.has(seg.kind) ? seg.kind : 'speech';
        Object.assign(out[i], { text: String(seg.text || '').trim().slice(0, 400), kind: kind === 'speech' && !String(seg.text || '').trim() ? 'unclear' : kind, end: !!seg.end });
      }
      onChunk?.(k, chunks.length);
    }
  }));
  return { islands: out, model };
}

/**
 * Sentences ("lines") from transcribed islands: consecutive speech islands, ended where the model
 * marked the end of a sentence, at a pause over a second, or past 14 s. Each line is the unit the
 * selection works in: kept or dropped whole, never cut inside except at its own pauses.
 */
export function linesOf(clipId, islands) {
  const out = [];
  let cur = null;
  const close = () => { if (cur) { out.push(cur); cur = null; } };
  for (const [i, x] of islands.entries()) {
    if (x.kind !== 'speech') {
      if (x.kind === 'filler' || x.kind === 'breath') continue;
      close();
      continue;
    }
    if (cur && (x.s - cur.e > 1.0 || x.e - cur.s > 14)) close();
    if (!cur) cur = { id: `${clipId}.${out.length + 1}`, clip: clipId, s: x.s, e: x.e, text: '', islands: [] };
    cur.e = x.e;
    cur.text += (cur.text && /[a-z0-9]$/i.test(cur.text) && /^[a-z0-9]/i.test(x.text) ? ' ' : '') + x.text;
    cur.islands.push(i);
    if (x.end) close();
  }
  close();
  return out.map((l) => ({ ...l, s: r2(l.s), e: r2(l.e) }));
}

/** Share of a clip that is talk, from its islands. */
export const talkShare = (islands, duration) => (duration > 0 ? r2(islands.filter((x) => !x.weak).reduce((a, x) => a + x.e - x.s, 0) / duration) : 0);
