import { DELIVERY_VALUE, type DeliveryKind } from "@dx/contracts";
import { dtw, envelope, FEATURE_HOP, frames, gain, join, mfcc, peak, quietRuns, scale, silent, slice, wsola, type Audio } from "./dsp";
import { MARKER_SECONDS, type DeliveryPlan, type PlanSpan } from "./reading";

/**
 * Delivery marks made on a take. No Moss API voice takes stress, pace or
 * linking (measured 2026-10-18: "！" changed the whole line, commas only added pauses, dashes and tildes did
 * nothing reliable, the voice designer followed written notes about two times in three and changed the voice).
 * So the line is voiced as written (the take that is kept), and once more with a short pause at each edge of a
 * mark (to find the marked words); the second take is aligned with the first (MFCC, DTW), and the marked words
 * are reshaped in the first: louder and a little longer with a breath before (stress), softer and quicker
 * (light), the last syllable held (long), breaks closed (together), stretched or tightened (slow, fast). Pitch is
 * kept throughout. A whole line slower or faster is voiced again at that pace instead, which sounds natural.
 */

/** Settings tried on MOSS-TTS takes (2026-10-18), all transcribed word for word afterwards. */
export const DELIVERY = {
  stress: { stretch: 1.2, db: 4, breathMs: 70 },
  light: { stretch: 0.9, db: -5 },
  together: { keepMs: 30, minMs: 50 },
  quiet: { floorDb: -38, minMs: 70 },
  /** How far a mapped edge may move to sit on a quiet moment, and to the quietest point near a word's start. */
  snapMs: 40,
  onsetMs: 25,
  /** The take with markers is voiced again when its talking time is this far from the take's (it ran on, live). */
  talkRatio: [0.7, 1.45] as const,
  markerTries: 3,
  fadeMs: 8,
};

export interface Made {
  kind: DeliveryKind;
  text: string;
  /** What changed, in numbers: "0.61 → 0.68 s, +4 dB". */
  detail: string;
  /** Where the words were found in the kept take, in seconds, before it was edited. */
  at?: [number, number];
}

export interface Delivered {
  audio: Audio;
  /** The quiet moments found on the kept take, in seconds (null where not found), for checking by ear and eye. */
  edges?: Array<[number, number] | null>;
  made: Made[];
  /**
   * Marks that could not be placed: a quiet moment at an edge was not found ("edge"), or the stretch found did not
   * fit the words' syllables at the take's pace ("fit 0.38": its share of what they would take).
   */
  missed: Array<{ kind: DeliveryKind; text: string; why: string }>;
  /** Mean distance per frame along the alignment of the two takes (lower is closer); null when there was one take. */
  alignCost: number | null;
}

const sec = (a: Audio, n: number) => n / a.rate;
const ms = (a: Audio, x: number) => Math.round((x / 1000) * a.rate);
const fmt = (x: number) => x.toFixed(2);

/** Where the speech starts and ends: the edges of the quiet before the first word and after the last. */
export function speechSpan(a: Audio): [number, number] {
  const runs = quietRuns(a, DELIVERY.quiet);
  const n = frames(a);
  let s0 = 0;
  let s1 = n;
  if (runs[0] && runs[0][0] === 0) s0 = runs[0][1];
  const last = runs[runs.length - 1];
  if (last && last[1] >= n - ms(a, 6) && last[0] > s0) s1 = last[0];
  return [s0, s1];
}

/**
 * Which quiet run of the take with markers is which planned quiet moment. Runs and moments are both placed by
 * how much of the speech comes before them (pauses left out), and matched in order: markers and pause marks
 * must find a run; punctuation may pass without one; a run nothing explains (a breath) is left alone.
 */
