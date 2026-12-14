/**
 * Marks in a voice-over's line or a dialogue's script: how words are read and how the line is delivered. One
 * parser for the script editor, the Director's tools and the speech adapters.
 *
 *   {written|reading}            read the written words as tone-numbered pinyin, or say other words instead
 *   [pause 0.5s]                 a pause, 0.1–10 s ([pause] alone is 0.4 s)
 *   [stress]words[/stress]       stressed: louder, a little longer, set off by a breath (**words** is the same)
 *   [light]words[/light]         unstressed: softer and quicker
 *   [long]words[/long]           drawn out: the last syllable held (×1.8; [long 2.5] holds it longer)
 *   [together]words[/together]   run together: no break inside, not even at a comma
 *   [slow]words[/slow]           slower (0.8 of the voice's pace; [slow 0.65] slower still)
 *   [fast]words[/fast]           faster (1.25 times; [fast 1.4])
 *
 * Chinese tag names work as well: [重读] [轻读] [拖长] [连读] [慢] [快] [停顿 0.5s]. Offsets are UTF-16 indices
 * into the written text (the line with every mark taken out).
 */

export type DeliveryKind = "stress" | "light" | "long" | "together" | "slow" | "fast";

export const DELIVERY_KINDS: readonly DeliveryKind[] = ["stress", "light", "long", "together", "slow", "fast"];

export interface DeliverySpan {
  kind: DeliveryKind;
  start: number;
  end: number;
  /** long: how many times longer the last syllable is held; slow and fast: the pace against the voice's own. */
  value?: number;
}

export interface PauseMark {
  /** The gap before written character `at` (text.length for the end). */
  at: number;
  seconds: number;
}

export interface ReadingSpan {
  start: number;
  end: number;
  read: string;
}

export interface MarkedText {
  /** The words as written, every mark taken out. */
  text: string;
  spans: DeliverySpan[];
  pauses: PauseMark[];
  readings: ReadingSpan[];
  problems: string[];
  /** src[i] is where written character i sits in the source (src[text.length] is the source's length). */
  src: number[];
}

/** Values a mark takes when it gives none, and the range it may give. */
export const DELIVERY_VALUE: Partial<Record<DeliveryKind, { default: number; min: number; max: number }>> = {
  long: { default: 1.8, min: 1.2, max: 3 },
  slow: { default: 0.8, min: 0.5, max: 0.95 },
  fast: { default: 1.25, min: 1.05, max: 1.6 },
};

export const PAUSE_DEFAULT = 0.4;

const ALIAS: Record<string, DeliveryKind> = {
  stress: "stress",
  strong: "stress",
  重读: "stress",
  重: "stress",
  light: "light",
  weak: "light",
  轻读: "light",
  轻: "light",
  long: "long",
  hold: "long",
  拖长: "long",
  拖: "long",
  延长: "long",
  together: "together",
  link: "together",
  连读: "together",
  连: "together",
  slow: "slow",
  慢: "slow",
  放慢: "slow",
  fast: "fast",
  快: "fast",
  加快: "fast",
};

const NAMES = Object.keys(ALIAS)
  .sort((a, b) => b.length - a.length)
  .join("|");

/** Readings, pauses, opening and closing tags, and the ** shorthand for stress. */
const TOKEN = new RegExp(
  String.raw`\{([^{}|｜]*)[|｜]([^{}]*)\}` +
    String.raw`|\[(?:pause|停顿|停)(?:\s*([\d.]+)\s*(?:s|秒)?)?\]` +
    String.raw`|\[(${NAMES})(?:\s+([\d.]+)\s*[x×]?)?\]` +
    String.raw`|\[\/(${NAMES})\]` +
    String.raw`|\*\*`,
  "gi",
);

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const round2 = (x: number) => Math.round(x * 100) / 100;

function valueFor(kind: DeliveryKind, raw: string | undefined, problems: string[]): number | undefined {
  const range = DELIVERY_VALUE[kind];
  if (!range || raw === undefined) return undefined;
  const x = Number(raw);
  if (!Number.isFinite(x)) {
    problems.push(`bad value: [${kind} ${raw}]`);
    return undefined;
  }
  if (x < range.min || x > range.max) problems.push(`[${kind} ${raw}] is outside ${range.min}–${range.max}; ${clamp(x, range.min, range.max)} is used`);
  return round2(clamp(x, range.min, range.max));
}

