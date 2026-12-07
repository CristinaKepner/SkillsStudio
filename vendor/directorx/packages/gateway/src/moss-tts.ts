import { DEFAULT_VOICE_ID, DxError, micros, parseMarked, type L10n, type LineValue, type ReadingGuideValue, type TextValue, type VoiceProfileValue } from "@dx/contracts";
import { wiredSeconds, type AssetLookup, type InputItem, type PlannedStep, type PricedStep } from "@dx/flow";
import { failureFrom, request } from "./http";
import { baseJob, blobOf, charCount, getTask, MOSI_BASE, mosiJson, mosiKey, signedExpiry, taskFailure, type MosiTask } from "./mosi";
import { MOSS_ASR, MOSS_SPEECH, MOSS_TTS } from "./pricebook";
import type { Credentials, LookupInput, ProviderCapabilities, ProviderJob, ProviderPort, SubmitInput } from "./ports";
import { deliveryTakes, voiceDelivered, type Made } from "./delivery";
import { decode, encode } from "./dsp";
import { applyReading, type DeliveryPlan, type ReadingGuideLike, type ReadingTarget, type ReadLine } from "./reading";
import { lineCoverage, missingLines, speakable } from "./script-check";
import { capPauses, joinWav, parseWav, splitAtPauses, trimSilence, wavSeconds, type Wav } from "./wav";

/**
 * MOSS-TTS and MOSS-TTSD through MOSI's Moss API. One asynchronous
 * task per voice-over or dialogue, polled on the shared task endpoint:
 *   POST {base}/v1/audio/speech            {model, input, voice_id, async: true, …}
 *   POST {base}/v1/audio/speech/speakers   {model, speakers: [{id, voice_id}], segments: [{speaker, text}], async: true}
 *   GET  {base}/v1/audio/tasks/{id}        {status: PENDING | PROCESSING | SUCCESS | FAILED, url, usage, error}
 * Asynchronous tasks answer with WAV (48 kHz stereo) behind a signed link that expires (about 66 h); the
 * executor downloads it at once. Both bill ¥2 per 10,000 characters of the words spoken; failed tasks are free.
 *
 * A dialogue voiced together is checked before it lands: the take is transcribed (Transcribe 1.0) and matched
 * with the script line by line. MOSS-TTSD stops at a time budget set by the script's length, so slow voices lose
 * the last lines; a take with lines missing is voiced again line by line on MOSS-TTS in the same voices. A
 * dialogue can also be voiced line by line from the start. Lines voiced one by one are each heard back and voiced
 * once more when the words came out wrong (rare: one line in about seventy, live), then trimmed and joined.
 *
 * Delivery marks (stress, light, drawn out, run together, slower, faster) are made on the take (delivery.ts): a
 * line carrying them is voiced as written and once more with markers, edited, and heard back like a dialogue line.
 * MOSS-TTSD cannot take them, so a dialogue with delivery marks is voiced line by line.
 */

const ADAPTER_VERSION = "mosi-tts/1.3";
const L = (en: string, zh: string): L10n => ({ en, zh });

export interface MossTtsRequest {
  kind?: "speech";
  model: string;
  input: string;
  voiceId: string;
  /** API language name ("Chinese"), or null to let the model detect it. */
  language: string | null;
  /** Target length in seconds (expected_duration_sec), or null for the voice's own pace. */
  seconds: number | null;
  characters: number;
  /** Delivery marks to make on the take; it is then heard back on `checkModel` against `expect`. */
  delivery?: DeliveryPlan | null;
  expect?: string;
  checkModel?: string;
}

export interface MossDialogueRequest {
  kind: "dialogue";
  model: string;
  /** Together: MOSS-TTSD in one take, checked; lines: MOSS-TTS one line at a time, joined. */
  voicing: "together" | "lines";
  lineModel: string;
  checkModel: string;
  speakers: Array<{ id: "A" | "B"; name: string; voiceId: string }>;
  /**
   * `text` is what the model is sent; `expect`, what a transcript of the line should show (marks resolved);
   * `lineText`, the line as MOSS-TTS would be sent it if the take has to be voiced again line by line.
   */
  segments: Array<{ speaker: "A" | "B"; text: string; expect?: string; lineText?: string; delivery?: DeliveryPlan | null; longestPause?: number }>;
  /** Line by line: each speaker's lines voiced in one take and cut apart; a speaker with one line is voiced alone. */
  groups?: SpeakerGroup[];
  characters: number;
}

/**
 * One speaker's lines in one take on MOSS-TTS, a pause after each long enough to cut at (MOSS_SPEECH.groupPause):
 * MOSS-TTS samples a voice afresh on every call and takes no seed or reference audio, so lines voiced one by one
 * drift from each other; voiced together, they stay one voice.
 */
export interface SpeakerGroup {
  speaker: "A" | "B";
  /** The lines it voices (0-based), in order. */
  lines: number[];
  /** What MOSS-TTS is sent: the lines as it takes them, joined by the pause. */
  text: string;
  /** What each line should sound like, for the check. */
  expect: string[];
  delivery?: DeliveryPlan | null;
  /** The pause after each line, in seconds. */
  pause: number;
}

interface VoicedLines {
  bytes: Uint8Array;
  /** Speakers whose lines were voiced in one take: "店员 2, 顾客 2". */
  grouped?: string;
  /** Delivery marks made and missed, line by line (0-based); `why` says what kept each missed one off. */
  made: Array<{ line: number; made: Made[]; missed: string[]; why: string[] }>;
  characters: number;
  /** Seconds transcribed to check the lines. */
  checkSeconds: number;
  seconds: number;
  /** Lines voiced a second time, and lines still not heard as written after that (0-based). */
  again: number[];
  doubtful: number[];
}

export interface VoiceInfo {
  id: string;
  name: string;
  createdAt: number;
}

/** What a take voiced line by line says about itself (line numbers from 1). */
function linesFacts(v: VoicedLines): Record<string, unknown> {
  const made = v.made.flatMap((l) => l.made.map((m) => markWords(m.kind, m.text)));
  const missed = v.made.flatMap((l) => l.missed);
  const why = v.made.flatMap((l) => l.why);
  return {
    characters: v.characters,
    seconds: v.seconds,
    linesChecked: true,
    ...(v.grouped ? { grouped: v.grouped } : {}),
    ...(v.again.length ? { again: v.again.map((i) => i + 1).join(", ") } : {}),
    ...(v.doubtful.length ? { doubtful: v.doubtful.map((i) => i + 1).join(", ") } : {}),
    ...(made.length ? { delivery: made.join(" · ") } : {}),
    ...(missed.length ? { deliveryMissed: missed.join(" · "), deliveryWhy: why.join(" · ") } : {}),
  };
}