export function matchEvents(plan: DeliveryPlan, take: Audio): Array<[number, number] | null> {
  const [s0, s1] = speechSpan(take);
  const runs = quietRuns(take, DELIVERY.quiet).filter(([a, b]) => a > s0 && b < s1);
  const quiet = runs.reduce((n, [a, b]) => n + (b - a), 0);
  const talk = Math.max(1, s1 - s0 - quiet);
  let before = 0;
  const u = runs.map(([a, b]) => {
    const x = (a - s0 - before) / talk;
    before += b - a;
    return x;
  });
  const total = Math.max(1, plan.syllables);
  const v = plan.events.map((e) => e.syllables / total);
  const K = plan.events.length;
  const J = runs.length;
  const W = J + 1;
  const S = new Float64Array((K + 1) * W).fill(-Infinity);
  const B = new Uint8Array((K + 1) * W);
  const skipEvent = (k: number) => (plan.events[k]!.strong ? -4 : -0.2);
  const skipRun = (j: number) => (sec(take, runs[j]![1] - runs[j]![0]) < 0.12 ? -0.6 : -1.5);
  const match = (k: number, j: number) => {
    const e = plan.events[k]!;
    const len = sec(take, runs[j]![1] - runs[j]![0]);
    // Gentle within a few syllables, steep beyond: a mark placed on the wrong words is worse than one not placed.
    let s = (e.strong ? 3 : 1) - ((u[j]! - v[k]!) / 0.06) ** 2;
    // A marker left 0.2–0.4 s of quiet in every take measured; a tenth of a second is a gap inside a word.
    if (e.strong && !e.pause && len < MARKER_SECONDS * 0.85) s -= 2.5;
    if (e.pause && len < e.seconds * 0.5) s -= 1.5;
    return s;
  };
  S[0] = 0;
  for (let k = 0; k <= K; k++)
    for (let j = 0; j <= J; j++) {
      if (!k && !j) continue;
      const here = k * W + j;
      if (k && j && S[(k - 1) * W + j - 1]! + match(k - 1, j - 1) > S[here]!) {
        S[here] = S[(k - 1) * W + j - 1]! + match(k - 1, j - 1);
        B[here] = 1;
      }
      if (k && S[(k - 1) * W + j]! + skipEvent(k - 1) > S[here]!) {
        S[here] = S[(k - 1) * W + j]! + skipEvent(k - 1);
        B[here] = 2;
      }
      if (j && S[k * W + j - 1]! + skipRun(j - 1) > S[here]!) {
        S[here] = S[k * W + j - 1]! + skipRun(j - 1);
        B[here] = 3;
      }
    }
  const out: Array<[number, number] | null> = plan.events.map(() => null);
  for (let k = K, j = J; k > 0 || j > 0; ) {
    const d = B[k * W + j];
    if (d === 1) {
      out[k - 1] = runs[j - 1]!;
      k--;
      j--;
    } else if (d === 2) k--;
    else j--;
  }
  return out;
}

/**
 * Maps sample positions in take `a` to take `b` along their alignment. `cuts` are quiet runs of `a` that `b` has
 * no counterpart for (the markers): they are taken out before aligning, which keeps the alignment on the words.
 */
export function aligner(a: Audio, b: Audio, cuts: Array<[number, number]> = []): { map: (s: number, side: "before" | "after") => number; cost: number } {
  const keep = ms(a, 10);
  const parts: Audio[] = [];
  // Where each kept stretch of `a` starts, in `a` and in the shortened copy.
  const pieces: Array<{ from: number; to: number; at: number }> = [];
  let at = 0;
  let pos = 0;
  for (const [s, e] of [...cuts].sort((x, y) => x[0] - y[0])) {
    if (e - s <= keep * 2 || s < pos) continue;
    parts.push(slice(a, pos, s + keep));
    pieces.push({ from: pos, to: s + keep, at });
    at += s + keep - pos;
    pos = e - keep;
  }
  parts.push(slice(a, pos, frames(a)));
  pieces.push({ from: pos, to: frames(a), at });
  const short = join(parts, 0);
  const toShort = (s: number) => {
    for (const p of pieces) if (s <= p.to) return p.at + Math.max(0, s - p.from);
    return frames(short);
  };
  const A = mfcc(short);
  const Bf = mfcc(b);
  const { from, to, cost } = dtw(A, Bf);
  const hopA = FEATURE_HOP * a.rate;
  const hopB = FEATURE_HOP * b.rate;
  return {
    cost,
    map: (s, side) => {
      // The frame just before an edge ends where the other take's matching frames end; the frame after it begins
      // where they begin. A pause one take has and the other has not shrinks to a point.
      const x = toShort(s);
      const i = Math.max(0, Math.min(A.length - 1, side === "before" ? Math.floor(x / hopA) - 1 : Math.ceil(x / hopA)));
      return Math.round((side === "before" ? to[i]! + 1 : from[i]!) * hopB);
    },
  };
}

