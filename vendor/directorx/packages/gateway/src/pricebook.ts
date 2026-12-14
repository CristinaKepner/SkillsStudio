/**
 * The price book. In P0 the Mossland gateway serves it, refreshed daily (Reel 07.8); until then the MVP
 * carries the vendors' official list prices, versioned, and every quote names the version it used.
 *
 * Seedance: Volcengine Ark official pricing and output-size tables, read 2026-10-17.
 * tokens = width × height × frames / 1024, where a clip has 24 frames a
 * second plus one (the first live bill, 2026-10-19); price is per million output tokens, by model, resolution and
 * whether the input contains video.
 */
export const PRICE_BOOK_VERSION = "pb-2026-10-19.1";

export type SeedanceFamily = "2.5" | "2.0" | "2.0-fast" | "2.0-mini";
export type Resolution = "480p" | "720p" | "1080p" | "4k";
export type Ratio = "16:9" | "4:3" | "1:1" | "3:4" | "9:16" | "21:9";
export const RATIOS: readonly Ratio[] = ["16:9", "4:3", "1:1", "3:4", "9:16", "21:9"];

export interface SeedanceModelInfo {
  family: SeedanceFamily;
  modelId: string;
  label: string;
  resolutions: readonly Resolution[];
  duration: { min: number; max: number };
  maxRefImages: number;
  maxRefVideos: number;
  maxRefVideoSeconds: number;
  maxRefAudios: number;
  maxRefAudioSeconds: number;
  /** 2.5 runs first-frame tasks at the first frame's shape only. */
  firstFrameRatioAdaptiveOnly: boolean;
  /** 2.0 series needs an image or a clip next to reference audio. */
  audioNeedsVisual: boolean;
}

export const SEEDANCE: Record<string, SeedanceModelInfo> = {
  "seedance-2.5": {
    family: "2.5",
    modelId: "doubao-seedance-2-5-260628",
    label: "Seedance 2.5",
    resolutions: ["480p", "720p", "1080p"],
    duration: { min: 4, max: 30 },
    maxRefImages: 30,
    maxRefVideos: 10,
    maxRefVideoSeconds: 30,
    maxRefAudios: 10,
    maxRefAudioSeconds: 30,
    firstFrameRatioAdaptiveOnly: true,
    audioNeedsVisual: false,
  },
  "seedance-2.0": {
    family: "2.0",
    modelId: "doubao-seedance-2-0-260128",
    label: "Seedance 2.0",
    resolutions: ["480p", "720p", "1080p", "4k"],
    duration: { min: 4, max: 15 },
    maxRefImages: 9,
    maxRefVideos: 3,
    maxRefVideoSeconds: 15,
    maxRefAudios: 3,
    maxRefAudioSeconds: 15,
    firstFrameRatioAdaptiveOnly: false,
    audioNeedsVisual: true,
  },
  "seedance-2.0-fast": {
    family: "2.0-fast",
    modelId: "doubao-seedance-2-0-fast-260128",
    label: "Seedance 2.0 Fast",
    resolutions: ["480p", "720p"],
    duration: { min: 4, max: 15 },
    maxRefImages: 9,
    maxRefVideos: 3,
    maxRefVideoSeconds: 15,
    maxRefAudios: 3,
    maxRefAudioSeconds: 15,
    firstFrameRatioAdaptiveOnly: false,
    audioNeedsVisual: true,
  },
  "seedance-2.0-mini": {
    family: "2.0-mini",
    modelId: "doubao-seedance-2-0-mini-260615",
    label: "Seedance 2.0 Mini",
    resolutions: ["480p", "720p"],
    duration: { min: 4, max: 15 },
    maxRefImages: 9,
    maxRefVideos: 3,
    maxRefVideoSeconds: 15,
    maxRefAudios: 3,
    maxRefAudioSeconds: 15,
    firstFrameRatioAdaptiveOnly: false,
    audioNeedsVisual: true,
  },
};