/** A line or script split into its words and marks. Malformed marks stay as words and are reported. */
export function parseMarked(source: string): MarkedText {
  const problems: string[] = [];
  let text = "";
  const src: number[] = [];
  const spans: DeliverySpan[] = [];
  const pauses: PauseMark[] = [];
  const readings: ReadingSpan[] = [];
  const open: Array<{ kind: DeliveryKind; start: number; value?: number; star?: boolean }> = [];
  const plain = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      src.push(i);
      text += source[i];
    }
  };
  // A last ** with no partner is an asterisk pair, not a mark.
  const stars = [...source.matchAll(/\*\*/g)].length;
  let starsLeft = stars;
  let last = 0;
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(source); m; m = TOKEN.exec(source)) {
    const tok = m[0];
    if (tok === "**") {
      starsLeft--;
      const at = open.findLastIndex((o) => o.star);
      if (at < 0 && starsLeft === 0) continue; // an odd one out at the end: kept as written
      plain(last, m.index);
      last = m.index + 2;
      if (at >= 0) {
        const o = open.splice(at, 1)[0]!;
        if (text.length > o.start) spans.push({ kind: "stress", start: o.start, end: text.length });
      } else open.push({ kind: "stress", start: text.length, star: true });
      continue;
    }
    plain(last, m.index);
    last = m.index + tok.length;
    if (m[1] !== undefined) {
      const write = m[1];
      const read = m[2]!.trim();
      const lead = write.length - write.trimStart().length;
      const w = write.trim();
      if (!w || !read) {
        problems.push(`empty mark: ${tok}`);
        plain(m.index, m.index + tok.length);
        continue;
      }
      const start = text.length;
      plain(m.index + 1 + lead, m.index + 1 + lead + w.length);
      readings.push({ start, end: text.length, read });
    } else if (tok.startsWith("[/")) {
      const kind = ALIAS[m[6]!.toLowerCase()] ?? ALIAS[m[6]!]!;
      const at = open.findLastIndex((o) => o.kind === kind && !o.star);
      if (at < 0) {
        problems.push(`${tok} closes nothing`);
        continue;
      }
      const o = open.splice(at, 1)[0]!;
      if (text.length > o.start) spans.push({ kind, start: o.start, end: text.length, ...(o.value !== undefined ? { value: o.value } : {}) });
    } else if (m[4] !== undefined) {
      const kind = ALIAS[m[4].toLowerCase()] ?? ALIAS[m[4]]!;
      open.push({ kind, start: text.length, value: valueFor(kind, m[5], problems) });
    } else {
      const raw = m[3];
      let seconds = PAUSE_DEFAULT;
      if (raw !== undefined) {
        const x = Number(raw);
        if (!Number.isFinite(x) || x <= 0) problems.push(`bad pause: ${tok}`);
        else seconds = round2(clamp(x, 0.1, 10));
      }
      pauses.push({ at: text.length, seconds });
    }
  }
  plain(last, source.length);
  src.push(source.length);
  for (const o of open) {
    if (o.star) continue;
    problems.push(`[${o.kind}] is not closed: it runs to the end`);
    if (text.length > o.start) spans.push({ kind: o.kind, start: o.start, end: text.length, ...(o.value !== undefined ? { value: o.value } : {}) });
  }
  if (/[{}]/.test(text)) problems.push(`unclosed mark near “${text.slice(Math.max(0, text.search(/[{}]/) - 6)).slice(0, 20)}”`);
  return { text, spans: normalise(spans, readings), pauses: mergePauses(pauses), readings, problems, src };
}

/** One pause per gap (the longest), in order. */
function mergePauses(pauses: PauseMark[]): PauseMark[] {
  const by = new Map<number, number>();
  for (const p of pauses) by.set(p.at, Math.max(by.get(p.at) ?? 0, p.seconds));
  return [...by].map(([at, seconds]) => ({ at, seconds })).sort((a, b) => a.at - b.at);
}

/**
 * Spans widened to whole readings (a reading is said as one), joined where they touch or overlap with the same
 * kind and value; a held syllable is per span, so held spans join only where they overlap.
 */