/**
 * An edge mapped onto the kept take: on the line's own pause when there is one within reach (a comma's break), or
 * else at the quietest point near where the next word starts. Word starts map sharply; the end of the word before
 * does not (a voice draws out a word before a pause, so the take with markers has a longer one, live 2026-10-18).
 */
function snap(a: Audio, left: number, right: number, runs: Array<[number, number]>): { left: number; right: number } {
  const reach = ms(a, DELIVERY.snapMs);
  const lo = Math.min(left, right) - reach;
  const hi = Math.max(left, right) + reach;
  const near = runs.filter(([s, e]) => e >= lo && s <= hi);
  if (near.length) return { left: Math.min(...near.map((r) => r[0])), right: Math.max(...near.map((r) => r[1])) };
  const { hop, env } = envelope(a);
  const around = ms(a, DELIVERY.onsetMs);
  let best = right;
  let low = Infinity;
  for (let k = Math.max(0, Math.floor((right - around) / hop)); k <= Math.min(env.length - 1, Math.ceil((right + around) / hop)); k++) {
    // Smoothed over three steps, so a single quiet sample inside a vowel does not win.
    const e = (env[k - 1] ?? env[k]!) + env[k]! + (env[k + 1] ?? env[k]!);
    if (e < low) {
      low = e;
      best = k * hop + Math.round(hop / 2);
    }
  }
  return { left: best, right: best };
}

/** Talking time: the speech with its pauses left out, breaths too (a "……" can come out as one, live). */
function talk(a: Audio): number {
  const [s0, s1] = speechSpan(a);
  return sec(a, s1 - s0 - quietRuns(a, { floorDb: -30, minMs: 70 }).filter(([x, y]) => x > s0 && y < s1).reduce((n, [x, y]) => n + (y - x), 0));
}

interface Region {
  span: PlanSpan;
  a: number;
  b: number;
  children: Region[];
}

/** The quiet just before `at` (a pause or a comma's break is there already). */
function quietBefore(a: Audio, at: number, ref: number): boolean {
  const from = Math.max(0, at - ms(a, 50));
  if (at - from < ms(a, 20)) return true;
  return quietRuns(slice(a, from, at), { floorDb: DELIVERY.quiet.floorDb, minMs: 30, ref }).length > 0;
}

export type Bounds = Array<{ left: number; right: number } | null>;

/**
 * Each mark's stretch of the kept take, from the quiet moments found on it (`bounds[k]`, null when not found). A
 * stretch whose talking time does not fit its syllables at the take's own pace (under half, or over twice and a
 * bit) was placed on other words: it is left out, and counted as missed.
 */
export function place(plan: DeliveryPlan, take: Audio, bounds: Bounds, spans = plan.spans): { regions: Array<{ span: PlanSpan; a: number; b: number }>; missed: Array<{ span: PlanSpan; why: string }> } {
  const [s0, s1] = speechSpan(take);
  const runs = quietRuns(take, DELIVERY.quiet);
  const talkIn = (a: number, b: number) => b - a - runs.reduce((n, [x, y]) => n + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0);
  const perSyllable = talkIn(s0, s1) / Math.max(1, plan.syllables);
  const regions: Array<{ span: PlanSpan; a: number; b: number }> = [];
  const missed: Array<{ span: PlanSpan; why: string }> = [];
  for (const span of spans) {
    const a = span.from === null ? Math.max(0, s0 - ms(take, 5)) : bounds[span.from]?.right;
    const b = span.to === null ? Math.min(frames(take), s1 + ms(take, 5)) : bounds[span.to]?.left;
    if (a === undefined || b === undefined || b - a < ms(take, 40)) {
      missed.push({ span, why: "edge" });
      continue;
    }
    // One or two syllables vary most in length (a particle against a stressed word), so they are given more room.
    const fit = talkIn(a, b) / (perSyllable * span.syllables);
    const [lo, hi] = span.syllables <= 2 ? [0.3, 3] : [0.5, 2.2];
    if (fit < lo || fit > hi) missed.push({ span, why: `fit ${fit.toFixed(2)}` });
    else regions.push({ span, a, b });
  }
  return { regions, missed };
}