const MARK_WORDS: Record<Made["kind"], string> = { stress: "stressed", light: "light", long: "held", together: "run together", slow: "slower", fast: "faster" };

function markWords(kind: Made["kind"], text: string): string {
  return `${MARK_WORDS[kind]} “${text.length > 14 ? `${text.slice(0, 13)}…` : text}”`;
}

/** Characters as the API counts them (usage.input_characters): code points, punctuation included. */
export const ttsCharacters = charCount;

/** The words wired in: Line nodes with their marks, or plain text (converted to a line on the way in). */
function wiredTexts(items: InputItem[] | undefined): { texts: string[]; pending: boolean } {
  const texts = (items ?? []).filter((i): i is LineValue | TextValue => i.type === "Line" || i.type === "Text");
  return { texts: texts.map((t) => t.text.trim()).filter(Boolean), pending: texts.some((t) => t.pending) };
}


function wiredVoice(items: InputItem[] | undefined): VoiceProfileValue | null {
  return ((items ?? []).find((i) => i.type === "VoiceProfile") as VoiceProfileValue | undefined) ?? null;
}

/** The reading guides wired into a step (ref.reading). */
export function wiredGuides(items: InputItem[] | undefined): ReadingGuideLike[] {
  return (items ?? []).filter((i): i is ReadingGuideValue => i.type === "ReadingGuide").map((g) => ({ rules: g.rules, numbers: g.numbers }));
}

const MODEL_WORDS: Record<ReadingTarget, string> = { flash: "MOSS-TTS 1.5 Flash", pro: "MOSS-TTS 1.0 Pro", ttsd: "MOSS-TTSD" };

/** What the person should know about how the lines will be read: readings applied, marks approximated, bad marks. */
export function readingNotes(lines: ReadLine[], target: ReadingTarget): L10n[] {
  const notes: L10n[] = [];
  const applied = lines.flatMap((l) => l.applied).filter((a) => a.how === "pinyin" || a.how === "say" || a.how === "number");
  if (applied.length) {
    const shown = [...new Map(applied.map((a) => [`${a.write}→${a.read}`, a])).values()];
    const list = shown.slice(0, 4).map((a) => `${a.write} → ${a.read}`).join(", ") + (shown.length > 4 ? ", …" : "");
    notes.push(L(`Read as marked (${applied.length}): ${list}.`, `按标注朗读（${applied.length} 处）：${list}。`));
  }
  const approx = new Set(lines.flatMap((l) => l.approximated));
  if (approx.has("pause") && target !== "flash")
    notes.push(L(`${MODEL_WORDS[target]} does not take pause marks: they become a comma or an ellipsis.`, `${MODEL_WORDS[target]} 不支持停顿标记：会改成逗号或省略号。`));
  const problems = lines.flatMap((l) => l.problems);
  if (problems.length) notes.push(L(`A mark could not be read and is spoken as written: ${problems[0]}.`, `有标记无法识别，会按原文读出：${problems[0]}。`));
  return notes;
}

const KIND_ZH: Record<Made["kind"], string> = { stress: "重读", light: "轻读", long: "拖长", together: "连读", slow: "放慢", fast: "加快" };

/** What the person should know about the delivery marks: which are made, and how. */
export function deliveryNotes(lines: ReadLine[], seconds: number | null = null): L10n[] {
  const plans = lines.flatMap((l) => (l.delivery ? [{ plan: l.delivery, input: l.input }] : []));
  if (!plans.length) return [];
  const spans = plans.flatMap((p) => p.plan.spans);
  const list = spans.slice(0, 4);
  const more = spans.length > 4 ? ", …" : "";
  const notes = [
    L(
      `Delivery marks (${spans.length}): ${list.map((s) => markWords(s.kind, s.text)).join(", ")}${more}. No Moss API voice takes them, so they are made on the take: each marked line is voiced as written and once more with short pauses at the marks' edges to find the words, then the words are reshaped (pitch kept) and the line is heard back on MOSS-Transcribe.`,
      `语气标注（${spans.length} 处）：${list.map((s) => `${KIND_ZH[s.kind]}“${s.text.length > 14 ? `${s.text.slice(0, 13)}…` : s.text}”`).join("，")}${more}。Moss API 的语音不支持这些标注，所以在生成的音频上制作：每句先按原文生成，再生成一次在标注边缘带短停顿的版本以定位词语，然后调整这些词（音高不变），最后用 MOSS-Transcribe 听写核对。`,
    ),
  ];
  const ignored = plans.flatMap((p) => deliveryTakes(p.plan, p.input, seconds).ignored);
  if (ignored.length)
    notes.push(L("The line has a length to fit, which sets its pace: slower or faster over the whole line is left out.", "这句台词指定了时长，语速由时长决定：整句放慢或加快的标注不会生效。"));
  return notes;
}

/** Characters billed to voice a line with delivery marks once: the line, the take with markers, the take at a pace. */
function deliveryChars(r: ReadLine, seconds: number | null): number {
  if (!r.delivery) return charCount(r.input);
  const t = deliveryTakes(r.delivery, r.input, seconds);
  return charCount(r.input) * (t.pace ? 2 : 1) + (t.markers ? charCount(r.delivery.located) : 0);
}

