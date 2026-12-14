import { laminar, parseMarked, type DeliveryKind, type L10n, type MarkedText } from "@dx/contracts";
import { COMMON_CHARS } from "./common-chars";
import { COMPOUND_SURNAMES, MEANING_READINGS, PLACE_READINGS, SURNAME_READINGS, TITLES } from "./reading-data";

/**
 * How a line should be read, and what each speech model can be told.
 * The marks themselves are parsed in @dx/contracts (marks.ts), one parser for the editor, the Director and here:
 *   {written|reading}   say the written words as the reading: tone-numbered pinyin ({重庆|chong2 qing4}, 5 for the
 *                       neutral tone, r for erhua) or words to say instead ({¥210|二百一十元}, {GitHub|Git Hub})
 *   [pause 0.5s]        a pause, 0.1–10 s
 *   [stress] [light] [long] [together] [slow] [fast]   delivery, made by editing the take (delivery.ts)
 * A reading guide (ref.reading) adds rules applied wherever their words appear, and writes out numbers voices
 * misread (money, clock times, phone numbers and other long digit strings).
 *
 * Measured live on 2026-10-17/18: MOSS-TTS 1.5 Flash and 1.0 Pro take pinyin in place of characters (1.0 Pro reads
 * a tone 5 as "五", so the neutral tone is sent bare); MOSS-TTSD reads pinyin out as letters and digits. Only
 * 1.5 Flash takes pause marks; the others read them out, so they become punctuation. IPA is not taken by any.
 */

export interface ReadingRule {
  write: string;
  read: string;
}

export interface ReadingGuideLike {
  rules: ReadingRule[];
  numbers: boolean;
}

/** The speech model a line is for: MOSS-TTS 1.5 Flash, MOSS-TTS 1.0 Pro, or MOSS-TTSD. */
export type ReadingTarget = "flash" | "pro" | "ttsd";

export interface Applied {
  write: string;
  read: string;
  how: "pinyin" | "say" | "number" | "pause";
}

// ─── pinyin ────────────────────────────────────────────────────────────────────────────────────────────

