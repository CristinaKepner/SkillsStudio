import { DxError, micros, type AudioValue, type L10n } from "@dx/contracts";
import type { AssetLookup, PlannedStep, PricedStep } from "@dx/flow";
import { extFor } from "./moss-asr";
import { baseJob, blobOf, charCount, MOSI_BASE, mosiJson, signedExpiry, type MosiTask } from "./mosi";
import { MOSS_SPEECH, MOSS_TTS, MOSS_VOICE } from "./pricebook";
import type { Credentials, ProviderCapabilities, ProviderJob, ProviderPort, SubmitInput } from "./ports";

/**
 * New voices on MOSI's Moss API, both synchronous (seen live 2026-10-17):
 *   design  POST {base}/v1/audio/voice/generations {input, instruction, delivery_method: "url", create_voice: true}
 *           → {voice_id, url (an mp3 preview)} in about 7 s. Only a synchronous call creates the voice; an
 *           asynchronous one returns the preview alone.
 *   clone   POST {base}/v1/audio/voices (multipart audio_sample, name) → {id} in about 2 s, then a short
 *           synchronous TTS preview in the new voice, so the take can be heard like any other.
 * The voice id travels with the preview take; adopting another take switches the voice with it.
 */

const ADAPTER_VERSION = "mosi-voice/1.0";
const L = (en: string, zh: string): L10n => ({ en, zh });

export interface VoiceDesignRequest {
  kind: "design";
  model: string;
  input: string;
  instruction: string;
  name: string;
  characters: number;
}

export interface VoiceCloneRequest {
  kind: "clone";
  sampleHash: string;
  name: string;
  preview: string;
  previewModel: string;
  characters: number;
}

function excerpt(text: string, n: number): string {
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  return chars.length > n ? `${chars.slice(0, n).join("")}…` : chars.join("");
}

export function priceMossVoiceDesign(step: PlannedStep, _assets: AssetLookup): Omit<PricedStep, keyof PlannedStep> {
  const p = step.params;
  const instruction = String(p["describe"] ?? "").trim();
  if (!instruction) throw new DxError("input.invalid", { reason: "needs-voice-description" });
  const input = String(p["preview"] ?? "").trim();
  if (!input) throw new DxError("input.invalid", { reason: "needs-line" });
  const characters = charCount(input);
  const name = String(p["name"] ?? "").trim() || excerpt(instruction, 18);
  const req: VoiceDesignRequest = { kind: "design", model: MOSS_SPEECH.voiceDesignModel, input, instruction, name, characters };
  return {
    capability: "voice.create",
    provider: MOSS_VOICE.provider,
    model: MOSS_SPEECH.voiceDesignModel,
    estimate: micros(characters * MOSS_TTS.microsPerChar),
    // The description may be billed too; the maximum allows for it.
    maximum: micros((characters + charCount(instruction)) * MOSS_TTS.microsPerChar),
    notes: [
      L("The description and the preview line are sent to MOSI's Moss API.", "音色描述与试听台词将发送至 MOSI 的 Moss API。"),
      L("Each run creates a new voice on the Moss API account; keep the take you like.", "每次运行都会在 Moss API 账户中新建一个音色；保留你喜欢的那一版。"),
    ],
    summary: L(`MOSS-VoiceGenerator · a new voice · ${characters} characters of preview`, `MOSS-VoiceGenerator · 新音色 · 试听 ${characters} 字`),
    request: req as unknown as Record<string, unknown>,
  };
}

export function priceMossVoiceClone(step: PlannedStep, assets: AssetLookup): Omit<PricedStep, keyof PlannedStep> {
  const p = step.params;
  if (p["consent"] !== true) throw new DxError("input.invalid", { reason: "needs-consent" });
  const sample = (step.inputs["sample"] ?? []).find((i) => i.type === "Audio") as AudioValue | undefined;
  if (!sample) throw new DxError("input.invalid", { reason: "missing-input", missing: "sample" });
  const notes: L10n[] = [
    L("The recording and the preview line are sent to MOSI's Moss API; the voice stays on the account.", "录音与试听台词将发送至 MOSI 的 Moss API；音色会保存在该账户中。"),
  ];
  const meta = assets(sample.assetHash);
  if (meta) {
    if (!MOSS_VOICE.sampleMimes.includes(meta.mime)) throw new DxError("input.invalid", { reason: "sample-format", mime: meta.mime, allowed: "wav, mp3, m4a, flac" });
    if (meta.sizeBytes > MOSS_VOICE.maxSampleBytes) throw new DxError("input.invalid", { reason: "sample-too-large", maxMb: 10 });
    const seconds = meta.durationUs ? meta.durationUs / 1e6 : null;
    if (seconds !== null && seconds > MOSS_VOICE.maxSampleSeconds) throw new DxError("input.invalid", { reason: "sample-too-long", seconds: Math.round(seconds), max: MOSS_VOICE.maxSampleSeconds });
    if (seconds !== null && seconds < 6) notes.push(L("Under 6 s of speech, the voice may not hold.", "录音不足 6 秒，复刻的音色可能不稳定。"));
  }
  const preview = String(p["preview"] ?? "").trim() || "你好，这是我的声音。";
  const characters = charCount(preview);
  const name = String(p["name"] ?? "").trim() || "Voice from a recording";
  const req: VoiceCloneRequest = { kind: "clone", sampleHash: sample.assetHash, name, preview, previewModel: MOSS_SPEECH.previewModel, characters };
  const cost = micros(characters * MOSS_TTS.microsPerChar);
  return {
    capability: "voice.create",
    provider: MOSS_VOICE.provider,
    model: "voice-clone",
    estimate: cost,
    maximum: cost,
    notes,
    summary: L(`A voice from a recording · ${name} · preview ${characters} characters`, `参考录音生成音色 · ${name} · 试听 ${characters} 字`),
    request: req as unknown as Record<string, unknown>,
  };
}