export function priceMossTts(step: PlannedStep, _assets: AssetLookup): Omit<PricedStep, keyof PlannedStep> {
  const p = step.params;
  const wired = wiredTexts(step.inputs["line"]);
  const line = [...wired.texts, String(p["line"] ?? "").trim()].filter(Boolean).join("\n");
  if (!line && !wired.pending) throw new DxError("input.invalid", { reason: "needs-line" });
  const model = String(p["model"] ?? "moss-tts-1.5-flash");
  const info = MOSS_TTS.models[model];
  if (!info) throw new DxError("input.invalid", { reason: "bad-parameter", parameter: "model", issue: model });
  // Marks and a wired reading guide decide what the model is sent, and the characters billed are those.
  const target: ReadingTarget = info.pauses ? "flash" : "pro";
  const read = applyReading(line, wiredGuides(step.inputs["reading"]), target);
  const input = read.input;
  const characters = ttsCharacters(input);
  if (characters > MOSS_TTS.maxChars) throw new DxError("input.invalid", { reason: "line-too-long", characters, max: MOSS_TTS.maxChars });
  const voice = wiredVoice(step.inputs["voice"]);
  const voiceId = voice?.voiceId ?? (String(p["voice"] ?? "").trim() || DEFAULT_VOICE_ID);
  const fitted = wiredSeconds(step.inputs["duration"]);
  const seconds = fitted ?? (Number(p["duration"] ?? 0) > 0 ? Number(p["duration"]) : null);
  const language = info.language && typeof p["language"] === "string" && p["language"] !== "auto" ? p["language"] : null;
  const notes: L10n[] = [L("The line is sent to MOSI's Moss API.", "台词将发送至 MOSI 的 Moss API。")];
  if (voice) notes.push(L(`Spoken in the wired voice “${voice.name || "voice"}”.`, `使用连接的音色“${voice.name || "音色"}”。`));
  if (fitted !== null) notes.push(L(`Fitted to the wired length, ${fitted} s.`, `按连接的时长 ${fitted} 秒生成。`));
  notes.push(...readingNotes([read], target));
  notes.push(...deliveryNotes([read], seconds));
  // Words still to be written by an earlier step: priced up to the per-run limit, billed at what is spoken.
  let estimate = micros((wired.pending ? characters + 200 : characters) * MOSS_TTS.microsPerChar);
  let maximum = micros((wired.pending ? MOSS_TTS.maxChars : characters) * MOSS_TTS.microsPerChar);
  if (read.delivery && !wired.pending) {
    // Voiced and heard back; at worst all of it twice.
    const once = deliveryChars(read, seconds) * MOSS_TTS.microsPerChar + Math.ceil((Array.from(speakable(read.expect)).length * MOSS_SPEECH.checkSecondsPerChar + MOSS_SPEECH.checkSecondsExtra) * MOSS_ASR.microsPerSecond["standard"]!);
    estimate = micros(once);
    maximum = micros(once * MOSS_SPEECH.lineAttempts);
  }
  if (wired.pending) notes.push(L("Part of the line comes from a node that runs first; it is priced up to 5,000 characters and billed at its real length.", "部分台词来自先运行的节点；按最多 5,000 字预留，按实际字数计费。"));
  const req: MossTtsRequest = {
    kind: "speech",
    model,
    input,
    voiceId,
    language,
    seconds,
    characters,
    ...(read.delivery ? { delivery: read.delivery, expect: read.expect, checkModel: MOSS_SPEECH.checkModel } : {}),
  };
  return {
    capability: "speech.generate",
    provider: MOSS_TTS.provider,
    model,
    estimate,
    maximum,
    notes,
    summary: L(
      `${info.label} · ${wired.pending ? "length known at run time" : `${characters} characters`} · ${seconds ? `fitted to ${seconds} s` : "natural length"}${read.delivery ? ` · ${read.delivery.spans.length} delivery mark${read.delivery.spans.length > 1 ? "s" : ""}` : ""}`,
      `${info.label} · ${wired.pending ? "字数运行时确定" : `${characters} 字`} · ${seconds ? `时长 ${seconds} 秒` : "自然时长"}${read.delivery ? ` · ${read.delivery.spans.length} 处语气标注` : ""}`,
    ),
    request: req as unknown as Record<string, unknown>,
  };
}

/**
 * A dialogue script as turns: a Markdown table (a Table node wired in: speaker and line columns, found by
 * their header or taken as the first two), or one turn per line, "Name: words". A line without a name
 * continues the turn before it.
 */
export function parseScript(text: string): Array<{ speaker: string; text: string }> {
  const out: Array<{ speaker: string; text: string }> = [];
  let cols: { speaker: number; line: number } | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("|")) {
      const cells = line
        .replace(/^\||\|$/g, "")
        .split(/(?<!\\)\|/)
        .map((c) => c.replace(/\\\|/g, "|").trim());
      if (cells.every((c) => /^:?-{3,}:?$/.test(c))) continue;
      if (!cols) {
        const find = (re: RegExp) => cells.findIndex((c) => re.test(c));
        const speaker = find(/^(speaker|role|name|character|who|说话人|角色|人物|名字|发言人)$/i);
        const words = find(/^(line|lines|text|words|dialogue|台词|内容|对白|文本|话)$/i);
        cols = { speaker: speaker >= 0 ? speaker : 0, line: words >= 0 ? words : 1 };
        if (speaker >= 0 || words >= 0) continue;
      }
      const speaker = cells[cols.speaker] ?? "";
      const words = cells[cols.line] ?? "";
      if (speaker && words) out.push({ speaker, text: words });
      continue;
    }
    const m = line.match(/^([^:：]{1,24})[:：]\s*(.+)$/);
    if (m) out.push({ speaker: m[1]!.trim(), text: m[2]!.trim() });
    else if (out.length) {
      const last = out[out.length - 1]!;
      last.text += /[　-鿿]$/.test(last.text) ? line : ` ${line}`;
    }
  }
  return out.filter((t) => t.text);
}

/**
 * A transcript's speaker labels (S01, S02…) for a two-person conversation: diarization can split one person in
 * two. A third label whose turns only ever sit next to one of the two main speakers is the other one. Returns
 * the labels to merge (S03 → S01), or null when that is not clear.
 */
export function mergeSplitSpeakers(turns: Array<{ speaker: string; text: string }>): Map<string, string> | null {
  const names = [...new Set(turns.map((t) => t.speaker))];
  if (names.length <= 2 || !names.every((n) => /^S\d{2,3}$/.test(n))) return null;
  const weight = new Map<string, number>();
  for (const t of turns) weight.set(t.speaker, (weight.get(t.speaker) ?? 0) + charCount(t.text));
  const [a, b] = [...names].sort((x, y) => weight.get(y)! - weight.get(x)! || names.indexOf(x) - names.indexOf(y));
  const merged = new Map<string, string>();
  for (const extra of names.filter((n) => n !== a && n !== b)) {
    const beside = new Set<string>();
    turns.forEach((t, i) => {
      if (t.speaker !== extra) return;
      for (const n of [turns[i - 1]?.speaker, turns[i + 1]?.speaker]) if (n && (n === a || n === b)) beside.add(n);
    });
    if (beside.size !== 1) return null;
    merged.set(extra, beside.has(a!) ? b! : a!);
  }
  return merged;
}

