import { createCamera, audibleDialogueSegments, evaluateProgram, type DialogueClip, type ProgramFrameRange, type SceneDocument } from "@dx/previs";

export const AUDIO_EXPORT_RATE = 48_000;
export const AUDIO_EXPORT_MAX_SECONDS = 600;
export interface AudioExportMissing { clipId: string; hash?: string; reason: string }
export interface AudioExportReport {
  schema: "moss.previs-audio/1";
  status: "available" | "partial" | "missing";
  file?: "scratch.wav";
  sampleRate: number;
  channels: 2;
  encoding: "pcm_s16le";
  startUs: number;
  endUs: number;
  durationUs: number;
  renderedClipIds: string[];
  missing: AudioExportMissing[];
  mutedClipIds: string[];
  spatial: { model: "HRTF"; distanceModel: "inverse"; listener: "program-camera"; automationFps: number; sourceSmoothingSeconds: number;
    fallbackCamera?: { reason: "no-authored-camera"; position: number[]; target: number[] } };
  clipping: "hard-limit";
}
export interface AudioExportSource { hash: string; bytes: Uint8Array }
export interface AudioExportVoice {
  clip: DialogueClip;
  when: number;
  offset: number;
  duration: number;
  rate: number;
}

/** The export clock starts at zero; source offsets retain clip trims and legacy shot speeds. */
export function audioExportPlan(scene: SceneDocument, range: ProgramFrameRange, durations: ReadonlyMap<string, number>) {
  const fps = scene.exportSettings.fps;
  const startUs = range.startFrame * 1e6 / fps, endUs = range.endFrame * 1e6 / fps;
  const duration = (endUs - startUs) / 1e6;
  if (!Number.isFinite(duration) || duration <= 0 || duration > AUDIO_EXPORT_MAX_SECONDS)
    throw new Error("Audio export requires a range of at most 10 minutes");
  const voices: AudioExportVoice[] = [], missing: AudioExportMissing[] = [], mutedClipIds: string[] = [];
  for (const segment of audibleDialogueSegments(scene, "program")) {
    const clip = segment.clip, fromUs = Math.max(startUs, segment.startUs);
    const toUs = Math.min(endUs, segment.startUs + segment.durationUs);
    if (toUs <= fromUs) continue;
    if (clip.muted || clip.gain === 0) { mutedClipIds.push(clip.id); continue; }
    if (!clip.audio) { missing.push({ clipId: clip.id, reason: "audio-not-provided" }); continue; }
    const sourceDuration = durations.get(clip.audio.hash);
    if (sourceDuration === undefined) { missing.push({ clipId: clip.id, hash: clip.audio.hash, reason: "audio-unavailable" }); continue; }
    const offset = (clip.audio.offsetUs + segment.offsetUs + (fromUs - segment.startUs) * segment.rate) / 1e6;
    const length = Math.min((toUs - fromUs) / 1e6, (sourceDuration - offset) / segment.rate);
    if (length <= 0) { missing.push({ clipId: clip.id, hash: clip.audio.hash, reason: "audio-offset-past-source-end" }); continue; }
    if (length + 1 / AUDIO_EXPORT_RATE < (toUs - fromUs) / 1e6)
      missing.push({ clipId: clip.id, hash: clip.audio.hash, reason: "audio-source-shorter-than-clip" });
    voices.push({ clip, when: (fromUs - startUs) / 1e6, offset, duration: length, rate: segment.rate });
  }
  return { voices, missing, mutedClipIds: [...new Set(mutedClipIds)], startUs, endUs, duration };
}

