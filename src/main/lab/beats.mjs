// Tempo, beats and bars of a music track, for cutting to the music. The method follows Editroom's
// (MIT, github.com/robbietilton/Editroom, Magic/MediaAnalyzer.swift): an onset envelope from
// spectral flux, tempo by autocorrelation favouring common tempos, the beat grid's phase where the
// onsets (bass counted double) line up best, beats nudged toward nearby onsets, then one straight
// grid fitted through them when the song keeps strict time. Bars are four beats; the bar starts
// where the bass hits hardest.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileP = promisify(execFile);
const RATE = 22050;

/** Decode any audio file to mono float samples at 22.05 kHz with ffmpeg. */
export async function decodeMono(ffmpeg, file, seconds = 300) {
  const { stdout } = await execFileP(ffmpeg, ['-v', 'error', '-i', file, '-t', String(seconds), '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { encoding: 'buffer', maxBuffer: 1 << 28 });
  return new Float32Array(stdout.buffer, stdout.byteOffset, Math.floor(stdout.byteLength / 4));
}

// In-place iterative radix-2 FFT on re/im of length n (a power of two).
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/**
 * {bpm, period, beats: [seconds], barPhase, energy: [0..1 per beat], duration} or null when the
 * sound is too short or has no beat to find.
 */
export function analyzeBeats(x, rate = RATE) {
  const n = 1024;
  const hop = 512;
  if (x.length <= n * 8 || x.length < rate * 6) return null;
  const frames = Math.floor((x.length - n) / hop);
  const half = n / 2;
  const lowBins = Math.max(2, Math.floor(150 / (rate / n)));
  const win = new Float32Array(n).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  const prev = new Float32Array(half);
  const flux = new Float32Array(frames);
  const low = new Float32Array(frames);
  const rms = new Float32Array(frames);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let f = 0; f < frames; f++) {
    let level = 0;
    for (let i = 0; i < n; i++) { const v = x[f * hop + i] * win[i]; re[i] = v; im[i] = 0; level += v * v; }
    rms[f] = Math.sqrt(level / n);
    fft(re, im);
    let total = 0;
    let bass = 0;
    for (let k = 1; k < half; k++) {
      const v = Math.log1p(100 * Math.hypot(re[k], im[k]) / n);
      const d = v - prev[k];
      if (d > 0) { total += d; if (k < lowBins) bass += d; }
      prev[k] = v;
    }
    flux[f] = total;
    low[f] = bass;
  }
  const fps = rate / hop;
  const detrend = (a) => {
    const r = Math.max(1, Math.round(fps * 0.25));
    const pre = new Float64Array(a.length + 1);
    for (let i = 0; i < a.length; i++) pre[i + 1] = pre[i] + a[i];
    return Float32Array.from(a, (v, i) => {
      const lo = Math.max(0, i - r);
      const hi = Math.min(a.length, i + r + 1);
      return Math.max(0, v - (pre[hi] - pre[lo]) / (hi - lo));
    });
  };
  const env = detrend(flux);
  const bassEnv = detrend(low);
  // Tempo: autocorrelation of a lightly smoothed envelope (a one-frame click would otherwise score
  // by how its lag happens to fall between frames), weighted toward 120 BPM over about an octave.
  let es = env;
  for (let pass = 0; pass < 2; pass++) es = Float32Array.from(es, (v, i) => 0.25 * (es[i - 1] ?? v) + 0.5 * v + 0.25 * (es[i + 1] ?? v));
  let best = { bpm: 120, score: -Infinity };
  const all = [];
  const raw = new Map();
  for (let t = 700; t <= 1800; t += 2) {
    const bpm = t / 10;
    const lag = (60 / bpm) * fps;
    const l0 = Math.floor(lag);
    const frac = lag - l0;
    let s = 0;
    let c = 0;
    for (let i = 0; i < es.length - l0 - 1; i++) { s += es[i] * (es[i + l0] * (1 - frac) + es[i + l0 + 1] * frac); c++; }
    raw.set(t, s / Math.max(1, c));
    const oct = Math.log2(bpm / 120);
    const w = (s / Math.max(1, c)) * Math.exp((-0.5 * oct * oct) / (0.9 * 0.9));
    all.push(w);
    if (w > best.score) best = { bpm, score: w };
  }
  if (!(best.score > 0)) return null;
  // Half-time trap: when twice the tempo correlates about as well, the beat is the faster one.
  const dbl = Math.round(best.bpm * 20) % 2 === 0 ? Math.round(best.bpm * 20) : Math.round(best.bpm * 20) + 1;
  const base = raw.get(Math.round(best.bpm * 10) % 2 ? Math.round(best.bpm * 10) + 1 : Math.round(best.bpm * 10));
  for (let d = dbl - 4; d <= dbl + 4; d += 2) if (d <= 1800 && raw.get(d) >= 0.8 * base) { best = { bpm: d / 10, score: best.score }; break; }
  // A beat stands out: the best tempo's periodicity well above the typical one. Pads, drones and
  // noise have none, and cutting to an invented grid would be worse than not cutting to music.
  const sorted = [...all].sort((a, b) => a - b);
  const typical = sorted[Math.floor(sorted.length / 2)] || 1e-12;
  const confidence = best.score / Math.max(typical, 1e-12);
  const period = (60 / best.bpm) * fps;
  const envTop = Math.max(...env, 1e-6);
  const bassTop = Math.max(...bassEnv, 1e-6);
  const pulse = Float32Array.from(env, (v, i) => v / envTop + bassEnv[i] / bassTop);
  let phase = 0;
  let phaseScore = -1;
  let phaseSum = 0;
  let phaseN = 0;
  for (let p = 0; p < period; p += 0.5) {
    let s = 0;
    for (let t = p; Math.floor(t) < pulse.length; t += period) s += pulse[Math.floor(t)];
    phaseSum += s;
    phaseN++;
    if (s > phaseScore) { phaseScore = s; phase = p; }
  }
  // How much more onset energy sits on the best grid than on an arbitrary one: real beats stand
  // well clear; drones, pads and noise do not.
  const contrast = phaseScore / Math.max(1e-9, phaseSum / phaseN);
  // Each beat may move a little toward the strongest onset near where it is expected.
  let beatsF = [phase];
  for (let t = phase; ;) {
    const predicted = t + period;
    if (Math.floor(predicted) >= pulse.length - 1) break;
    const lo = Math.max(0, Math.floor(predicted - period * 0.08));
    const hi = Math.min(pulse.length - 1, Math.floor(predicted + period * 0.08));
    let at = predicted;
    let top = 0;
    for (let i = lo; i <= hi; i++) if (pulse[i] > top) { top = pulse[i]; at = i; }
    t = top > 0 ? predicted + (at - predicted) * 0.5 : predicted;
    beatsF.push(t);
  }
  // Refine: the real onset peak near each tracked beat, then a straight line through the strong
  // ones. Tracking only moves halfway toward each onset, so a slightly wrong starting tempo drifts.
  if (beatsF.length > 8) {
    const top = Math.max(...pulse);
    const pts = [];
    beatsF.forEach((b, i) => {
      const lo = Math.max(0, Math.floor(b - period * 0.25));
      const hi = Math.min(pulse.length - 1, Math.ceil(b + period * 0.25));
      let at = -1;
      let v = 0;
      for (let j = lo; j <= hi; j++) if (pulse[j] > v) { v = pulse[j]; at = j; }
      if (at >= 0 && v > 0.3 * top) pts.push([i, at]);
    });
    if (pts.length >= 8) {
      const k = pts.length;
      const mi = pts.reduce((a, p) => a + p[0], 0) / k;
      const mt = pts.reduce((a, p) => a + p[1], 0) / k;
      let num = 0;
      let den = 0;
      for (const [i, t] of pts) { num += (i - mi) * (t - mt); den += (i - mi) ** 2; }
      const slope = num / den;
      if (slope > period * 0.8 && slope < period * 1.25) {
        const icpt = mt - slope * mi;
        const first = icpt - Math.floor(icpt / slope) * slope;
        beatsF = [];
        for (let t = first; t < pulse.length - 1; t += slope) beatsF.push(t);
      }
    }
  }
  // Strict time: one straight grid through the tracked beats.
  if (beatsF.length > 8) {
    const k = beatsF.length;
    const mi = (k - 1) / 2;
    const mt = beatsF.reduce((a, b) => a + b, 0) / k;
    let num = 0;
    let den = 0;
    beatsF.forEach((b, i) => { num += (i - mi) * (b - mt); den += (i - mi) ** 2; });
    const slope = num / den;
    const icpt = mt - slope * mi;
    const fitted = beatsF.map((_, i) => icpt + slope * i);
    const resid = Math.sqrt(beatsF.reduce((a, b, i) => a + (b - fitted[i]) ** 2, 0) / k) / fps;
    beatsF = resid < 0.03 ? fitted.filter((b) => b >= 0) : beatsF.map((_, i) => { const lo = Math.max(0, i - 1); const hi = Math.min(k - 1, i + 1); return beatsF.slice(lo, hi + 1).reduce((a, b) => a + b, 0) / (hi - lo + 1); });
  }
  // Confidence: onset strength on the final grid against the average (drums ≫ 3; drones ≈ 1–2).
  const pulseMean = pulse.reduce((a, b) => a + b, 0) / pulse.length || 1e-9;
  let onGrid = 0;
  for (const f of beatsF) { const i = Math.round(f); let m = 0; for (let j = Math.max(0, i - 1); j <= Math.min(pulse.length - 1, i + 1); j++) m = Math.max(m, pulse[j]); onGrid += m; }
  const contrastFinal = beatsF.length ? onGrid / beatsF.length / pulseMean : 0;
  // Loudness that rises on the beat (drums, plucks); a held tone or a codec's artefacts do not.
  const rmsMean = rms.reduce((a, b) => a + b, 0) / rms.length || 1e-9;
  let rmsOn = 0;
  for (const f of beatsF) { const i = Math.round(f); let m = 0; for (let j = Math.max(0, i); j <= Math.min(rms.length - 1, i + 2); j++) m = Math.max(m, rms[j]); rmsOn += m; }
  const pump = beatsF.length ? rmsOn / beatsF.length / rmsMean : 1;
  const beats = beatsF.map((f) => (f * hop + n / 2) / rate);
  // The tempo the grid actually keeps (finer than the autocorrelation's search step).
  const spacing = beats.length > 4 ? (beats[beats.length - 1] - beats[0]) / (beats.length - 1) : 60 / best.bpm;
  // Bar phase: which of the four beat positions carries the most bass.
  const bassAt = (i) => bassEnv[Math.min(bassEnv.length - 1, Math.max(0, Math.round(beatsF[i])))];
  let barPhase = 0;
  let barScore = -1;
  for (let ph = 0; ph < 4; ph++) {
    let s = 0;
    for (let i = ph; i < beatsF.length; i += 4) s += bassAt(i);
    if (s > barScore) { barScore = s; barPhase = ph; }
  }
  const eMax = Math.max(...rms, 1e-6);
  const energy = beatsF.map((f, i) => {
    const a = Math.floor(f);
    const b = Math.min(rms.length, Math.floor(beatsF[i + 1] ?? f + period));
    let s = 0;
    for (let j = a; j < b; j++) s += rms[j];
    return b > a ? s / (b - a) / eMax : 0;
  });
  return { confidence: Math.round(Math.min(contrastFinal, 99) * 100) / 100, gridContrast: Math.round(Math.min(contrast, 99) * 100) / 100, pump: Math.round(pump * 100) / 100, autocorr: Math.round(Math.min(confidence, 999) * 10) / 10, bpm: Math.round((60 / spacing) * 10) / 10, period: spacing, beats, barPhase, energy, duration: x.length / rate };
}

export async function beatsOf(ffmpeg, file) {
  try { return analyzeBeats(await decodeMono(ffmpeg, file)); } catch { return null; }
}