/** CNY per million output tokens: [no video in input, video in input], by resolution tier. */
const UNIT: Record<SeedanceFamily, Partial<Record<"low" | "1080p" | "4k", [number, number]>>> = {
  "2.5": { low: [70, 42], "1080p": [77, 46] },
  "2.0": { low: [46, 28], "1080p": [51, 31], "4k": [26, 16] },
  "2.0-fast": { low: [37, 22] },
  "2.0-mini": { low: [23, 14] },
};

export function unitPrice(family: SeedanceFamily, resolution: Resolution, videoInput: boolean): number {
  const tier = resolution === "480p" || resolution === "720p" ? "low" : resolution;
  const row = UNIT[family][tier];
  if (!row) throw new RangeError(`no price for Seedance ${family} at ${resolution}`);
  return row[videoInput ? 1 : 0];
}

type Dims = readonly [number, number];
type DimTable = Record<Resolution, Partial<Record<Ratio, Dims>>>;

const DIMS_2_5: DimTable = {
  "480p": { "16:9": [854, 480], "4:3": [752, 560], "1:1": [640, 640], "3:4": [560, 752], "9:16": [480, 854], "21:9": [992, 432] },
  "720p": { "16:9": [1280, 720], "4:3": [1112, 834], "1:1": [960, 960], "3:4": [834, 1112], "9:16": [720, 1280], "21:9": [1470, 630] },
  "1080p": { "16:9": [1920, 1080], "4:3": [1664, 1248], "1:1": [1440, 1440], "3:4": [1248, 1664], "9:16": [1080, 1920], "21:9": [2206, 946] },
  "4k": {},
};
const DIMS_2_0: DimTable = {
  "480p": { "16:9": [864, 496], "4:3": [752, 560], "1:1": [640, 640], "3:4": [560, 752], "9:16": [496, 864], "21:9": [992, 432] },
  "720p": DIMS_2_5["720p"],
  "1080p": DIMS_2_5["1080p"],
  "4k": { "16:9": [3840, 2160], "4:3": [3326, 2494], "1:1": [2880, 2880], "3:4": [2494, 3326], "9:16": [2160, 3840], "21:9": [4398, 1886] },
};

export function outputDims(family: SeedanceFamily, resolution: Resolution, ratio: Ratio): Dims {
  const d = (family === "2.5" ? DIMS_2_5 : DIMS_2_0)[resolution][ratio];
  if (!d) throw new RangeError(`no output size for Seedance ${family} ${resolution} ${ratio}`);
  return d;
}

/** The largest output at a resolution: what an `adaptive` ratio can cost at most. */
export function maxAreaRatio(family: SeedanceFamily, resolution: Resolution): Ratio {
  let best: Ratio = "16:9";
  let area = 0;
  for (const r of RATIOS) {
    const d = (family === "2.5" ? DIMS_2_5 : DIMS_2_0)[resolution][r];
    if (d && d[0] * d[1] > area) (area = d[0] * d[1]), (best = r);
  }
  return best;
}

/** The listed ratio closest to an image's shape (for estimating an adaptive, first-frame run). */
export function nearestRatio(width: number, height: number): Ratio {
  const target = Math.log(width / height);
  let best: Ratio = "16:9";
  let dist = Infinity;
  for (const r of RATIOS) {
    const [a, b] = r.split(":").map(Number) as [number, number];
    const d = Math.abs(Math.log(a / b) - target);
    if (d < dist) (dist = d), (best = r);
  }
  return best;
}

/** Frames in a clip as Ark bills them: 24 a second plus one (121 for 5 s: a 720p 5 s clip billed 108,900 tokens). */
export function seedanceFrames(seconds: number): number {
  return Math.round(24 * seconds) + 1;
}

/** Tokens as Ark bills them: width × height × frames / 1024. */
export function seedanceTokens(dims: Dims, seconds: number): number {
  return Math.ceil((dims[0] * dims[1] * seedanceFrames(seconds)) / 1024);
}

