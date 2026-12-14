import { createHash } from "node:crypto";
import {
  DxError,
  micros,
  type CameraMoveValue,
  type L10n,
  type LightRigValue,
  type SubjectValue,
} from "@dx/contracts";
import { composePrompt, type AssetLookup, type InputItem, type PlannedStep, type PricedStep } from "@dx/flow";
import { failureFrom, request } from "./http";
import { MOSS_IMAGE } from "./pricebook";
import type { Credentials, ProviderCapabilities, ProviderJob, ProviderPort, SubmitInput } from "./ports";

/**
 * MOSS-Image (OpenMOSS, released 2026-10-16) through its official Hugging Face Space, the only hosted
 * endpoint today. No local deployment. The Space's Gradio API:
 *   GET  {base}/gradio_api/info                    the endpoints, their parameters' labels and defaults
 *   POST {base}/gradio_api/call/v2/{endpoint}      named parameters → {event_id}
 *   GET  {base}/gradio_api/call/{endpoint}/{id}    server-sent events, last one `complete` or `error`
 * The Space renames its endpoint and parameters when it is updated (`/generate` with `selected`, `param_1`… until
 * 2026-10-17; `/generated_images` with `in_0`… since 2026-10-18), so the endpoint and every parameter are found by
 * their labels, and what the adapter does not set keeps the Space's own default. Nothing is sent when a parameter it
 * needs is missing. An optional Hugging Face token raises the ZeroGPU quota. When MOSI ships an official image
 * endpoint, this file is the one that changes.
 */

const ADAPTER_VERSION = "moss-image-hf/1.1";
const L = (en: string, zh: string): L10n => ({ en, zh });

/** What the adapter sets, by the parameter's label. */
const OURS: ReadonlyArray<[Field, RegExp]> = [
  ["prompt", /^prompt\b/i],
  ["negative", /^negative/i],
  ["model", /^model\b/i],
  ["width", /^width\b/i],
  ["height", /^height\b/i],
  ["steps", /^steps\b/i],
  ["seed", /^seed\b/i],
  ["images", /^images\b/i],
];
type Field = "prompt" | "negative" | "model" | "width" | "height" | "steps" | "seed" | "images";
/** The labels an endpoint must have to be the one that makes pictures. */
const REQUIRED: readonly Field[] = ["prompt", "width", "height", "steps", "seed"];
/** Values for the Space's tuning parameters when it declares no default: what its demo used on 2026-10-17. */
const FALLBACK: ReadonlyArray<[RegExp, unknown]> = [
  [/^cfg\b/i, 3],
  [/^shift\b/i, 5],
  [/^max text length/i, 4096],
  [/^skip layers/i, "22"],
  [/^slg layers/i, ""],
  [/^slg scale/i, 0],
  [/^skip start/i, 0],
  [/^skip stop/i, 1],
];

interface InfoParam {
  parameter_name?: string;
  label?: string;
  component?: string;
  parameter_has_default?: boolean;
  parameter_default?: unknown;
  type?: { enum?: unknown[] };
}
interface InfoEndpoint {
  parameters?: InfoParam[];
  returns?: Array<{ label?: string; component?: string }>;
}

/** The endpoint that makes pictures, and how each of its parameters is filled. */
export interface MossImageEndpoint {
  name: string;
  params: Array<{ name: string; label: string; field: Field | null; value: unknown; choices: string[] }>;
}

/**
 * Finds the endpoint that makes pictures in the Space's API description: the one whose parameters are labelled
 * Prompt, Width, Height, Steps and Seed, returning a gallery when it says what it returns. Each parameter is either one
 * the adapter sets (by its label) or keeps the Space's default. Refuses (`api-changed`) when no endpoint has the labels
 * the adapter needs, or a parameter has neither a default nor a known value.
 */
