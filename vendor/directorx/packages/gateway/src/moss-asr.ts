import { DxError, micros, type AudioValue, type L10n, type ReadingGuideValue, type VideoValue } from "@dx/contracts";
import type { AssetLookup, PlannedStep, PricedStep } from "@dx/flow";
import { baseJob, blobOf, getTask, MOSI_BASE, mosiJson, taskFailure, type MosiTask } from "./mosi";
import { MOSS_ASR } from "./pricebook";
import type { Credentials, ProviderCapabilities, ProviderJob, ProviderPort, SubmitInput } from "./ports";

/**
 * MOSS-Transcribe through MOSI's Moss API, as an asynchronous task (seen live 2026-10-17):
 *   POST {base}/v1/audio/transcriptions   multipart {model, file, async: true, diarize?, keyterms?}
 *   GET  {base}/v1/audio/tasks/{id}       {status, text, duration, segments: [{start, end, text, speaker}], usage}
 * Diarize Pro tells speakers apart (S01, S02…), times each segment and takes up to 20 key terms; Transcribe 1.0
 * returns the text alone. The node's output format rides on the job id, so a restart can still format it.
 */

const ADAPTER_VERSION = "mosi-asr/1.0";
const L = (en: string, zh: string): L10n => ({ en, zh });
const FORMAT_WORDS: Record<string, L10n> = { plain: L("transcript", "全文"), speakers: L("lines by speaker", "按说话人分行"), srt: L("captions (SRT)", "字幕（SRT）") };

export interface TranscribeRequest {
  kind: "transcribe";
  model: string;
  modelKey: "pro" | "standard";
  format: "plain" | "speakers" | "srt";
  keyterms: string[];
  mediaHash: string;
  mediaKind: "audio" | "video";
  seconds: number | null;
}

export function parseKeyterms(raw: string): string[] {
  return [...new Set(raw.split(/[,，、;；\n]/).map((t) => t.trim()).filter(Boolean))];
}