export function priceMossDialogue(step: PlannedStep, _assets: AssetLookup): Omit<PricedStep, keyof PlannedStep> {
  const p = step.params;
  const wired = wiredTexts(step.inputs["script"]);
  const script = [...wired.texts, String(p["script"] ?? "").trim()].filter(Boolean).join("\n");
  let turns = parseScript(script);
  if (!turns.length && !wired.pending) throw new DxError("input.invalid", { reason: "needs-script" });
  const merged = mergeSplitSpeakers(turns);
  if (merged?.size) turns = turns.map((t) => ({ ...t, speaker: merged.get(t.speaker) ?? t.speaker }));
  const names = [...new Set(turns.map((t) => t.speaker))];
  if (names.length > 2) throw new DxError("input.invalid", { reason: "too-many-speakers", count: names.length, names: names.slice(0, 6).join(", ") });
  const voiceA = wiredVoice(step.inputs["voice_a"]);
  const voiceB = wiredVoice(step.inputs["voice_b"]);
  const speakers: MossDialogueRequest["speakers"] = [
    { id: "A", name: names[0] ?? "A", voiceId: voiceA?.voiceId ?? (String(p["voice_a"] ?? "").trim() || DEFAULT_VOICE_ID) },
    { id: "B", name: names[1] ?? "B", voiceId: voiceB?.voiceId ?? (String(p["voice_b"] ?? "").trim() || DEFAULT_VOICE_ID) },
  ];
  // Marks and wired reading guides, rendered for MOSS-TTSD and for MOSS-TTS line by line.
  const guides = wiredGuides(step.inputs["reading"]);
  const together = turns.map((t) => applyReading(t.text, guides, "ttsd"));
  const asLines = turns.map((t) => applyReading(t.text, guides, "flash"));
  let voicing: "together" | "lines" = p["voicing"] === "lines" ? "lines" : "together";
  // MOSS-TTSD reads pinyin out as letters and takes no delivery marks: such a script is voiced line by line.
  const forLines = voicing === "together" && together.some((r) => r.pinyin);
  const forDelivery = voicing === "together" && !forLines && asLines.some((r) => r.delivery);
  if (forLines || forDelivery) voicing = "lines";
  const reads = voicing === "lines" ? asLines : together;
  const segments = turns.map((t, i) => {
    const longestPause = Math.max(0, ...parseMarked(t.text).pauses.map((x) => x.seconds));
    return {
      speaker: (t.speaker === names[0] ? "A" : "B") as "A" | "B",
      text: reads[i]!.input,
      expect: reads[i]!.expect,
      ...(voicing === "together" ? { lineText: asLines[i]!.input } : {}),
      ...(voicing === "lines" && asLines[i]!.delivery ? { delivery: asLines[i]!.delivery } : {}),
      ...(longestPause ? { longestPause } : {}),
    };
  });
  const characters = segments.reduce((n, s) => n + charCount(s.text), 0);
  if (characters > MOSS_SPEECH.maxDialogueChars) throw new DxError("input.invalid", { reason: "line-too-long", characters, max: MOSS_SPEECH.maxDialogueChars });
  // Line by line (from the start, or when a take together lost lines), each speaker's lines go in one take.
  const grouped = speakerGroups(turns, names, guides, asLines);
  const inGroup = new Set(grouped.flatMap((g) => g.group.lines));
  const lineChars = grouped.reduce((n, g) => n + deliveryChars(g.read, null), 0) + asLines.reduce((n, r, i) => n + (inGroup.has(i) ? 0 : deliveryChars(r, null)), 0);
  const longest = asLines.reduce((n, r) => Math.max(n, charCount(r.input)), 0);
  if (voicing === "lines" && longest > MOSS_TTS.maxChars) throw new DxError("input.invalid", { reason: "line-too-long", characters: longest, max: MOSS_TTS.maxChars });
  const notes: L10n[] = [L("The script is sent to MOSI's Moss API.", "台本将发送至 MOSI 的 Moss API。")];
  if (forLines)
    notes.push(L("MOSS-TTSD takes no pinyin, so this script is voiced line by line on MOSS-TTS 1.5 Flash, where the marked readings hold.", "MOSS-TTSD 不接受拼音，所以这段台本在 MOSS-TTS 1.5 Flash 上逐句生成，标注的读法才能生效。"));
  if (forDelivery)
    notes.push(L("MOSS-TTSD takes no delivery marks, so this script is voiced line by line on MOSS-TTS 1.5 Flash, where they are made.", "MOSS-TTSD 不支持语气标注，所以这段台本在 MOSS-TTS 1.5 Flash 上逐句生成，标注才能生效。"));
  notes.push(...readingNotes(reads, voicing === "lines" ? "flash" : "ttsd"));
  if (voicing === "lines") notes.push(...deliveryNotes(asLines));
  for (const [from, to] of merged ?? [])
    notes.push(L(`${from} is voiced as ${to}: its turns only answer the other speaker (the transcript split one person in two).`, `${from} 按 ${to} 配音：它的台词都在回应另一位说话人（转写把同一个人分成了两个）。`));
  if (names.length === 2 && speakers[0]!.voiceId === speakers[1]!.voiceId)
    notes.push(L("Both speakers have the same voice; wire or pick another for B.", "两位说话人用的是同一个音色；请为 B 连接或选择另一个音色。"));
  // Words still to be written by an earlier step: priced up to the per-run limit, billed at what is spoken.
  const chars = wired.pending ? MOSS_SPEECH.pendingDialogueChars : characters;
  const linesChars = wired.pending ? MOSS_SPEECH.pendingDialogueChars : lineChars;
  const spoken = wired.pending ? chars : segments.reduce((n, s) => n + Array.from(speakable(s.expect ?? s.text)).length, 0);
  // One check for each take: a speaker's lines together, or a line alone.
  const lineCount = wired.pending ? Math.ceil(chars / 8) : grouped.length + segments.length - inGroup.size;
  const voiced = (n: number) => n * MOSS_TTS.microsPerChar;
  const asr = (seconds: number) => Math.ceil(seconds * MOSS_ASR.microsPerSecond["standard"]!);
  const takeCheck = (letters: number) => asr(letters * MOSS_SPEECH.checkSecondsPerChar + MOSS_SPEECH.checkSecondsExtra);
  // Every line heard back (a second of rounding each), and at worst every line voiced and heard twice.
  const linesOnce = (letters: number, lines: number) => voiced(linesChars) + asr(letters * MOSS_SPEECH.checkSecondsPerChar + lines);
  const linesAtMost = linesOnce(spoken, lineCount) * MOSS_SPEECH.lineAttempts;
  let estimate: number;
  let maximum: number;
  if (voicing === "together") {
    // Voicing it together, checking the take, and at worst voicing it again line by line.
    estimate = voiced(wired.pending ? characters + 300 : characters) + takeCheck(wired.pending ? 300 : spoken);
    maximum = voiced(chars) + takeCheck(spoken) + linesAtMost;
    notes.push(
      L(
        "The take is checked against the script on MOSS-Transcribe. If lines are missing (MOSS-TTSD can run out of time with slow voices), the whole script is voiced again line by line on MOSS-TTS 1.5 Flash in the same voices; the maximum covers both.",
        "生成后会用 MOSS-Transcribe 对照台本核对。若有台词缺失（音色语速慢时 MOSS-TTSD 可能来不及说完），会用同样的音色在 MOSS-TTS 1.5 Flash 上逐句重配整段；最高价已包含这两步。",
      ),
    );
  } else {
    estimate = wired.pending ? voiced(characters + 300) : linesOnce(spoken, lineCount);
    maximum = linesAtMost;
    notes.push(
      grouped.length
        ? L(
            "Each speaker's lines are voiced in one take on MOSS-TTS 1.5 Flash, so a voice stays the same from line to line, then cut apart, heard back on MOSS-Transcribe (voiced once more if the words came out wrong) and joined with short pauses.",
            "每位说话人的台词在 MOSS-TTS 1.5 Flash 上一次生成，同一个音色从头到尾保持一致，再切分成句，用 MOSS-Transcribe 听写核对（字句不对时再生成一次），最后以短暂停顿拼接。",
          )
        : L(
            "Each line is voiced on its own on MOSS-TTS 1.5 Flash, heard back on MOSS-Transcribe and voiced once more if the words came out wrong, then joined with short pauses.",
            "每句台词在 MOSS-TTS 1.5 Flash 上单独生成，用 MOSS-Transcribe 听写核对，字句不对时再生成一次，最后以短暂停顿拼接。",
          ),
    );
  }
  if (wired.pending)
    notes.push(
      L(
        "The script comes from a node that runs first: it is priced up to 5,000 characters and billed at its real length. A longer one is stopped before it is voiced, and can run once it exists.",
        "台本来自先运行的节点：按最多 5,000 字预留，按实际字数计费。超过这个长度会在生成前停下，等台本产生后再运行即可。",
      ),
    );
  const model = voicing === "lines" ? MOSS_SPEECH.lineModel : MOSS_SPEECH.dialogueModel;
  const req: MossDialogueRequest = {
    kind: "dialogue",
    model,
    voicing,
    lineModel: MOSS_SPEECH.lineModel,
    checkModel: MOSS_SPEECH.checkModel,
    speakers,
    segments,
    ...(grouped.length ? { groups: grouped.map((g) => g.group) } : {}),
    characters,
  };
  const how = voicing === "lines" ? L("MOSS-TTS · line by line", "MOSS-TTS · 逐句") : L("MOSS-TTSD · checked", "MOSS-TTSD · 核对");
  return {
    capability: "speech.generate",
    provider: MOSS_TTS.provider,
    model,
    estimate: micros(estimate),
    maximum: micros(maximum),
    notes,
    summary: L(
      `${how.en} · ${turns.length} turns · ${names.join(" & ") || "A & B"} · ${wired.pending ? "length known at run time" : `${characters} characters`}`,
      `${how.zh} · ${turns.length} 句 · ${names.join("与") || "A 与 B"} · ${wired.pending ? "字数运行时确定" : `${characters} 字`}`,
    ),
    request: req as unknown as Record<string, unknown>,
  };
}