function normalise(spans: DeliverySpan[], readings: ReadingSpan[]): DeliverySpan[] {
  const widened = spans.map((s) => {
    let { start, end } = s;
    for (const r of readings) {
      if (start > r.start && start < r.end) start = r.start;
      if (end > r.start && end < r.end) end = r.end;
    }
    return { ...s, start, end };
  });
  const out: DeliverySpan[] = [];
  for (const s of widened.filter((x) => x.end > x.start).sort((a, b) => a.start - b.start || b.end - a.end)) {
    const prev = out.findLast((x) => x.kind === s.kind && x.value === s.value && (s.kind === "long" ? s.start < x.end : s.start <= x.end));
    if (prev) prev.end = Math.max(prev.end, s.end);
    else out.push({ ...s });
  }
  return out.sort((a, b) => a.start - b.start || b.end - a.end);
}

/**
 * Spans that cross are cut where they cross, so each sits inside or beside every other: the one cut is never a
 * held span when the other is not (cutting it would hold one more syllable).
 */
export function laminar(spans: DeliverySpan[]): DeliverySpan[] {
  const work = spans.map((s) => ({ ...s }));
  for (let guard = 0; guard < 200; guard++) {
    work.sort((a, b) => a.start - b.start || b.end - a.end);
    let cut = false;
    outer: for (let i = 0; i < work.length; i++)
      for (let j = i + 1; j < work.length; j++) {
        const a = work[i]!;
        const b = work[j]!;
        if (!(a.start < b.start && b.start < a.end && a.end < b.end)) continue;
        if (b.kind !== "long") {
          work.splice(j, 1, { ...b, end: a.end }, { ...b, start: a.end });
        } else if (a.kind !== "long") {
          work.splice(i, 1, { ...a, end: b.start }, { ...a, start: b.start });
        } else b.start = a.end;
        cut = true;
        break outer;
      }
    if (!cut) break;
  }
  return work.filter((s) => s.end > s.start).sort((a, b) => a.start - b.start || b.end - a.end);
}

const KIND_ORDER: Record<DeliveryKind, number> = { slow: 0, fast: 0, together: 1, stress: 2, light: 2, long: 3 };

function openTag(s: DeliverySpan): string {
  return s.value !== undefined && DELIVERY_VALUE[s.kind] && s.value !== DELIVERY_VALUE[s.kind]!.default ? `[${s.kind} ${s.value}]` : `[${s.kind}]`;
}

function pauseTag(seconds: number): string {
  return `[pause ${round2(seconds)}s]`;
}

