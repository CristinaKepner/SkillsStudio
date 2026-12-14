import type { Wav } from "./wav";

/**
 * Sound as numbers, for delivery marks (delivery.ts): time-stretch that keeps the pitch (WSOLA), gain with smooth
 * edges, quiet runs, joins with short crossfades, and spectral features with a time alignment between two takes of
 * one line (MFCC and DTW). Tried first in Python on MOSS-TTS takes (2026-10-18); every edited take was still
 * transcribed word for word.
 */

/** Planar samples from -1 to 1. */
export interface Audio {
  rate: number;
  channels: Float32Array[];
}

const PCM = 1;
const FLOAT = 3;

export function frames(a: Audio): number {
  return a.channels[0]?.length ?? 0;
}

export function decode(w: Wav): Audio {
  const bytes = w.bitsPerSample / 8;
  const n = Math.floor(w.data.length / w.blockAlign);
  const view = new DataView(w.data.buffer, w.data.byteOffset, w.data.byteLength);
  const channels = Array.from({ length: w.channels }, () => new Float32Array(n));
  for (let f = 0; f < n; f++)
    for (let c = 0; c < w.channels; c++) {
      const at = f * w.blockAlign + c * bytes;
      let s: number;
      if (w.formatTag === FLOAT) s = view.getFloat32(at, true);
      else if (bytes === 2) s = view.getInt16(at, true) / 32768;
      else if (bytes === 3) s = (view.getUint8(at) | (view.getUint8(at + 1) << 8) | (view.getInt8(at + 2) << 16)) / 8388608;
      else if (bytes === 4) s = view.getInt32(at, true) / 2147483648;
      else s = (view.getUint8(at) - 128) / 128;
      channels[c]![f] = s;
    }
  return { rate: w.sampleRate, channels };
}

/** 16-bit PCM WAV. */
export function encode(a: Audio): Uint8Array {
  const ch = a.channels.length;
  const n = frames(a);
  const out = new Uint8Array(44 + n * ch * 2);
  const v = new DataView(out.buffer);
  const put = (at: number, s: string) => [...s].forEach((c, i) => (out[at + i] = c.charCodeAt(0)));
  put(0, "RIFF");
  v.setUint32(4, out.length - 8, true);
  put(8, "WAVE");
  put(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, PCM, true);
  v.setUint16(22, ch, true);
  v.setUint32(24, a.rate, true);
  v.setUint32(28, a.rate * ch * 2, true);
  v.setUint16(32, ch * 2, true);
  v.setUint16(34, 16, true);
  put(36, "data");
  v.setUint32(40, n * ch * 2, true);
  for (let f = 0; f < n; f++)
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, a.channels[c]![f]!));
      v.setInt16(44 + (f * ch + c) * 2, Math.round(s * 32767), true);
    }
  return out;
}

export function slice(a: Audio, from: number, to: number): Audio {
  const f = Math.max(0, Math.min(frames(a), Math.round(from)));
  const t = Math.max(f, Math.min(frames(a), Math.round(to)));
  return { rate: a.rate, channels: a.channels.map((c) => c.slice(f, t)) };
}

export function silent(like: Audio, ms: number): Audio {
  const n = Math.max(0, Math.round((ms / 1000) * like.rate));
  return { rate: like.rate, channels: like.channels.map(() => new Float32Array(n)) };
}

export function mono(a: Audio): Float32Array {
  const n = frames(a);
  const out = new Float32Array(n);
  for (const c of a.channels) for (let i = 0; i < n; i++) out[i]! += c[i]! / a.channels.length;
  return out;
}

export function peak(a: Audio): number {
  let p = 0;
  for (const c of a.channels) for (let i = 0; i < c.length; i++) p = Math.max(p, Math.abs(c[i]!));
  return p;
}

/** Root-mean-square level in dB (full scale 0 dB). */
export function levelDb(a: Audio): number {
  let sum = 0;
  let n = 0;
  for (const c of a.channels)
    for (let i = 0; i < c.length; i++) {
      sum += c[i]! * c[i]!;
      n++;
    }
  return 10 * Math.log10(sum / Math.max(1, n) + 1e-12);
}