/** Volcengine's published price examples count 24 frames a second and no more (¥4.00 for 2.0 fast, 720p, 5 s); kept to pin the tables to them. */
export function seedanceListTokens(dims: Dims, seconds: number): number {
  return Math.ceil((dims[0] * dims[1] * 24 * seconds) / 1024);
}

/** Price in micros: tokens × (CNY per million tokens) is exactly micros. */
export function seedancePriceMicros(tokens: number, unitCnyPerMillion: number): number {
  return Math.ceil(tokens * unitCnyPerMillion);
}

/**
 * Seedream 5.0 on Volcengine Ark, per picture as listed in the console's activation page (开通管理, read
 * 2026-10-19): Lite ¥0.22, Flash ¥0.12, Pro ¥0.30–0.60 by size plus ¥0.02 for each reference picture after the
 * first. Reference pictures: up to 14 on Lite, 10 on Flash and Pro. Sizes are the API's recommended 2K shapes
 * (at least 2560 × 1440 pixels in all); 4K doubles each side.
 */
export const SEEDREAM = {
  provider: "volcengine-seedream",
  models: {
    "seedream-5.0": { modelId: "doubao-seedream-5-0-260128", label: "Seedream 5.0 Lite", micros: { "2k": 220_000, "4k": 220_000 }, refMicros: 0, maxRefs: 14, group: true },
    "seedream-5.0-pro": { modelId: "doubao-seedream-5-0-pro-260628", label: "Seedream 5.0 Pro", micros: { "2k": 300_000, "4k": 600_000 }, refMicros: 20_000, maxRefs: 10, group: false },
    "seedream-5.0-flash": { modelId: "doubao-seedream-5-0-flash-260915", label: "Seedream 5.0 Flash", micros: { "2k": 120_000, "4k": 120_000 }, refMicros: 0, maxRefs: 10, group: false },
  } as Record<string, { modelId: string; label: string; micros: Record<"2k" | "4k", number>; refMicros: number; maxRefs: number; group: boolean }>,
  dims2k: { "16:9": [2560, 1440], "9:16": [1440, 2560], "1:1": [2048, 2048], "4:3": [2304, 1728], "3:4": [1728, 2304], "3:2": [2496, 1664], "2:3": [1664, 2496], "21:9": [3024, 1296] } as Record<string, [number, number]>,
};

export function seedreamDims(aspect: string, size: "2k" | "4k"): [number, number] {
  const d = SEEDREAM.dims2k[aspect] ?? SEEDREAM.dims2k["16:9"]!;
  return size === "4k" ? [d[0] * 2, d[1] * 2] : [d[0], d[1]];
}

/** One picture's price in micros: the model's price at this size, and Pro's charge for each reference after the first. */
export function seedreamPriceMicros(modelKey: string, size: "2k" | "4k", refs: number): number {
  const m = SEEDREAM.models[modelKey] ?? SEEDREAM.models["seedream-5.0"]!;
  return m.micros[size] + m.refMicros * Math.max(0, refs - 1);
}

/**
 * MOSS-TTS through MOSI's Moss API: ¥2.00 per 10,000 input characters on both models (40 credits; the
 * credits bill is final), read 2026-10-17 from the model pages. A character is a code point, punctuation
 * included: a live 18-character line reported usage.input_characters 18.
 */
export const MOSS_TTS = {
  provider: "mosi-tts",
  baseUrl: "https://api.mosi.cn",
  microsPerChar: 200,
  maxChars: 5000,
  models: {
    "moss-tts-1.5-flash": { label: "MOSS-TTS 1.5 Flash", pauses: true, language: true },
    "moss-tts-1.0-pro": { label: "MOSS-TTS 1.0 Pro", pauses: false, language: false },
  } as Record<string, { label: string; pauses: boolean; language: boolean }>,
} as const;

/**
 * The rest of the Moss API, read 2026-10-17 from the model pages: MOSS-TTSD and MOSS-VoiceGenerator bill like
 * TTS, per input character; transcription bills per second of input (¥0.80 an hour on Transcribe 1.0, ¥2.00
 * on Diarize Pro); MOSS-VL is free for a limited time; making a voice from a recording has no listed price.
 */
