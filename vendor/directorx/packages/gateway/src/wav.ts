import { DxError } from "@dx/contracts";

/**
 * Just enough WAV for joining speech: read the format and samples of a RIFF/WAVE file, trim the quiet at its
 * edges, and join clips of one format with silence between them. Integer PCM and 32-bit float only.
 */

export interface Wav {
  /** The `fmt ` chunk body, kept as it came so the joined file says exactly what its parts said. */
  fmt: Uint8Array;
  formatTag: number;
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
  blockAlign: number;
  data: Uint8Array;
}

/** Below this a voice's tail is inaudible next to speech (a line's own fade runs from about -40 to -60 dB). */
const QUIET_DB = -40;
const PCM = 1;
const FLOAT = 3;
const EXTENSIBLE = 0xfffe;

function ascii(b: Uint8Array, at: number): string {
  return String.fromCharCode(b[at]!, b[at + 1]!, b[at + 2]!, b[at + 3]!);
}

export function parseWav(bytes: Uint8Array): Wav {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12 || ascii(bytes, 0) !== "RIFF" || ascii(bytes, 8) !== "WAVE") throw new DxError("output.empty", { reason: "not-wav" });
  let fmt: Uint8Array | null = null;
  let data: Uint8Array | null = null;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const id = ascii(bytes, at);
    // A streamed file can say 0xFFFFFFFF for its data size: the samples run to the end.
    const size = Math.min(v.getUint32(at + 4, true), bytes.length - at - 8);
    if (id === "fmt ") fmt = bytes.subarray(at + 8, at + 8 + size);
    else if (id === "data") data = bytes.subarray(at + 8, at + 8 + size);
    at += 8 + size + (size % 2);
  }
  if (!fmt || fmt.length < 16 || !data) throw new DxError("output.empty", { reason: "not-wav" });
  const f = new DataView(fmt.buffer, fmt.byteOffset, fmt.byteLength);
  let formatTag = f.getUint16(0, true);
  // WAVE_FORMAT_EXTENSIBLE carries the real format in the first two bytes of its sub-format GUID.
  if (formatTag === EXTENSIBLE && fmt.length >= 26) formatTag = f.getUint16(24, true);
  const wav: Wav = {
    fmt,
    formatTag,
    channels: f.getUint16(2, true),
    sampleRate: f.getUint32(4, true),
    bitsPerSample: f.getUint16(14, true),
    blockAlign: f.getUint16(12, true),
    data,
  };
  if (![PCM, FLOAT].includes(wav.formatTag) || !wav.channels || !wav.sampleRate || !wav.blockAlign) throw new DxError("output.empty", { reason: "wav-format", formatTag: wav.formatTag });
  return wav;
}

export function wavSeconds(w: Wav): number {
  return w.data.length / w.blockAlign / w.sampleRate;
}

/** The loudest sample of a frame, from 0 to 1. */
function framePeak(w: Wav, view: DataView, frame: number): number {
  const bytes = w.bitsPerSample / 8;
  let peak = 0;
  for (let c = 0; c < w.channels; c++) {
    const at = frame * w.blockAlign + c * bytes;
    let s: number;
    if (w.formatTag === FLOAT) s = Math.abs(view.getFloat32(at, true));
    else if (bytes === 2) s = Math.abs(view.getInt16(at, true)) / 32768;
    else if (bytes === 3) s = Math.abs((view.getUint8(at) | (view.getUint8(at + 1) << 8) | (view.getInt8(at + 2) << 16)) / 8388608);
    else if (bytes === 4) s = Math.abs(view.getInt32(at, true)) / 2147483648;
    else s = Math.abs(view.getUint8(at) - 128) / 128;
    if (s > peak) peak = s;
  }
  return peak;
}

/** Cuts the quiet before the first sound and after the last, keeping a short margin so words are not clipped. */
export function trimSilence(w: Wav, opts: { thresholdDb?: number; marginMs?: number } = {}): Wav {
  const threshold = 10 ** ((opts.thresholdDb ?? QUIET_DB) / 20);
  const margin = Math.round(((opts.marginMs ?? 80) / 1000) * w.sampleRate);
  const frames = Math.floor(w.data.length / w.blockAlign);
  const view = new DataView(w.data.buffer, w.data.byteOffset, w.data.byteLength);
  let first = 0;
  while (first < frames && framePeak(w, view, first) < threshold) first++;
  if (first === frames) return { ...w, data: w.data.subarray(0, 0) };
  let last = frames - 1;
  while (last > first && framePeak(w, view, last) < threshold) last--;
  const from = Math.max(0, first - margin);
  const to = Math.min(frames, last + 1 + margin);
  return { ...w, data: w.data.subarray(from * w.blockAlign, to * w.blockAlign) };
}

/**
 * Shortens every quiet stretch longer than `maxMs` to `maxMs`, keeping both of its ends (the fade-out and the
 * breath in). MOSS-TTS can leave two seconds of air after a "！" or a "……" in some voices.
 */