const SYLLABLE =
  /^(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?(?:iang|iong|uang|ueng|ang|eng|ing|ong|ian|iao|uai|uan|van|ai|ei|ao|ou|an|en|in|un|vn|ia|ie|iu|ua|uo|ui|ve|ue|er|a|o|e|i|u|v)$/;

/**
 * Tone-numbered pinyin as tokens, normalised ("chong2qing4" → chong2 qing4, ü → v, a neutral tone bare, an erhua
 * as its own r), or null when the reading is not pinyin. Every syllable needs a tone number (0 or 5 for neutral).
 */
export function pinyinTokens(read: string): string[] | null {
  const s = read.trim().toLowerCase().replace(/ü|u:/g, "v");
  if (!s || !/[0-5]/.test(s)) return null;
  const out: string[] = [];
  for (const chunk of s.split(/\s+/)) {
    let rest = chunk;
    while (rest) {
      if (rest === "r") {
        out.push("r");
        break;
      }
      const m = rest.match(/^([a-z]+?)([0-5])(r(?![a-z]))?/);
      if (!m) return null;
      let base = m[1]!;
      let erhua = !!m[3];
      // huir4: the erhua written before the tone
      if (!SYLLABLE.test(base) && base.endsWith("r") && SYLLABLE.test(base.slice(0, -1))) {
        base = base.slice(0, -1);
        erhua = true;
      }
      if (!SYLLABLE.test(base)) return null;
      const tone = m[2] === "0" || m[2] === "5" ? "" : m[2]!;
      out.push(base + tone);
      if (erhua) out.push("r");
      rest = rest.slice(m[0].length);
    }
  }
  return out.length ? out : null;
}

// ─── numbers ───────────────────────────────────────────────────────────────────────────────────────────

const DIGITS = "零一二三四五六七八九";

/** An integer (digits) in Chinese words: 210 → 二百一十, 10 → 十, 1001 → 一千零一, 110000 → 十一万. */
export function chineseInteger(digits: string): string {
  const n = digits.replace(/^0+(?=\d)/, "");
  if (n === "0") return "零";
  const groups: string[] = [];
  for (let end = n.length; end > 0; end -= 4) groups.unshift(n.slice(Math.max(0, end - 4), end));
  const big = ["", "万", "亿", "万亿"];
  let out = "";
  let zeroPending = false;
  groups.forEach((g, gi) => {
    const value = Number(g);
    const unit = big[groups.length - 1 - gi] ?? "";
    if (value === 0) {
      zeroPending = out !== "";
      return;
    }
    if (out && (zeroPending || g.length === 4 && g[0] === "0")) out += "零";
    zeroPending = false;
    const padded = g.padStart(4, "0");
    let part = "";
    let gap = false;
    for (let i = 0; i < 4; i++) {
      const d = Number(padded[i]);
      if (d === 0) {
        gap = part !== "";
        continue;
      }
      if (gap) part += "零";
      gap = false;
      part += DIGITS[d] + ["千", "百", "十", ""][i]!;
    }
    out += part + unit;
  });
  // 一十 at the very start is said 十.
  return out.startsWith("一十") ? out.slice(1) : out;
}

/** A number with an optional decimal part: 3.5 → 三点五, 12.50 → 十二点五 when `trimZeros`. */
export function chineseNumber(value: string, trimZeros = false): string {
  const [int, dec = ""] = value.split(".");
  const d = trimZeros ? dec.replace(/0+$/, "") : dec;
  return chineseInteger(int || "0") + (d ? "点" + [...d].map((c) => DIGITS[Number(c)]).join("") : "");
}

/** Digits one by one, grouped with pauses; 幺 for 1 in phone numbers. */
function digitByDigit(digits: string, groups: number[], phone: boolean): string {
  const say = (c: string) => (phone && c === "1" ? "幺" : DIGITS[Number(c)]!);
  const out: string[] = [];
  let at = 0;
  for (const size of groups) {
    if (at >= digits.length) break;
    out.push([...digits.slice(at, at + size)].map(say).join(""));
    at += size;
  }
  if (at < digits.length) out.push([...digits.slice(at)].map(say).join(""));
  return out.join("，");
}

interface Span {
  start: number;
  end: number;
  read: string;
}

const CURRENCY: Record<string, string> = { "¥": "元", "￥": "元", $: "美元", "€": "欧元", "£": "英镑" };

/** Numbers voices misread, found in plain text and written out in words. */
export function numberSpans(text: string): Span[] {
  const spans: Span[] = [];
  const free = (s: number, e: number) => spans.every((x) => e <= x.start || s >= x.end);
  const add = (re: RegExp, read: (m: RegExpExecArray) => string) => {
    for (let m = re.exec(text); m; m = re.exec(text)) if (free(m.index, m.index + m[0].length)) spans.push({ start: m.index, end: m.index + m[0].length, read: read(m) });
  };
  // Hotlines and landlines written in groups: 400-800-1234.
  add(/(?<![\d.])\d{3,4}(?:-\d{3,4}){1,3}(?![\d.])/g, (m) => m[0].split("-").map((g) => digitByDigit(g, [g.length], true)).join("，"));
  // Mobile numbers: 11 digits from 1, said 3-4-4 with 幺.
  add(/(?<![\d.])1\d{10}(?![\d.])/g, (m) => digitByDigit(m[0], [3, 4, 4], true));
  // Any other long digit string (orders, accounts): digit by digit in fours.
  add(/(?<![\d.])\d{7,}(?![\d.])/g, (m) => digitByDigit(m[0], Array(Math.ceil(m[0].length / 4)).fill(4), false));
  // Money with a currency sign: ¥210 → 二百一十元, ¥1,299 → 一千二百九十九元.
  add(/([¥￥$€£])\s?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)/g, (m) => chineseNumber(m[2]!.replace(/,/g, ""), true) + CURRENCY[m[1]!]);
  // Clock times: 13:07 → 十三点零七分; 10:00 → 十点.
  add(/(?<![\d:.])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/g, (m) => {
    const minutes = Number(m[2]);
    return chineseInteger(m[1]!) + "点" + (minutes === 0 ? "" : (minutes < 10 ? "零" + DIGITS[minutes] : chineseInteger(m[2]!)) + "分");
  });
  return spans.sort((a, b) => a.start - b.start);
}

