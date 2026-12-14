import {
  DxError,
  micros,
  subjectImages,
  type AudioValue,
  type CameraMoveValue,
  type ImageValue,
  type L10n,
  type LightRigValue,
  type SubjectValue,
  type VideoValue,
} from "@dx/contracts";
import { composePrompt, wiredSeconds, type AssetLookup, type InputItem, type PlannedStep, type PricedStep } from "@dx/flow";
import { failureFrom, json, request } from "./http";
import {
  maxAreaRatio,
  nearestRatio,
  outputDims,
  RATIOS,
  SEEDANCE,
  seedancePriceMicros,
  seedanceTokens,
  unitPrice,
  type Ratio,
  type Resolution,
  type SeedanceModelInfo,
} from "./pricebook";
import type { AssetReader, Credentials, ProviderCapabilities, ProviderJob, ProviderOutput, ProviderPort, SubmitInput } from "./ports";

/**
 * Seedance on Volcengine Ark, from the official API pages:
 * POST/GET/DELETE {base}/contents/generations/tasks[/{id}], Bearer API key. Three input modes are
 * mutually exclusive on the vendor side, so the node type and its wiring choose one:
 *   gen.i2v → first frame, or first and last frame;
 *   gen.t2v → text only, or omni-reference (reference images, a three-view subject, clips, sound).
 * Camera and light have no structured control in the API; they travel as words, and the plan says so.
 */

export const ARK_BASE = "https://ark.cn-beijing.volces.com/api/v3";
const VENDOR = "volcengine-ark";
const ADAPTER_VERSION = "seedance-ark/1.0";
const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/bmp", "image/tiff", "image/gif", "image/heic", "image/heif"]);
const AUDIO_MIMES = new Set(["audio/wav", "audio/x-wav", "audio/wave", "audio/mpeg", "audio/mp3"]);
const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
const MAX_BODY_BYTES = 64 * 1024 * 1024;
/**
 * A reference clip's own seconds are billed too: tokens = w × h × frames of (input + output seconds) / 1024, and a short
 * clip is billed as at least this long (the official price examples: inputs of 2–4 s all price as 4 s).
 */
const MIN_INPUT_SECONDS = 4;

export type SeedanceMode = "text" | "first_frame" | "first_last" | "reference";

export interface SeedanceRequest {
  modelKey: string;
  modelId: string;
  mode: SeedanceMode;
  resolution: Resolution;
  ratio: Ratio | "adaptive";
  duration: number;
  audio: boolean;
  prompt: string;
  images: Array<{ role: "first_frame" | "last_frame" | "reference_image"; assetHash: string }>;
  videos: Array<{ assetHash: string }>;
  audios: Array<{ assetHash: string }>;
}

const L = (en: string, zh: string): L10n => ({ en, zh });