/** Each speaker with two lines or more: their lines joined by a pause longer than any the lines ask for, read for 1.5 Flash. */
function speakerGroups(turns: Array<{ speaker: string; text: string }>, names: string[], guides: ReadingGuideLike[], asLines: ReadLine[]): Array<{ group: SpeakerGroup; read: ReadLine }> {
  const out: Array<{ group: SpeakerGroup; read: ReadLine }> = [];
  names.slice(0, 2).forEach((name, k) => {
    const lines = turns.flatMap((t, i) => (t.speaker === name ? [i] : []));
    if (lines.length < 2) return;
    const longest = Math.max(0, ...lines.flatMap((i) => parseMarked(turns[i]!.text).pauses.map((x) => x.seconds)));
    const pause = Math.round(Math.max(MOSS_SPEECH.groupPause, longest + 0.6) * 10) / 10;
    const read = applyReading(lines.map((i) => turns[i]!.text).join(`[pause ${pause}s]`), guides, "flash");
    out.push({ group: { speaker: k === 0 ? "A" : "B", lines, text: read.input, expect: lines.map((i) => asLines[i]!.expect), pause, ...(read.delivery ? { delivery: read.delivery } : {}) }, read });
  });
  return out;
}

export class MossTtsProvider implements ProviderPort {
  readonly id = "mosi-tts" as const;

  constructor(
    private readonly creds: Credentials,
    private readonly base: string = MOSI_BASE,
  ) {}

  capabilities(): ProviderCapabilities {
    return {
      providerId: this.id,
      adapterVersion: ADAPTER_VERSION,
      capability: "speech.generate",
      models: [...Object.keys(MOSS_TTS.models), MOSS_SPEECH.dialogueModel],
      controls: ["voice_id", "language", "expected_duration_sec", "speakers"],
      supportsIdempotency: false,
      supportsLookupByRequest: false,
      supportsCancel: false,
      credential: "mosi",
      credentialRequired: true,
    };
  }

  private headers(): Record<string, string> {
    return { Authorization: `Bearer ${mosiKey(this.creds, this.id)}`, "Content-Type": "application/json" };
  }

  async submit(input: SubmitInput, signal: AbortSignal): Promise<ProviderJob> {
    const r = input.step.request as unknown as MossTtsRequest | MossDialogueRequest;
    const dialogue = r.kind === "dialogue";
    // Line by line finishes inside the call, like voice design: no task to poll.
    if (dialogue && r.voicing === "lines") {
      const jobId = `lines-${input.requestKey}`;
      const lines = await this.voiceLines(r, signal);
      return this.joined(input.requestKey, jobId, lines.bytes, micros(this.linesCost(lines)), {
        voicing: "lines",
        turns: r.segments.length,
        ...linesFacts(lines),
      });
    }
    if (!dialogue && r.delivery) {
      const jobId = `delivery-${input.requestKey}`;
      const v = await this.voiceMarked(r, signal);
      return this.joined(input.requestKey, jobId, v.bytes, micros(this.linesCost(v)), { model: r.model, voice: r.voiceId, seconds: v.seconds, ...linesFacts(v) });
    }
    const path = dialogue ? "/v1/audio/speech/speakers" : "/v1/audio/speech";
    const body = dialogue
      ? {
          model: r.model,
          async: true,
          response_format: "wav",
          speakers: r.speakers.map((s) => ({ id: s.id, voice_id: s.voiceId })),
          segments: r.segments.map((x) => ({ speaker: x.speaker, text: x.text })),
        }
      : {
          model: r.model,
          input: r.input,
          voice_id: r.voiceId,
          response_format: "wav",
          async: true,
          ...(r.language ? { language: r.language } : {}),
          ...(r.seconds ? { expected_duration_sec: r.seconds } : {}),
        };
    const res = await request(`${this.base}${path}`, { method: "POST", headers: this.headers(), body: JSON.stringify(body), vendor: this.id, timeoutMs: 60_000, signal });
    if (!res.ok) {
      const err = await failureFrom(res, this.id);
      if (err.failure.details["vendorCode"] === "voice_not_found") throw new DxError("input.invalid", { reason: "voice-not-found", vendor: this.id });
      throw err;
    }
    const t = (await res.json()) as MosiTask;
    const id = t.task_id ?? t.id;
    if (!id) throw new DxError("vendor.failed", { vendor: this.id, reason: "no-task-id" });
    const facts = dialogue
      ? { model: r.model, speakers: r.speakers.map((s) => `${s.id}=${s.name}`).join(", "), turns: r.segments.length, characters: r.characters }
      : { model: r.model, voice: r.voiceId, characters: r.characters, seconds: r.seconds };
    return { ...baseJob(this.id, input.requestKey, id), state: "accepted", facts };
  }

