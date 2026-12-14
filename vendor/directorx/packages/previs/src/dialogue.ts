import type { DialogueClip, SceneDocument } from "./types";

export interface DialogueSegment {
  id: string;
  clip: DialogueClip;
  startUs: number;
  durationUs: number;
  /** Offset within the authored clip; audio.offsetUs is applied separately. */
  offsetUs: number;
  rate: number;
}

/** Same mapping for waveform placement and playback, including repeated/cut/speed-changed shots. */
export function dialogueSegments(scene: SceneDocument, clock: "source" | "program"): DialogueSegment[] {
  if (scene.timelineMode === "scene") return (scene.dialogue ?? []).map(clip => ({
    id: clip.id, clip, startUs: clip.startUs, durationUs: clip.durationUs, offsetUs: 0, rate: 1,
  }));
  return (scene.dialogue ?? []).flatMap(clip => {
    if (clip.clock === clock || (clock === "program" && !scene.shots.length && clip.clock === "source"))
      return [{ id: clip.id, clip, startUs: clip.startUs, durationUs: clip.durationUs, offsetUs: 0, rate: 1 }];
    if (clock === "source") return [];
    let programUs = 0;
    return scene.shots.flatMap(shot => {
      const start = Math.max(clip.startUs, shot.inUs);
      const end = Math.min(clip.startUs + clip.durationUs, shot.outUs);
      const at = programUs;
      programUs += (shot.outUs - shot.inUs) / shot.speed;
      return end <= start ? [] : [{
        id: `${clip.id}:${shot.id}`, clip, startUs: at + (start - shot.inUs) / shot.speed,
        durationUs: (end - start) / shot.speed, offsetUs: start - clip.startUs, rate: shot.speed,
      }];
    });
  });
}

/** Overlapping captions from the same reviewed movie carry the same source mix.
 * Keep both editable clips and render the shared samples once. Independent dubs,
 * gain changes and spatial positioning remain independent mix decisions. */
export function audibleDialogueSegments(scene: SceneDocument, clock: "source" | "program"): DialogueSegment[] {
  const segments = dialogueSegments(scene, clock);
  if (!segments.some(segment => segment.clip.audio?.sourceMix)) return segments;
  const output: DialogueSegment[] = [], latest = new Map<string, DialogueSegment>();
  for (const segment of segments.sort((a, b) => a.startUs - b.startUs)) {
    const { clip, rate } = segment;
    if (!clip.audio?.sourceMix || clip.muted || clip.spatial || clip.gain === 0) {
      output.push(segment);
      continue;
    }
    const originUs = Math.round(clip.audio.offsetUs + segment.offsetUs - rate * segment.startUs);
    const key = [clip.audio.hash, rate, originUs, clip.gain].join(":");
    const previous = latest.get(key);
    if (previous && segment.startUs < previous.startUs + previous.durationUs) {
      previous.durationUs = Math.max(previous.durationUs, segment.startUs + segment.durationUs - previous.startUs);
    } else {
      latest.set(key, segment);
      output.push(segment);
    }
  }
  return output;
}

/** Small, deterministic PCM writer; recordings remain portable WAV assets on both platforms. */
export function encodeDialogueWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  if (!Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 192000 || samples.length > sampleRate * 600)
    throw new Error("invalid-recording-size");
  const buffer = new ArrayBuffer(44 + samples.length * 2), view = new DataView(buffer);
  const text = (offset: number, value: string) => [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  text(0, "RIFF"); view.setUint32(4, buffer.byteLength - 8, true); text(8, "WAVE"); text(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => {
    const value = Math.max(-1, Math.min(1, Number.isFinite(sample) ? sample : 0));
    view.setInt16(44 + i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
  });
  return buffer;
}
