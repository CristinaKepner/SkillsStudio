/**
 * Port data types: the MVP subset of the 51 types in the node definitions (v0.1), plus `Table`, which the MVP adds.
 * One type per port; multiplicity says how many wires an input takes (node definitions, "Rules for every port").
 * `Line` (words to be spoken, and how) and `Duration` come from the node definitions: a line only goes into speech, and a length
 * into anything made to last it, so a line, a voice and a length can each be one node shared by several others.
 */
export const PORT_TYPES = ["Text", "Table", "Image", "Video", "Audio", "Subject", "LightRig", "CameraMove", "VoiceProfile", "ReadingGuide", "Line", "Duration"] as const;
export type PortType = (typeof PORT_TYPES)[number];

/** 1 required · ? optional · * any number · + at least one. Only * and + take several wires. */
export type Multiplicity = "1" | "?" | "*" | "+";

export const isList = (m: Multiplicity): boolean => m === "*" || m === "+";
export const isRequired = (m: Multiplicity): boolean => m === "1" || m === "+";

/**
 * Conversions a port makes by itself (from the node definitions), MVP subset.
 * Anything else needs a node.
 */
const CONVERSIONS: ReadonlyArray<[PortType, PortType, string, string]> = [
  ["Table", "Text", "as Markdown rows", "转为 Markdown 行"],
  ["Video", "Image", "its first frame", "取首帧"],
  ["Subject", "Image", "its views, front first", "取各视图，正面在前"],
  ["VoiceProfile", "Audio", "its preview", "取试听"],
  // Plain words can be spoken as they are; a marked line never becomes a prompt.
  ["Text", "Line", "as written", "按原文"],
  // Markdown rows of speaker and line: a dialogue's script.
  ["Table", "Line", "as a script", "作为台本"],
];

export function canFeed(from: PortType, to: PortType): boolean {
  return from === to || CONVERSIONS.some(([a, b]) => a === from && b === to);
}

export function conversionNote(from: PortType, to: PortType): string | null {
  if (from === to) return null;
  return CONVERSIONS.find(([a, b]) => a === from && b === to)?.[2] ?? null;
}

/** The other types a port of this type takes, each converted as noted. */
export function feedersOf(to: PortType): Array<{ from: PortType; note: { en: string; zh: string } }> {
  return CONVERSIONS.filter(([, b]) => b === to).map(([a, , en, zh]) => ({ from: a, note: { en, zh } }));
}

/** The other types an output of this type can feed, each converted as noted. */
export function feedsInto(from: PortType): Array<{ to: PortType; note: { en: string; zh: string } }> {
  return CONVERSIONS.filter(([a]) => a === from).map(([, b, en, zh]) => ({ to: b, note: { en, zh } }));
}

/**
 * What each type means, and the shape of the value its wire carries (the resolved values below): shown on a node's
 * card, so a person can read a port's protocol from the card alone.
 */
export const TYPE_INFO: Record<PortType, { about: { en: string; zh: string }; shape: string }> = {
  Text: { about: { en: "Words: a prompt, a brief, notes", zh: "文字：提示词、简报、备注" }, shape: "{ text }" },
  Table: { about: { en: "Rows and columns", zh: "行与列" }, shape: "{ columns[], rows[][] }" },
  Image: { about: { en: "A picture", zh: "一张图片" }, shape: "{ assetHash, width, height, mime }" },
  Video: { about: { en: "A clip", zh: "一段视频" }, shape: "{ assetHash, width, height, durationUs, mime }" },
  Audio: { about: { en: "A sound", zh: "一段音频" }, shape: "{ assetHash, durationUs, mime }" },
  Subject: { about: { en: "One subject from three views", zh: "同一主体的三个视图" }, shape: "{ kind, name, words, views: { front, side, back } }" },
  LightRig: { about: { en: "A lighting setup", zh: "一套灯光" }, shape: "{ key, temperature, softness, direction, fill }" },
  CameraMove: { about: { en: "A camera move", zh: "一种运镜" }, shape: "{ move, speed, lens, height }" },
  VoiceProfile: { about: { en: "A voice to speak in", zh: "一个可以说话的音色" }, shape: "{ voiceId, name, provider, sample? }" },
  ReadingGuide: { about: { en: "How words are read", zh: "词语的读法" }, shape: "{ rules: [{ write, read }], numbers }" },
  Line: { about: { en: "Words to be spoken, with their marks", zh: "要说的话，带标注" }, shape: "{ text }" },
  Duration: { about: { en: "A length of time", zh: "一段时长" }, shape: "{ durationUs }" },
};

