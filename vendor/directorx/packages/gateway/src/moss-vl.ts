import { DxError, micros, type ImageValue, type L10n, type TextValue, type VideoValue } from "@dx/contracts";
import type { AssetLookup, PlannedStep, PricedStep } from "@dx/flow";
import { extFor } from "./moss-asr";
import { baseJob, MOSI_BASE, mosiJson, mosiUpload } from "./mosi";
import { MOSS_VL } from "./pricebook";
import type { Credentials, ProviderCapabilities, ProviderJob, ProviderPort, SubmitInput } from "./ports";

/**
 * MOSS-VL through MOSI's Moss API, synchronous (seen live 2026-10-17: about 6 s for one picture):
 *   POST {base}/v1/files       multipart {file, purpose: image | video} → {id}
 *   POST {base}/v1/responses   {model, input: [{role: "user", content: [input_text, input_image… | input_video]}]}
 *                              → {status: completed | incomplete, output: [{content: [{text}]}], usage}
 * One instruction and 1–5 pictures or one clip, never both. Free for a limited time. Uploads are cached
 * by content hash for the session, so asking again about the same picture sends it once.
 */

const ADAPTER_VERSION = "mosi-vl/1.0";
const L = (en: string, zh: string): L10n => ({ en, zh });
const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp", "image/bmp", "image/gif", "image/tiff"];
const VIDEO_MIMES = ["video/mp4", "video/quicktime", "video/webm", "video/x-matroska", "video/x-msvideo"];

export interface DescribeRequest {
  kind: "describe";
  model: string;
  instruction: string;
  pictures: string[];
  video: string | null;
  task: string;
}

type Task = "describe" | "prompt" | "text" | "critique" | "ask";

/** The instruction for a task, in the answer's language, about pictures or a clip. */
export function instructionFor(task: Task, language: "zh" | "en", clip: boolean, question: string): string {
  const zh = language === "zh";
  const what = zh ? (clip ? "这段视频" : "这张图片") : clip ? "this clip" : "this picture";
  const base: Record<Task, string> = zh
    ? {
        describe: `用中文描述${what}：主体、场景、构图、光线、色彩和风格，三到五句话。`,
        prompt: `把${what}写成一段可以直接用于文生图的中文提示词：一段连贯的描述，依次写出主体、场景、构图、镜头、光线、色彩和风格，没有的就略过。不要分条，不要写“主体：”这样的标签，不要标题和解释，只输出提示词本身。`,
        text: `逐字写出${what}中能看到的所有文字，按从上到下、从左到右的顺序，每段一行；看不清的字用□代替。只输出文字；如果没有文字，回答“无文字”。`,
        critique: `以资深美术指导的眼光评价${what}：先说一个做得好的地方，再列出三个最需要改进的问题（构图、光线、文字、人物手部、透视、品牌一致性等），每条一句，并给出具体改法。`,
        ask: `请用中文回答关于${what}的问题：`,
      }
    : {
        describe: `Describe ${what} in English: subject, setting, composition, light, colour and style, in three to five sentences.`,
        prompt: `Write an English text-to-image prompt that would recreate ${what}: one flowing description covering the subject, setting, composition, camera, light, colour and style, skipping what does not apply. No lists, no labels such as "Subject:", no title or explanation; output only the prompt.`,
        text: `Write out every piece of text visible in ${what}, top to bottom and left to right, one block per line; mark unreadable characters with □. Output only the text, or "No text" if there is none.`,
        critique: `Review ${what} as a senior art director: one thing that works, then the three most important problems (composition, light, text, hands, perspective, brand consistency…), one sentence each with a concrete fix.`,
        ask: `Answer this question about ${what} in English: `,
      };
  const q = question.trim();
  if (task === "ask") return base.ask + q;
  // A prompt with notes (a critique wired in, or a direction) is a rewrite: live, "focus on" the critique got back
  // a description of the old picture with its problems listed, not a better prompt.
  if (task === "prompt" && q)
    return zh
      ? `为${what}写一段新的中文文生图提示词：保留它的主体，按下面的要求改写。写成一段连贯的描述，依次写出主体、场景、构图、镜头、光线、色彩和风格；画面里的文字只写确定要出现的（如标题），不要照抄原图中看不清或无意义的字；不要分条，不要写“主体：”这样的标签，不要提到原图或它的问题，不要解释，只输出提示词本身。\n要求：${q}`
      : `Write a new English text-to-image prompt for ${what}: keep its subject and rewrite it as the notes below ask. One flowing description covering the subject, setting, composition, camera, light, colour and style; for text in the picture, only what is meant to appear (a title), never unclear or meaningless text copied from it; no lists, no labels, no mention of the original picture or its problems, no explanation; output only the prompt.\nNotes: ${q}`;
  return q ? `${base[task]}${zh ? "重点关注：" : " Focus on: "}${q}` : base[task];
}

