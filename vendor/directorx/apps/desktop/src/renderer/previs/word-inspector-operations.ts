import { emptyWordAlignment, timedWord, wordAlignmentCurrent, wordTimingLocked, type DialogueClip, type PrevisOperation } from "@dx/previs";

/** Inspector timing also supports previously untimed words; never invent the other boundary. */
export function wordInspectorTimingOperations(clip: DialogueClip, wordId: string, start: string, end: string): PrevisOperation[] | null {
  if (wordTimingLocked(clip) || !clip.wordAlignmentEnabled || !start.trim() || !end.trim()) return null;
  const data = wordAlignmentCurrent(clip) ? clip.wordAlignment! : emptyWordAlignment(clip);
  const index = data.words.findIndex(word => word.id === wordId), word = data.words[index];
  if (!word) return null;
  const startUs = Math.round(Number(start) * 1e6), endUs = Math.round(Number(end) * 1e6);
  const previous = data.words.slice(0, index).findLast(word => word.endUs !== null);
  const next = data.words.slice(index + 1).find(word => word.startUs !== null);
  if (!Number.isSafeInteger(startUs) || !Number.isSafeInteger(endUs) || startUs < (previous?.endUs ?? 0) ||
    endUs > (next?.startUs ?? clip.durationUs) || startUs >= endUs) return null;
  if (timedWord(word) && word.startUs === startUs && word.endUs === endUs) return [];
  return [{ op: "dialogue.update", clipId: clip.id, patch: { wordAlignment: { ...data,
    words: data.words.map(item => {
      if (item.id !== wordId) return item;
      const updated = { ...item, startUs, endUs, timing: "manual" as const }; delete updated.score; return updated;
    }) } } }];
}
