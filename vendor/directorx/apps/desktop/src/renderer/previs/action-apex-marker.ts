import { wordAnchorUs, type CharacterActionEvent, type SceneDocument } from "@dx/previs";
import { timelineActionRange, type TimelineActionWindow } from "./timeline-model";

/** A suspended or incomplete word link must not look like an active synchronization point. */
export function boundActionApex(scene: SceneDocument, event: CharacterActionEvent) {
  const apex = event.apex, binding = apex?.binding;
  if (!event.motion || !apex || !binding) return null;
  const clip = scene.dialogue?.find(item => item.id === binding.clipId);
  if (!clip || wordAnchorUs(clip, binding.wordId, binding.anchor) === null) return null;
  const word = clip.wordAlignment!.words.find(item => item.id === binding.wordId)!;
  return { clipId: clip.id, wordId: word.id, word: word.text, sourceUs: event.startUs + apex.offsetUs };
}

/** Preview the same apex adjustment that syncWordBindings applies on a move or stretch. */
export function actionApexMarker(scene: SceneDocument, event: CharacterActionEvent,
  preview: Pick<CharacterActionEvent, "startUs" | "endUs"> = event, window?: TimelineActionWindow) {
  const binding = boundActionApex(scene, event), range = timelineActionRange(preview, window);
  if (!binding || !range || !event.apex) return null;
  const duration = preview.endUs - preview.startUs;
  const offset = event.motion?.playback === "stretch"
    ? Math.round(event.apex.offsetUs * duration / (event.endUs - event.startUs)) : event.apex.offsetUs;
  if (offset < 0 || offset >= duration) return null;
  const sourceUs = preview.startUs + offset;
  if (window && (sourceUs < window.inUs || sourceUs >= window.outUs)) return null;
  const timeUs = window ? window.startUs + (sourceUs - window.inUs) / window.speed : sourceUs;
  return { ...binding, sourceUs, timeUs, position: (timeUs - range.timeUs) / range.durationUs };
}

export function actionApexTitle(marker: NonNullable<ReturnType<typeof actionApexMarker>>, language: string): string {
  return `${language === "zh" ? "已绑定峰值" : "Bound apex"} · ${marker.word} · ${(marker.timeUs / 1e6).toFixed(2)} s`;
}