export class MossVoiceProvider implements ProviderPort {
  readonly id = "mosi-voice" as const;

  constructor(
    private readonly creds: Credentials,
    private readonly base: string = MOSI_BASE,
  ) {}

  capabilities(): ProviderCapabilities {
    return {
      providerId: this.id,
      adapterVersion: ADAPTER_VERSION,
      capability: "voice.create",
      models: [MOSS_SPEECH.voiceDesignModel, "voice-clone"],
      controls: ["instruction", "audio_sample"],
      supportsIdempotency: false,
      supportsLookupByRequest: false,
      supportsCancel: false,
      credential: "mosi",
      credentialRequired: true,
    };
  }

  /** Both kinds finish inside the call: the job comes back succeeded, with the preview and the voice. */
  async submit(input: SubmitInput, signal: AbortSignal): Promise<ProviderJob> {
    const r = input.step.request as unknown as VoiceDesignRequest | VoiceCloneRequest;
    if (r.kind === "design") {
      const t = await mosiJson<MosiTask & { voice_id?: string }>(
        this.base,
        this.creds,
        this.id,
        "/v1/audio/voice/generations",
        { method: "POST", body: { model: r.model, input: r.input, instruction: r.instruction, delivery_method: "url", create_voice: true }, timeoutMs: 180_000 },
        signal,
      );
      if (!t.url || !t.voice_id) throw new DxError("vendor.failed", { vendor: this.id, reason: "no-voice", message: String(t.status ?? "") });
      return this.done(input.requestKey, t.voice_id, t.url, { provider: "mosi", id: t.voice_id, name: r.name }, r.characters, { model: r.model, characters: r.characters });
    }
    const sample = await input.assets.read(r.sampleHash);
    const form = new FormData();
    form.append("name", r.name);
    form.append("audio_sample", blobOf(sample.bytes, sample.mime), `sample.${extFor(sample.mime)}`);
    const voice = await mosiJson<{ id?: string; name?: string }>(this.base, this.creds, this.id, "/v1/audio/voices", { method: "POST", form, timeoutMs: 120_000 }, signal);
    if (!voice.id) throw new DxError("vendor.failed", { vendor: this.id, reason: "no-voice" });
    const t = await mosiJson<MosiTask>(
      this.base,
      this.creds,
      this.id,
      "/v1/audio/speech",
      { method: "POST", body: { model: r.previewModel, input: r.preview, voice_id: voice.id, delivery_method: "url", response_format: "mp3" }, timeoutMs: 120_000 },
      signal,
    );
    if (!t.url) throw new DxError("vendor.failed", { vendor: this.id, reason: "no-preview", voice: voice.id });
    const characters = typeof t.usage?.input_characters === "number" ? t.usage.input_characters : r.characters;
    return this.done(input.requestKey, voice.id, t.url, { provider: "mosi", id: voice.id, name: voice.name || r.name }, characters, { characters, previewModel: r.previewModel });
  }

  private done(requestKey: string, jobId: string, url: string, voice: { provider: string; id: string; name: string }, characters: number, facts: Record<string, unknown>): ProviderJob {
    return {
      ...baseJob(this.id, requestKey, jobId),
      state: "succeeded",
      outputs: [{ url, role: "primary", mediaType: "audio", expiresAt: signedExpiry(url) }],
      actual: micros(characters * MOSS_TTS.microsPerChar),
      receiptId: jobId,
      facts: { ...facts, voiceId: voice.id },
      voice,
    };
  }

  /** Nothing to look up: the work happened inside submit. After a restart in between, the outcome is unknown. */
  async lookup(input: { requestKey: string; jobId: string }): Promise<ProviderJob> {
    return { ...baseJob(this.id, input.requestKey, input.jobId), state: "failed", failure: new DxError("job.uncertain", { vendor: this.id }).failure };
  }

  async cancel(input: { requestKey: string; jobId: string }): Promise<ProviderJob> {
    return { ...baseJob(this.id, input.requestKey, input.jobId), state: "unknown" };
  }
}