function hann(n: number): Float32Array {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
  return w;
}

/**
 * Longer (stretch > 1) or shorter, same pitch: windowed frames overlap-added, each taken within a tolerance of
 * where it should be so that it best continues the frame before (the search runs on a decimated copy, then
 * exactly around the best). The result is exactly `stretch` times as long.
 */
export function wsola(a: Audio, stretch: number, frameMs = 40, toleranceMs = 12): Audio {
  const len = frames(a);
  const n = Math.round((frameMs / 1000) * a.rate) & ~1;
  const want = Math.round(len * stretch);
  if (Math.abs(stretch - 1) < 1e-3 || len < n * 2) return stretch === 1 || len < 4 ? slice(a, 0, len) : resampleLength(a, want);
  const hopOut = n / 2;
  const hopIn = hopOut / stretch;
  const tol = Math.round((toleranceMs / 1000) * a.rate);
  const win = hann(n);
  const pad = n * 2 + tol * 2;
  const src = monoPadded(a, pad);
  const x = a.channels.map((c) => {
    const p = new Float32Array(len + pad);
    p.set(c);
    return p;
  });
  const outLen = want + n * 2;
  const out = a.channels.map(() => new Float32Array(outLen));
  const norm = new Float32Array(outLen);
  const step = Math.max(1, Math.floor(a.rate / 8000));
  let prev = 0;
  for (let k = 0; ; k++) {
    const target = Math.round(k * hopIn);
    const at = k * hopOut;
    if (target >= len || at + n > outLen) break;
    let best = target;
    if (k > 0) {
      const nat = prev + hopOut;
      const lo = Math.max(0, target - tol);
      // The candidate and the continuation it is compared with both stay inside the padded copy.
      const hi = Math.min(len + pad - n - hopOut, target + tol);
      const score = (c: number, s: number) => {
        let sum = 0;
        for (let i = 0; i < n; i += s) sum += src[c + i]! * src[nat + i]!;
        return sum;
      };
      let top = -Infinity;
      for (let c = lo; c <= hi; c += step) {
        const v = score(c, step);
        if (v > top) {
          top = v;
          best = c;
        }
      }
      const coarse = best;
      top = -Infinity;
      for (let c = Math.max(lo, coarse - step); c <= Math.min(hi, coarse + step); c++) {
        const v = score(c, 1);
        if (v > top) {
          top = v;
          best = c;
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const w = win[i]!;
      norm[at + i]! += w;
      for (let c = 0; c < x.length; c++) out[c]![at + i]! += x[c]![best + i]! * w;
    }
    prev = best;
  }
  for (let c = 0; c < out.length; c++) {
    const o = out[c]!;
    for (let i = 0; i < want; i++) o[i] = norm[i]! > 1e-3 ? o[i]! / norm[i]! : 0;
  }
  return { rate: a.rate, channels: out.map((o) => o.slice(0, want)) };
}

function monoPadded(a: Audio, pad: number): Float32Array {
  const m = mono(a);
  const p = new Float32Array(m.length + pad);
  p.set(m);
  return p;
}

/** For clips too short to stretch frame by frame: linear resampling to a length (a few milliseconds' worth). */
function resampleLength(a: Audio, want: number): Audio {
  const len = frames(a);
  return {
    rate: a.rate,
    channels: a.channels.map((c) => {
      const o = new Float32Array(Math.max(0, want));
      for (let i = 0; i < o.length; i++) {
        const t = (i * (len - 1)) / Math.max(1, o.length - 1);
        const j = Math.floor(t);
        o[i] = c[j]! + (c[Math.min(len - 1, j + 1)]! - c[j]!) * (t - j);
      }
      return o;
    }),
  };
}

/** Whole-clip gain with raised-cosine edges, so the joins do not click. */
export function gain(a: Audio, db: number, fadeMs = 25): Audio {
  const n = frames(a);
  const g = 10 ** (db / 20);
  const f = Math.min(Math.floor(n / 2), Math.round((fadeMs / 1000) * a.rate));
  return {
    rate: a.rate,
    channels: a.channels.map((c) => {
      const o = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let k = g;
        if (f > 1 && i < f) k = 1 + (g - 1) * (0.5 - 0.5 * Math.cos((Math.PI * i) / (f - 1)));
        else if (f > 1 && i >= n - f) k = 1 + (g - 1) * (0.5 - 0.5 * Math.cos((Math.PI * (n - 1 - i)) / (f - 1)));
        o[i] = c[i]! * k;
      }
      return o;
    }),
  };
}

export function scale(a: Audio, k: number): Audio {
  return { rate: a.rate, channels: a.channels.map((c) => c.map((s) => s * k)) };
}

/** Loudness envelope: the peak of each 5 ms, over every channel. */
export function envelope(a: Audio, hopMs = 5): { hop: number; env: Float32Array } {
  const hop = Math.max(1, Math.round((hopMs / 1000) * a.rate));
  const n = frames(a);
  const env = new Float32Array(Math.ceil(n / hop));
  for (const c of a.channels)
    for (let i = 0; i < n; i++) {
      const s = Math.abs(c[i]!);
      const k = Math.floor(i / hop);
      if (s > env[k]!) env[k] = s;
    }
  return { hop, env };
}

/**
 * Quiet runs [start, end) in samples: at least `minMs` long and `floorDb` below `ref` (the clip's own peak when not
 * given; pass the whole take's peak when looking inside a part of it). Runs split by a blip shorter than
 * `bridgeMs` are one run.
 */
export function quietRuns(a: Audio, opts: { floorDb?: number; minMs?: number; ref?: number; bridgeMs?: number } = {}): Array<[number, number]> {
  const { hop, env } = envelope(a);
  const top = opts.ref ?? env.reduce((m, x) => Math.max(m, x), 0);
  if (top <= 0) return frames(a) ? [[0, frames(a)]] : [];
  const floor = top * 10 ** ((opts.floorDb ?? -38) / 20);
  const min = ((opts.minMs ?? 90) / 1000) * a.rate;
  const bridge = ((opts.bridgeMs ?? 15) / 1000) * a.rate;
  const raw: Array<[number, number]> = [];
  let start = -1;
  for (let k = 0; k <= env.length; k++) {
    const q = k < env.length && env[k]! < floor;
    if (q && start < 0) start = k;
    else if (!q && start >= 0) {
      const s = start * hop;
      const e = Math.min(frames(a), k * hop);
      const prev = raw[raw.length - 1];
      if (prev && s - prev[1] <= bridge) prev[1] = e;
      else raw.push([s, e]);
      start = -1;
    }
  }
  return raw.filter(([s, e]) => e - s >= min);
}

/** Joins clips, each overlapping the one before by a short crossfade (none where either side is shorter). */
export function join(parts: Audio[], fadeMs = 8): Audio {
  const live = parts.filter((p) => frames(p) > 0);
  if (!live.length) return { rate: parts[0]?.rate ?? 48000, channels: (parts[0]?.channels ?? [new Float32Array(0)]).map(() => new Float32Array(0)) };
  const rate = live[0]!.rate;
  const f = Math.round((fadeMs / 1000) * rate);
  let total = 0;
  const overlap: number[] = [];
  live.forEach((p, i) => {
    const o = i > 0 && frames(p) > f * 2 && frames(live[i - 1]!) > f * 2 ? f : 0;
    overlap.push(o);
    total += frames(p) - o;
  });
  const out = live[0]!.channels.map(() => new Float32Array(total));
  let at = 0;
  live.forEach((p, i) => {
    const o = overlap[i]!;
    const start = at - o;
    for (let c = 0; c < out.length; c++) {
      const dst = out[c]!;
      const s = p.channels[c] ?? p.channels[0]!;
      for (let k = 0; k < s.length; k++) {
        if (k < o) {
          const r = (k + 0.5) / o;
          dst[start + k] = dst[start + k]! * (1 - r) + s[k]! * r;
        } else dst[start + k] = s[k]!;
      }
    }
    at = start + frames(p);
  });
  return { rate, channels: out };
}

// ─── features and alignment ────────────────────────────────────────────────────────────────────────────

const FEATURE_RATE = 16000;
const WIN = 400;
const HOP = 160;
const NFFT = 512;
const MELS = 26;
const CEPS = 13;

/** Seconds between feature frames. */
export const FEATURE_HOP = HOP / FEATURE_RATE;

function to16k(a: Audio): Float32Array {
  const m = mono(a);
  if (a.rate === FEATURE_RATE) return m;
  if (a.rate % FEATURE_RATE === 0) {
    // Box-filter each block: a light guard against aliasing, enough for features.
    const k = a.rate / FEATURE_RATE;
    const out = new Float32Array(Math.floor(m.length / k));
    for (let i = 0; i < out.length; i++) {
      let s = 0;
      for (let j = 0; j < k; j++) s += m[i * k + j]!;
      out[i] = s / k;
    }
    return out;
  }
  const out = new Float32Array(Math.floor((m.length * FEATURE_RATE) / a.rate));
  for (let i = 0; i < out.length; i++) {
    const t = (i * a.rate) / FEATURE_RATE;
    const j = Math.floor(t);
    out[i] = m[j]! + ((m[Math.min(m.length - 1, j + 1)] ?? 0) - m[j]!) * (t - j);
  }
  return out;
}

let melBank: Float32Array[] | null = null;
function mels(): Float32Array[] {
  if (melBank) return melBank;
  const mel = (f: number) => 2595 * Math.log10(1 + f / 700);
  const hz = (m: number) => 700 * (10 ** (m / 2595) - 1);
  const lo = mel(80);
  const hi = mel(7600);
  const pts = Array.from({ length: MELS + 2 }, (_, i) => Math.floor(((NFFT + 1) * hz(lo + ((hi - lo) * i) / (MELS + 1))) / FEATURE_RATE));
  melBank = Array.from({ length: MELS }, (_, m) => {
    const f = new Float32Array(NFFT / 2 + 1);
    const [a, b, c] = [pts[m]!, pts[m + 1]!, pts[m + 2]!];
    for (let k = a; k < b; k++) f[k] = (k - a) / Math.max(1, b - a);
    for (let k = b; k < c; k++) f[k] = (c - k) / Math.max(1, c - b);
    return f;
  });
  return melBank;
}

/** In-place radix-2 FFT of `re` + i·`im` (length a power of two). */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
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
        const xr = re[b]! * cr - im[b]! * ci;
        const xi = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a]! += xr;
        im[a]! += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

