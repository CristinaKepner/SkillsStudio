import { DELIVERY_VALUE, hasSpan, markSpan, parseMarked, setPause, type DeliveryKind, type MarkedText } from "@dx/contracts";

/**
 * The line editor's edits (components/LineEditor.tsx), kept apart from the page so they can be tested: where a
 * selection's marks may go, toggling a mark over several lines, pauses typed with "/" and taken off with Backspace.
 * Offsets are written offsets (marks.ts): the text as the person sees and types it.
 */

/** A dialogue turn's speaker, "店员：", at the start of its line. */
export const SPEAKER = /^(\s*([^:：\n]{1,24})[:：]\s*)/;

/** The lines of a written text with their offsets, and where each turn's words start (after its speaker). */
export function linesOf(text: string, dialogue: boolean): Array<{ start: number; end: number; words: number; speaker: string | null }> {
  const out: Array<{ start: number; end: number; words: number; speaker: string | null }> = [];
  let at = 0;
  for (const raw of text.split("\n")) {
    const m = dialogue ? raw.match(SPEAKER) : null;
    out.push({ start: at, end: at + raw.length, words: at + (m ? m[1]!.length : 0), speaker: m ? m[2]!.trim() : null });
    at += raw.length + 1;
  }
  return out;
}

/**
 * The pieces of a selection a mark may go on: one per line it covers, never across a line break, never on a
 * speaker's name, without spaces at the edges.
 */
export function markable(text: string, start: number, end: number, dialogue: boolean): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const l of linesOf(text, dialogue)) {
    let a = Math.max(start, l.words);
    let b = Math.min(end, l.end);
    while (a < b && /\s/.test(text[a]!)) a++;
    while (b > a && /\s/.test(text[b - 1]!)) b--;
    if (b > a) out.push([a, b]);
  }
  return out;
}

/** Does every piece already carry the mark? (A hold is "on" only when it is exactly the piece.) */
export function markedAll(m: MarkedText, pieces: Array<[number, number]>, kind: DeliveryKind): boolean {
  if (!pieces.length) return false;
  return pieces.every(([a, b]) => (kind === "long" ? m.spans.some((s) => s.kind === "long" && s.start === a && s.end === b) : hasSpan(m, a, b, kind)));
}

/**
 * Marks a selection, line by line: when every piece already carries the mark (at that value) it comes off them
 * all, otherwise it goes on the pieces that lack it. A value moves the pieces to that value.
 */
export function markSelection(source: string, start: number, end: number, kind: DeliveryKind, dialogue: boolean, value?: number): string {
  const m = parseMarked(source);
  const pieces = markable(m.text, start, end, dialogue);
  if (!pieces.length) return source;
  const all = markedAll(m, pieces, kind);
  let out = source;
  for (const [a, b] of pieces) {
    const now = parseMarked(out);
    const has = kind === "long" ? now.spans.some((s) => s.kind === "long" && s.start === a && s.end === b) : hasSpan(now, a, b, kind);
    const same = value === undefined || now.spans.every((s) => s.kind !== kind || s.end <= a || s.start >= b || (s.value ?? DELIVERY_VALUE[kind]?.default) === value);
    // Taking it off: only where it is (markSpan toggles); putting it on: only where it is missing or valued otherwise.
    if (value === undefined ? all === has : !(has && same)) out = markSpan(out, a, b, kind, value);
  }
  return out;
}

/** Where a pause typed at the caret goes: never before or inside a speaker's name (it moves to the words). */
export function pauseGap(text: string, at: number, dialogue: boolean): number {
  for (const l of linesOf(text, dialogue)) if (at >= l.start && at <= l.end) return Math.max(at, l.words);
  return at;
}

/** Pause lengths "/" steps through, the broadcaster's / and //: each press after the first holds it longer. */
export const PAUSE_STEPS = [0.4, 0.8, 1.5, 3] as const;

export function longerPause(seconds: number | undefined): number {
  if (seconds === undefined) return PAUSE_STEPS[0];
  return PAUSE_STEPS.find((s) => s > seconds + 1e-9) ?? PAUSE_STEPS[PAUSE_STEPS.length - 1]!;
}

export function shorterPause(seconds: number): number | null {
  const lower = [...PAUSE_STEPS].reverse().find((s) => s < seconds - 1e-9);
  return lower ?? null;
}

/** "/" at the caret: a pause there, or the one there held longer. Returns the new source and where it went. */
export function typePause(source: string, at: number, dialogue: boolean): { source: string; gap: number; seconds: number } {
  const m = parseMarked(source);
  const gap = pauseGap(m.text, at, dialogue);
  // A gap inside a reading belongs at its end, as setPause puts it.
  const inside = m.readings.find((r) => gap > r.start && gap < r.end);
  const where = inside ? inside.end : gap;
  const seconds = longerPause(m.pauses.find((p) => p.at === where)?.seconds);
  return { source: setPause(source, where, seconds), gap: where, seconds };
}

/** Backspace or Delete with the caret at a pause takes the pause off, as if it were a character. */
export function erasePause(source: string, at: number): string | null {
  const m = parseMarked(source);
  return m.pauses.some((p) => p.at === at) ? setPause(source, at, null) : null;
}

/** Typing: the edit history keeps one step per burst, not one per key. */
export interface Snapshot {
  source: string;
  start: number;
  end: number;
}

export class History {
  private past: Snapshot[] = [];
  private future: Snapshot[] = [];
  private lastAt = 0;
  private lastKind = "";

  constructor(private now: Snapshot) {}

  get current(): Snapshot {
    return this.now;
  }

  /** A new state; a typing burst (same kind, under a second apart) folds into one step. */
  push(next: Snapshot, kind: "type" | "mark", at = Date.now()): void {
    if (next.source === this.now.source) {
      this.now = next;
      return;
    }
    const fold = kind === "type" && this.lastKind === "type" && at - this.lastAt < 1000;
    if (!fold) this.past.push(this.now);
    if (this.past.length > 200) this.past.shift();
    this.future = [];
    this.now = next;
    this.lastAt = at;
    this.lastKind = kind;
  }

  /** The text changed from outside (the Director, another window): it becomes a step of its own. */
  replace(source: string): void {
    if (source === this.now.source) return;
    this.past.push(this.now);
    this.future = [];
    const n = parseMarked(source).text.length;
    this.now = { source, start: Math.min(this.now.start, n), end: Math.min(this.now.end, n) };
    this.lastKind = "";
  }

  undo(): Snapshot | null {
    const prev = this.past.pop();
    if (!prev) return null;
    this.future.push(this.now);
    this.now = prev;
    this.lastKind = "";
    return prev;
  }

  redo(): Snapshot | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(this.now);
    this.now = next;
    this.lastKind = "";
    return next;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }
}
