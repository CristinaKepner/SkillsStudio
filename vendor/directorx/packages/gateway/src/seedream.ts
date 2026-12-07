import { DxError, micros, subjectImages, type CameraMoveValue, type L10n, type LightRigValue, type SubjectValue } from "@dx/contracts";
import { composePrompt, type AssetLookup, type InputItem, type PlannedStep, type PricedStep } from "@dx/flow";
import { failureFrom, json, request } from "./http";
import { SEEDREAM, seedreamDims, seedreamPriceMicros } from "./pricebook";
import type { Credentials, ProviderCapabilities, ProviderJob, ProviderPort, SubmitInput } from "./ports";
import { ARK_BASE, dataUri, imageOf } from "./seedance";

/**
 * Seedream 5.0 on Volcengine Ark (图片生成 API, read 2026-10-19): POST {base}/images/generations with the Ark key.
 * One picture a call, answered inside the call: words, plus up to 10–14 reference pictures (URL or data URI) whose
 * face, product or style it keeps. Group generation exists on Lite but a node makes one picture; the URLs last 24 h.
 */
const ADAPTER_VERSION = "seedream-ark/1.0";
const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/bmp", "image/tiff", "image/gif"]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export interface SeedreamRequest {
  modelKey: string;
  modelId: string;
  prompt: string;
  size: string;
  sizeClass: "2k" | "4k";
  /** `images` like Seedance's, so the executor extracts a wired clip's first frame before submission. */
  images: Array<{ role: "reference_image"; assetHash: string }>;
  group: boolean;
}

const L = (en: string, zh: string): L10n => ({ en, zh });

function textsOf(items: InputItem[] | undefined): string[] {
  return (items ?? []).filter((i): i is { type: "Text"; text: string } => i.type === "Text").map((i) => i.text);
}

function first<T>(items: InputItem[] | undefined, type: string): T | null {
  return ((items ?? []).find((i) => i.type === type) as T | undefined) ?? null;
}

export function priceSeedream(step: PlannedStep, assets: AssetLookup): Omit<PricedStep, keyof PlannedStep> {
  const p = step.params;
  const modelKey = String(p["model"] ?? "seedream-5.0-pro");
  const info = SEEDREAM.models[modelKey];
  if (!info) throw new DxError("input.invalid", { reason: "unknown-model", model: modelKey });
  const notes: L10n[] = [];
  const subjects = (step.inputs["subject"] ?? []).filter((i): i is SubjectValue => i.type === "Subject");
  const camera = first<CameraMoveValue>(step.inputs["camera"], "CameraMove");
  const light = first<LightRigValue>(step.inputs["light"], "LightRig");

  // Reference pictures: the wired ones first, then the subject's views, front first; each once.
  const images: SeedreamRequest["images"] = [];
  for (const it of step.inputs["refs"] ?? []) images.push({ role: "reference_image", assetHash: imageOf(it, notes, L("A clip is used through its first frame.", "视频以其第一帧作为参考图。")).assetHash });
  for (const s of subjects) for (const v of subjectImages(s)) images.push({ role: "reference_image", assetHash: v.assetHash });
  const seen = new Set<string>();
  const refs = images.filter((i) => !seen.has(i.assetHash) && seen.add(i.assetHash));
  if (refs.length > info.maxRefs) throw new DxError("input.invalid", { reason: "too-many-reference-images", count: refs.length, max: info.maxRefs, model: info.label });
  for (const r of refs) {
    if (r.assetHash.startsWith("frame-of:") || r.assetHash.startsWith("pending:")) continue;
    const m = assets(r.assetHash);
    if (!m) throw new DxError("asset.missing", { assetHash: r.assetHash.slice(0, 15) });
    if (!IMAGE_MIMES.has(m.mime)) throw new DxError("input.invalid", { reason: "image-format", mime: m.mime, allowed: "jpeg, png, webp, bmp, tiff, gif" });
    if (m.sizeBytes > MAX_IMAGE_BYTES) throw new DxError("input.invalid", { reason: "image-too-large", maxMb: 10 });
  }

  const composed = composePrompt({
    texts: textsOf(step.inputs["prompt"]),
    prompt: String(p["prompt"] ?? ""),
    subjects,
    subjectImages: refs.length > 0,
    camera: camera ?? undefined,
    cameraMotion: false,
    light: light ?? undefined,
    maxChars: 3000,
  });
  const pendingWords = (step.inputs["prompt"] ?? []).some((i) => i.type === "Text" && i.pending);
  if (!composed.prompt.trim() && !pendingWords) throw new DxError("input.invalid", { reason: "needs-prompt" });

  const size = p["size"] === "4k" ? "4k" : "2k";
  const [width, height] = seedreamDims(String(p["aspect"] ?? "16:9"), size);
  const price = seedreamPriceMicros(modelKey, size, refs.length);
  notes.push(L("The prompt and any reference pictures are sent to Volcengine Ark.", "提示词与参考图将发送至火山方舟。"));
  if (refs.length) notes.push(L(`${refs.length} reference picture${refs.length === 1 ? "" : "s"}: what they show is kept.`, `${refs.length} 张参考图：保持其中所示内容。`));
  const req: SeedreamRequest = { modelKey, modelId: info.modelId, prompt: composed.prompt, size: `${width}x${height}`, sizeClass: size, images: refs, group: info.group };
  return {
    capability: "image.generate",
    provider: SEEDREAM.provider,
    model: info.modelId,
    estimate: micros(price),
    maximum: micros(price),
    notes,
    summary: L(
      `${info.label} · ${width}×${height}${refs.length ? ` · ${refs.length} reference${refs.length === 1 ? "" : "s"}` : ""}`,
      `${info.label} · ${width}×${height}${refs.length ? ` · ${refs.length} 张参考图` : ""}`,
    ),
    request: req as unknown as Record<string, unknown>,
  };
}