/** The kept take with each placed mark made; `bounds[k]` is quiet moment k on it, or null when it was not found. */
export function render(plan: DeliveryPlan, take: Audio, bounds: Bounds, spans = plan.spans): Omit<Delivered, "alignCost"> {
  const [s0] = speechSpan(take);
  const ref = peak(take);
  const made: Made[] = [];
  const placed = place(plan, take, bounds, spans);
  const missed: Delivered["missed"] = placed.missed.map((x) => ({ kind: x.span.kind, text: x.span.text, why: x.why }));
  const regions: Region[] = placed.regions.map((r) => ({ ...r, children: [] }));
  // Marks inside marks: the inner ones are made first, then the outer one on the result.
  regions.sort((x, y) => x.a - y.a || y.b - x.b);
  const roots: Region[] = [];
  const stack: Region[] = [];
  for (const r of regions) {
    while (stack.length && !(r.a >= stack[stack.length - 1]!.a && r.b <= stack[stack.length - 1]!.b)) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent && r.a < parent.b) parent.children.push(r);
    else roots.push(r);
    stack.push(r);
  }
  const build = (from: number, to: number, inner: Region[]): Audio => {
    const parts: Audio[] = [];
    let at = from;
    for (const c of inner) {
      if (c.a < at) continue;
      parts.push(slice(take, at, c.a));
      parts.push(make(c));
      at = c.b;
    }
    parts.push(slice(take, at, to));
    return join(parts, DELIVERY.fadeMs);
  };
  const make = (r: Region): Audio => {
    const y = shape(r, build(r.a, r.b, r.children));
    // The entry `shape` added last is this mark's (marks inside it were made, and noted, first).
    made[made.length - 1]!.at = [Math.round(sec(take, r.a) * 1000) / 1000, Math.round(sec(take, r.b) * 1000) / 1000];
    return y;
  };
  const shape = (r: Region, x: Audio): Audio => {
    const { kind, text } = r.span;
    const was = sec(take, r.b - r.a);
    switch (kind) {
      case "stress": {
        const y = gain(wsola(x, DELIVERY.stress.stretch), DELIVERY.stress.db);
        const breath = r.a > s0 + ms(take, 50) && !quietBefore(take, r.a, ref);
        made.push({ kind, text, detail: `${fmt(was)} → ${fmt(sec(y, frames(y)))} s, +${DELIVERY.stress.db} dB${breath ? `, ${DELIVERY.stress.breathMs} ms breath before` : ""}` });
        return breath ? join([silent(take, DELIVERY.stress.breathMs), y], DELIVERY.fadeMs) : y;
      }
      case "light": {
        const y = gain(wsola(x, DELIVERY.light.stretch), DELIVERY.light.db);
        made.push({ kind, text, detail: `${fmt(was)} → ${fmt(sec(y, frames(y)))} s, ${DELIVERY.light.db} dB` });
        return y;
      }
      case "long": {
        const factor = r.span.value ?? DELIVERY_VALUE.long!.default;
        const n = frames(x);
        const per = n / Math.max(1, r.span.syllables);
        // The last syllable starts at the quietest point near where an even split would put it.
        let cut = 0;
        if (r.span.syllables > 1) {
          const { hop, env } = envelope(x);
          const guess = n - per;
          let low = Infinity;
          for (let k = Math.max(0, Math.floor((guess - per * 0.35) / hop)); k <= Math.min(env.length - 1, Math.ceil((guess + per * 0.35) / hop)); k++)
            if (env[k]! < low) {
              low = env[k]!;
              cut = k * hop;
            }
        }
        const syl = slice(x, cut, n);
        // Hold the vowel: from just before the syllable's loudest point to its end, leaving the consonant as it was.
        const { hop, env } = envelope(syl);
        let top = 0;
        for (let k = 1; k < env.length; k++) if (env[k]! > env[top]!) top = k;
        const v0 = Math.max(0, top * hop - ms(take, 15));
        const vowel = slice(syl, v0, frames(syl));
        const want = factor * frames(syl) - v0;
        const held = wsola(vowel, Math.max(1, want / Math.max(1, frames(vowel))));
        made.push({ kind, text, detail: `last syllable ${fmt(sec(syl, frames(syl)))} → ${fmt(sec(syl, v0 + frames(held)))} s` });
        return join([slice(x, 0, cut), slice(syl, 0, v0), held], DELIVERY.fadeMs);
      }
      case "together": {
        const runs = quietRuns(x, { floorDb: DELIVERY.quiet.floorDb, minMs: DELIVERY.together.minMs, ref }).filter(([a, b]) => a > 0 && b < frames(x));
        if (!runs.length) {
          made.push({ kind, text, detail: "no break to close" });
          return x;
        }
        const keep = ms(take, DELIVERY.together.keepMs);
        const parts: Audio[] = [];
        let at = 0;
        let closed = 0;
        for (const [a, b] of runs) {
          if (b - a <= keep) continue;
          parts.push(slice(x, at, a + keep / 2));
          at = b - keep / 2;
          closed += b - a - keep;
        }
        parts.push(slice(x, at, frames(x)));
        made.push({ kind, text, detail: `${runs.length} break${runs.length > 1 ? "s" : ""} closed, ${fmt(sec(x, closed))} s shorter` });
        return join(parts, DELIVERY.fadeMs);
      }
      case "slow":
      case "fast": {
        const pace = r.span.value ?? DELIVERY_VALUE[kind]!.default;
        const y = wsola(x, 1 / pace);
        made.push({ kind, text, detail: `pace ×${pace}, ${fmt(was)} → ${fmt(sec(y, frames(y)))} s` });
        return y;
      }
    }
  };
  let audio = build(0, frames(take), roots);
  const top = peak(audio);
  if (top > 0.98) audio = scale(audio, 0.97 / top);
  return { audio, made, missed };
}