// ─── a line for one model ──────────────────────────────────────────────────────────────────────────────

/** Splits plain text on a guide's rules (longest first; Latin words only whole) and on numbers to write out. */
function applyRules(text: string, rules: ReadingRule[], numbers: boolean): Array<{ write: string; read: string | null }> {
  const sorted = [...rules].filter((r) => r.write && r.read).sort((a, b) => Array.from(b.write).length - Array.from(a.write).length);
  const out: Array<{ write: string; read: string | null }> = [];
  let plain = "";
  const flush = () => {
    if (!plain) return;
    if (!numbers) out.push({ write: plain, read: null });
    else {
      let at = 0;
      for (const s of numberSpans(plain)) {
        if (s.start > at) out.push({ write: plain.slice(at, s.start), read: null });
        out.push({ write: plain.slice(s.start, s.end), read: s.read });
        at = s.end;
      }
      if (at < plain.length) out.push({ write: plain.slice(at), read: null });
    }
    plain = "";
  };
  let i = 0;
  outer: while (i < text.length) {
    for (const r of sorted) {
      if (!text.startsWith(r.write, i)) continue;
      const end = i + r.write.length;
      const latin = LATIN.test(r.write);
      if (latin && ((i > 0 && LATIN.test(text[i - 1]!)) || (end < text.length && LATIN.test(text[end]!)))) continue;
      flush();
      out.push({ write: r.write, read: r.read });
      i = end;
      continue outer;
    }
    plain += text[i];
    i++;
  }
  flush();
  return out;
}

const LATIN = /[A-Za-z0-9]/;

/** A stretch of the written line and what is said for it. */
interface Unit {
  start: number;
  end: number;
  /** null: said as written. */
  read: string | null;
  how: "plain" | "pinyin" | "say" | "number";
  tokens: string[] | null;
}

/** About how many syllables words take to say: a character each, pinyin by its syllables, Latin words by their length. */
export function syllablesOf(text: string): number {
  let n = 0;
  for (const m of text.matchAll(/[㐀-鿿豈-﫿]|[A-Za-z]+|\d/g)) n += /[A-Za-z]/.test(m[0]) ? Math.max(1, Math.round(m[0].length / 3)) : 1;
  return n;
}

function unitSyllables(u: Unit, text: string): number {
  if (u.tokens) return u.tokens.filter((t) => t !== "r").length;
  return syllablesOf(u.read ?? text.slice(u.start, u.end));
}

