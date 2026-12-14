import { dialogueWords, type DialogueWord } from "@dx/previs";

/** Viterbi forced alignment with blank states, including the repeated-label CTC constraint. */
export function alignCtc(logits: Float32Array, frames: number, vocabularySize: number, vocab: Record<string, number>,
  text: string, durationUs: number, language: "zh" | "en"): DialogueWord[] {
  const words = dialogueWords(text), labels: number[] = [], owners: number[] = [], unsupported = new Set<number>();
  words.forEach((word, owner) => {
    const chars = [...word.text.normalize("NFKC").toUpperCase()];
    if (chars.some(char => vocab[char] === undefined || char.startsWith("<"))) { unsupported.add(owner); return; }
    if (labels.length && language === "en" && vocab["|"] !== undefined) { labels.push(vocab["|"]!); owners.push(-1); }
    for (const char of chars) { labels.push(vocab[char]!); owners.push(owner); }
  });
  if (!labels.length || labels.length > 1024 || frames < labels.length || logits.length !== frames * vocabularySize)
    throw new Error("无法对齐这段文字，请检查语言、录音和文字 / Cannot align this text; check the transcript and audio");
  const states = labels.length * 2 + 1, back = new Uint8Array(frames * states);
  let previous = new Float64Array(states).fill(-Infinity); previous[0] = 0;
  const norms = new Float64Array(frames);
  for (let t = 0; t < frames; t++) {
    const row = t * vocabularySize;
    let max = -Infinity; for (let v = 0; v < vocabularySize; v++) max = Math.max(max, logits[row + v]!);
    let sum = 0; for (let v = 0; v < vocabularySize; v++) sum += Math.exp(logits[row + v]! - max);
    norms[t] = max + Math.log(sum);
    const next = new Float64Array(states).fill(-Infinity);
    for (let s = 0; s < states; s++) {
      const label = s % 2 ? labels[(s - 1) / 2]! : 0;
      let score = previous[s]!, step = 0;
      if (s > 0 && previous[s - 1]! > score) { score = previous[s - 1]!; step = 1; }
      if (s > 1 && s % 2 && label !== labels[(s - 3) / 2] && previous[s - 2]! > score) { score = previous[s - 2]!; step = 2; }
      next[s] = score + logits[row + label]! - norms[t]!;
      back[t * states + s] = step;
    }
    previous = next;
  }
  let state = previous[states - 1]! > previous[states - 2]! ? states - 1 : states - 2;
  if (!Number.isFinite(previous[state])) throw new Error("录音不足以容纳台词 / The audio is too short for this transcript");
  const spans = labels.map(() => ({ first: frames, last: -1, peak: 0 }));
  for (let t = frames - 1; t >= 0; t--) {
    if (state % 2) {
      const token = (state - 1) / 2, span = spans[token]!;
      span.first = Math.min(span.first, t); span.last = Math.max(span.last, t);
      span.peak = Math.max(span.peak, Math.exp(logits[t * vocabularySize + labels[token]!]! - norms[t]!));
    }
    state -= back[t * states + state]!;
  }
  return words.map((word, owner) => {
    const tokenSpans = spans.filter((_, i) => owners[i] === owner);
    if (unsupported.has(owner) || !tokenSpans.length || tokenSpans.some(s => s.last < 0)) return word;
    const score = Math.exp(tokenSpans.reduce((sum, span) => sum + Math.log(Math.max(1e-12, span.peak)), 0) / tokenSpans.length);
    const startUs = Math.max(0, Math.round(tokenSpans[0]!.first * 20_000));
    const endUs = Math.min(durationUs, Math.round((tokenSpans.at(-1)!.last + 1) * 20_000));
    if (endUs <= startUs) return word;
    return { ...word, startUs, endUs, score, timing: score >= .35 ? "aligned" : "missing" };
  });
}