  /** One poll: the API has no long-poll or stream for tasks. A finished dialogue is checked before it lands. */
  async lookup(input: LookupInput, signal?: AbortSignal): Promise<ProviderJob> {
    if (input.jobId.startsWith("lines-") || input.jobId.startsWith("delivery-"))
      return { ...baseJob(this.id, input.requestKey, input.jobId), state: "failed", failure: new DxError("job.uncertain", { vendor: this.id }).failure };
    const job = this.parseTask(input.requestKey, input.jobId, await getTask(this.base, this.creds, this.id, input.jobId, signal));
    const r = input.request as unknown as MossDialogueRequest | undefined;
    if (job.state !== "succeeded" || r?.kind !== "dialogue" || r.voicing === "lines") return job;
    return this.checked(r, job, signal);
  }

  /**
   * Transcribes a dialogue take and matches it with the script. Every line heard: the take lands as it is.
   * Lines missing: the script is voiced again line by line, and that lands instead, billed for all three steps.
   * A check that cannot run lets the take through, marked unchecked.
   */
  private async checked(r: MossDialogueRequest, job: ProviderJob, signal?: AbortSignal): Promise<ProviderJob> {
    const take = job.outputs[0]!;
    const bytes = await this.download(take.url, signal);
    const together = job.actual?.micros ?? r.characters * MOSS_TTS.microsPerChar;
    const lines = r.segments.map((x) => x.expect ?? x.text);
    let heard: { text: string; seconds: number };
    try {
      heard = await this.transcribe(bytes, r.checkModel, signal);
    } catch (err) {
      if (signal?.aborted) throw err;
      const reason = err instanceof DxError ? err.failure.code : "check-failed";
      return { ...job, outputs: [{ ...take, bytes }], facts: { ...job.facts, voicing: "together", checked: false, checkFailed: reason } };
    }
    const check = Math.ceil(heard.seconds * MOSS_ASR.microsPerSecond["standard"]!);
    const missing = missingLines(lines, heard.text);
    const facts = { ...job.facts, voicing: "together", checked: true, heard: `${lines.length - missing.length}/${lines.length}`, checkSeconds: Math.round(heard.seconds * 10) / 10 };
    if (!missing.length) return { ...job, outputs: [{ ...take, bytes }], actual: micros(together + check), facts };
    let redo: Awaited<ReturnType<typeof this.voiceLines>>;
    try {
      redo = await this.voiceLines(r, signal);
    } catch (err) {
      // A busy account is tried again on the next poll; anything else fails the job (failed jobs are not billed).
      if (signal?.aborted || (err instanceof DxError && err.failure.retryable)) throw err;
      const failure = err instanceof DxError ? err.failure : new DxError("vendor.failed", { vendor: this.id, reason: "lines-failed" }).failure;
      return { ...baseJob(this.id, job.requestKey, job.jobId), state: "failed", failure, facts: { ...facts, fellBack: true } };
    }
    return this.joined(job.requestKey, job.jobId, redo.bytes, micros(together + check + this.linesCost(redo)), {
      ...facts,
      voicing: "lines",
      fellBack: true,
      missing: missing.map((i) => i + 1).join(", "),
      ...linesFacts(redo),
    });
  }

  private joined(requestKey: string, jobId: string, bytes: Uint8Array, actual: ReturnType<typeof micros>, facts: Record<string, unknown>): ProviderJob {
    return {
      ...baseJob(this.id, requestKey, jobId),
      state: "succeeded",
      outputs: [{ url: "", bytes, role: "primary", mediaType: "audio", expiresAt: null }],
      actual,
      receiptId: jobId,
      facts,
    };
  }

  private async download(url: string, signal?: AbortSignal): Promise<Uint8Array> {
    const res = await request(url, { method: "GET", headers: {}, vendor: this.id, timeoutMs: 120_000, signal });
    if (!res.ok) throw new DxError("output.empty", { reason: "download-status", status: res.status });
    return new Uint8Array(await res.arrayBuffer());
  }

  /**
   * A short synchronous transcription, for the check: the words heard and how long the take is. An empty answer for
   * a take with speech in it is asked once more (live, a transcript came back empty and the same take read in full
   * the next time).
   */
  private async transcribe(bytes: Uint8Array, model: string, signal?: AbortSignal): Promise<{ text: string; seconds: number }> {
    const first = await this.transcribeOnce(bytes, model, signal);
    if (first.text.trim() || first.seconds < 0.5) return first;
    const again = await this.transcribeOnce(bytes, model, signal);
    return { text: again.text, seconds: first.seconds + again.seconds };
  }

  private async transcribeOnce(bytes: Uint8Array, model: string, signal?: AbortSignal): Promise<{ text: string; seconds: number }> {
    const form = new FormData();
    form.append("model", model);
    form.append("file", blobOf(bytes, "audio/wav"), "dialogue.wav");
    const t = await mosiJson<MosiTask>(this.base, this.creds, this.id, "/v1/audio/transcriptions", { method: "POST", form, timeoutMs: 300_000 }, signal);
    let seconds = typeof t.usage?.seconds === "number" ? t.usage.seconds : typeof t.duration === "number" ? t.duration : null;
    if (seconds === null) {
      try {
        seconds = wavSeconds(parseWav(bytes));
      } catch {
        seconds = 0;
      }
    }
    return { text: String(t.text ?? (t.segments ?? []).map((x) => x.text ?? "").join(" ")), seconds };
  }

