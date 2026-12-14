import type { DialogueSegment, SceneDocument } from "@dx/previs";

import type { DialogueTiming } from "@dx/previs";
export { dialogueDragTiming, type DialogueDragPart, type DialogueTiming } from "@dx/previs";
export type DialogueWindow = { startUs: number; inUs: number; outUs: number; speed: number };

export function dialogueWindow(scene: SceneDocument | undefined, segment: DialogueSegment): DialogueWindow | undefined {
  if (!scene || segment.id === segment.clip.id) return;
  let startUs = 0;
  for (const shot of scene.shots) {
    if (segment.id === `${segment.clip.id}:${shot.id}`) return { startUs, inUs: shot.inUs, outUs: shot.outUs, speed: shot.speed };
    startUs += (shot.outUs - shot.inUs) / shot.speed;
  }
  return;
}

/** The preview uses exactly the same intersection as playback, including repeated shots. */
export function dialogueDisplayRange(timing: DialogueTiming, window?: DialogueWindow) {
  const end = timing.startUs + timing.durationUs;
  if (!window) return { startUs: timing.startUs, durationUs: timing.durationUs, offsetUs: 0, canResizeStart: true, canResizeEnd: true };
  const start = Math.max(window.inUs, timing.startUs), stop = Math.min(window.outUs, end);
  return { startUs: window.startUs + (start - window.inUs) / window.speed, durationUs: Math.max(0, stop - start) / window.speed,
    offsetUs: Math.max(0, start - timing.startUs), canResizeStart: timing.startUs >= window.inUs, canResizeEnd: end <= window.outUs };
}

/** Array allocation and waveform/text updates must not invalidate an active pointer gesture. */
export function dialogueTimingSignature(segments: DialogueSegment[]): string {
  return JSON.stringify(segments.map(({ id, clip, startUs, durationUs, rate }) => [id, startUs, durationUs, rate,
    clip.startUs, clip.durationUs, clip.audio?.hash, clip.audio?.offsetUs, clip.audio?.durationUs]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
}