/** 13 mel-frequency cepstral coefficients every 10 ms, each normalised over the clip (mean 0, variance 1). */
export function mfcc(a: Audio): Float32Array[] {
  const x = to16k(a);
  const bank = mels();
  const ham = new Float32Array(WIN).map((_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (WIN - 1)));
  const count = Math.max(1, 1 + Math.floor((x.length - WIN) / HOP));
  const out: Float32Array[] = [];
  const re = new Float64Array(NFFT);
  const im = new Float64Array(NFFT);
  const logMel = new Float64Array(MELS);
  for (let f = 0; f < count; f++) {
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < WIN; i++) {
      const at = f * HOP + i;
      const s = (x[at] ?? 0) - 0.97 * (x[at - 1] ?? 0);
      re[i] = s * ham[i]!;
    }
    fft(re, im);
    for (let m = 0; m < MELS; m++) {
      let e = 0;
      const w = bank[m]!;
      for (let k = 0; k <= NFFT / 2; k++) if (w[k]) e += w[k]! * (re[k]! * re[k]! + im[k]! * im[k]!);
      logMel[m] = Math.log(e + 1e-10);
    }
    const c = new Float32Array(CEPS);
    for (let q = 0; q < CEPS; q++) {
      let s = 0;
      for (let m = 0; m < MELS; m++) s += logMel[m]! * Math.cos((Math.PI * q * (m + 0.5)) / MELS);
      c[q] = s;
    }
    out.push(c);
  }
  // Normalised on the speech frames alone (c0, the level, above its median less a margin), so two takes of a line
  // with different amounts of pause are on the same scale.
  const levels = out.map((c) => c[0]!).sort((x, y) => x - y);
  const floor = levels[Math.floor(levels.length * 0.5)]! - 2 * (levels[levels.length - 1]! - levels[Math.floor(levels.length * 0.5)]!) / 3;
  const talk = out.filter((c) => c[0]! > floor);
  const basis = talk.length >= 10 ? talk : out;
  for (let q = 0; q < CEPS; q++) {
    let mean = 0;
    for (const c of basis) mean += c[q]!;
    mean /= basis.length;
    let v = 0;
    for (const c of basis) v += (c[q]! - mean) ** 2;
    const sd = Math.sqrt(v / basis.length) || 1;
    for (const c of out) c[q] = (c[q]! - mean) / sd;
  }
  return out;
}