export const MOSS_SPEECH = {
  dialogueModel: "moss-ttsd-1.0",
  maxDialogueChars: 10_000,
  /**
   * A script another step of the run will write is priced up to this many characters (about 20 minutes of speech):
   * a longer one is refused when it arrives (price-rose) and runs once its words exist.
   */
  pendingDialogueChars: 5_000,
  voiceDesignModel: "moss-voice-generator-1.0",
  previewModel: "moss-tts-1.5-flash",
  /**
   * MOSS-TTSD gives a script a time budget from its spoken characters (about 0.28 s each in Chinese, seen live
   * 2026-10-17; padding and length hints do not change it), so slow voices lose the last lines. Each take is
   * transcribed on Transcribe 1.0 and checked against the script; a take with lines missing is voiced again
   * line by line on MOSS-TTS in the same voices.
   */
  lineModel: "moss-tts-1.5-flash",
  checkModel: "moss-transcribe-1.0",
  /** Seconds of take per spoken character, at most, for pricing the check before the take exists, plus rounding. */
  checkSecondsPerChar: 0.3,
  checkSecondsExtra: 2,
  /** Pauses when lines are joined: before a new speaker, before the same speaker again, at the end. */
  gapMs: { turn: 250, same: 150, lead: 120, tail: 300 },
  /**
   * Line by line, each speaker's lines are voiced in one take with this pause after each (longer than any pause
   * the lines ask for), then cut apart: MOSS-TTS samples a voice afresh on every call, so lines voiced one by one
   * drift (heard 2026-10-18 in scenario 34's dialogue), and it takes no seed or reference audio.
   */
  groupPause: 1.2,
  /** The longest pause kept inside a line voiced on its own. */
  maxPauseMs: 700,
  /** Lines voiced at once, under the account's concurrency limit. */
  lineConcurrency: 3,
  /** A line voiced one by one is heard back; under this share of its letters heard, it is voiced again, at most this often. */
  lineHeard: 0.8,
  lineAttempts: 2,
} as const;

export const MOSS_ASR = {
  provider: "mosi-asr",
  models: { pro: "moss-transcribe-diarize-pro", standard: "moss-transcribe-1.0" } as Record<string, string>,
  /** Micro-yuan per second of input: ¥2.00 and ¥0.80 an hour. */
  microsPerSecond: { pro: 2_000_000 / 3600, standard: 800_000 / 3600 } as Record<string, number>,
  maxBytes: 512 * 1024 * 1024,
  /** When the input's length is not known yet (made earlier in the same run): price up to an hour. */
  unknownSeconds: 3600,
} as const;

export const MOSS_VL = {
  provider: "mosi-vl",
  model: "moss-vl-1.0",
  priceMicros: 0,
  maxImages: 5,
  maxImageBytes: 30 * 1024 * 1024,
  maxVideoBytes: 200 * 1024 * 1024,
  maxOutputTokens: 1500,
} as const;

export const MOSS_VOICE = {
  provider: "mosi-voice",
  /** Recordings for a voice: WAV, MP3, M4A or FLAC, up to 10 MB and 30 s. */
  sampleMimes: ["audio/wav", "audio/x-wav", "audio/wave", "audio/mpeg", "audio/mp3", "audio/mp4", "audio/x-m4a", "audio/flac", "audio/x-flac"] as readonly string[],
  maxSampleBytes: 10 * 1024 * 1024,
  maxSampleSeconds: 30,
} as const;

/** MOSS-Image through its official Hugging Face Space: free to call, limited by a GPU quota. */
export const MOSS_IMAGE = {
  provider: "moss-image-hf",
  space: "OpenMOSS-Team/MOSS-Image",
  baseUrl: "https://openmoss-team-moss-image.hf.space",
  models: { sft: "OpenMOSS-Team/MOSS-Image-SFT", base: "OpenMOSS-Team/MOSS-Image-Base" } as Record<string, string>,
  priceMicros: 0,
} as const;