/** The marks written back into a line, in one canonical form (English tag names, [stress] for **). */
export function serializeMarked(m: Pick<MarkedText, "text" | "spans" | "pauses" | "readings">): string {
  const spans = laminar(normalise(m.spans, m.readings)).sort((a, b) => a.start - b.start || b.end - a.end || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  const pauses = mergePauses(m.pauses);
  const readings = [...m.readings].sort((a, b) => a.start - b.start);
  let out = "";
  const stack: DeliverySpan[] = [];
  let next = 0;
  let r = 0;
  for (let i = 0; i <= m.text.length; ) {
    while (stack.length && stack[stack.length - 1]!.end <= i) out += `[/${stack.pop()!.kind}]`;
    for (const p of pauses) if (p.at === i) out += pauseTag(p.seconds);
    while (next < spans.length && spans[next]!.start === i) {
      out += openTag(spans[next]!);
      stack.push(spans[next]!);
      next++;
    }
    if (i === m.text.length) break;
    while (r < readings.length && readings[r]!.end <= i) r++;
    const rd = readings[r];
    if (rd && rd.start === i) {
      out += `{${m.text.slice(rd.start, rd.end)}|${rd.read}}`;
      i = rd.end;
      r++;
      continue;
    }
    out += m.text[i];
    i++;
  }
  while (stack.length) out += `[/${stack.pop()!.kind}]`;
  return out;
}

// ─── edits, for the editor and the Director's tools ────────────────────────────────────────────────────

const EXCLUSIVE: Partial<Record<DeliveryKind, DeliveryKind[]>> = {
  stress: ["light"],
  light: ["stress"],
  slow: ["fast", "slow"],
  fast: ["slow", "fast"],
};

/** A span with [a, b) taken out: nothing, one piece or two. */
function without(s: DeliverySpan, a: number, b: number): DeliverySpan[] {
  if (b <= s.start || a >= s.end) return [s];
  const out: DeliverySpan[] = [];
  if (s.start < a) out.push({ ...s, end: a });
  if (b < s.end) out.push({ ...s, start: b });
  return out;
}

function edit(source: string, fn: (m: MarkedText) => MarkedText): string {
  return serializeMarked(fn(parseMarked(source)));
}

/** True when every written character in [start, end) already carries `kind`. */
export function hasSpan(m: MarkedText, start: number, end: number, kind: DeliveryKind): boolean {
  if (end <= start) return false;
  for (let i = start; i < end; i++) if (!m.spans.some((s) => s.kind === kind && s.start <= i && i < s.end)) return false;
  return true;
}

/**
 * Marks written characters [start, end) with `kind`. Stress and light replace each other there, as do slow and
 * fast; marking what already carries the kind (with the same value) takes it off.
 */
export function markSpan(source: string, start: number, end: number, kind: DeliveryKind, value?: number): string {
  return edit(source, (m) => {
    const a = clamp(Math.min(start, end), 0, m.text.length);
    const b = clamp(Math.max(start, end), 0, m.text.length);
    if (b <= a) return m;
    const range = DELIVERY_VALUE[kind];
    const v = range && value !== undefined ? round2(clamp(value, range.min, range.max)) : undefined;
    const same = (s: DeliverySpan) => s.kind === kind && (v === undefined || (s.value ?? range?.default) === v);
    // A held span comes off only when it is the one selected; any other selection moves it.
    if (kind === "long" ? m.spans.some((s) => s.kind === "long" && s.start === a && s.end === b && same(s)) : hasSpan(m, a, b, kind) && m.spans.filter((s) => s.kind === kind && s.start < b && s.end > a).every(same))
      return { ...m, spans: m.spans.flatMap((s) => (s.kind === kind ? (kind === "long" ? (s.start === a && s.end === b ? [] : [s]) : without(s, a, b)) : [s])) };
    const clash = new Set([kind, ...(EXCLUSIVE[kind] ?? [])]);
    // A held span it overlaps is replaced whole: trimming it would hold another syllable.
    const spans = m.spans.flatMap((s) => (kind === "long" && s.kind === "long" ? (s.end <= a || s.start >= b ? [s] : []) : clash.has(s.kind) ? without(s, a, b) : [s]));
    spans.push({ kind, start: a, end: b, ...(v !== undefined ? { value: v } : {}) });
    return { ...m, spans };
  });
}

/** Takes every mark off written characters [start, end): delivery, readings, and pauses inside or at its edges. */
export function clearMarks(source: string, start: number, end: number): string {
  return edit(source, (m) => {
    const a = Math.min(start, end);
    const b = Math.max(start, end);
    return {
      ...m,
      spans: m.spans.flatMap((s) => without(s, a, b)),
      pauses: m.pauses.filter((p) => p.at < a || p.at > b || (a === b && p.at !== a)),
      readings: m.readings.filter((r) => r.end <= a || r.start >= b),
    };
  });
}

/** Sets the pause before written character `at` (null takes it off). A gap inside a reading moves to its end. */
export function setPause(source: string, at: number, seconds: number | null): string {
  return edit(source, (m) => {
    let gap = clamp(at, 0, m.text.length);
    for (const r of m.readings) if (gap > r.start && gap < r.end) gap = r.end;
    const pauses = m.pauses.filter((p) => p.at !== gap);
    if (seconds !== null) pauses.push({ at: gap, seconds: round2(clamp(seconds, 0.1, 10)) });
    return { ...m, pauses };
  });
}

/** Reads written characters [start, end) as `read` (null takes readings there off). */
export function setReading(source: string, start: number, end: number, read: string | null): string {
  return edit(source, (m) => {
    const a = Math.min(start, end);
    const b = Math.max(start, end);
    const readings = m.readings.filter((r) => r.end <= a || r.start >= b);
    const clean = read?.replace(/[{}|｜]/g, "").trim();
    if (clean && b > a) readings.push({ start: a, end: b, read: clean });
    return { ...m, readings };
  });
}

/**
 * The same marks on new words: `next` is the written text after an edit (typing, deleting, pasting in one place).
 * Marks outside the edit stay on their words; a mark the edit falls inside grows or shrinks with it; typing at a
 * mark's edge does not extend it; a reading whose words were edited, and a pause inside the edit, are dropped.
 */
export function retext(source: string, next: string): string {
  const m = parseMarked(source);
  const a = m.text;
  if (a === next) return source;
  let p = 0;
  while (p < a.length && p < next.length && a[p] === next[p]) p++;
  let q = 0;
  while (q < a.length - p && q < next.length - p && a[a.length - 1 - q] === next[next.length - 1 - q]) q++;
  const oldEnd = a.length - q;
  const newEnd = next.length - q;
  const delta = next.length - a.length;
  const start = (x: number) => (x < p ? x : x >= oldEnd ? x + delta : p);
  const end = (x: number) => (x <= p ? x : x >= oldEnd ? x + delta : newEnd);
  return serializeMarked({
    text: next,
    spans: m.spans.map((s) => ({ ...s, start: start(s.start), end: end(s.end) })).filter((s) => s.end > s.start),
    pauses: m.pauses.filter((x) => x.at <= p || x.at >= oldEnd).map((x) => ({ ...x, at: x.at <= p ? x.at : x.at + delta })),
    readings: m.readings.filter((r) => r.end <= p || r.start >= oldEnd).map((r) => (r.end <= p ? r : { ...r, start: r.start + delta, end: r.end + delta })),
  });
}

/** Where the `occurrence`-th (from 1) `needle` starts in the written text, or -1. */
export function findWritten(m: MarkedText, needle: string, occurrence = 1): number {
  if (!needle) return -1;
  let at = -1;
  for (let k = 0; k < Math.max(1, occurrence); k++) {
    at = m.text.indexOf(needle, at + 1);
    if (at < 0) return -1;
  }
  return at;
}

// ─── pinyin for display ────────────────────────────────────────────────────────────────────────────────

const MARKS: Record<string, string[]> = {
  a: ["a", "ā", "á", "ǎ", "à"],
  e: ["e", "ē", "é", "ě", "è"],
  i: ["i", "ī", "í", "ǐ", "ì"],
  o: ["o", "ō", "ó", "ǒ", "ò"],
  u: ["u", "ū", "ú", "ǔ", "ù"],
  ü: ["ü", "ǖ", "ǘ", "ǚ", "ǜ"],
};

/** One tone-numbered syllable with its tone mark: zhong1 → zhōng, lv4 → lǜ, xi5 → xi. */
function marked(syllable: string): string {
  const m = syllable.match(/^([a-züv:]+?)([0-5])?(r)?$/i);
  if (!m) return syllable;
  const base = m[1]!.toLowerCase().replace(/v|u:/g, "ü");
  const tone = Number(m[2] ?? 0) % 5;
  if (!tone) return base + (m[3] ?? "");
  const at = base.includes("a") ? base.indexOf("a") : base.includes("e") ? base.indexOf("e") : base.includes("ou") ? base.indexOf("o") : Math.max(...["i", "o", "u", "ü"].map((v) => base.lastIndexOf(v)));
  if (at < 0) return base + (m[3] ?? "");
  return base.slice(0, at) + MARKS[base[at]!]![tone] + base.slice(at + 1) + (m[3] ?? "");
}

/** Tone-numbered pinyin as it is printed: "chong2 qing4" → "chóng qìng", "yi1 hui4 r" → "yī huìr". */
export function toneMarks(pinyin: string): string {
  return pinyin
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[a-züv:]+[0-5]?r?(?=[a-züv:]|$)/gi, (s) => marked(s)))
    .join(" ")
    .replace(/ r\b/g, "r");
}

/** True when a reading is tone-numbered pinyin (it replaces the characters) rather than words said instead. */
export function isPinyinReading(read: string): boolean {
  const s = read.trim().toLowerCase().replace(/ü|u:/g, "v");
  return /^(?:[a-z]+[0-5]r?|r)(?:\s*(?:[a-z]+[0-5]r?|r))*$/.test(s);
}