  /**
   * Line by line on MOSS-TTS, heard back on Transcribe 1.0 and voiced once more when less than 80 % of a line was
   * heard (the better take is kept). Each speaker's lines are voiced in one take and cut apart at the long pause
   * after each, so a voice stays one voice (`groups`); a take that cannot be cut, and a speaker with one line, are
   * voiced a line at a time (a few at once). Then each line is trimmed at the edges, long pauses inside it are
   * shortened (not those the line asks for), and the lines are joined: a short pause before a new speaker, a
   * shorter one when the same speaker goes on. A line too short to judge ("嗯。") is not checked; a check that
   * cannot run lets the line through.
   */
  private async voiceLines(r: MossDialogueRequest, signal?: AbortSignal): Promise<VoicedLines> {
    const voice = new Map(r.speakers.map((x) => [x.id, x.voiceId]));
    const clips: Array<Wav | undefined> = new Array(r.segments.length);
    const again = new Set<number>();
    const doubtful = new Set<number>();
    const made: VoicedLines["made"] = [];
    let characters = 0;
    let checkSeconds = 0;
    const hear = async (bytes: Uint8Array) => {
      const heard = await this.transcribe(bytes, r.checkModel, signal).catch((err: unknown) => {
        if (signal?.aborted) throw err;
        return null;
      });
      if (heard) checkSeconds += heard.seconds;
      return heard;
    };
    const judged = (expect: string) => Array.from(speakable(expect)).length >= 3;

    const voiceGroup = async (g: SpeakerGroup): Promise<boolean> => {
      let best: { parts: Wav[]; shares: number[]; made: Made[]; missed: string[]; why: string[] } | null = null;
      for (let attempt = 1; attempt <= MOSS_SPEECH.lineAttempts; attempt++) {
        if (attempt > 1) for (const i of g.lines) again.add(i);
        const take = await this.takeOf(g.text, voice.get(g.speaker) ?? DEFAULT_VOICE_ID, r.lineModel, { delivery: g.delivery ?? null }, signal);
        characters += take.characters;
        const cut = splitAtPauses(parseWav(take.bytes), g.lines.length, g.pause * 600);
        if (!cut) continue;
        const heard = await hear(take.bytes);
        const shares = (heard ? lineCoverage(g.expect, heard.text) : g.lines.map(() => 1)).map((x, k) => (judged(g.expect[k]!) ? x : 1));
        if (!best || Math.min(...shares) > Math.min(...best.shares)) best = { parts: cut.parts, shares, made: take.made, missed: take.missed, why: take.why };
        if (Math.min(...best.shares) >= MOSS_SPEECH.lineHeard) break;
      }
      if (!best) return false;
      g.lines.forEach((i, k) => {
        clips[i] = best!.parts[k];
        if (best!.shares[k]! < MOSS_SPEECH.lineHeard) doubtful.add(i);
      });
      if (best.made.length || best.missed.length) made.push({ line: g.lines[0]!, made: best.made, missed: best.missed, why: best.why });
      return true;
    };
    const groups = r.groups ?? [];
    const cut = await Promise.all(groups.map((g) => voiceGroup(g)));

    // Lines left: a speaker's only line, or lines whose take together could not be cut.
    const alone = r.segments.map((_, i) => i).filter((i) => !groups.some((g, k) => cut[k] && g.lines.includes(i)));
    let next = 0;
    const worker = async () => {
      while (next < alone.length) {
        const i = alone[next++]!;
        const seg = r.segments[i]!;
        // A line voiced again after MOSS-TTSD is sent as MOSS-TTS takes it (pause marks, pinyin); it is heard against
        // what it should sound like.
        const text = seg.lineText ?? seg.text;
        const expect = seg.expect ?? seg.text;
        let best: { clip: Uint8Array; share: number; made: Made[]; missed: string[]; why: string[] } | null = null;
        for (let attempt = 1; attempt <= MOSS_SPEECH.lineAttempts; attempt++) {
          if (attempt > 1) again.add(i);
          const take = await this.takeOf(text, voice.get(seg.speaker) ?? DEFAULT_VOICE_ID, r.lineModel, { delivery: seg.delivery ?? null }, signal);
          characters += take.characters;
          const clip = take.bytes;
          let share = 1;
          if (judged(expect)) {
            const heard = await hear(clip);
            if (heard) share = lineCoverage([expect], heard.text)[0]!;
          }
          if (!best || share > best.share) best = { clip, share, made: take.made, missed: take.missed, why: take.why };
          if (best.share >= MOSS_SPEECH.lineHeard) break;
        }
        clips[i] = parseWav(best!.clip);
        if (best!.made.length || best!.missed.length) made.push({ line: i, made: best!.made, missed: best!.missed, why: best!.why });
        if (best!.share < MOSS_SPEECH.lineHeard) doubtful.add(i);
      }
    };
    await Promise.all(Array.from({ length: Math.min(MOSS_SPEECH.lineConcurrency, alone.length) }, worker));
    // A pause a line asks for is kept; other long pauses (a voice's air after "！") are shortened.
    const parts = clips.map((c, i) => capPauses(trimSilence(c!), { maxMs: Math.max(MOSS_SPEECH.maxPauseMs, Math.round((r.segments[i]!.longestPause ?? 0) * 1000) + 150) }));
    const g = MOSS_SPEECH.gapMs;
    const gaps = r.segments.map((seg, i) => (i === 0 ? g.lead : seg.speaker === r.segments[i - 1]!.speaker ? g.same : g.turn));
    const bytes = joinWav(parts, gaps, g.tail);
    const order = (a: number, b: number) => a - b;
    const names = new Map(r.speakers.map((x) => [x.id, x.name]));
    const together = groups.filter((_, k) => cut[k]).map((x) => `${names.get(x.speaker) ?? x.speaker} ${x.lines.length}`);
    return {
      bytes,
      ...(together.length ? { grouped: together.join(", ") } : {}),
      made: made.sort((a, b) => a.line - b.line),
      characters,
      checkSeconds,
      seconds: Math.round(wavSeconds(parseWav(bytes)) * 10) / 10,
      again: [...again].sort(order),
      doubtful: [...doubtful].sort(order),
    };
  }

  /**
   * One take of a line: as one synchronous call, or, with delivery marks, as the takes they need (delivery.ts),
   * edited into one. The characters are what the calls billed.
   */
  private async takeOf(
    text: string,
    voiceId: string,
    model: string,
    opts: { delivery: DeliveryPlan | null; seconds?: number | null; language?: string | null },
    signal?: AbortSignal,
  ): Promise<{ bytes: Uint8Array; characters: number; made: Made[]; missed: string[]; why: string[] }> {
    let characters = 0;
    const speak = async (words: string, seconds: number | null) => {
      const t = await this.speakOnce(words, voiceId, model, signal, { seconds, language: opts.language ?? null });
      characters += typeof t.usage?.input_characters === "number" ? t.usage.input_characters : charCount(words);
      return this.download(t.url!, signal);
    };
    if (!opts.delivery) return { bytes: await speak(text, opts.seconds ?? null), characters, made: [], missed: [], why: [] };
    const d = await voiceDelivered(opts.delivery, text, opts.seconds ?? null, async (words, seconds) => decode(parseWav(await speak(words, seconds))));
    return { bytes: encode(d.audio), characters, made: d.made, missed: d.missed.map((m) => markWords(m.kind, m.text)), why: d.missed.map((m) => `${markWords(m.kind, m.text)}: ${m.why}`) };
  }