export function priceMossTranscribe(step: PlannedStep, assets: AssetLookup): Omit<PricedStep, keyof PlannedStep> {
  const p = step.params;
  const audio = (step.inputs["audio"] ?? []).filter((i): i is AudioValue => i.type === "Audio");
  const video = (step.inputs["video"] ?? []).filter((i): i is VideoValue => i.type === "Video");
  if (!audio.length && !video.length) throw new DxError("input.invalid", { reason: "needs-sound" });
  if (audio.length && video.length) throw new DxError("input.invalid", { reason: "one-source" });
  const media = audio[0] ?? video[0]!;
  const format = (["plain", "speakers", "srt"].includes(String(p["format"])) ? p["format"] : "plain") as TranscribeRequest["format"];
  const modelKey = p["model"] === "standard" ? "standard" : "pro";
  if (modelKey === "standard" && format !== "plain") throw new DxError("input.invalid", { reason: "needs-pro" });
  const typed = parseKeyterms(String(p["keyterms"] ?? ""));
  if (typed.length > 20) throw new DxError("input.invalid", { reason: "too-many-keyterms", count: typed.length, max: 20 });
  const long = typed.find((k) => Array.from(k).length > 30);
  if (long) throw new DxError("input.invalid", { reason: "keyterm-too-long", term: long.slice(0, 40), max: 30 });
  // A wired reading guide's words (names, brands, rare terms) help the transcript spell them; numbers do not.
  const fromGuide = (step.inputs["reading"] ?? [])
    .filter((i): i is ReadingGuideValue => i.type === "ReadingGuide")
    .flatMap((g) => g.rules.map((r) => r.write.trim()))
    .filter((w) => w && Array.from(w).length <= 30 && /[\p{L}]/u.test(w) && !/^[¥￥$€£]?[\d.,:\s-]+[元%]?$/.test(w));
  const keyterms = [...new Set([...typed, ...fromGuide])].slice(0, 20);
  const guideTerms = keyterms.length - typed.length;
  const notes: L10n[] = [L("The sound is uploaded to MOSI's Moss API.", "音频将上传至 MOSI 的 Moss API。")];
  if (modelKey === "standard" && keyterms.length) notes.push(L("Key terms need Diarize Pro; Transcribe 1.0 ignores them.", "关键词需要 Diarize Pro；Transcribe 1.0 会忽略它们。"));
  else if (guideTerms > 0) notes.push(L(`${guideTerms} key term${guideTerms === 1 ? "" : "s"} from the reading guide.`, `${guideTerms} 个关键词来自读法表。`));
  const meta = assets(media.assetHash);
  if (meta && meta.sizeBytes > MOSS_ASR.maxBytes) throw new DxError("input.invalid", { reason: "file-too-large", maxMb: 512 });
  const us = meta?.durationUs ?? media.durationUs ?? null;
  const seconds = us ? us / 1e6 : null;
  if (!seconds) notes.push(L("Its length is known only once it exists; priced up to an hour, billed by the real length.", "长度要等音频生成后才知道；按最多一小时预留，按实际时长计费。"));
  // A sound made earlier in this run has only a target length (a voice-over fitted to 5 s comes back 5.04 s):
  // the maximum keeps headroom, so the step is not refused for a fraction of a second.
  const maxSeconds = seconds === null ? MOSS_ASR.unknownSeconds : meta ? seconds : seconds * 1.25 + 5;
  const rate = MOSS_ASR.microsPerSecond[modelKey]!;
  const req: TranscribeRequest = { kind: "transcribe", model: MOSS_ASR.models[modelKey]!, modelKey, format, keyterms: modelKey === "pro" ? keyterms : [], mediaHash: media.assetHash, mediaKind: audio.length ? "audio" : "video", seconds };
  return {
    capability: "speech.transcribe",
    provider: MOSS_ASR.provider,
    model: req.model,
    estimate: micros(Math.ceil((seconds ?? 60) * rate)),
    maximum: micros(Math.ceil(maxSeconds * rate)),
    notes,
    summary: L(
      `${modelKey === "pro" ? "Diarize Pro" : "Transcribe 1.0"} · ${FORMAT_WORDS[format]!.en} · ${seconds ? `${Math.round(seconds)} s` : "length known at run time"}`,
      `${modelKey === "pro" ? "Diarize Pro" : "Transcribe 1.0"} · ${FORMAT_WORDS[format]!.zh} · ${seconds ? `${Math.round(seconds)} 秒` : "时长运行时确定"}`,
    ),
    request: req as unknown as Record<string, unknown>,
  };
}