export function priceMossDescribe(step: PlannedStep, assets: AssetLookup): Omit<PricedStep, keyof PlannedStep> {
  const p = step.params;
  const images = (step.inputs["images"] ?? []).filter((i): i is ImageValue => i.type === "Image");
  const video = (step.inputs["video"] ?? []).filter((i): i is VideoValue => i.type === "Video");
  if (!images.length && !video.length) throw new DxError("input.invalid", { reason: "needs-picture" });
  if (images.length && video.length) throw new DxError("input.invalid", { reason: "images-or-clip" });
  if (images.length > MOSS_VL.maxImages) throw new DxError("input.invalid", { reason: "too-many-pictures", count: images.length, max: MOSS_VL.maxImages });
  for (const img of images) {
    const m = assets(img.assetHash);
    if (m && !IMAGE_MIMES.includes(m.mime)) throw new DxError("input.invalid", { reason: "picture-format", mime: m.mime });
    if (m && m.sizeBytes > MOSS_VL.maxImageBytes) throw new DxError("input.invalid", { reason: "picture-too-large", maxMb: 30 });
  }
  for (const v of video) {
    const m = assets(v.assetHash);
    if (m && !VIDEO_MIMES.includes(m.mime)) throw new DxError("input.invalid", { reason: "clip-format", mime: m.mime });
    if (m && m.sizeBytes > MOSS_VL.maxVideoBytes) throw new DxError("input.invalid", { reason: "clip-too-large", maxMb: 200 });
  }
  const task = (["describe", "prompt", "text", "critique", "ask"].includes(String(p["task"])) ? p["task"] : "describe") as Task;
  const wired = (step.inputs["question"] ?? []).filter((i): i is TextValue => i.type === "Text");
  const question = [String(p["question"] ?? "").trim(), ...wired.map((t) => t.text.trim())].filter(Boolean).join("\n");
  if (task === "ask" && !question && !wired.some((t) => t.pending)) throw new DxError("input.invalid", { reason: "needs-question" });
  const language = p["language"] === "en" ? "en" : "zh";
  const req: DescribeRequest = {
    kind: "describe",
    model: MOSS_VL.model,
    instruction: instructionFor(task, language, video.length > 0, question),
    pictures: images.map((i) => i.assetHash),
    video: video[0]?.assetHash ?? null,
    task,
  };
  const taskWords: Record<Task, L10n> = {
    describe: L("describe", "描述"),
    prompt: L("write a prompt", "写成提示词"),
    text: L("read the text", "读出文字"),
    critique: L("critique", "提出改进"),
    ask: L("answer a question", "回答问题"),
  };
  return {
    capability: "vision.describe",
    provider: MOSS_VL.provider,
    model: MOSS_VL.model,
    estimate: micros(MOSS_VL.priceMicros),
    maximum: micros(MOSS_VL.priceMicros),
    notes: [
      L("The pictures or clip and the question are uploaded to MOSI's Moss API.", "图片或视频与问题将上传至 MOSI 的 Moss API。"),
      L("MOSS-VL is free for a limited time.", "MOSS-VL 限时免费。"),
    ],
    summary: L(
      `MOSS-VL · ${taskWords[task].en} · ${video.length ? "1 clip" : `${images.length} picture${images.length === 1 ? "" : "s"}`}`,
      `MOSS-VL · ${taskWords[task].zh} · ${video.length ? "1 段视频" : `${images.length} 张图片`}`,
    ),
    request: req as unknown as Record<string, unknown>,
  };
}

