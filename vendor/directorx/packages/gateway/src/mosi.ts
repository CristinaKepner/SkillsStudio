import { DxError, micros, type Failure, type Money } from "@dx/contracts";
import { failureFrom, request } from "./http";
import type { Credentials, ProviderId, ProviderJob } from "./ports";

/**
 * What every Moss API adapter shares: the Bearer key, uploads to
 * `/v1/files`, and the audio task endpoint that speech, dialogue and transcription tasks all report on.
 */

export const MOSI_BASE = "https://api.mosi.cn";

export function mosiKey(creds: Credentials, provider: string): string {
  const key = creds.get("mosi");
  if (!key) throw new DxError("credentials.missing", { provider }, ["settings.keys"]);
  return key;
}

export async function mosiJson<T>(
  base: string,
  creds: Credentials,
  provider: ProviderId,
  path: string,
  init: { method: "GET" | "POST"; body?: unknown; form?: FormData; timeoutMs?: number },
  signal?: AbortSignal,
): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${mosiKey(creds, provider)}` };
  let body: BodyInit | undefined;
  if (init.form) body = init.form;
  else if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  const res = await request(`${base}${path}`, { method: init.method, headers, body, vendor: provider, timeoutMs: init.timeoutMs ?? 60_000, signal });
  if (!res.ok) throw await failureFrom(res, provider);
  return (await res.json()) as T;
}

/** A file part for a multipart body (copied, so its buffer is a plain ArrayBuffer). */
export function blobOf(bytes: Uint8Array, mime: string): Blob {
  return new Blob([new Uint8Array(bytes)], { type: mime });
}

/** Upload bytes for later calls (`purpose`: audio, image or video); returns the file id. */
export async function mosiUpload(base: string, creds: Credentials, provider: ProviderId, file: { bytes: Uint8Array; mime: string; name: string }, purpose: "audio" | "image" | "video", signal?: AbortSignal): Promise<string> {
  const form = new FormData();
  form.append("purpose", purpose);
  form.append("file", blobOf(file.bytes, file.mime), file.name);
  const r = await mosiJson<{ id?: string; status?: string }>(base, creds, provider, "/v1/files", { method: "POST", form, timeoutMs: 300_000 }, signal);
  if (!r.id) throw new DxError("vendor.failed", { vendor: provider, reason: "no-file-id" });
  if (r.status === "failed") throw new DxError("vendor.failed", { vendor: provider, reason: "upload-failed" });
  return r.id;
}

export interface MosiTask {
  id?: string;
  task_id?: string;
  object?: string;
  status?: string;
  model_id?: string;
  url?: string;
  response_format?: string;
  content_type?: string;
  text?: string;
  duration?: number;
  segments?: Array<{ start?: number; end?: number; text?: string; speaker?: string }>;
  usage?: { input_characters?: number; seconds?: number; total_tokens?: number };
  error?: { code?: string; message?: string } | string | null;
}

export function getTask(base: string, creds: Credentials, provider: ProviderId, taskId: string, signal?: AbortSignal): Promise<MosiTask> {
  return mosiJson<MosiTask>(base, creds, provider, `/v1/audio/tasks/${encodeURIComponent(taskId)}`, { method: "GET", timeoutMs: 30_000 }, signal);
}

/** A failed task's failure: a refusal, a missing voice, or the vendor's own words. Failed tasks are not charged. */
export function taskFailure(provider: ProviderId, error: MosiTask["error"]): Failure {
  const e = typeof error === "object" && error ? error : { message: typeof error === "string" ? error : "" };
  const message = String(e.message ?? "").slice(0, 300);
  if (/safety|guardrail|sensitive|policy|moderation/i.test(`${e.code ?? ""} ${message}`))
    return new DxError("vendor.refused", { vendor: provider, vendorCode: e.code ?? "", message }).failure;
  if (e.code === "voice_not_found") return new DxError("input.invalid", { reason: "voice-not-found", vendor: provider }).failure;
  return new DxError("vendor.failed", { vendor: provider, vendorCode: e.code ?? "", message }).failure;
}

/** When a signed result link stops working, from its `Expires` query parameter (Unix seconds). */
export function signedExpiry(url: string): string | null {
  try {
    const v = Number(new URL(url).searchParams.get("Expires"));
    return Number.isFinite(v) && v > 0 ? new Date(v * 1000).toISOString() : null;
  } catch {
    return null;
  }
}

export function baseJob(provider: ProviderId, requestKey: string, jobId: string): Omit<ProviderJob, "state"> {
  return { providerId: provider, jobId, requestKey, outputs: [], actual: null, receiptId: null, failure: null, facts: {} };
}

export const free: Money = micros(0);

/** Lines of text by code point, the way the Moss API counts characters. */
export function charCount(text: string): number {
  return Array.from(text).length;
}
