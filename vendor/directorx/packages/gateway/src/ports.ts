import type { Failure, Money } from "@dx/contracts";
import type { AssetMeta, PricedStep } from "@dx/flow";

/**
 * Provider port (ProviderPort, ProviderJob, ProviderCapabilities).
 * Submit, lookup and cancel are separate; each adapter states whether it can be looked up by request key
 * or cancelled, and missing support is a routing constraint, not a surprise.
 */

export type ProviderId = "volcengine-ark" | "volcengine-seedream" | "moss-image-hf" | "mosi-tts" | "mosi-voice" | "mosi-asr" | "mosi-vl";
export type CredentialKey = "ark" | "hf" | "mosi";

export interface ProviderCapabilities {
  providerId: ProviderId;
  adapterVersion: string;
  capability: string;
  models: string[];
  controls: string[];
  supportsIdempotency: boolean;
  supportsLookupByRequest: boolean;
  supportsCancel: boolean;
  /** Needs a key before it can run (the person adds it in Settings). */
  credential: CredentialKey | null;
  credentialRequired: boolean;
}

export interface ProviderOutput {
  /** Where to download it; empty when the adapter already holds the bytes. */
  url: string;
  /** The file itself, when the adapter made it (a dialogue joined line by line) or already downloaded it. */
  bytes?: Uint8Array;
  role: "primary" | "last_frame";
  mediaType: "image" | "video" | "audio";
  /** When the URL stops working (Seedance: 24 h; MOSS-TTS: about 66 h, from the signed link). */
  expiresAt: string | null;
}

export interface ProviderJob {
  providerId: ProviderId;
  jobId: string;
  requestKey: string;
  state: "accepted" | "running" | "succeeded" | "failed" | "cancelled" | "unknown";
  outputs: ProviderOutput[];
  actual: Money | null;
  receiptId: string | null;
  failure: Failure | null;
  /** Facts the provider reported (seed used, real duration, tokens), kept on the attempt. */
  facts: Record<string, unknown>;
  /** An answer in words (a transcript, a description), written to the node's `result` parameter. */
  result?: { text: string } | null;
  /** A voice the run created (designed or made from a recording), recorded with its preview take. */
  voice?: { provider: string; id: string; name: string } | null;
}

/** Reads stored bytes for an adapter: the only way an adapter sees a file (by hash, never by path). */
export interface AssetReader {
  meta(hash: string): AssetMeta | undefined;
  read(hash: string): Promise<{ bytes: Uint8Array; mime: string }>;
}

export interface SubmitInput {
  requestKey: string;
  projectId: string;
  step: PricedStep;
  assets: AssetReader;
  authorizationId: string;
}

export interface LookupInput {
  requestKey: string;
  jobId: string;
  waitMs?: number;
  request?: Record<string, unknown>;
}

export interface Credentials {
  get(key: CredentialKey): string | undefined;
}

export interface ProviderPort {
  readonly id: ProviderId;
  capabilities(): ProviderCapabilities;
  submit(input: SubmitInput, signal: AbortSignal): Promise<ProviderJob>;
  /**
   * Waits up to `waitMs` for a terminal state when the provider can stream; otherwise one poll. `request` is the
   * step's request as submitted, for adapters that finish the work after the vendor does (checking a take).
   */
  lookup(input: LookupInput, signal?: AbortSignal): Promise<ProviderJob>;
  cancel(input: { requestKey: string; jobId: string }): Promise<ProviderJob>;
}