/** Colour role per type for wires and handles (renderer maps these to CSS tokens). */
export const TYPE_COLOR: Record<PortType, string> = {
  Text: "type-text",
  Table: "type-table",
  Image: "type-image",
  Video: "type-video",
  Audio: "type-audio",
  Subject: "type-subject",
  LightRig: "type-light",
  CameraMove: "type-camera",
  VoiceProfile: "type-voice",
  ReadingGuide: "type-reading",
  Line: "type-line",
  Duration: "type-duration",
};

// ─── Resolved values: what an output carries when the flow engine reads it ────────────────────────────

/** `pending`: the words come from a node later in the same run, so their length is not known yet. */
export interface TextValue { type: "Text"; text: string; pending?: boolean }
export interface TableValue { type: "Table"; columns: string[]; rows: string[][] }
export interface ImageValue { type: "Image"; assetHash: string; width?: number; height?: number; mime?: string }
export interface VideoValue { type: "Video"; assetHash: string; width?: number; height?: number; durationUs?: number; mime?: string }
export interface AudioValue { type: "Audio"; assetHash: string; durationUs?: number; mime?: string }
export interface SubjectValue {
  type: "Subject";
  kind: string;
  name: string;
  words: string;
  views: { front?: ImageValue; side?: ImageValue; back?: ImageValue };
}
export interface LightRigValue { type: "LightRig"; key: string; temperature: number; softness: number; direction: number; fill: number }
export interface CameraMoveValue { type: "CameraMove"; move: string; speed: string; lens: number; height: string }
/** A voice a provider can speak in (VoiceProfile in the node definitions), with the preview it was made with. */
export interface VoiceProfileValue { type: "VoiceProfile"; voiceId: string; name: string; provider: string; sample?: AudioValue }
/**
 * How words should be read (ref.reading): rules from words as written to tone-numbered pinyin or words to say,
 * and whether numbers voices misread are written out. Voice-overs and dialogues apply it; transcription takes its
 * words as key terms.
 */
export interface ReadingGuideValue { type: "ReadingGuide"; rules: Array<{ write: string; read: string }>; numbers: boolean }
/**
 * Words to be spoken and how they are said (ref.line): the line as written, with its paralinguistic marks in the
 * text (marks.ts). A dialogue's line holds its turns, one "Name: words" per line. `pending`: the words come from a
 * node later in the same run.
 */
export interface LineValue { type: "Line"; text: string; pending?: boolean }
/** A length of time (ref.duration), in integer microseconds like every time on the wire. */
export interface DurationValue { type: "Duration"; durationUs: number }

export type PortValue =
  | TextValue
  | TableValue
  | ImageValue
  | VideoValue
  | AudioValue
  | SubjectValue
  | LightRigValue
  | CameraMoveValue
  | VoiceProfileValue
  | ReadingGuideValue
  | LineValue
  | DurationValue;

export function tableToMarkdown(t: Pick<TableValue, "columns" | "rows">): string {
  const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
  const head = `| ${t.columns.map(esc).join(" | ")} |`;
  const rule = `| ${t.columns.map(() => "---").join(" | ")} |`;
  const body = t.rows.map((r) => `| ${t.columns.map((_, i) => esc(r[i] ?? "")).join(" | ")} |`);
  return [head, rule, ...body].join("\n");
}

export function subjectImages(s: SubjectValue): ImageValue[] {
  return [s.views.front, s.views.side, s.views.back].filter((v): v is ImageValue => !!v);
}
