import { audibleDialogueSegments, evaluatePreview, type DialogueClip, type PreviewSample, type SceneDocument } from "@dx/previs";
import { assetUrl } from "../bridge";

type Voice = { source: AudioBufferSourceNode; gain: GainNode; panner?: PannerNode; objectId?: string };

export function audioPeaks(buffer: AudioBuffer): number[] {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const count = Math.min(128, buffer.length);
  return Array.from({ length: count }, (_, index) => {
    const start = Math.floor(index * buffer.length / count), end = Math.floor((index + 1) * buffer.length / count);
    let peak = 0;
    for (let i = start; i < end; i++)
      for (const channel of channels) peak = Math.max(peak, Math.abs(channel[i] ?? 0));
    return Math.min(1, peak);
  });
}

/** One audio clock for the main stage and its detached timeline. Never owned by a portal. */
export class DialogueAudio {
  private context: AudioContext | null = null;
  private buffers = new Map<string, Promise<AudioBuffer>>();
  private decoded = new Map<string, AudioBuffer>();
  private waveforms = new Map<string, number[]>();
  private voices = new Map<string, Voice>();
  private scheduled = new Set<string>();
  private anchor: { key: string; position: number; at: number } | null = null;
  private disposed = false;
  get audioContext(): AudioContext {
    if (this.disposed) throw new Error("audio-engine-closed");
    return this.context ??= new AudioContext({ latencyHint: "interactive" });
  }
  nowMs = () => this.context ? this.context.currentTime * 1000 : performance.now();
  async ready(): Promise<void> { await this.audioContext.resume(); }
  /** Derived from the same decoded asset as playback; absent until decoding completes. */
  peaks(hash: string): readonly number[] | undefined { return this.waveforms.get(hash); }
  async load(hash: string): Promise<AudioBuffer> {
    if (this.disposed) throw new Error("audio-engine-closed");
    let pending = this.buffers.get(hash);
    if (!pending) {
      pending = (async () => {
        const response = await fetch(assetUrl(hash));
        if (!response.ok) throw new Error("Audio asset is unavailable");
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength > 200 * 1024 * 1024) throw new Error("Audio exceeds 200 MB");
        const buffer = await this.audioContext.decodeAudioData(bytes);
        if (buffer.duration > 600) throw new Error("Please split audio into takes of 10 minutes or less");
        if (!this.disposed) {
          this.decoded.set(hash, buffer);
          this.waveforms.set(hash, audioPeaks(buffer));
        }
        return buffer;
      })();
      this.buffers.set(hash, pending);
      void pending.catch(() => this.buffers.delete(hash));
    }
    return pending;
  }
  async describe(hash: string): Promise<NonNullable<DialogueClip["audio"]>> {
    const buffer = await this.load(hash);
    if (this.disposed) throw new Error("audio-engine-closed");
    return { hash, durationUs: Math.floor(buffer.duration * 1e6), offsetUs: 0, peaks: [...this.peaks(hash)!] };
  }
  stop(): void {
    for (const voice of this.voices.values()) { try { voice.source.stop(); } catch {} voice.source.disconnect(); voice.gain.disconnect(); voice.panner?.disconnect(); }
    this.voices.clear(); this.scheduled.clear(); this.anchor = null;
  }
  sync(scene: SceneDocument, clock: "source" | "program", positionUs: number, playing: boolean, preview: PreviewSample): void {
    if (!playing || this.context?.state !== "running") { this.stop(); return; }
    const context = this.context, now = context.currentTime;
    const key = `${scene.sceneId}:${scene.revision}:${clock}`;
    const predicted = this.anchor ? this.anchor.position + (now - this.anchor.at) * 1e6 : positionUs;
    if (!this.anchor || this.anchor.key !== key || Math.abs(predicted - positionUs) > 120_000) {
      this.stop(); this.anchor = { key, position: positionUs, at: now };
    }
    const anchor = this.anchor!;
    for (const segment of audibleDialogueSegments(scene, clock)) {
      const clip = segment.clip, buffer = clip.audio && this.decoded.get(clip.audio.hash);
      if (!buffer || !clip.audio || clip.muted || this.scheduled.has(segment.id)) continue;
      const playAtUs = Math.max(positionUs, segment.startUs), endUs = segment.startUs + segment.durationUs;
      if (playAtUs >= endUs) continue;
      const when = Math.max(now, anchor.at + (playAtUs - anchor.position) / 1e6);
      const offset = (clip.audio.offsetUs + segment.offsetUs + (playAtUs - segment.startUs) * segment.rate) / 1e6;
      const length = Math.min((endUs - playAtUs) / 1e6, (buffer.duration - offset) / segment.rate);
      if (length <= 0) continue;
      const source = context.createBufferSource(), gain = context.createGain();
      source.buffer = buffer; source.playbackRate.value = segment.rate;
      source.connect(gain);
      const fade = Math.min(.005, length / 3);
      gain.gain.setValueAtTime(0, when); gain.gain.linearRampToValueAtTime(clip.gain, when + fade);
      gain.gain.setValueAtTime(clip.gain, when + length - fade); gain.gain.linearRampToValueAtTime(0, when + length);
      let panner: PannerNode | undefined;
      if (clip.spatial && clip.objectId) {
        panner = context.createPanner(); panner.panningModel = "HRTF"; panner.distanceModel = "inverse";
        panner.refDistance = clip.refDistance; panner.rolloffFactor = clip.rolloff; panner.maxDistance = 10000;
        gain.connect(panner); panner.connect(context.destination);
      } else gain.connect(context.destination);
      this.voices.set(segment.id, { source, gain, panner, objectId: clip.objectId }); this.scheduled.add(segment.id);
      source.onended = () => {
        source.disconnect(); gain.disconnect(); panner?.disconnect();
        if (this.voices.get(segment.id)?.source === source) this.voices.delete(segment.id);
      };
      source.start(when, offset); source.stop(when + length);
    }
    if (![...this.voices.values()].some(voice => voice.panner)) return;
    const sample = evaluatePreview(scene, preview), listener = context.listener;
    const camera = sample.camera;
    const direction = camera.target.map((value, i) => value - camera.position[i]!) as [number, number, number];
    const length = Math.hypot(...direction) || 1;
    [listener.positionX, listener.positionY, listener.positionZ].forEach((param, i) => param.setValueAtTime(camera.position[i]!, now));
    [listener.forwardX, listener.forwardY, listener.forwardZ].forEach((param, i) => param.setValueAtTime(direction[i]! / length, now));
    listener.upX.setValueAtTime(0, now); listener.upY.setValueAtTime(1, now); listener.upZ.setValueAtTime(0, now);
    for (const voice of this.voices.values()) if (voice.panner) {
      const object = sample.objects.find(object => object.id === voice.objectId);
      if (object) [voice.panner.positionX, voice.panner.positionY, voice.panner.positionZ].forEach((param, i) =>
        param.setTargetAtTime(object.world.position[i]! + (i === 1 && object.kind === "character" ? object.size[1] * .8 : 0), now, .015));
    }
  }
  dispose(): void { this.stop(); this.disposed = true; this.buffers.clear(); this.decoded.clear(); this.waveforms.clear(); void this.context?.close(); }
}