/**
 * Dynamic time warping of feature frames `a` onto `b`, inside a band around the proportional diagonal wide
 * enough for the pauses one take has and the other has not. For each frame of `a`, the first and last frame of
 * `b` it lines up with.
 */
export function dtw(a: Float32Array[], b: Float32Array[], opts: { band?: number } = {}): { from: Int32Array; to: Int32Array; cost: number } {
  const n = a.length;
  const m = b.length;
  // A take with markers can run more than twice as slow over its first words (live): a quarter of the line either
  // side of the diagonal, held to about 12 million cells on long lines.
  const N = Math.max(n, m);
  const band = Math.abs(n - m) + Math.max(50, Math.round(Math.min((opts.band ?? 0.25) * N, 6e6 / Math.max(1, N))));
  const lo = new Int32Array(n);
  const hi = new Int32Array(n);
  const off = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) {
    const c = n > 1 ? (i * (m - 1)) / (n - 1) : 0;
    lo[i] = Math.max(0, Math.floor(c - band));
    hi[i] = Math.min(m - 1, Math.ceil(c + band));
    off[i + 1] = off[i]! + hi[i]! - lo[i]! + 1;
  }
  const D = new Float32Array(off[n]!).fill(Infinity);
  const back = new Uint8Array(off[n]!);
  const at = (i: number, j: number) => (j < lo[i]! || j > hi[i]! ? -1 : off[i]! + j - lo[i]!);
  const dist = (i: number, j: number) => {
    let s = 0;
    const x = a[i]!;
    const y = b[j]!;
    for (let q = 0; q < x.length; q++) s += (x[q]! - y[q]!) ** 2;
    return Math.sqrt(s);
  };
  for (let i = 0; i < n; i++)
    for (let j = lo[i]!; j <= hi[i]!; j++) {
      const d = dist(i, j);
      const here = at(i, j);
      if (i === 0 && j === 0) {
        D[here] = d;
        continue;
      }
      let best = Infinity;
      let dir = 0;
      const diag = i > 0 ? at(i - 1, j - 1) : -1;
      const up = i > 0 ? at(i - 1, j) : -1;
      const left = j > 0 ? at(i, j - 1) : -1;
      if (diag >= 0 && j > 0 && D[diag]! < best) {
        best = D[diag]!;
        dir = 1;
      }
      if (up >= 0 && D[up]! < best) {
        best = D[up]!;
        dir = 2;
      }
      if (left >= 0 && D[left]! < best) {
        best = D[left]!;
        dir = 3;
      }
      D[here] = d + best;
      back[here] = dir;
    }
  const from = new Int32Array(n).fill(-1);
  const to = new Int32Array(n).fill(-1);
  let i = n - 1;
  let j = m - 1;
  const end = at(i, j);
  const cost = end >= 0 ? D[end]! / (n + m) : Infinity;
  while (i >= 0 && j >= 0) {
    if (from[i]! < 0 || j < from[i]!) from[i] = j;
    if (to[i]! < 0 || j > to[i]!) to[i] = j;
    const here = at(i, j);
    const dir = here >= 0 ? back[here]! : 0;
    if (dir === 1) {
      i--;
      j--;
    } else if (dir === 2) i--;
    else if (dir === 3) j--;
    else break;
  }
  return { from, to, cost };
}