/** Portable 16-bit interleaved PCM, matching the application's source gain without normalization. */
export function encodeStereoWav(left: Float32Array, right: Float32Array, sampleRate = AUDIO_EXPORT_RATE): ArrayBuffer {
  if (left.length !== right.length || !left.length || left.length > sampleRate * AUDIO_EXPORT_MAX_SECONDS
    || !Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 192000) throw new Error("invalid-audio-export-size");
  const output = new ArrayBuffer(44 + left.length * 4), view = new DataView(output);
  const text = (offset: number, value: string) => [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  text(0, "RIFF"); view.setUint32(4, output.byteLength - 8, true); text(8, "WAVE"); text(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true); view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, left.length * 4, true);
  for (let i = 0; i < left.length; i++) for (let channel = 0; channel < 2; channel++) {
    const sample = (channel === 0 ? left : right)[i]!;
    const value = Math.max(-1, Math.min(1, Number.isFinite(sample) ? sample : 0));
    view.setInt16(44 + i * 4 + channel * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
  }
  return output;
}

/** Hidden offline rendering does not acquire a microphone or play sound on the user's speakers. */
export async function renderDialogueAudio(
  scene: SceneDocument,
  range: ProgramFrameRange,
  sources: readonly AudioExportSource[],
  unavailable: readonly AudioExportMissing[] = [],
  strict = false,
): Promise<{ wav?: ArrayBuffer; report: AudioExportReport }> {
  const empty = audioExportPlan(scene, range, new Map());
  const length = Math.round(empty.duration * AUDIO_EXPORT_RATE);
  const context = new OfflineAudioContext(2, length, AUDIO_EXPORT_RATE);
  const buffers = new Map<string, AudioBuffer>(), failures = [...unavailable];
  let decodedBytes = 0;
  for (const source of sources) {
    let failureReason = "audio-decode-failed";
    try {
      const buffer = await context.decodeAudioData(source.bytes.slice().buffer as ArrayBuffer);
      if (buffer.duration > AUDIO_EXPORT_MAX_SECONDS) throw new Error("Audio source exceeds 10 minutes");
      const bytes = buffer.length * buffer.numberOfChannels * 4;
      if (decodedBytes + bytes > 256 * 1024 * 1024) {
        failureReason = "audio-decode-memory-limit";
        throw new Error("Decoded audio exceeds the 256 MB export memory limit");
      }
      decodedBytes += bytes;
      buffers.set(source.hash, buffer);
    } catch {
      for (const clip of scene.dialogue ?? []) if (clip.audio?.hash === source.hash)
        failures.push({ clipId: clip.id, hash: source.hash, reason: failureReason });
    }
  }
  const plan = audioExportPlan(scene, range, new Map([...buffers].map(([hash, buffer]) => [hash, buffer.duration])));
  const missing = plan.missing.map(item => failures.find(failure => failure.clipId === item.clipId && failure.hash === item.hash) ?? item);
  if (strict && missing.some(item => item.hash)) throw new Error("Audio export is incomplete: a referenced recording is missing, invalid, or too short");
  const fallbackCamera = scene.cameras.length ? undefined : createCamera("Default", "default-camera");
  const report: AudioExportReport = {
    schema: "moss.previs-audio/1", status: !plan.voices.length ? "missing" : missing.length ? "partial" : "available",
    ...(plan.voices.length ? { file: "scratch.wav" as const } : {}), sampleRate: AUDIO_EXPORT_RATE, channels: 2, encoding: "pcm_s16le",
    startUs: plan.startUs, endUs: plan.endUs, durationUs: length / AUDIO_EXPORT_RATE * 1e6,
    renderedClipIds: [...new Set(plan.voices.map(voice => voice.clip.id))], missing, mutedClipIds: plan.mutedClipIds,
    spatial: { model: "HRTF", distanceModel: "inverse", listener: "program-camera", automationFps: scene.exportSettings.fps, sourceSmoothingSeconds: .015,
      ...(fallbackCamera ? { fallbackCamera: { reason: "no-authored-camera" as const, position: fallbackCamera.position, target: fallbackCamera.target } } : {}) },
    clipping: "hard-limit",
  };
  if (!plan.voices.length) {
    if (strict) throw new Error("There is no unmuted audio in the selected export range");
    return { report };
  }
  const spatial: Array<{ panner: PannerNode; objectId: string }> = [];
  for (const voice of plan.voices) {
    const source = context.createBufferSource(), gain = context.createGain(), clip = voice.clip;
    source.buffer = buffers.get(clip.audio!.hash)!; source.playbackRate.value = voice.rate;
    source.connect(gain);
    const fade = Math.min(.005, voice.duration / 3);
    gain.gain.setValueAtTime(0, voice.when); gain.gain.linearRampToValueAtTime(clip.gain, voice.when + fade);
    gain.gain.setValueAtTime(clip.gain, voice.when + voice.duration - fade); gain.gain.linearRampToValueAtTime(0, voice.when + voice.duration);
    if (clip.spatial && clip.objectId) {
      const panner = context.createPanner();
      panner.panningModel = "HRTF"; panner.distanceModel = "inverse";
      panner.refDistance = clip.refDistance; panner.rolloffFactor = clip.rolloff; panner.maxDistance = 10000;
      gain.connect(panner); panner.connect(context.destination);
      spatial.push({ panner, objectId: clip.objectId });
    } else gain.connect(context.destination);
    source.start(voice.when, voice.offset); source.stop(voice.when + voice.duration);
  }
  if (spatial.length) {
    for (let frame = range.startFrame; frame < range.endFrame; frame++) {
      const time = (frame - range.startFrame) / scene.exportSettings.fps;
      const sample = evaluateProgram(scene, frame), listener = context.listener, camera = sample.camera;
      const direction = camera.target.map((value, i) => value - camera.position[i]!) as [number, number, number];
      const magnitude = Math.hypot(...direction) || 1;
      [listener.positionX, listener.positionY, listener.positionZ].forEach((param, i) => param.setValueAtTime(camera.position[i]!, time));
      [listener.forwardX, listener.forwardY, listener.forwardZ].forEach((param, i) => param.setValueAtTime(direction[i]! / magnitude, time));
      listener.upX.setValueAtTime(0, time); listener.upY.setValueAtTime(1, time); listener.upZ.setValueAtTime(0, time);
      for (const voice of spatial) {
        const object = sample.objects.find(object => object.id === voice.objectId);
        if (!object) continue;
        [voice.panner.positionX, voice.panner.positionY, voice.panner.positionZ].forEach((param, i) => {
          const value = object.world.position[i]! + (i === 1 && object.kind === "character" ? object.size[1] * .8 : 0);
          if (frame === range.startFrame) param.setValueAtTime(value, time);
          else param.setTargetAtTime(value, time, .015);
        });
      }
    }
  }
  const rendered = await context.startRendering();
  return { wav: encodeStereoWav(rendered.getChannelData(0), rendered.getChannelData(1)), report };
}