export function priceSeedance(step: PlannedStep, assets: AssetLookup, modelIds: Record<string, string> = {}): Omit<PricedStep, keyof PlannedStep> {
  const p = step.params;
  const modelKey = String(p["model"] ?? "seedance-2.0-fast");
  const info = SEEDANCE[modelKey];
  if (!info) throw new DxError("input.invalid", { reason: "unknown-model", model: modelKey });
  const notes: L10n[] = [];
  const isI2v = step.nodeType === "gen.i2v";

  // ── inputs ──
  const texts = textsOf(step.inputs["prompt"]);
  const subjects = (step.inputs["subject"] ?? []).filter((i): i is SubjectValue => i.type === "Subject");
  const camera = first<CameraMoveValue>(step.inputs["camera"], "CameraMove");
  const light = first<LightRigValue>(step.inputs["light"], "LightRig");
  const images: SeedanceRequest["images"] = [];
  const videos: SeedanceRequest["videos"] = [];
  const audios: SeedanceRequest["audios"] = [];
  let mode: SeedanceMode;
  let keyframe: ImageValue | null = null;

  if (isI2v) {
    const kf = (step.inputs["keyframe"] ?? [])[0];
    if (!kf) throw new DxError("input.invalid", { reason: "missing-input", missing: "keyframe" });
    keyframe = imageOf(kf, notes, L("The first frame is the clip's first frame.", "首帧取自所连视频的第一帧。"));
    images.push({ role: "first_frame", assetHash: keyframe.assetHash });
    const lf = (step.inputs["last_frame"] ?? [])[0];
    if (lf) images.push({ role: "last_frame", assetHash: imageOf(lf, notes, L("The last frame is the clip's first frame.", "尾帧取自所连视频的第一帧。")).assetHash });
    mode = images.length === 2 ? "first_last" : "first_frame";
    if (subjects.some((s) => subjectImages(s).length)) {
      notes.push(L("Subject pictures are not sent: Seedance cannot mix a first frame with reference images. Its name and description go into the prompt.", "主体图片不会发送：Seedance 不能同时使用首帧与参考图，仅将名称与描述写入提示词。"));
    }
  } else {
    for (const it of step.inputs["refs"] ?? []) images.push({ role: "reference_image", assetHash: imageOf(it, notes, L("A reference clip is used through its first frame.", "参考视频以其第一帧作为参考图。")).assetHash });
    for (const s of subjects) for (const v of subjectImages(s)) images.push({ role: "reference_image", assetHash: v.assetHash });
    for (const it of step.inputs["ref_video"] ?? []) if (it.type === "Video") videos.push({ assetHash: (it as VideoValue).assetHash });
    for (const it of step.inputs["ref_audio"] ?? []) if (it.type === "Audio") audios.push({ assetHash: (it as AudioValue).assetHash });
    mode = images.length || videos.length || audios.length ? "reference" : "text";
  }

  // ── limits from the official pages ──
  const uniqueImages = dedupe(images);
  images.splice(0, images.length, ...uniqueImages);
  if (mode === "reference" && images.length > info.maxRefImages)
    throw new DxError("input.invalid", { reason: "too-many-reference-images", count: images.length, max: info.maxRefImages, model: info.label });
  for (const img of images) checkImage(img.assetHash, assets);
  if (videos.length > info.maxRefVideos) throw new DxError("input.invalid", { reason: "too-many-reference-clips", count: videos.length, max: info.maxRefVideos });
  let videoSeconds = 0;
  for (const v of videos) {
    // A clip made earlier in this run is re-resolved at submission, with its fresh provider URL; until then its
    // planned length prices it.
    if (v.assetHash.startsWith("pending:")) {
      videoSeconds += ((step.inputs["ref_video"] ?? []).find((i): i is VideoValue => i.type === "Video" && i.assetHash === v.assetHash)?.durationUs ?? 5e6) / 1e6;
      continue;
    }
    const m = assets(v.assetHash);
    if (!m?.remote || Date.parse(m.remote.expiresAt) < Date.now() + 10 * 60_000)
      throw new DxError("input.invalid", { reason: "reference-clip-needs-url", assetHash: v.assetHash.slice(0, 15) }, ["help.refClips"]);
    videoSeconds += (m.durationUs ?? 0) / 1e6;
  }
  if (videoSeconds > info.maxRefVideoSeconds) throw new DxError("input.invalid", { reason: "reference-clips-too-long", seconds: Math.round(videoSeconds), max: info.maxRefVideoSeconds });
  if (audios.length > info.maxRefAudios) throw new DxError("input.invalid", { reason: "too-many-reference-sounds", count: audios.length, max: info.maxRefAudios });
  let audioSeconds = 0;
  for (const a of audios) {
    const m = assets(a.assetHash);
    if (m && !AUDIO_MIMES.has(m.mime)) throw new DxError("input.invalid", { reason: "audio-format", mime: m.mime, allowed: "wav, mp3" });
    if (m && m.sizeBytes > MAX_AUDIO_BYTES) throw new DxError("input.invalid", { reason: "audio-too-large", maxMb: 15 });
    const sec = (m?.durationUs ?? 0) / 1e6;
    if (m?.durationUs && (sec < 2 || sec > info.maxRefAudioSeconds)) throw new DxError("input.invalid", { reason: "audio-duration", seconds: Math.round(sec), min: 2, max: info.maxRefAudioSeconds });
    audioSeconds += sec;
  }
  if (audioSeconds > info.maxRefAudioSeconds) throw new DxError("input.invalid", { reason: "reference-sound-too-long", seconds: Math.round(audioSeconds), max: info.maxRefAudioSeconds });
  if (audios.length && info.audioNeedsVisual && !images.length && !videos.length)
    throw new DxError("input.invalid", { reason: "audio-needs-picture", model: info.label });

  // ── prompt ──
  const composed = composePrompt({
    texts,
    prompt: String(p["prompt"] ?? ""),
    subjects,
    subjectImages: mode === "reference",
    camera: camera ?? undefined,
    light: light ?? undefined,
    maxChars: 4000,
  });
  let prompt = composed.prompt;
  if (composed.lang === "zh" && [...prompt].length > 500) {
    prompt = [...prompt].slice(0, 500).join("");
    notes.push(L("The prompt was cut to 500 characters, Seedance's limit for Chinese prompts.", "提示词已截断为 500 字，即 Seedance 中文提示词的建议上限。"));
  }
  // Words a node earlier in this run will write count as a prompt; the step is re-priced once they exist.
  const pendingWords = (step.inputs["prompt"] ?? []).some((i) => i.type === "Text" && i.pending);
  if (mode === "text" && !prompt.trim() && !pendingWords) throw new DxError("input.invalid", { reason: "needs-prompt" });
  if (camera) notes.push(L("The camera move travels as words: Seedance has no camera control in its API.", "运镜以文字描述发送：Seedance API 不提供结构化运镜控制。"));
  if (light) notes.push(L("The lighting travels as words.", "灯光以文字描述发送。"));

  // ── output settings, snapped to what this model accepts ──
  let resolution = String(p["resolution"] ?? "720p") as Resolution;
  if (!info.resolutions.includes(resolution)) {
    const best = info.resolutions.filter((r) => r !== "4k").at(-1)!;
    notes.push(L(`${info.label} has no ${resolution}; it runs at ${best}.`, `${info.label} 不支持 ${resolution}，将以 ${best} 生成。`));
    resolution = best;
  }
  // A wired Length node replaces the duration setting; clips last whole seconds.
  const wiredLength = wiredSeconds(step.inputs["duration"]);
  let duration = Math.round(wiredLength ?? Number(p["duration"] ?? 5));
  if (wiredLength !== null && wiredLength !== duration) notes.push(L(`Clips last whole seconds: the wired ${wiredLength} s becomes ${duration} s.`, `视频时长取整秒：连接的 ${wiredLength} 秒调整为 ${duration} 秒。`));
  const snapped = Math.min(info.duration.max, Math.max(info.duration.min, duration));
  if (snapped !== duration) {
    notes.push(L(`${info.label} makes ${info.duration.min}–${info.duration.max} s; ${duration} s becomes ${snapped} s.`, `${info.label} 时长为 ${info.duration.min}–${info.duration.max} 秒，${duration} 秒调整为 ${snapped} 秒。`));
    duration = snapped;
  }
  let ratio = String(p["ratio"] ?? (isI2v ? "adaptive" : "16:9")) as Ratio | "adaptive";
  if (ratio !== "adaptive" && !RATIOS.includes(ratio)) ratio = "16:9";
  if (isI2v && info.firstFrameRatioAdaptiveOnly && ratio !== "adaptive") {
    notes.push(L(`${info.label} keeps the first frame's shape; the ${ratio} setting is ignored.`, `${info.label} 会保持首帧画幅，${ratio} 设置不生效。`));
    ratio = "adaptive";
  }
  const audio = p["audio"] !== false;
  if (p["seed"] !== null && p["seed"] !== undefined) notes.push(L("Seedance 2.x chooses its own seed; the setting is recorded only.", "Seedance 2.x 自行决定随机种子，此设置仅作记录。"));

  // ── price: tokens = w × h × frames of (input + output seconds) / 1024 at the official unit price ──
  const videoInput = videos.length > 0;
  const unit = unitPrice(info.family, resolution, videoInput);
  const estRatio: Ratio = ratio !== "adaptive" ? ratio : keyframe?.width && keyframe.height ? nearestRatio(keyframe.width, keyframe.height) : "16:9";
  const maxRatio: Ratio = ratio !== "adaptive" ? ratio : isI2v && keyframe?.width && keyframe.height ? estRatio : maxAreaRatio(info.family, resolution);
  const billedSeconds = duration + (videoInput ? Math.max(MIN_INPUT_SECONDS, videoSeconds) : 0);
  const estimate = micros(seedancePriceMicros(seedanceTokens(outputDims(info.family, resolution, estRatio), billedSeconds), unit));
  let maximum = micros(seedancePriceMicros(seedanceTokens(outputDims(info.family, resolution, maxRatio), billedSeconds), unit));
  if (videoInput) {
    // The minimum token amounts are an official table by shape and length; a margin covers where they differ.
    maximum = micros(Math.ceil(maximum.micros * 1.2));
    notes.push(
      L(
        `A reference clip's seconds are billed too (${Math.round(Math.max(MIN_INPUT_SECONDS, videoSeconds))} s in, ${duration} s out); the maximum allows for Seedance's minimum token amounts.`,
        `参考视频的时长也计费（输入 ${Math.round(Math.max(MIN_INPUT_SECONDS, videoSeconds))} 秒，输出 ${duration} 秒）；最高价已计入 Seedance 的最低 token 用量。`,
      ),
    );
  }

  const modeWords: Record<SeedanceMode, L10n> = {
    text: L("from words", "文生视频"),
    first_frame: L("first frame", "首帧"),
    first_last: L("first and last frame", "首尾帧"),
    reference: L(`${images.length} reference image${images.length === 1 ? "" : "s"}${videos.length ? ` + ${videos.length} clip(s)` : ""}${audios.length ? ` + ${audios.length} sound(s)` : ""}`, `${images.length} 张参考图${videos.length ? ` + ${videos.length} 段视频` : ""}${audios.length ? ` + ${audios.length} 段音频` : ""}`),
  };
  const shape = ratio === "adaptive" ? L(isI2v ? "frame's shape" : "model's choice of shape", isI2v ? "跟随首帧画幅" : "画幅由模型决定") : L(ratio, ratio);
  const summary = L(
    `${info.label} · ${resolution} · ${shape.en} · ${duration} s · ${audio ? "with sound" : "silent"} · ${modeWords[mode].en}`,
    `${info.label} · ${resolution} · ${shape.zh} · ${duration} 秒 · ${audio ? "有声" : "无声"} · ${modeWords[mode].zh}`,
  );

  const req: SeedanceRequest = {
    modelKey,
    modelId: modelIds[modelKey] ?? info.modelId,
    mode,
    resolution,
    ratio,
    duration,
    audio,
    prompt,
    images,
    videos,
    audios,
  };
  return {
    capability: "video.generate",
    provider: VENDOR,
    model: req.modelId,
    estimate,
    maximum,
    notes,
    summary,
    request: req as unknown as Record<string, unknown>,
  };
}