interface SeedreamResponse {
  model?: string;
  created?: number;
  data?: Array<{ url?: string; size?: string; error?: { code?: string; message?: string } }>;
  usage?: { input_images?: number; generated_images?: number; output_tokens?: number };
  error?: { code?: string; message?: string };
}

export class SeedreamProvider implements ProviderPort {
  readonly id = "volcengine-seedream" as const;
  /** Pictures are answered inside the call; a lookup returns what the call answered. */
  private readonly answered = new Map<string, ProviderJob>();

  constructor(
    private readonly creds: Credentials,
    private readonly base: string = ARK_BASE,
  ) {}

  capabilities(): ProviderCapabilities {
    return {
      providerId: this.id,
      adapterVersion: ADAPTER_VERSION,
      capability: "image.generate",
      models: Object.values(SEEDREAM.models).map((m) => m.modelId),
      controls: ["prompt", "reference_images", "size"],
      supportsIdempotency: false,
      supportsLookupByRequest: false,
      supportsCancel: false,
      credential: "ark",
      credentialRequired: true,
    };
  }

  private key(): string {
    const k = this.creds.get("ark");
    if (!k) throw new DxError("credentials.missing", { provider: this.id }, ["settings.keys"]);
    return k;
  }

  async submit(input: SubmitInput, signal: AbortSignal): Promise<ProviderJob> {
    const r = input.step.request as unknown as SeedreamRequest;
    const image: string[] = [];
    for (const img of r.images) {
      const { bytes, mime } = await input.assets.read(img.assetHash);
      image.push(dataUri(mime, bytes));
    }
    const body: Record<string, unknown> = { model: r.modelId, prompt: r.prompt, size: r.size, response_format: "url", watermark: false };
    if (image.length) body["image"] = image.length === 1 ? image[0] : image;
    // Lite can make groups; a node asks for one picture. Pro and Flash take no such setting.
    if (r.group) body["sequential_image_generation"] = "disabled";
    const res = await request(`${this.base}/images/generations`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.key()}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      vendor: this.id,
      timeoutMs: 240_000,
      signal,
    });
    if (!res.ok) throw await failureFrom(res, this.id);
    const job = this.toJob(input.requestKey, await json<SeedreamResponse>(res, this.id), r);
    this.answered.set(job.jobId, job);
    return job;
  }

  /** Map Ark's answer to the port's job: the picture, and its cost as listed (the price is per picture). */
  toJob(requestKey: string, out: SeedreamResponse, r: SeedreamRequest): ProviderJob {
    const jobId = `seedream-${out.created ?? Date.now()}-${requestKey.slice(0, 8)}`;
    const base = { providerId: this.id, jobId, requestKey, receiptId: null, actual: null };
    const err = out.error ?? out.data?.find((d) => d.error)?.error;
    const picture = out.data?.find((d) => d.url);
    if (err || !picture?.url) {
      const text = `${err?.code ?? ""} ${err?.message ?? ""}`;
      return {
        ...base,
        state: "failed",
        outputs: [],
        facts: {},
        failure: new DxError(/sensitive|risk|policy|copyright/i.test(text) ? "vendor.refused" : err ? "vendor.failed" : "output.empty", {
          vendor: this.id,
          vendorCode: err?.code ?? "no-picture",
          message: (err?.message ?? "").slice(0, 300),
        }).failure,
      };
    }
    const made = out.usage?.generated_images ?? 1;
    const actual = micros(seedreamPriceMicros(r.modelKey, r.sizeClass, r.images.length) * Math.max(1, made));
    return {
      ...base,
      state: "succeeded",
      outputs: [{ url: picture.url, role: "primary", mediaType: "image", expiresAt: new Date(Date.now() + 23 * 3600_000).toISOString() }],
      actual,
      receiptId: jobId,
      failure: null,
      facts: { model: out.model ?? r.modelId, size: picture.size ?? r.size, inputImages: out.usage?.input_images ?? r.images.length, generatedImages: made, outputTokens: out.usage?.output_tokens ?? null },
    };
  }

  async lookup(input: { requestKey: string; jobId: string }): Promise<ProviderJob> {
    return this.answered.get(input.jobId) ?? { providerId: this.id, jobId: input.jobId, requestKey: input.requestKey, state: "unknown", outputs: [], actual: null, receiptId: null, failure: null, facts: {} };
  }

  async cancel(input: { requestKey: string; jobId: string }): Promise<ProviderJob> {
    return this.lookup(input);
  }
}