/** A take of `text`, `seconds` long when given (expected_duration_sec), or at the voice's own pace. */
export type Synth = (text: string, seconds: number | null) => Promise<Audio>;

const isPace = (s: PlanSpan) => (s.kind === "slow" || s.kind === "fast") && s.from === null && s.to === null;

/**
 * The takes a line with delivery marks needs: one with markers when a mark has an edge inside the line, and one
 * at a whole-line pace when the whole line is marked slower or faster (not when the line has a length to fit,
 * which sets its pace). `spans` are the marks made by editing.
 */
export function deliveryTakes(plan: DeliveryPlan, input: string, seconds: number | null): { markers: boolean; pace: PlanSpan | null; spans: PlanSpan[]; ignored: PlanSpan[] } {
  const whole = plan.spans.filter(isPace);
  const pace = seconds === null ? (whole[0] ?? null) : null;
  const spans = plan.spans.filter((s) => !isPace(s));
  return { markers: plan.located !== input && spans.some((s) => s.from !== null || s.to !== null), pace, spans, ignored: seconds === null ? whole.slice(1) : whole };
}

/**
 * Voices a line with its delivery marks: the take as written (at a whole-line pace when one is marked), the take
 * with markers when any mark has an edge inside the line, the two aligned, the marks made, and the result fitted
 * to `seconds` when the line has a length.
 */