function textsOf(items: InputItem[] | undefined): string[] {
  return (items ?? []).filter((i): i is { type: "Text"; text: string } => i.type === "Text").map((i) => i.text);
}

function first<T>(items: InputItem[] | undefined, type: string): T | null {
  return ((items ?? []).find((i) => i.type === type) as T | undefined) ?? null;
}

/** An Image input, or a clip's first frame (the executor grabs it before submission). */
export function imageOf(item: InputItem, notes: L10n[], frameNote: L10n): ImageValue {
  if (item.type === "Image") return item;
  if (item.type === "FrameOf") {
    notes.push(frameNote);
    // Placeholder until the frame is extracted: priced like any image of the clip's shape.
    return { type: "Image", assetHash: `frame-of:${item.video.assetHash}`, width: item.video.width, height: item.video.height };
  }
  throw new DxError("input.invalid", { reason: "not-an-image", got: item.type });
}

function dedupe(images: SeedanceRequest["images"]): SeedanceRequest["images"] {
  const seen = new Set<string>();
  return images.filter((i) => {
    const k = `${i.role}:${i.assetHash}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function checkImage(hash: string, assets: AssetLookup): void {
  if (hash.startsWith("frame-of:") || hash.startsWith("pending:")) return;
  const m = assets(hash);
  if (!m) throw new DxError("asset.missing", { assetHash: hash.slice(0, 15) });
  if (!IMAGE_MIMES.has(m.mime)) throw new DxError("input.invalid", { reason: "image-format", mime: m.mime, allowed: "jpeg, png, webp, bmp, tiff, gif" });
  if (m.sizeBytes >= MAX_IMAGE_BYTES) throw new DxError("input.invalid", { reason: "image-too-large", maxMb: 30 });
  if (m.width && m.height) {
    const aspect = m.width / m.height;
    if (aspect < 0.4 || aspect > 2.5) throw new DxError("input.invalid", { reason: "image-aspect", width: m.width, height: m.height, allowed: "0.4–2.5" });
    if (Math.min(m.width, m.height) < 300 || Math.max(m.width, m.height) > 6000)
      throw new DxError("input.invalid", { reason: "image-size", width: m.width, height: m.height, allowed: "300–6000 px a side" });
  }
}

// ─── The provider port ─────────────────────────────────────────────────────────────────────────────────

interface ArkTask {
  id: string;
  model?: string;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled" | "expired";
  error?: { code?: string; message?: string } | null;
  content?: { video_url?: string; last_frame_url?: string };
  usage?: { completion_tokens?: number; total_tokens?: number };
  seed?: number;
  resolution?: string;
  ratio?: string;
  duration?: number;
  framespersecond?: number;
  generate_audio?: boolean;
  created_at?: number;
  updated_at?: number;
}

export class SeedanceProvider implements ProviderPort {
  readonly id = "volcengine-ark" as const;
  constructor(
    private readonly creds: Credentials,
    private readonly base = ARK_BASE,
  ) {}

  capabilities(): ProviderCapabilities {
    return {
      providerId: this.id,
      adapterVersion: ADAPTER_VERSION,
      capability: "video.generate",
      models: Object.values(SEEDANCE).map((m: SeedanceModelInfo) => m.modelId),
      controls: ["first_frame", "last_frame", "reference_image", "reference_video", "reference_audio", "generate_audio"],
      supportsIdempotency: false,
      supportsLookupByRequest: false,
      supportsCancel: true,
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
    const r = input.step.request as unknown as SeedanceRequest;
    const content: Array<Record<string, unknown>> = [];
    if (r.prompt.trim()) content.push({ type: "text", text: r.prompt });
    for (const img of r.images) {
      const { bytes, mime } = await input.assets.read(img.assetHash);
      content.push({ type: "image_url", image_url: { url: dataUri(mime, bytes) }, role: img.role });
    }
    for (const v of r.videos) {
      const m = input.assets.meta(v.assetHash);
      if (!m?.remote) throw new DxError("input.invalid", { reason: "reference-clip-needs-url" });
      content.push({ type: "video_url", video_url: { url: m.remote.url }, role: "reference_video" });
    }
    for (const a of r.audios) {
      const { bytes, mime } = await input.assets.read(a.assetHash);
      content.push({ type: "audio_url", audio_url: { url: dataUri(mime, bytes) }, role: "reference_audio" });
    }
    const body: Record<string, unknown> = {
      model: r.modelId,
      content,
      resolution: r.resolution,
      ratio: r.ratio,
      duration: r.duration,
      generate_audio: r.audio,
      watermark: false,
      return_last_frame: true,
      execution_expires_after: 3600,
      safety_identifier: input.projectId.replace(/-/g, "").slice(0, 32),
    };
    if (r.mode === "reference" && r.modelKey === "seedance-2.5") body["omni_reference_task_type"] = "reference";
    const payload = JSON.stringify(body);
    if (payload.length > MAX_BODY_BYTES) throw new DxError("input.invalid", { reason: "request-too-large", maxMb: 64 });
    const res = await request(`${this.base}/contents/generations/tasks`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.key()}`, "Content-Type": "application/json" },
      body: payload,
      vendor: this.id,
      timeoutMs: 120_000,
      signal,
    });
    const task = await json<{ id: string }>(res, this.id);
    return { providerId: this.id, jobId: task.id, requestKey: input.requestKey, state: "accepted", outputs: [], actual: null, receiptId: null, failure: null, facts: {} };
  }

  async lookup(input: { requestKey: string; jobId: string; request?: Record<string, unknown> }, signal?: AbortSignal): Promise<ProviderJob> {
    const res = await request(`${this.base}/contents/generations/tasks/${encodeURIComponent(input.jobId)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${this.key()}` },
      vendor: this.id,
      timeoutMs: 30_000,
      signal,
    });
    // A request with a reference clip is billed at the video-input price.
    const videos = (input.request as Partial<SeedanceRequest> | undefined)?.videos;
    const videoInput = Array.isArray(videos) && videos.length > 0;
    return this.toJob(input.requestKey, await json<ArkTask>(res, this.id), videoInput);
  }

  async cancel(input: { requestKey: string; jobId: string }): Promise<ProviderJob> {
    const res = await request(`${this.base}/contents/generations/tasks/${encodeURIComponent(input.jobId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${this.key()}` },
      vendor: this.id,
      timeoutMs: 30_000,
    });
    if (!res.ok) throw await failureFrom(res, this.id);
    return this.lookup(input).catch(() => ({
      providerId: this.id,
      jobId: input.jobId,
      requestKey: input.requestKey,
      state: "cancelled" as const,
      outputs: [],
      actual: null,
      receiptId: null,
      failure: null,
      facts: {},
    }));
  }

  /** Map Ark's task to the port's job; actual cost from usage.completion_tokens at the list price (with a reference clip, its lower one). */
  toJob(requestKey: string, t: ArkTask, videoInput = false): ProviderJob {
    const stateMap: Record<ArkTask["status"], ProviderJob["state"]> = {
      queued: "accepted",
      running: "running",
      succeeded: "succeeded",
      failed: "failed",
      cancelled: "cancelled",
      expired: "failed",
    };
    const outputs: ProviderOutput[] = [];
    const expiresAt = new Date(Date.now() + 23 * 3600_000).toISOString();
    if (t.content?.video_url) outputs.push({ url: t.content.video_url, role: "primary", mediaType: "video", expiresAt });
    if (t.content?.last_frame_url) outputs.push({ url: t.content.last_frame_url, role: "last_frame", mediaType: "image", expiresAt });
    let actual = null;
    const tokens = t.usage?.completion_tokens;
    // Exact id first; otherwise the longest family prefix ("…-2-0" must not swallow "…-2-0-fast").
    const infos = Object.values(SEEDANCE);
    const info =
      infos.find((m) => m.modelId === t.model) ??
      infos
        .filter((m) => t.model?.startsWith(m.modelId.replace(/-\d{6}$/, "")))
        .sort((a, b) => b.modelId.length - a.modelId.length)[0];
    if (tokens && info && t.resolution) {
      try {
        actual = micros(seedancePriceMicros(tokens, unitPrice(info.family, t.resolution as Resolution, videoInput)));
      } catch {
        actual = null;
      }
    }
    const failure =
      t.status === "failed" || t.status === "expired"
        ? new DxError(/sensitive|risk|policy|face|privacy|copyright/i.test(`${t.error?.code} ${t.error?.message}`) ? "vendor.refused" : "vendor.failed", {
            vendor: this.id,
            vendorCode: t.error?.code ?? t.status,
            message: (t.error?.message ?? "").slice(0, 300),
          }).failure
        : null;
    return {
      providerId: this.id,
      jobId: t.id,
      requestKey,
      state: stateMap[t.status] ?? "unknown",
      outputs,
      actual,
      receiptId: t.status === "succeeded" ? `${t.id}` : null,
      failure,
      facts: { model: t.model, seed: t.seed, resolution: t.resolution, ratio: t.ratio, duration: t.duration, fps: t.framespersecond, tokens, audio: t.generate_audio },
    };
  }
}

export function dataUri(mime: string, bytes: Uint8Array): string {
  const sub = (mime.split("/")[1] ?? "png").toLowerCase();
  const fmt = sub === "mpeg" ? "mp3" : sub === "x-wav" || sub === "wave" ? "wav" : sub;
  const kind = mime.startsWith("audio/") ? "audio" : "image";
  return `data:${kind}/${fmt};base64,${Buffer.from(bytes).toString("base64")}`;
}