export function resolveEndpoint(info: { named_endpoints?: Record<string, InfoEndpoint> }, vendor = "moss-image-hf"): MossImageEndpoint {
  const fieldOf = (label: string): Field | null => OURS.find(([, re]) => re.test(label.trim()))?.[0] ?? null;
  const candidates = Object.entries(info.named_endpoints ?? {})
    .map(([name, ep]) => ({ name: name.replace(/^\//, ""), ep, fields: new Set((ep.parameters ?? []).map((x) => fieldOf(x.label ?? "")).filter((f): f is Field => !!f)) }))
    .filter((c) => REQUIRED.every((f) => c.fields.has(f)))
    .filter((c) => !c.ep.returns?.length || c.ep.returns.some((r) => /gallery|image/i.test(r.component ?? "")));
  const labels = Object.entries(info.named_endpoints ?? {}).map(([n, ep]) => `${n}(${(ep.parameters ?? []).map((x) => x.label).join("|")})`);
  if (candidates.length !== 1) throw new DxError("vendor.failed", { vendor, reason: "api-changed", got: labels.join(" ").slice(0, 300) });
  const { name, ep } = candidates[0]!;
  const params = (ep.parameters ?? []).map((x, i) => {
    const label = (x.label ?? "").trim();
    const field = fieldOf(label);
    const choices = (x.type?.enum ?? []).map(String);
    let value: unknown = x.parameter_has_default ? x.parameter_default : undefined;
    if (!field && value === undefined) value = FALLBACK.find(([re]) => re.test(label))?.[1];
    if (!field && value === undefined) throw new DxError("vendor.failed", { vendor, reason: "api-changed", got: `${name}: no value for "${label}"` });
    return { name: x.parameter_name ?? `param_${i}`, label, field, value, choices };
  });
  return { name, params };
}

/** The model as the Space takes it: one of its choices when it lists them (the repository id until 2026-10-17), else `sft` or `base`. */
function modelValue(model: string, choices: string[]): string {
  const key = /sft$/i.test(model) ? "sft" : /base$/i.test(model) ? "base" : model;
  if (!choices.length) return key;
  return choices.find((c) => c === model) ?? choices.find((c) => c.toLowerCase() === key || c.toLowerCase().endsWith(`-${key}`)) ?? model;
}

/** The named parameters of one call: the request's values where the adapter sets them, the Space's defaults elsewhere. */
export function callBody(ep: MossImageEndpoint, r: MossImageRequest): Record<string, unknown> {
  const set: Record<Field, unknown> = { prompt: r.prompt, negative: r.negative, width: r.width, height: r.height, steps: r.steps, seed: r.seed, images: 1, model: r.model };
  return Object.fromEntries(ep.params.map((p) => [p.name, p.field === "model" ? modelValue(r.model, p.choices) : p.field ? set[p.field] : p.value]));
}

export interface MossImageRequest {
  model: string;
  prompt: string;
  negative: string;
  width: number;
  height: number;
  steps: number;
  seed: number;
}

const ASPECTS: Record<string, [number, number]> = { "16:9": [16, 9], "9:16": [9, 16], "1:1": [1, 1], "4:3": [4, 3], "3:4": [3, 4] };
const SIZES: Record<string, number> = { "0.5mp": 0.5, "1mp": 1, "2mp": 2 };

/** Width and height for an aspect at a size in megapixels (2^20 pixels), multiples of 16. */
export function imageDims(aspect: string, size: string): { width: number; height: number } {
  const [a, b] = ASPECTS[aspect] ?? [1, 1];
  const area = (SIZES[size] ?? 1) * 1024 * 1024;
  const r16 = (x: number) => Math.max(256, Math.round(x / 16) * 16);
  return { width: r16(Math.sqrt((area * a) / b)), height: r16(Math.sqrt((area * b) / a)) };
}

/**
 * A seed for "random": derived from the node's semantic hash and its take number, so a plan priced now and
 * re-checked at approval is the same plan, and every new take still gets a new seed.
 */
export function derivedSeed(semanticHash: string, takeIndex: number): number {
  const hex = createHash("sha256").update(`${semanticHash}#${takeIndex}`).digest("hex");
  return parseInt(hex.slice(0, 8), 16) % 2_147_483_647;
}

export function priceMossImage(step: PlannedStep, _assets: AssetLookup): Omit<PricedStep, keyof PlannedStep> {
  const p = step.params;
  const texts = (step.inputs["prompt"] ?? []).filter((i): i is { type: "Text"; text: string } => i.type === "Text").map((i) => i.text);
  const subject = firstOf<SubjectValue>(step.inputs["subject"], "Subject");
  const camera = firstOf<CameraMoveValue>(step.inputs["camera"], "CameraMove");
  const light = firstOf<LightRigValue>(step.inputs["light"], "LightRig");
  const composed = composePrompt({
    texts,
    prompt: String(p["prompt"] ?? ""),
    subject: subject ?? undefined,
    subjectImages: false,
    camera: camera ?? undefined,
    cameraMotion: false,
    light: light ?? undefined,
    maxChars: 6000,
  });
  // Words a node earlier in this run will write count as a prompt; the step is re-priced once they exist.
  const pendingWords = (step.inputs["prompt"] ?? []).some((i) => i.type === "Text" && i.pending);
  if (!composed.prompt.trim() && !pendingWords) throw new DxError("input.invalid", { reason: "needs-prompt" });
  const notes: L10n[] = [
    L("Free demo service on Hugging Face: a shared GPU quota, and it may queue.", "Hugging Face 免费演示服务：共享 GPU 配额，可能需要排队。"),
    L("The prompt is sent to OpenMOSS's Space on Hugging Face.", "提示词将发送至 OpenMOSS 在 Hugging Face 上的服务。"),
  ];
  if (subject && (subject.views.front || subject.views.side || subject.views.back))
    notes.push(L("MOSS-Image takes words only; the subject's pictures are not sent.", "MOSS-Image 仅接受文字，主体图片不会发送。"));
  const { width, height } = imageDims(String(p["aspect"] ?? "16:9"), String(p["size"] ?? "1mp"));
  const steps = p["quality"] === "quality" ? 50 : 30;
  const seed = typeof p["seed"] === "number" ? (p["seed"] as number) : derivedSeed(step.semanticHash, step.takeIndex ?? 0);
  const modelKey = String(p["model"] ?? "sft");
  const model = MOSS_IMAGE.models[modelKey] ?? MOSS_IMAGE.models["sft"]!;
  const req: MossImageRequest = {
    model,
    prompt: composed.prompt,
    negative: String(p["negative"] ?? ""),
    width,
    height,
    steps,
    seed,
  };
  return {
    capability: "image.generate",
    provider: MOSS_IMAGE.provider,
    model,
    estimate: micros(MOSS_IMAGE.priceMicros),
    maximum: micros(MOSS_IMAGE.priceMicros),
    notes,
    summary: L(
      `MOSS-Image ${modelKey.toUpperCase()} · ${width}×${height} · ${steps} steps · seed ${seed}`,
      `MOSS-Image ${modelKey.toUpperCase()} · ${width}×${height} · ${steps} 步 · 种子 ${seed}`,
    ),
    request: req as unknown as Record<string, unknown>,
  };
}

function firstOf<T>(items: InputItem[] | undefined, type: string): T | null {
  return ((items ?? []).find((i) => i.type === type) as T | undefined) ?? null;
}

export class MossImageProvider implements ProviderPort {
  readonly id = "moss-image-hf" as const;
  private endpoint: Promise<MossImageEndpoint> | null = null;

  constructor(
    private readonly creds: Credentials,
    private readonly base: string = MOSS_IMAGE.baseUrl,
  ) {}

  capabilities(): ProviderCapabilities {
    return {
      providerId: this.id,
      adapterVersion: ADAPTER_VERSION,
      capability: "image.generate",
      models: Object.values(MOSS_IMAGE.models),
      controls: ["prompt", "negative", "size", "steps", "seed"],
      supportsIdempotency: false,
      supportsLookupByRequest: false,
      supportsCancel: false,
      credential: "hf",
      credentialRequired: false,
    };
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const token = this.creds.get("hf");
    if (token) h["Authorization"] = `Bearer ${token}`;
    return h;
  }

  /** The Space's picture endpoint and its parameters, read from its API description once a session (again after a failure). */
  private resolve(signal?: AbortSignal): Promise<MossImageEndpoint> {
    this.endpoint ??= (async () => {
      const res = await request(`${this.base}/gradio_api/info`, { method: "GET", headers: this.headers(), vendor: this.id, timeoutMs: 30_000, signal });
      if (!res.ok) throw await failureFrom(res, this.id);
      return resolveEndpoint((await res.json()) as { named_endpoints?: Record<string, InfoEndpoint> }, this.id);
    })().catch((err) => {
      this.endpoint = null;
      throw err;
    });
    return this.endpoint;
  }

  async submit(input: SubmitInput, signal: AbortSignal): Promise<ProviderJob> {
    const ep = await this.resolve(signal);
    const r = input.step.request as unknown as MossImageRequest;
    const body = callBody(ep, r);
    const res = await request(`${this.base}/gradio_api/call/v2/${ep.name}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(body),
      vendor: this.id,
      timeoutMs: 60_000,
      signal,
    });
    if (!res.ok) {
      // An endpoint that went away mid-session: read the description again next time.
      if (res.status === 404) this.endpoint = null;
      throw await failureFrom(res, this.id);
    }
    const { event_id } = (await res.json()) as { event_id?: string };
    if (!event_id) throw new DxError("vendor.failed", { vendor: this.id, reason: "no-event-id" });
    return { providerId: this.id, jobId: event_id, requestKey: input.requestKey, state: "accepted", outputs: [], actual: null, receiptId: null, failure: null, facts: { seed: r.seed, width: r.width, height: r.height, steps: r.steps, endpoint: ep.name } };
  }

  /** Reads the event stream until `complete` or `error`, up to waitMs. */
  async lookup(input: { requestKey: string; jobId: string; waitMs?: number }, signal?: AbortSignal): Promise<ProviderJob> {
    const ep = await this.resolve(signal);
    const res = await request(`${this.base}/gradio_api/call/${ep.name}/${encodeURIComponent(input.jobId)}`, {
      method: "GET",
      headers: this.headers(),
      vendor: this.id,
      timeoutMs: input.waitMs ?? 300_000,
      signal,
    });
    if (!res.ok) throw await failureFrom(res, this.id);
    const text = await res.text();
    return this.parseStream(input.requestKey, input.jobId, text);
  }

  parseStream(requestKey: string, jobId: string, text: string): ProviderJob {
    const base = { providerId: this.id, jobId, requestKey, receiptId: null, actual: null, facts: {} as Record<string, unknown> };
    const events = [...text.matchAll(/event:\s*(\w+)\s*\ndata:\s*(.*)/g)].map((m) => ({ event: m[1]!, data: m[2]! }));
    const last = events.filter((e) => e.event === "complete" || e.event === "error").at(-1);
    if (!last) return { ...base, state: "running", outputs: [], failure: null };
    if (last.event === "error") {
      // The Space sends either a string or {error, title, duration, visible}
      // (e.g. title "ZeroGPU quota exceeded", seen live on 2026-10-17).
      let message = "";
      try {
        const parsed = JSON.parse(last.data) as unknown;
        if (parsed && typeof parsed === "object") {
          const o = parsed as { error?: unknown; title?: unknown };
          message = [o.title, o.error].filter((x) => typeof x === "string" && x).join(": ") || JSON.stringify(parsed);
        } else message = String(parsed ?? "");
      } catch {
        message = last.data;
      }
      const busy = /quota|queue|gpu|exceeded|too many|busy|timeout/i.test(message) || message === "" || message === "null";
      return {
        ...base,
        state: "failed",
        outputs: [],
        failure: new DxError(busy ? "vendor.busy" : "vendor.failed", { vendor: this.id, message: message.slice(0, 300) }, busy ? ["settings.keys", "retry"] : []).failure,
      };
    }
    const data = JSON.parse(last.data) as [Array<{ image?: { url?: string; mime_type?: string } }>, string?];
    const url = data[0]?.[0]?.image?.url;
    if (!url) return { ...base, state: "failed", outputs: [], failure: new DxError("output.empty", { vendor: this.id }).failure };
    const status = String(data[1] ?? "");
    const seed = status.match(/seed\s+(\d+)/)?.[1];
    const seconds = status.match(/([\d.]+)s\b/)?.[1];
    return {
      ...base,
      state: "succeeded",
      outputs: [{ url, role: "primary", mediaType: "image", expiresAt: null }],
      actual: micros(0),
      receiptId: jobId,
      failure: null,
      facts: { seed: seed ? Number(seed) : null, gpuSeconds: seconds ? Number(seconds) : null, status: status.slice(0, 200) },
    };
  }

  async cancel(input: { requestKey: string; jobId: string }): Promise<ProviderJob> {
    // The Space has no cancel; the job finishes and its output is kept as a candidate.
    return { providerId: this.id, jobId: input.jobId, requestKey: input.requestKey, state: "unknown", outputs: [], actual: null, receiptId: null, failure: null, facts: {} };
  }
}
