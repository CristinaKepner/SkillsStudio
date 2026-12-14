import { timedWord, wordAlignmentCurrent, wordTimingLocked, type DialogueClip, type PrevisOperation } from "@dx/previs";

export type WordDragPart = "move" | "start" | "end";
export type WordTiming = { startUs: number; endUs: number };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Word positions remain relative to their dialogue, ordered and inside adjacent timed words. */
export function wordDragTiming(clip: DialogueClip, wordId: string, part: WordDragPart, deltaUs: number, fps: number): WordTiming | null {
  if (wordTimingLocked(clip) || !wordAlignmentCurrent(clip)) return null;
  const words = clip.wordAlignment!.words, index = words.findIndex(w => w.id === wordId), word = words[index];
  if (!word || !timedWord(word) || !Number.isFinite(deltaUs)) return null;
  const previous = words.slice(0, index).findLast(w => w.endUs !== null), next = words.slice(index + 1).find(w => w.startUs !== null);
  const min = previous?.endUs ?? 0, max = next?.startUs ?? clip.durationUs;
  const delta = Math.round(deltaUs), length = word.endUs - word.startUs;
  const minimum = Math.min(length, Math.max(1, Math.round(1e6 / fps)));
  if (part === "start") return { startUs: clamp(word.startUs + delta, min, word.endUs - minimum), endUs: word.endUs };
  if (part === "end") return { startUs: word.startUs, endUs: clamp(word.endUs + delta, word.startUs + minimum, max) };
  const startUs = clamp(word.startUs + delta, min, max - length);
  return { startUs, endUs: startUs + length };
}

export function wordTimingOperations(clip: DialogueClip, wordId: string, timing: WordTiming): PrevisOperation[] {
  if (wordTimingLocked(clip) || !wordAlignmentCurrent(clip)) return [];
  const alignment = clip.wordAlignment!, word = alignment.words.find(w => w.id === wordId);
  if (!word || !timedWord(word) || (word.startUs === timing.startUs && word.endUs === timing.endUs)) return [];
  return [{ op: "dialogue.update", clipId: clip.id, patch: { wordAlignment: { ...alignment,
    words: alignment.words.map(w => {
      if (w.id !== wordId) return w;
      const updated = { ...w, ...timing, timing: "manual" as const }; delete updated.score; return updated;
    }) } } }];
}