interface VlResponse {
  status?: string;
  incomplete_details?: { reason?: string } | null;
  output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
  usage?: { input_tokens?: number; output_tokens?: number; total_tokens?: number };
}

export function responseText(r: VlResponse): string {
  return (r.output ?? [])
    .flatMap((o) => o.content ?? [])
    .filter((c) => typeof c.text === "string")
    .map((c) => c.text!.trim())
    .filter(Boolean)
    .join("\n\n");
}

export class MossVlProvider implements ProviderPort {
  readonly id = "mosi-vl" as const;
  private readonly uploads = new Map<string, Promise<string>>();

  constructor(
    private readonly creds: Credentials,
    private readonly base: string = MOSI_BASE,
  ) {}

  capabilities(): ProviderCapabilities {
    return {
      providerId: this.id,
      adapterVersion: ADAPTER_VERSION,
      capability: "vision.describe",
      models: [MOSS_VL.model],
      controls: ["input_image", "input_video"],
      supportsIdempotency: false,
      supportsLookupByRequest: false,
      supportsCancel: false,
      credential: "mosi",
      credentialRequired: true,
    };
  }

  private upload(input: SubmitInput, hash: string, purpose: "image" | "video", signal: AbortSignal): Promise<string> {
    let p = this.uploads.get(hash);
    if (!p) {
      p = (async () => {
        const f = await input.assets.read(hash);
        return mosiUpload(this.base, this.creds, this.id, { bytes: f.bytes, mime: f.mime, name: `${purpose}.${extFor(f.mime)}` }, purpose, signal);
      })();
      p.catch(() => this.uploads.delete(hash));
      this.uploads.set(hash, p);
    }
    return p;
  }

  /** Finishes inside the call: the job comes back succeeded with the answer. */
  async submit(input: SubmitInput, signal: AbortSignal): Promise<ProviderJob> {
    const r = input.step.request as unknown as DescribeRequest;
    const media = r.video
      ? [{ type: "input_video", file_id: await this.upload(input, r.video, "video", signal) }]
      : await Promise.all(r.pictures.map(async (h) => ({ type: "input_image", file_id: await this.upload(input, h, "image", signal) })));
    const res = await mosiJson<VlResponse>(
      this.base,
      this.creds,
      this.id,
      "/v1/responses",
      { method: "POST", body: { model: r.model, input: [{ role: "user", content: [{ type: "input_text", text: r.instruction }, ...media] }], max_output_tokens: MOSS_VL.maxOutputTokens }, timeoutMs: 600_000 },
      signal,
    );
    const text = responseText(res);
    const jobId = `vl-${input.requestKey}`;
    if (!text) return { ...baseJob(this.id, input.requestKey, jobId), state: "failed", actual: micros(0), failure: new DxError("output.empty", { vendor: this.id }).failure };
    return {
      ...baseJob(this.id, input.requestKey, jobId),
      state: "succeeded",
      actual: micros(MOSS_VL.priceMicros),
      receiptId: jobId,
      facts: { task: r.task, tokens: res.usage?.total_tokens ?? null, complete: res.status !== "incomplete" },
      result: { text: res.status === "incomplete" ? `${text}\n…` : text },
    };
  }

  /** Nothing to look up: the answer came back inside submit. After a restart in between, it is unknown. */
  async lookup(input: { requestKey: string; jobId: string }): Promise<ProviderJob> {
    return { ...baseJob(this.id, input.requestKey, input.jobId), state: "failed", failure: new DxError("job.uncertain", { vendor: this.id }).failure };
  }

  async cancel(input: { requestKey: string; jobId: string }): Promise<ProviderJob> {
    return { ...baseJob(this.id, input.requestKey, input.jobId), state: "unknown" };
  }
}