/** Punctuation a voice pauses at, and the marks a gap is moved past to sit before the next spoken word. */
const PAUSING = /[，。！？；：…—,.!?;:]/;
const SKIP = /[\s，。！？、；：,.!?;:…—–\-“”‘’"'（）()《》〈〉【】「」『』]/;

/** The line cut where readings, rules and numbers start and end, and where `cuts` asks. */
function unitsOf(m: MarkedText, rules: ReadingRule[], numbers: boolean, cuts: Set<number>): Unit[] {
  const units: Unit[] = [];
  const push = (start: number, end: number, read: string | null) => {
    if (end <= start) return;
    const tokens = read === null ? null : pinyinTokens(read);
    const write = m.text.slice(start, end);
    const how: Unit["how"] = read === null ? "plain" : tokens ? "pinyin" : /\d/.test(write) && /[零一二三四五六七八九十百千万亿幺点]/.test(read) ? "number" : "say";
    if (how !== "plain") return void units.push({ start, end, read, how, tokens });
    // Plain words are cut at every gap that carries a pause or a marker.
    let from = start;
    for (let g = start + 1; g < end; g++)
      if (cuts.has(g)) {
        units.push({ start: from, end: g, read: null, how, tokens: null });
        from = g;
      }
    units.push({ start: from, end, read: null, how, tokens: null });
  };
  const sorted = [...m.readings].sort((a, b) => a.start - b.start);
  let at = 0;
  for (const r of [...sorted, { start: m.text.length, end: m.text.length, read: "" }]) {
    let pos = at;
    for (const piece of applyRules(m.text.slice(at, r.start), rules, numbers)) {
      push(pos, pos + piece.write.length, piece.read);
      pos += piece.write.length;
    }
    if (r.end > r.start) push(r.start, r.end, r.read);
    at = r.end;
  }
  return units;
}

/** A quiet moment the take with markers should have, in order along the line. */
export interface PlanEvent {
  /** The gap in the written line (before written character `gap`). */
  gap: number;
  /** Syllables said before it. */
  syllables: number;
  /** A pause mark or a marker: always there. Punctuation alone may pass without a pause. */
  strong: boolean;
  /** About how long the quiet is, in seconds. */
  seconds: number;
  /** A pause mark is there: both takes have it. */
  pause: boolean;
}

export interface PlanSpan {
  kind: DeliveryKind;
  value?: number;
  /** The events it starts after and ends before; null at the start or the end of the speech. */
  from: number | null;
  to: number | null;
  syllables: number;
  /** The words as written. */
  text: string;
}

/** How delivery marks are made on a take. */
export interface DeliveryPlan {
  /** What the model is sent to find the marked words: the line with a short pause at each edge of a mark. */
  located: string;
  events: PlanEvent[];
  spans: PlanSpan[];
  syllables: number;
}

export interface ReadLine {
  /** What the model receives. */
  input: string;
  /** What a transcript of it should show: the words said, without those given a pinyin reading. */
  expect: string;
  /** The line as written, marks removed. */
  written: string;
  applied: Applied[];
  /** The line carries pinyin, which MOSS-TTSD cannot take. */
  pinyin: boolean;
  /** Marks this model does not take as such, approximated with punctuation. */
  approximated: Array<"pause">;
  problems: string[];
  /** Delivery marks to make on the take, or null when the line has none. */
  delivery: DeliveryPlan | null;
}

/** A marker's pause on 1.5 Flash: long enough to find in the audio every time (measured), short enough to keep the line whole. */
export const MARKER_SECONDS = 0.15;

/**
 * A line made ready for one model: marks and a guide's rules applied, numbers written out when the guide says so
 * (and by default when no guide is wired), pauses turned into what the model takes. Delivery marks (stress,
 * light, drawn out, run together, slower, faster) are not sent: they come back as a plan for editing the take.
 */
export function applyReading(text: string, guides: ReadingGuideLike[], target: ReadingTarget): ReadLine {
  const m = parseMarked(text);
  const problems = [...m.problems];
  const rules = guides.flatMap((g) => g.rules);
  const numbers = guides.length ? guides.some((g) => g.numbers) : true;
  // First pass: the units as readings and rules cut them, to keep marks off the inside of a reading.
  const rough = unitsOf(m, rules, numbers, new Set());
  const atomic = rough.filter((u) => u.how !== "plain");
  const outside = (g: number) => {
    for (const u of atomic) if (g > u.start && g < u.end) return u.end;
    return g;
  };
  const pauses = new Map<number, number>();
  for (const p of m.pauses) {
    const g = outside(p.at);
    pauses.set(g, Math.max(pauses.get(g) ?? 0, p.seconds));
  }
  const spans = laminar(
    m.spans.map((s) => {
      let { start, end } = s;
      for (const u of atomic) {
        if (start > u.start && start < u.end) start = u.start;
        if (end > u.start && end < u.end) end = u.end;
      }
      return { ...s, start, end };
    }),
  );
  // Where speech starts and ends: a mark's edge there needs no marker.
  const spoken = (i: number) => /[\p{L}\p{N}]/u.test(m.text[i] ?? "");
  let first = 0;
  while (first < m.text.length && !spoken(first)) first++;
  let last = m.text.length;
  while (last > first && !spoken(last - 1)) last--;
  // Gaps with nothing said between them are one quiet moment.
  const joined = (a: number, b: number) => {
    for (let i = Math.min(a, b); i < Math.max(a, b); i++) if (spoken(i)) return false;
    return true;
  };
  const markerGap = (g: number): number | null => {
    let at = g;
    while (at < m.text.length && SKIP.test(m.text[at]!)) at++;
    at = outside(at);
    if (at <= first || at >= last) return null;
    // A pause mark there already sets the words apart.
    for (const p of pauses.keys()) if (joined(p, at)) return p;
    return at;
  };
  const markers = new Set<number>();
  for (const s of spans) for (const g of [markerGap(s.start), markerGap(s.end)]) if (g !== null) markers.add(g);
  const cuts = new Set([...pauses.keys(), ...markers]);
  const units = unitsOf(m, rules, numbers, cuts);

  let input = "";
  let located = "";
  let expect = "";
  const applied: Applied[] = [];
  const approximated = new Set<"pause">();
  let pinyin = false;
  let syllables = 0;
  const gapSyllables = new Map<number, number>();
  const latinEnd = (s: string) => /[A-Za-z0-9]$/.test(s);
  const latinStart = (s: string) => /^[A-Za-z0-9]/.test(s);
  const say = (s: string) => {
    const add = (acc: string) => (acc && latinEnd(acc) && latinStart(s) ? `${acc} ${s}` : acc + s);
    input = add(input);
    located = add(located);
  };
  // Where pause marks are read out, punctuation stands in; after punctuation a short pause needs nothing more.
  const pauseText = (seconds: number, before: string) => {
    if (target === "flash") return `[pause ${seconds}s]`;
    if (PAUSING.test(before)) return seconds < 0.8 || before === "…" ? "" : "……";
    return seconds < 0.8 ? "，" : "……";
  };
  const gapMarks = (g: number) => {
    gapSyllables.set(g, syllables);
    const p = pauses.get(g);
    if (p !== undefined) {
      applied.push({ write: `[pause ${p}s]`, read: `${p}s`, how: "pause" });
      if (target !== "flash") approximated.add("pause");
      input += pauseText(p, m.text[g - 1] ?? "");
      located += pauseText(p, m.text[g - 1] ?? "");
    } else if (markers.has(g)) {
      // A marker after punctuation is already a pause on 1.0 Pro, which reads pause marks out.
      if (target === "flash") located += `[pause ${MARKER_SECONDS}s]`;
      else if (!PAUSING.test(m.text[g - 1] ?? "")) located += "，";
    }
  };
  for (const u of units) {
    if (cuts.has(u.start)) gapMarks(u.start);
    const write = m.text.slice(u.start, u.end);
    if (u.how === "plain") {
      say(write);
      expect += write;
    } else if (u.tokens) {
      pinyin = true;
      // MOSS-TTSD reads pinyin out as letters: the line keeps its characters, and the caller voices it on MOSS-TTS.
      if (target === "ttsd") say(write);
      else {
        input += ` ${u.tokens.join(" ")} `;
        located += ` ${u.tokens.join(" ")} `;
      }
      // A transcript writes a sound in whatever characters it likes (MOSS said mo4 si1 came back 莫斯, 七窨 said
      // qi1 xun1 came back 七熏), so a word given a pinyin reading is left out of what the line is matched against;
      // pinyin held in every live probe, and the rest of the line is still checked.
      applied.push({ write, read: u.tokens.join(" "), how: "pinyin" });
    } else {
      const read = u.read!;
      const pad = (acc: string) => (acc && latinEnd(acc) ? " " : "");
      input += pad(input) + read;
      located += pad(located) + read;
      expect += read;
      applied.push({ write, read, how: u.how as Applied["how"] });
    }
    syllables += unitSyllables(u, m.text);
  }
  if (cuts.has(m.text.length)) gapMarks(m.text.length);
  for (const g of cuts) if (!gapSyllables.has(g)) gapSyllables.set(g, syllables);
  const tidy = (s: string) =>
    // A hyphen left between a reading and a Latin word (MOSS-TTS → mo4 si1 -TTS) would be read out: it becomes a space.
    s.replace(/(\S) -(?=[A-Za-z])/g, "$1 ").replace(/ {2,}/g, " ").replace(/ +([，。！？、；：,.!?;:）)】」』”])/g, "$1").replace(/([（(【「『“，。！？、；：]) +/g, "$1").replace(/ +(\[pause)/g, "$1").replace(/(s\]) +/g, "$1").trim();
  input = tidy(input);
  located = tidy(located);

  let delivery: DeliveryPlan | null = null;
  if (spans.length) {
    const sylAt = (g: number) => {
      let n = 0;
      for (const u of units) {
        if (u.end <= g) n += unitSyllables(u, m.text);
        else if (u.start < g && u.how === "plain") n += syllablesOf(m.text.slice(u.start, g));
      }
      return n;
    };
    // Quiet moments in order: pauses and markers (strong), and punctuation a voice usually pauses at (weak).
    const gaps = new Set([...cuts].filter((g) => g > first && g < last));
    for (let g = first + 1; g < last; g++) if (PAUSING.test(m.text[g - 1]!) && !SKIP.test(m.text[g] ?? "")) gaps.add(outside(g));
    const events: PlanEvent[] = [];
    const eventOf = new Map<number, number>();
    for (const g of [...gaps].sort((a, b) => a - b)) {
      const strong = pauses.has(g) || markers.has(g);
      const seconds = (pauses.get(g) ?? (markers.has(g) && target === "flash" ? MARKER_SECONDS : 0)) + (PAUSING.test(m.text[g - 1] ?? "") ? 0.2 : 0);
      const prev = events[events.length - 1];
      if (prev && joined(prev.gap, g)) {
        prev.strong ||= strong;
        prev.pause ||= pauses.has(g);
        prev.seconds = Math.round((prev.seconds + seconds) * 100) / 100;
      } else events.push({ gap: g, syllables: sylAt(g), strong, seconds: seconds || 0.2, pause: pauses.has(g) });
      eventOf.set(g, events.length - 1);
    }
    const index = (g: number | null) => (g === null ? null : (eventOf.get(g) ?? null));
    delivery = {
      located,
      events,
      syllables,
      spans: spans.map((s) => ({
        kind: s.kind,
        ...(s.value !== undefined ? { value: s.value } : {}),
        from: index(markerGap(s.start)),
        to: index(markerGap(s.end)),
        syllables: Math.max(1, sylAt(s.end) - sylAt(s.start)),
        text: m.text.slice(s.start, s.end),
      })),
    };
  }
  return { input, expect, written: m.text, applied, pinyin, approximated: [...approximated], problems, delivery };
}

// ─── the check ─────────────────────────────────────────────────────────────────────────────────────────

export interface ReadingFinding {
  kind: "place" | "surname" | "meaning" | "rare" | "number" | "latin" | "phrase" | "markup";
  /** The words as written. */
  text: string;
  /** Marks to choose from, ready to paste into the line or a guide. */
  suggest: string[];
  note: L10n;
  /** Already covered by a mark, a guide rule or the number writer. */
  covered: boolean;
}

const L = (en: string, zh: string): L10n => ({ en, zh });
const CJK = /[\u3400-\u9fff]/;
/** Outside the 3,755 but everyday: interjections, fruit, flowers, names. Not flagged. */
const EVERYDAY = new Set("茉嗯呃噢嗨咦呦唔嗷喵嘞喽呗嗒咪咚嘀噔嘟喔啰嗬唷嘤咩嗦咔嚓噼咿嗖蜓螃猕柚枸杞薰薇嫣婷琪璐萱妍娅姝嫚靓缤");
/** Words that start with a surname character but are not names (曾经, 单位). */
const NOT_NAMES = new Set(["曾经", "单位", "单独", "单身", "简单", "解决", "解释", "了解", "区别", "区域", "查看", "查询", "检查", "盖子", "任务", "任何", "华丽", "能力", "能够", "都是", "都有", "过去", "过来", "宁可", "纪律", "盛大", "薄弱", "种类", "乐观", "快乐", "音乐", "召开", "秘书", "秘密", "员工", "燕子", "会员"]);
const STOPS = /[，。！？、；：,.!?;:…—\n]|\[(?:pause|停顿|停)/;

/**
 * Where a voice may misread a line, for the Director (and the person) to decide: special place names and
 * surnames, words read by meaning, uncommon characters, numbers, Latin words, long unbroken phrases, bad marks.
 * Each finding comes with marks to choose from; a finding a mark or a guide rule already covers says so.
 */
export function checkReading(text: string, guides: ReadingGuideLike[] = []): ReadingFinding[] {
  const m = parseMarked(text);
  const ruleWords = new Set(guides.flatMap((g) => g.rules.map((r) => r.write)));
  const numbers = guides.length ? guides.some((g) => g.numbers) : true;
  const findings: ReadingFinding[] = [];
  const seen = new Set<string>();
  const add = (f: Omit<ReadingFinding, "covered">, covered = false) => {
    const key = `${f.kind}:${f.text}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ ...f, covered: covered || [...ruleWords].some((w) => w.includes(f.text) || f.text.includes(w)) });
  };
  for (const p of m.problems) add({ kind: "markup", text: p, suggest: [], note: L("This mark needs fixing; until then it may not do what you meant.", "这个标记需要修正，否则可能达不到预期效果。") });
  for (const r of m.readings) {
    const write = m.text.slice(r.start, r.end);
    if (!pinyinTokens(r.read) && /^[a-züv\s]+$/i.test(r.read) && r.read.split(/\s+/).every((t) => SYLLABLE.test(t.toLowerCase().replace(/ü/g, "v"))))
      add({ kind: "markup", text: `{${write}|${r.read}}`, suggest: [], note: L("This reading looks like pinyin without tone numbers: add them (chong2 qing4), or it is read as English.", "这个读法像是没有声调数字的拼音：请加上声调（chong2 qing4），否则会按英文读。") });
    if (/^\/.*\/$/.test(r.read)) add({ kind: "markup", text: `{${write}|${r.read}}`, suggest: [], note: L("IPA is not taken by the Moss API's voices; write pinyin or words to say instead.", "Moss API 的语音模型不接受 IPA；请改用拼音或要读的文字。") });
  }
  // The words without a reading of their own, between the readings.
  const plain: string[] = [];
  let at = 0;
  for (const r of [...m.readings].sort((a, b) => a.start - b.start)) {
    plain.push(m.text.slice(at, r.start));
    at = r.end;
  }
  plain.push(m.text.slice(at));
  for (const t of plain) {
    for (const [word, read] of Object.entries(PLACE_READINGS))
      if (t.includes(word)) add({ kind: "place", text: word, suggest: [`{${word}|${read}}`], note: L(`A place name read ${read}, not as its characters usually are.`, `地名，读作 ${read}，与字的常见读音不同。`) });
    for (const [word, read] of Object.entries(COMPOUND_SURNAMES))
      if (t.includes(word)) add({ kind: "surname", text: word, suggest: [`{${word}|${read}}`], note: L(`As a surname, read ${read}.`, `作姓氏时读 ${read}。`) });
    for (const [ch, read] of Object.entries(SURNAME_READINGS)) {
      const name = new RegExp(`(?:姓${ch}|${ch}[\\u4e00-\\u9fff]{0,2}(?:${TITLES.join("|")}))`, "g");
      for (const m of t.matchAll(name)) {
        const start = m[0].startsWith("姓") ? 1 : 0;
        if (NOT_NAMES.has(m[0].slice(start, start + 2)) || NOT_NAMES.has(t.slice(Math.max(0, (m.index ?? 0) + start - 1), (m.index ?? 0) + start + 1))) continue;
        add({ kind: "surname", text: m[0], suggest: [`{${ch}|${read}}`], note: L(`If ${ch} is a surname here, it is read ${read}.`, `如果“${ch}”在这里是姓氏，读作 ${read}。`) });
      }
    }
    for (const [word, options] of Object.entries(MEANING_READINGS))
      if (t.includes(word))
        add({
          kind: "meaning",
          text: word,
          suggest: options.map((o) => `{${word}|${o.read}}`),
          note: options.length > 1 ? L(`Read by meaning: ${options.map((o) => `${o.read} (${o.en})`).join(" or ")}.`, `读音随意思变化：${options.map((o) => `${o.read}（${o.zh}）`).join("，或 ")}。`) : L(`Often misread; it is ${options[0]!.read} (${options[0]!.en}).`, `常被读错，应读 ${options[0]!.read}（${options[0]!.zh}）。`),
        });
    for (const ch of new Set(Array.from(t).filter((c) => CJK.test(c) && !COMMON_CHARS.has(c) && !EVERYDAY.has(c)))) {
      const at = t.indexOf(ch);
      const context = t.slice(Math.max(0, at - 1), at + 2);
      add({ kind: "rare", text: ch, suggest: [`{${ch}|…}`], note: L(`An uncommon character (in “${context}”): check the voice reads it right, or give its pinyin.`, `不常用的字（在“${context}”中）：确认读音是否正确，必要时标注拼音。`) });
    }
    for (const s of numberSpans(t)) {
      const written = t.slice(s.start, s.end);
      add({ kind: "number", text: written, suggest: [`{${written}|${s.read}}`], note: numbers ? L(`Written out for the voice as “${s.read}”.`, `会为语音写成“${s.read}”。`) : L(`Voices misread this; the guide does not write numbers out.`, `语音常读错这类数字；读法表没有开启数字改写。`) }, numbers);
    }
    for (const m of t.matchAll(/(?<![\d.])\d+(?:\.\d+)?\s?(?:kg|km|cm|mm|ml|mL|GB|MB|TB|Hz|kHz|kW|mAh|℃|°C|㎡|m²|m|g|L|W)(?![A-Za-z])/g))
      add({ kind: "number", text: m[0], suggest: [`{${m[0]}|…}`], note: L("A number with a unit: give the words to say (五公斤, 三十毫升).", "带单位的数字：请写出要读的文字（五公斤、三十毫升）。") });
    for (const m of t.matchAll(/(?<![\d-])(\d+)\s?[-~～]\s?(\d+)(?![\d-])/g))
      add({ kind: "number", text: m[0], suggest: [`{${m[0]}|${m[1]}到${m[2]}}`], note: L("A range: say it with 到.", "数字范围：读作“到”。") });
    for (const m of t.matchAll(/[A-Za-z][A-Za-z0-9+#&'.-]*[A-Za-z0-9+#]|[A-Za-z]/g)) {
      const w = m[0];
      // Letter acronyms (AI, PPT, CEO) are read well; a word-like one (MOSS, NASA) may be read either way.
      if (/^[A-Z]{4,8}$/.test(w) && /[AEIOU]/.test(w))
        add({ kind: "latin", text: w, suggest: [`{${w}|${[...w].join(" ")}}`, `{${w}|${w[0]}${w.slice(1).toLowerCase()}}`], note: L(`Letters or a word? Spell it out, or write it as a word (MOSS was heard as “most”).`, `逐个字母读还是当作单词读？可以逐个拼出，或写成单词形式（MOSS 曾被读成“most”）。`) });
      else if (/[a-z][A-Z]|[A-Z]{2,}[a-z]/.test(w))
        add({ kind: "latin", text: w, suggest: [`{${w}|${w.replace(/([a-z])([A-Z])/g, "$1 $2")}}`], note: L(`A brand in mixed case: split its words (GitHub was heard as “get up”; Git Hub as GitHub).`, `大小写混排的品牌名：把单词分开（GitHub 曾被读成“get up”，写成 Git Hub 后正确）。`) });
      else if (/\d/.test(w)) add({ kind: "latin", text: w, suggest: [`{${w}|…}`], note: L("Letters and digits together: write how to say it.", "字母与数字混排：请写出读法。") });
    }
  }
  // Long stretches with nowhere to breathe: the voice picks its own breaks.
  const runs = text.replace(/\{[^{}]*\}/g, "字").split(STOPS);
  for (const run of runs) {
    const chars = Array.from(run).filter((c) => CJK.test(c));
    if (chars.length >= 28) add({ kind: "phrase", text: run.trim().slice(0, 24) + "…", suggest: [], note: L(`${chars.length} characters with no break: add a comma or [pause 0.3s] where a speaker would breathe.`, `连续 ${chars.length} 个字没有停顿：在说话人换气的地方加逗号或 [pause 0.3s]。`) });
  }
  return findings;
}