export function capPauses(w: Wav, opts: { maxMs?: number; thresholdDb?: number } = {}): Wav {
  const threshold = 10 ** ((opts.thresholdDb ?? QUIET_DB) / 20);
  const max = Math.round(((opts.maxMs ?? 700) / 1000) * w.sampleRate);
  const frames = Math.floor(w.data.length / w.blockAlign);
  const view = new DataView(w.data.buffer, w.data.byteOffset, w.data.byteLength);
  const keep: Array<[number, number]> = [];
  let from = 0;
  let quietFrom = -1;
  for (let f = 0; f <= frames; f++) {
    const quiet = f < frames && framePeak(w, view, f) < threshold;
    if (quiet && quietFrom < 0) quietFrom = f;
    else if (!quiet && quietFrom >= 0) {
      if (f - quietFrom > max) {
        const head = Math.floor(max / 2);
        keep.push([from, quietFrom + head]);
        from = f - (max - head);
      }
      quietFrom = -1;
    }
  }
  if (!keep.length) return w;
  keep.push([from, frames]);
  const out = new Uint8Array(keep.reduce((n, [a, b]) => n + (b - a), 0) * w.blockAlign);
  let at = 0;
  for (const [a, b] of keep) {
    out.set(w.data.subarray(a * w.blockAlign, b * w.blockAlign), at);
    at += (b - a) * w.blockAlign;
  }
  return { ...w, data: out };
}

/**
 * Cuts a take into `count` pieces at its `count - 1` longest quiet stretches of at least `minMs` between sounds,
 * in the order they come: one speaker's lines voiced in one take with a long pause after each. Null when there are
 * fewer such pauses, or a piece would hold no sound. `cuts` are where it was cut, in seconds.
 */
export function splitAtPauses(w: Wav, count: number, minMs: number, opts: { thresholdDb?: number } = {}): { parts: Wav[]; cuts: number[] } | null {
  if (count <= 1) return { parts: [w], cuts: [] };
  const threshold = 10 ** ((opts.thresholdDb ?? QUIET_DB) / 20);
  const frames = Math.floor(w.data.length / w.blockAlign);
  const view = new DataView(w.data.buffer, w.data.byteOffset, w.data.byteLength);
  const min = Math.round((minMs / 1000) * w.sampleRate);
  const runs: Array<[number, number]> = [];
  let quietFrom = -1;
  let heard = false;
  for (let f = 0; f <= frames; f++) {
    const quiet = f < frames && framePeak(w, view, f) < threshold;
    if (quiet && quietFrom < 0) quietFrom = f;
    else if (!quiet && quietFrom >= 0) {
      // Pauses between sounds only: not the quiet before the first word or after the last.
      if (heard && f < frames && f - quietFrom >= min) runs.push([quietFrom, f]);
      quietFrom = -1;
    }
    if (!quiet && f < frames) heard = true;
  }
  if (runs.length < count - 1) return null;
  const chosen = [...runs]
    .sort((a, b) => b[1] - b[0] - (a[1] - a[0]))
    .slice(0, count - 1)
    .sort((a, b) => a[0] - b[0]);
  const at = [0, ...chosen.map(([a, b]) => Math.round((a + b) / 2)), frames];
  const parts: Wav[] = [];
  for (let i = 0; i < count; i++) {
    const part = { ...w, data: w.data.subarray(at[i]! * w.blockAlign, at[i + 1]! * w.blockAlign) };
    if (!trimSilence(part, opts).data.length) return null;
    parts.push(part);
  }
  return { parts, cuts: at.slice(1, -1).map((f) => Math.round((f / w.sampleRate) * 1000) / 1000) };
}

function silence(w: Wav, ms: number): Uint8Array {
  const frames = Math.round((ms / 1000) * w.sampleRate);
  const out = new Uint8Array(frames * w.blockAlign);
  // 8-bit PCM is unsigned: its silence is the midpoint.
  if (w.formatTag === PCM && w.bitsPerSample === 8) out.fill(128);
  return out;
}

/** Joins clips of one format, with `gapsMs[i]` of silence before clip i (the first is the lead-in). */
export function joinWav(parts: Wav[], gapsMs: number[], tailMs = 0): Uint8Array {
  const head = parts[0];
  if (!head) throw new DxError("output.empty", { reason: "nothing-to-join" });
  for (const p of parts)
    if (p.formatTag !== head.formatTag || p.channels !== head.channels || p.sampleRate !== head.sampleRate || p.bitsPerSample !== head.bitsPerSample)
      throw new DxError("output.empty", { reason: "wav-formats-differ" });
  const chunks: Uint8Array[] = [];
  parts.forEach((p, i) => {
    if (gapsMs[i]) chunks.push(silence(head, gapsMs[i]!));
    chunks.push(p.data);
  });
  if (tailMs) chunks.push(silence(head, tailMs));
  const dataLen = chunks.reduce((n, c) => n + c.length, 0);
  const fmtLen = head.fmt.length + (head.fmt.length % 2);
  const out = new Uint8Array(12 + 8 + fmtLen + 8 + dataLen);
  const v = new DataView(out.buffer);
  const put = (at: number, s: string) => [...s].forEach((ch, i) => (out[at + i] = ch.charCodeAt(0)));
  put(0, "RIFF");
  v.setUint32(4, out.length - 8, true);
  put(8, "WAVE");
  put(12, "fmt ");
  v.setUint32(16, head.fmt.length, true);
  out.set(head.fmt, 20);
  const dataAt = 20 + fmtLen;
  put(dataAt, "data");
  v.setUint32(dataAt + 4, dataLen, true);
  let at = dataAt + 8;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
