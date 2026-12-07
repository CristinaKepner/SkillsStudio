import type { CharacterActionEvent, DialogueClip, DialogueWord, DialogueWordAlignment, SceneDocument } from "./types";

export function dialogueWords(text: string): DialogueWord[] {
  return [...new Intl.Segmenter("zh", { granularity: "word" }).segment(text)].filter(part => part.isWordLike).map(part => ({
    id: `word:${part.index}:${part.index + part.segment.length}`, text: part.segment,
    charStart: part.index, charEnd: part.index + part.segment.length, startUs: null, endUs: null, timing: "missing",
  }));
}
export function emptyWordAlignment(clip: DialogueClip): DialogueWordAlignment {
  return { text: clip.text, audioHash: clip.audio?.hash, audioOffsetUs: clip.audio?.offsetUs ?? 0,
    durationUs: clip.durationUs, method: "manual", words: dialogueWords(clip.text) };
}
export function wordAlignmentCurrent(clip: DialogueClip): boolean {
  const a = clip.wordAlignment;
  return !!a && a.text === clip.text && a.audioHash === clip.audio?.hash &&
    a.audioOffsetUs === (clip.audio?.offsetUs ?? 0) && a.durationUs === clip.durationUs;
}
/** Only acoustic results can be presented as aligned to audio; manual corrections need realignment. */
export function hasAudioWordAlignment(clip: DialogueClip): boolean {
  return !!clip.audio && wordAlignmentCurrent(clip) && clip.wordAlignment!.method === "ctc" &&
    Array.isArray(clip.wordAlignment!.words) && !clip.wordAlignment!.words.some(word => word.timing === "manual");
}
/** Legacy acoustic timings start locked; existing manual corrections and unvoiced clips stay editable. */
export function wordTimingLocked(clip: DialogueClip): boolean {
  return clip.wordTimingLocked ?? hasAudioWordAlignment(clip);
}
export function timedWord(word: DialogueWord): word is DialogueWord & { startUs: number; endUs: number } {
  return word.startUs !== null && word.endUs !== null && word.endUs > word.startUs && word.timing !== "missing";
}
export function wordAnchorUs(clip: DialogueClip, wordId: string, anchor: "start" | "center" | "end"): number | null {
  if (!clip.wordAlignmentEnabled || !wordAlignmentCurrent(clip)) return null;
  const word = clip.wordAlignment!.words.find(w => w.id === wordId);
  if (!word || !timedWord(word)) return null;
  return clip.startUs + Math.round(anchor === "start" ? word.startUs : anchor === "end" ? word.endUs : (word.startUs + word.endUs) / 2);
}
export function bindActionToWord(event: CharacterActionEvent, clip: DialogueClip, wordId: string,
  anchor: "start" | "center" | "end" = "center"): CharacterActionEvent {
  if (!event.apex) throw new Error("请先标注动作峰值 / Mark the action apex first");
  if (wordAnchorUs(clip, wordId, anchor) === null) throw new Error("请先启用对白对齐并标记词的时间 / Enable alignment and time the word first");
  return { ...event, apex: { ...event.apex, binding: { clipId: clip.id, wordId, anchor, offsetUs: 0 } } };
}

/** Apply timing dependencies in the same transaction as the user's edit. Disabled/stale clips suspend them. */
export function syncWordBindings(before: SceneDocument, scene: SceneDocument): void {
  for (const object of scene.objects) for (const event of object.actionEvents ?? []) {
    const old = before.objects.find(o => o.id === object.id)?.actionEvents?.find(e => e.id === event.id);
    if (!event.apex) continue;
    if (old?.apex && JSON.stringify(event.apex) === JSON.stringify(old.apex)) {
      if (JSON.stringify(old.motion) !== JSON.stringify(event.motion)) { delete event.apex; continue; }
      if (event.endUs - event.startUs !== old.endUs - old.startUs) {
        if (event.motion?.playback === "stretch")
          event.apex.offsetUs = Math.round(old.apex.offsetUs * (event.endUs - event.startUs) / (old.endUs - old.startUs));
        else if (event.apex.offsetUs >= event.endUs - event.startUs) { delete event.apex; continue; }
      }
    }
    const binding = event.apex.binding;
    if (!binding) continue;
    const clip = scene.dialogue?.find(c => c.id === binding.clipId);
    if (!clip) { delete event.apex.binding; continue; }
    const previousClip = before.dialogue?.find(c => c.id === binding.clipId);
    // Character offsets can be reused by a different word after editing the script.
    if (previousClip && (previousClip.text !== clip.text || previousClip.objectId !== clip.objectId)) {
      delete event.apex.binding; continue;
    }
    const target = wordAnchorUs(clip, binding.wordId, binding.anchor);
    if (target === null) continue;
    const oldTarget = previousClip && wordAnchorUs(previousClip, binding.wordId, binding.anchor);
    const sameBinding = JSON.stringify(binding) === JSON.stringify(old?.apex?.binding);
    // A manual drag is an explicit timing offset; never spring the event back after a drop.
    if (sameBinding && oldTarget === target && old && (event.startUs !== old.startUs || event.endUs !== old.endUs))
      binding.offsetUs = event.startUs + event.apex.offsetUs - target;
    else {
      const duration = event.endUs - event.startUs, start = target + binding.offsetUs - event.apex.offsetUs;
      if (start < 0 || start + duration > 86_400_000_000)
        throw new Error("词语绑定会使动作超出时间线，请调整峰值或解除绑定 / Word binding would move the action outside the timeline");
      event.startUs = start; event.endUs = start + duration;
    }
  }
}
