import { DxError } from "@dx/contracts";
import type { ContentState } from "@dx/domain";
import type { AssetLookup, PlannedStep, Pricer, PricedStep } from "@dx/flow";
import { MossImageProvider, priceMossImage } from "./moss-image";
import { MossAsrProvider, priceMossTranscribe } from "./moss-asr";
import { MossTtsProvider, priceMossDialogue, priceMossTts, type VoiceInfo } from "./moss-tts";
import { MossVlProvider, priceMossDescribe } from "./moss-vl";
import { MossVoiceProvider, priceMossVoiceClone, priceMossVoiceDesign } from "./moss-voice";
import { PRICE_BOOK_VERSION } from "./pricebook";
import type { CredentialKey, Credentials, ProviderCapabilities, ProviderId, ProviderPort } from "./ports";
import { priceSeedance, SeedanceProvider } from "./seedance";
import { priceSeedream, SeedreamProvider } from "./seedream";

/**
 * The local gateway: the MVP's stand-in for the Mossland gateway (07.8) until MOSS-1
 * delivers it. Same responsibilities, same boundary: it prices every job from a versioned price book
 * before anything runs, routes by capability, and is the only code that holds provider credentials.
 * Keys live in memory here, handed over by the host from the OS keychain; they never reach the project
 * folder, the event log, a manifest or the renderer.
 */

export interface GatewayOptions {
  /** Model id overrides per routing key, e.g. an Ark endpoint id `ep-…` for seedance-2.0. */
  modelIds?: Record<string, string>;
  /** Base URLs (tests point these at local fakes). */
  arkBase?: string;
  mossImageBase?: string;
  mosiBase?: string;
}

export class MemoryCredentials implements Credentials {
  private readonly map = new Map<CredentialKey, string>();
  constructor(initial: Partial<Record<CredentialKey, string>> = {}) {
    for (const [k, v] of Object.entries(initial)) if (v) this.map.set(k as CredentialKey, v);
  }
  get(key: CredentialKey): string | undefined {
    return this.map.get(key);
  }
  set(key: CredentialKey, value: string | null): void {
    if (value && value.trim()) this.map.set(key, value.trim());
    else this.map.delete(key);
  }
  has(key: CredentialKey): boolean {
    return this.map.has(key);
  }
}

export class LocalGateway implements Pricer {
  readonly priceBookVersion = PRICE_BOOK_VERSION;
  readonly credentials: MemoryCredentials;
  private readonly providers: Map<ProviderId, ProviderPort>;
  private readonly tts: MossTtsProvider;
  private modelIds: Record<string, string>;

  constructor(creds: MemoryCredentials = new MemoryCredentials(), opts: GatewayOptions = {}) {
    this.credentials = creds;
    this.modelIds = { ...(opts.modelIds ?? {}) };
    const seedance = new SeedanceProvider(creds, opts.arkBase);
    const moss = new MossImageProvider(creds, opts.mossImageBase);
    const seedream = new SeedreamProvider(creds, opts.arkBase);
    this.tts = new MossTtsProvider(creds, opts.mosiBase);
    const voice = new MossVoiceProvider(creds, opts.mosiBase);
    const asr = new MossAsrProvider(creds, opts.mosiBase);
    const vl = new MossVlProvider(creds, opts.mosiBase);
    this.providers = new Map<ProviderId, ProviderPort>([
      [seedance.id, seedance],
      [moss.id, moss],
      [seedream.id, seedream],
      [this.tts.id, this.tts],
      [voice.id, voice],
      [asr.id, asr],
      [vl.id, vl],
    ]);
  }

  /** The MOSS-TTS voices on the person's Moss API account, for the inspector (needs the MOSI key). */
  voices(): Promise<VoiceInfo[]> {
    return this.tts.voices();
  }

  setModelIds(ids: Record<string, string>): void {
    this.modelIds = { ...ids };
  }

  /** Pricer: called by the flow engine for each step it plans. Throws a typed failure when it cannot run. */
  price(step: PlannedStep, _s: ContentState, assets: AssetLookup): Omit<PricedStep, keyof PlannedStep> {
    switch (step.nodeType) {
      case "gen.i2v":
      case "gen.t2v":
        return priceSeedance(step, assets, this.modelIds);
      case "gen.image":
        return priceMossImage(step, assets);
      case "gen.seedream":
        return priceSeedream(step, assets);
      case "gen.tts":
        return priceMossTts(step, assets);
      case "gen.dialogue":
        return priceMossDialogue(step, assets);
      case "gen.voice":
        return priceMossVoiceDesign(step, assets);
      case "ref.voice":
        return priceMossVoiceClone(step, assets);
      case "an.transcribe":
        return priceMossTranscribe(step, assets);
      case "an.describe":
        return priceMossDescribe(step, assets);
      default:
        throw new DxError("input.invalid", { reason: "not-a-generate-node", nodeType: step.nodeType });
    }
  }

  provider(id: string): ProviderPort {
    const p = this.providers.get(id as ProviderId);
    if (!p) throw new DxError("system", { reason: "unknown-provider", provider: id });
    return p;
  }

  capabilities(): Array<ProviderCapabilities & { ready: boolean }> {
    return [...this.providers.values()].map((p) => {
      const c = p.capabilities();
      return { ...c, ready: !c.credentialRequired || (c.credential ? this.credentials.has(c.credential) : true) };
    });
  }

  /** Before submission: a provider that needs a key and has none fails early, with the fix named. */
  assertReady(providerId: string): void {
    const c = this.provider(providerId).capabilities();
    if (c.credentialRequired && c.credential && !this.credentials.has(c.credential))
      throw new DxError("credentials.missing", { provider: providerId }, ["settings.keys"]);
  }
}