export async function voiceDelivered(plan: DeliveryPlan, input: string, seconds: number | null, synth: Synth): Promise<Delivered & { takes: number; pace: number | null }> {
  const { markers, pace: whole, spans } = deliveryTakes(plan, input, seconds);
  let takes = markers ? 2 : 1;
  // A line fitted to a length is voiced slower or faster than its own pace: the take with markers is fitted too,
  // its markers' pauses added (each a little more for the word drawn out before it), so the two line up well.
  const markerCount = plan.events.filter((e) => e.strong && !e.pause).length;
  const locSeconds = seconds === null ? null : Math.round((seconds + markerCount * (MARKER_SECONDS + 0.1)) * 10) / 10;
  const [first, located] = await Promise.all([synth(input, seconds), markers ? synth(plan.located, locSeconds) : Promise.resolve(null)]);
  let take = first;
  let pace: number | null = null;
  if (whole) {
    pace = whole.value ?? DELIVERY_VALUE[whole.kind]!.default;
    take = await synth(input, Math.round((sec(first, frames(first)) / pace) * 10) / 10);
    takes++;
  }
  let bounds: Bounds = plan.events.map(() => null);
  let alignCost: number | null = null;
  if (spans.some((s) => s.from !== null || s.to !== null)) {
    const runs = quietRuns(take, { floorDb: DELIVERY.quiet.floorDb, minMs: 30 });
    const locate = (loc: Audio | null): { bounds: Bounds; cost: number | null; missed: number; trusted: boolean } => {
      const finder = loc ?? take;
      const found = matchEvents(plan, finder);
      let b: Bounds;
      let cost: number | null = null;
      if (loc) {
        // The markers' quiet runs have no counterpart in the take; pauses a mark asks for are there in both.
        const cuts = found.filter((r, k): r is [number, number] => !!r && plan.events[k]!.strong && !plan.events[k]!.pause);
        const al = aligner(loc, take, cuts);
        cost = Math.round(al.cost * 100) / 100;
        b = found.map((r) => (r ? snap(take, al.map(r[0], "before"), al.map(r[1], "after"), runs) : null));
      } else b = found.map((r) => (r ? { left: r[0], right: r[1] } : null));
      // Edges come in the order of the line; one that does not is dropped with the marks that use it.
      let last = -1;
      b = b.map((x) => {
        if (!x || x.left < last) return null;
        last = x.right;
        return x;
      });
      // A take with markers that talks much longer or shorter than the take at the voice's own pace ran on or
      // dropped words (seen live: it went past the end of the line): it is voiced again, and kept only if no
      // other does better. A take fitted to a length has no own pace to compare with.
      const ratio = loc && seconds === null ? talk(loc) / Math.max(0.1, talk(first)) : 1;
      const trusted = ratio >= DELIVERY.talkRatio[0] && ratio <= DELIVERY.talkRatio[1];
      return { bounds: b, cost, missed: place(plan, take, b, spans).missed.length, trusted };
    };
    const worse = (x: ReturnType<typeof locate>, y: ReturnType<typeof locate>) => x.missed > y.missed || (x.missed === y.missed && !x.trusted && y.trusted);
    let best = locate(located);
    // A mark that could not be placed, or a take not to trust: the take with markers is voiced again, and the
    // better one kept.
    for (let tries = 1; located && (best.missed > 0 || !best.trusted) && tries < DELIVERY.markerTries; tries++) {
      const next = locate(await synth(plan.located, locSeconds));
      takes++;
      if (worse(best, next)) best = next;
    }
    bounds = best.bounds;
    alignCost = best.cost;
  }
  const out = render(plan, take, bounds, spans);
  let audio = out.audio;
  if (seconds !== null) {
    const now = sec(audio, frames(audio));
    if (Math.abs(now / seconds - 1) > 0.02) audio = wsola(audio, seconds / now);
  }
  if (whole) out.made.unshift({ kind: whole.kind, text: whole.text, detail: `whole line voiced at ×${pace} pace, ${fmt(sec(first, frames(first)))} → ${fmt(sec(take, frames(take)))} s` });
  const edges = bounds.map((b): [number, number] | null => (b ? [Math.round(sec(take, b.left) * 1000) / 1000, Math.round(sec(take, b.right) * 1000) / 1000] : null));
  return { ...out, audio, edges, alignCost, takes, pace };
}