function stamp(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`;
}

/** The node's text from a finished task: the transcript, "S01: words" turns (merged), or SRT captions. */
export function formatTranscript(t: Pick<MosiTask, "text" | "segments" | "duration">, format: TranscribeRequest["format"]): string {
  const segments = (t.segments ?? []).filter((s) => (s.text ?? "").trim());
  const text = (t.text ?? "").trim() || segments.map((s) => s.text!.trim()).join(" ");
  if (format === "plain" || !segments.length) {
    if (format !== "srt") return text;
    return text ? `1\n${stamp(0)} --> ${stamp(t.duration ?? 0)}\n${text}\n` : "";
  }
  if (format === "speakers") {
    const turns: Array<{ speaker: string; text: string }> = [];
    for (const s of segments) {
      const speaker = s.speaker || "S01";
      const last = turns[turns.length - 1];
      if (last && last.speaker === speaker) last.text += /[　-鿿]$/.test(last.text) ? s.text!.trim() : ` ${s.text!.trim()}`;
      else turns.push({ speaker, text: s.text!.trim() });
    }
    return turns.map((x) => `${x.speaker}: ${x.text}`).join("\n");
  }
  return segments.map((s, i) => `${i + 1}\n${stamp(s.start ?? 0)} --> ${stamp(s.end ?? s.start ?? 0)}\n${s.text!.trim()}\n`).join("\n");
}

export class MossAsrProvider implements ProviderPort {
  readonly id = "mosi-asr" as const;

  constructor(
    private readonly creds: Credentials,
    private readonly base: string = MOSI_BASE,
  ) {}

  capabilities(): ProviderCapabilities {
    return {
      providerId: this.id,
      adapterVersion: ADAPTER_VERSION,
      capability: "speech.transcribe",
      models: Object.values(MOSS_ASR.models),
      controls: ["diarize", "keyterms", "format"],
      supportsIdempotency: false,
      supportsLookupByRequest: false,
      supportsCancel: false,
      credential: "mosi",
      credentialRequired: true,
    };
  }

  async submit(input: SubmitInput, signal: AbortSignal): Promise<ProviderJob> {
    const r = input.step.request as unknown as TranscribeRequest;
    const media = await input.assets.read(r.mediaHash);
    const form = new FormData();
    form.append("model", r.model);
    form.append("async", "true");
    if (r.modelKey === "pro") form.append("diarize", "true");
    if (r.keyterms.length) form.append("keyterms", JSON.stringify(r.keyterms));
    form.append("file", blobOf(media.bytes, media.mime), `${r.mediaKind}.${extFor(media.mime)}`);
    const t = await mosiJson<MosiTask>(this.base, this.creds, this.id, "/v1/audio/transcriptions", { method: "POST", form, timeoutMs: 600_000 }, signal);
    const taskId = t.task_id ?? t.id;
    if (!taskId) throw new DxError("vendor.failed", { vendor: this.id, reason: "no-task-id" });
    return { ...baseJob(this.id, input.requestKey, `${taskId}|${r.format}|${r.modelKey}`), state: "accepted", facts: { model: r.model, format: r.format, keyterms: r.keyterms.length } };
  }

  async lookup(input: { requestKey: string; jobId: string }, signal?: AbortSignal): Promise<ProviderJob> {
    const [taskId, format = "plain", modelKey = "pro"] = input.jobId.split("|");
    return this.parseTask(input.requestKey, input.jobId, await getTask(this.base, this.creds, this.id, taskId!, signal), format as TranscribeRequest["format"], modelKey);
  }

  parseTask(requestKey: string, jobId: string, t: MosiTask, format: TranscribeRequest["format"], modelKey: string): ProviderJob {
    const base = baseJob(this.id, requestKey, jobId);
    switch (String(t.status ?? "").toUpperCase()) {
      case "PENDING":
        return { ...base, state: "accepted" };
      case "FAILED":
        return { ...base, state: "failed", actual: micros(0), failure: taskFailure(this.id, t.error) };
      case "SUCCESS": {
        const text = formatTranscript(t, format);
        if (!text.trim()) return { ...base, state: "failed", actual: micros(0), failure: new DxError("output.empty", { vendor: this.id, reason: "no-speech" }).failure };
        const seconds = typeof t.usage?.seconds === "number" ? t.usage.seconds : typeof t.duration === "number" ? t.duration : null;
        const rate = MOSS_ASR.microsPerSecond[modelKey] ?? MOSS_ASR.microsPerSecond["pro"]!;
        return {
          ...base,
          state: "succeeded",
          actual: seconds === null ? null : micros(Math.ceil(seconds * rate)),
          receiptId: jobId.split("|")[0]!,
          facts: { seconds, segments: (t.segments ?? []).length, speakers: [...new Set((t.segments ?? []).map((s) => s.speaker).filter(Boolean))].length },
          result: { text },
        };
      }
      default:
        return { ...base, state: "running" };
    }
  }

  async cancel(input: { requestKey: string; jobId: string }): Promise<ProviderJob> {
    return { ...baseJob(this.id, input.requestKey, input.jobId), state: "unknown" };
  }
}

/** A file name extension the API recognises, from a sniffed MIME type. */
export function extFor(mime: string): string {
  const map: Record<string, string> = {
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/wave": "wav",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/mp4": "m4a",
    "audio/x-m4a": "m4a",
    "audio/flac": "flac",
    "audio/x-flac": "flac",
    "audio/ogg": "ogg",
    "video/mp4": "mp4",
    "video/quicktime": "mov",
    "video/webm": "webm",
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/bmp": "bmp",
    "image/tiff": "tiff",
  };
  return map[mime] ?? "bin";
}