  /**
   * A voice-over with delivery marks: made on the take, heard back on Transcribe 1.0 and made once more when less
   * than 80 % of its words were heard (the better of the two is kept). A check that cannot run lets it through.
   */
  private async voiceMarked(r: MossTtsRequest, signal?: AbortSignal): Promise<VoicedLines> {
    const expect = r.expect ?? r.input;
    const judged = Array.from(speakable(expect)).length >= 3;
    let characters = 0;
    let checkSeconds = 0;
    const again: number[] = [];
    let best: { bytes: Uint8Array; share: number; made: Made[]; missed: string[]; why: string[] } | null = null;
    for (let attempt = 1; attempt <= MOSS_SPEECH.lineAttempts; attempt++) {
      if (attempt > 1) again.push(0);
      const take = await this.takeOf(r.input, r.voiceId, r.model, { delivery: r.delivery ?? null, seconds: r.seconds, language: r.language }, signal);
      characters += take.characters;
      let share = 1;
      if (judged) {
        const heard = await this.transcribe(take.bytes, r.checkModel ?? MOSS_SPEECH.checkModel, signal).catch((err: unknown) => {
          if (signal?.aborted) throw err;
          return null;
        });
        if (heard) {
          checkSeconds += heard.seconds;
          share = lineCoverage([expect], heard.text)[0]!;
        }
      }
      if (!best || share > best.share) best = { bytes: take.bytes, share, made: take.made, missed: take.missed, why: take.why };
      if (best.share >= MOSS_SPEECH.lineHeard) break;
    }
    const b = best!;
    return {
      bytes: b.bytes,
      made: [{ line: 0, made: b.made, missed: b.missed, why: b.why }],
      characters,
      checkSeconds,
      seconds: Math.round(wavSeconds(parseWav(b.bytes)) * 10) / 10,
      again,
      doubtful: b.share < MOSS_SPEECH.lineHeard ? [0] : [],
    };
  }

  private linesCost(v: VoicedLines): number {
    return v.characters * MOSS_TTS.microsPerChar + Math.ceil(v.checkSeconds * MOSS_ASR.microsPerSecond["standard"]!);
  }

  /** One line, synchronously, as a WAV link; a busy account is waited out a few times. */
  private async speakOnce(text: string, voiceId: string, model: string, signal?: AbortSignal, opts: { seconds?: number | null; language?: string | null } = {}): Promise<MosiTask> {
    const body = {
      model,
      input: text,
      voice_id: voiceId,
      response_format: "wav",
      delivery_method: "url",
      ...(opts.language ? { language: opts.language } : {}),
      ...(opts.seconds ? { expected_duration_sec: opts.seconds } : {}),
    };
    for (let attempt = 1; ; attempt++) {
      try {
        const t = await mosiJson<MosiTask>(this.base, this.creds, this.id, "/v1/audio/speech", { method: "POST", body, timeoutMs: 120_000 }, signal);
        if (!t.url) throw new DxError("output.empty", { vendor: this.id, reason: "no-audio" });
        return t;
      } catch (err) {
        const retry = err instanceof DxError && err.failure.retryable && attempt < 4 && !signal?.aborted;
        if (!retry) {
          if (err instanceof DxError && err.failure.details["vendorCode"] === "voice_not_found") throw new DxError("input.invalid", { reason: "voice-not-found", vendor: this.id });
          throw err;
        }
        await new Promise((ok) => setTimeout(ok, 1_500 * attempt));
      }
    }
  }

  parseTask(requestKey: string, jobId: string, t: MosiTask): ProviderJob {
    const base = baseJob(this.id, requestKey, jobId);
    switch (String(t.status ?? "").toUpperCase()) {
      case "PENDING":
        return { ...base, state: "accepted" };
      case "FAILED":
        // Failed tasks are not charged.
        return { ...base, state: "failed", actual: micros(0), failure: taskFailure(this.id, t.error) };
      case "SUCCESS": {
        if (!t.url) return { ...base, state: "failed", actual: micros(0), failure: new DxError("output.empty", { vendor: this.id }).failure };
        const characters = typeof t.usage?.input_characters === "number" ? t.usage.input_characters : null;
        return {
          ...base,
          state: "succeeded",
          outputs: [{ url: t.url, role: "primary", mediaType: "audio", expiresAt: signedExpiry(t.url) }],
          actual: characters === null ? null : micros(characters * MOSS_TTS.microsPerChar),
          receiptId: jobId,
          facts: { model: t.model_id ?? null, characters, tokens: t.usage?.total_tokens ?? null, format: t.response_format ?? null },
        };
      }
      default:
        // PROCESSING, or a state this adapter does not know yet: poll again.
        return { ...base, state: "running" };
    }
  }

  async cancel(input: { requestKey: string; jobId: string }): Promise<ProviderJob> {
    // The API has no cancel; the task finishes and its output is kept as a take.
    return { ...baseJob(this.id, input.requestKey, input.jobId), state: "unknown" };
  }

  /** The voices the account can use, for the inspector's picker: up to `limit`, 150 per page. */
  async voices(limit = 450, signal?: AbortSignal): Promise<VoiceInfo[]> {
    const out: VoiceInfo[] = [];
    while (out.length < limit) {
      const q = new URLSearchParams({ limit: "150", offset: String(out.length) });
      const res = await request(`${this.base}/v1/audio/voices?${q}`, { method: "GET", headers: this.headers(), vendor: this.id, timeoutMs: 30_000, signal });
      if (!res.ok) throw await failureFrom(res, this.id);
      const page = (await res.json()) as { data?: Array<{ id?: string; name?: string; created_at?: number }>; has_more?: boolean };
      const data = (page.data ?? []).filter((v): v is { id: string; name?: string; created_at?: number } => typeof v.id === "string");
      for (const v of data) out.push({ id: v.id, name: (v.name ?? "").trim(), createdAt: v.created_at ?? 0 });
      if (!page.has_more || !data.length) break;
    }
    return out.slice(0, limit);
  }
}
