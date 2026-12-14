import { z } from "zod";
import { canFeed, type Multiplicity, type PortType } from "./datatypes";

/**
 * The MVP node registry. Ids follow the node definitions (v0.1) where the node exists there;
 * nodes the MVP adds are marked `mvp-new` and are proposed for v0.2 of the definitions (SR-02). Ids are stable forever;
 * versions are semver (adding optional inputs or parameters is minor, anything else is major).
 */

export interface L10n {
  en: string;
  zh: string;
}

export type Category = "asset" | "reference" | "generate" | "understand" | "edit";
export type ExecClass = "source" | "local" | "api";
export type Capability = "video.generate" | "image.generate" | "speech.generate" | "voice.create" | "speech.transcribe" | "vision.describe";

export interface PortDef {
  name: string;
  type: PortType;
  mult: Multiplicity;
  label: L10n;
  note?: L10n;
  /** The node version that added it: on older nodes an empty input leaves their semantic hash as it was. */
  since?: string;
  /** Only these types, instead of every type that converts into this one: a viewer shows what arrives as it is. */
  accepts?: PortType[];
}

/** Can an output of type `from` be wired into this input? */
export function portAccepts(port: PortDef, from: PortType): boolean {
  return port.accepts ? port.accepts.includes(from) : canFeed(from, port.type);
}

/**
 * `voice` holds a provider's voice id; the inspector offers the account's voices by name. `result` is written
 * by the engine when an api node answers in words (a transcript, a description): read-only for people and
 * agents, never part of the semantic hash, and the node's output.
 */
export type ParamType = "text" | "longtext" | "enum" | "number" | "int" | "bool" | "seed" | "columns" | "rows" | "voice" | "result" | "track";

export interface ParamOption {
  value: string;
  label: L10n;
}

export interface ParamDef {
  name: string;
  type: ParamType;
  default: unknown;
  label: L10n;
  help?: L10n;
  options?: ParamOption[];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  maxLength?: number;
  /** Basic parameters show on the node (at most three rows); the rest are in the inspector. `hidden`: set on the canvas itself (a viewer's size). */
  shown: "node" | "inspector" | "hidden";
  /** Changing it makes the node, and everything downstream of it, stale. */
  reruns: boolean;
  /** The node version that added it: on older nodes the default leaves their semantic hash as it was. */
  since?: string;
  /** Only the person may move it off its default (a speaker's consent); the core refuses the Director and integrations. */
  personOnly?: boolean;
}

export type PreviewKind =
  | "text"
  | "table"
  | "image"
  | "video"
  | "audio"
  | "threeview"
  | "light"
  | "camera"
  | "output-image"
  | "output-video"
  | "output-audio"
  | "output-voice"
  | "output-text"
  | "reading"
  | "line"
  | "timbre"
  | "duration"
  | "stage"
  | "segment";

export interface NodeDef {
  id: string;
  version: string;
  category: Category;
  title: L10n;
  description: L10n;
  /** The fuller account shown on the node's card (the library and the inspector): what it does, when to use it, what it takes. */
  detail: L10n;
  inputs: PortDef[];
  outputs: PortDef[];
  params: ParamDef[];
  exec: ExecClass;
  capability?: Capability;
  preview: PreviewKind;
  /** Lucide icon name the renderer draws in the node header. */
  icon: string;
  spec: { status: "spec-v0.1" | "mvp-new"; relatesTo?: string; note?: string };
  /** Kept so projects that have it still open and play; the library and the Director offer `by` instead. */
  retired?: { by: string };
}

const l = (en: string, zh: string): L10n => ({ en, zh });
const opt = (value: string, en: string, zh: string): ParamOption => ({ value, label: l(en, zh) });

// ─── Shared parameter definitions ──────────────────────────────────────────────────────────────────────

const PROMPT: ParamDef = {
  name: "prompt",
  type: "longtext",
  default: "",
  maxLength: 2000,
  label: l("Prompt", "提示词"),
  help: l(
    "What to make. Added after any text wired into the prompt input.",
    "要生成的内容。若已连接文本输入，会接在其后。",
  ),
  shown: "node",
  reruns: true,
};

export const SEEDANCE_MODELS = ["seedance-2.0-fast", "seedance-2.0", "seedance-2.5", "seedance-2.0-mini"] as const;
export type SeedanceModelKey = (typeof SEEDANCE_MODELS)[number];

const SEEDANCE_MODEL: ParamDef = {
  name: "model",
  type: "enum",
  default: "seedance-2.0-fast",
  options: [
    opt("seedance-2.0-fast", "Seedance 2.0 Fast", "Seedance 2.0 Fast"),
    opt("seedance-2.0", "Seedance 2.0", "Seedance 2.0"),
    opt("seedance-2.5", "Seedance 2.5", "Seedance 2.5"),
    opt("seedance-2.0-mini", "Seedance 2.0 Mini", "Seedance 2.0 Mini"),
  ],
  label: l("Model", "模型"),
  help: l("Fast and Mini are cheaper and stop at 720p; 2.5 is the newest and runs up to 30 s.", "Fast 与 Mini 更便宜，最高 720p；2.5 最新，最长 30 秒。"),
  shown: "node",
  reruns: true,
};

const RESOLUTION: ParamDef = {
  name: "resolution",
  type: "enum",
  default: "720p",
  options: [opt("480p", "480p", "480p"), opt("720p", "720p", "720p"), opt("1080p", "1080p", "1080p")],
  label: l("Resolution", "分辨率"),
  shown: "node",
  reruns: true,
};

const DURATION: ParamDef = {
  name: "duration",
  type: "int",
  default: 5,
  min: 4,
  max: 30,
  step: 1,
  unit: "s",
  label: l("Duration", "时长"),
  help: l("4–15 s on Seedance 2.0, 4–30 s on 2.5; snaps to the model's range. A wired Length node replaces it.", "Seedance 2.0 为 4–15 秒，2.5 为 4–30 秒；超出时取最近值。连接时长节点时以它为准。"),
  shown: "node",
  reruns: true,
};

const RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];

const AUDIO: ParamDef = {
  name: "audio",
  type: "bool",
  default: true,
  label: l("Sound", "同步音频"),
  help: l("Seedance makes voices, effects and music that match the picture.", "Seedance 会生成与画面同步的人声、音效与音乐。"),
  shown: "inspector",
  reruns: true,
};

const SEED: ParamDef = {
  name: "seed",
  type: "seed",
  default: null,
  label: l("Seed", "随机种子"),
  help: l("Empty means a new one each run; the one used is recorded on the take.", "留空则每次随机，实际使用的种子记录在结果上。"),
  shown: "inspector",
  reruns: true,
};

// ─── Viewers: the media asset nodes also show what is wired into them ─────────────────────────────────

/** The input a media asset node shows (1.1.0): one wire, its own type only; the wire takes the place of the node's file. */
const VIEW_IN = (type: "Image" | "Video" | "Audio", accepts: PortType[]): PortDef => ({
  name: "source",
  type,
  mult: "?",
  accepts,
  label: l("Source", "来源"),
  note: l(
    type === "Audio" ? "Shows what is wired in: a sound, or a voice's preview. The wire takes the place of the node's own file." : "Shows what is wired in, whole, at its own shape. The wire takes the place of the node's own file.",
    type === "Audio" ? "显示连进来的内容：一段声音，或音色的试听。连线会替代节点自己的文件。" : "完整显示连进来的内容，保持原比例。连线会替代节点自己的文件。",
  ),
  since: "1.1.0",
});

/** How wide a viewer is drawn on the canvas, set by dragging its corner. Never reruns anything. */
const VIEW_SIZE: ParamDef = {
  name: "size",
  type: "int",
  default: 300,
  min: 200,
  max: 960,
  unit: "px",
  label: l("Preview width", "预览宽度"),
  shown: "hidden",
  reruns: false,
  since: "1.1.0",
};

// ─── Assets ────────────────────────────────────────────────────────────────────────────────────────────

const assetText: NodeDef = {
  id: "asset.text",
  version: "1.0.0",
  category: "asset",
  title: l("Text", "文本"),
  description: l(
    "Words to work from: a prompt, a brief or notes. Words to be spoken go in a Line node, where how they are said is marked.",
    "可直接使用的文字：提示词、简报或备注。要说的话请放在台词节点里，可以标注怎么说。",
  ),
  detail: l(
    "Words you write or paste: a prompt, a brief, notes, a shot description. Wired into a prompt or a question, its words come first, then the node's own. Words meant to be spoken belong in a Line node, where how they are said can be marked.",
    "你写下或粘贴的文字：提示词、简报、备注或镜头描述。连接到提示词或提问时，它的文字排在前面，后面接节点自己的内容。要说出来的话请放在台词节点里，那里可以标注怎么说。",
  ),
  inputs: [],
  outputs: [{ name: "text", type: "Text", mult: "1", label: l("Text", "文本") }],
  params: [
    { name: "text", type: "longtext", default: "", maxLength: 4096, label: l("Text", "文本"), shown: "node", reruns: true },
  ],
  exec: "source",
  preview: "text",
  icon: "type",
  spec: { status: "mvp-new", note: "Asset category, new in the MVP. Carries the Text type." },
};

const assetTable: NodeDef = {
  id: "asset.table",
  version: "1.0.0",
  category: "asset",
  title: l("Table", "表格"),
  description: l("Rows and columns: a shot list, a product sheet, lines by speaker.", "行与列：分镜表、产品信息表、按角色分配的台词。"),
  detail: l(
    "Rows and columns you fill in: a shot list, a product sheet, or a script with a speaker and a line on each row. Wired into a prompt it arrives as Markdown rows; wired into a dialogue, a table of speaker and line is read as the script.",
    "你填写的行与列：分镜表、产品信息表，或每行一位说话人和一句台词的台本。连接到提示词时以 Markdown 表格传入；连接到对白时，说话人与台词组成的表格会被读作台本。",
  ),
  inputs: [],
  outputs: [{ name: "table", type: "Table", mult: "1", label: l("Table", "表格"), note: l("Feeds text inputs as Markdown.", "连接到文本输入时以 Markdown 表格传递。") }],
  params: [
    { name: "columns", type: "columns", default: ["Shot", "What happens", "Seconds"], label: l("Columns", "列"), shown: "node", reruns: true },
    { name: "rows", type: "rows", default: [["1", "", "5"]], label: l("Rows", "行"), shown: "node", reruns: true },
  ],
  exec: "source",
  preview: "table",
  icon: "table",
  spec: { status: "mvp-new", note: "New data type Table {columns, rows}; converts to Text." },
};

const assetImage: NodeDef = {
  id: "asset.image",
  version: "1.1.0",
  category: "asset",
  title: l("Image", "图片"),
  description: l("A picture you own, or one wired in to see it whole.", "你的图片素材，或连进来完整查看的图片。"),
  detail: l(
    "A picture you own: a product photo, a person, a place, a mood. Drop it on the canvas or pick a file. Or wire a picture in, from a generate node or another image, to see it whole at its own shape; the wire takes the place of the node's own file. Either way it can be a first or last frame, a reference image, one view of a three-view, or something for MOSS-VL to look at. It stays in the project and is sent only when a run that uses it is approved.",
    "你自己的图片：产品照、人物、场景或氛围参考。拖到画布上或选择文件即可。也可以从生成节点或另一张图片连线进来，按原比例完整查看；连线会替代节点自己的文件。两种方式下，它都可以作为首帧或尾帧、参考图、三视图中的一个视角，或交给 MOSS-VL 理解。图片保存在项目中，只有批准使用它的运行时才会发送。",
  ),
  inputs: [VIEW_IN("Image", ["Image"])],
  outputs: [{ name: "image", type: "Image", mult: "1", label: l("Image", "图片") }],
  params: [VIEW_SIZE],
  exec: "source",
  preview: "image",
  icon: "image",
  spec: { status: "mvp-new", relatesTo: "ref.image", note: "The import half of ref.image; use, lock and rights arrive with ref.image. 1.1.0: a viewer input." },
};

const assetVideo: NodeDef = {
  id: "asset.video",
  version: "1.1.0",
  category: "asset",
  title: l("Video", "视频"),
  description: l("A clip you own, or one wired in to watch and scrub. Feeds image inputs with its first frame.", "你的视频素材，或连进来观看、拖动查看的片段。连接到图片输入时取首帧。"),
  detail: l(
    "A clip you own, or one made here: wire a video node's output in to watch it at its own shape and drag through it frame by frame; the wire takes the place of the node's own file. Wired into an image input it gives its first frame; Seedance can take it as a reference clip, and transcription and MOSS-VL can read it.",
    "你自己的视频，或在这里生成的片段：把视频节点的输出连进来，即可按原比例观看并逐帧拖动查看；连线会替代节点自己的文件。连接到图片输入时取首帧；Seedance 可以把它作为参考视频，转写和 MOSS-VL 也可以读取它。",
  ),
  inputs: [VIEW_IN("Video", ["Video"])],
  outputs: [{ name: "video", type: "Video", mult: "1", label: l("Video", "视频") }],
  params: [VIEW_SIZE],
  exec: "source",
  preview: "video",
  icon: "clapperboard",
  spec: { status: "mvp-new", relatesTo: "ref.video", note: "1.1.0: a viewer input." },
};

const assetAudio: NodeDef = {
  id: "asset.audio",
  version: "1.1.0",
  category: "asset",
  title: l("Audio", "音频"),
  description: l("A sound file, or a sound wired in to hear and scrub: a voice, music, an effect.", "音频素材，或连进来试听、拖动查看的声音：人声、音乐或音效。"),
  detail: l(
    "A sound file: a voice, music or an effect. Or wire a voice-over, a dialogue or a voice in, to hear it and drag through its waveform; the wire takes the place of the node's own file. It can be a shot's reference sound, the recording a voice is made from, or speech to transcribe.",
    "音频文件：人声、音乐或音效。也可以把配音、对白或音色连进来，试听并在波形上拖动查看；连线会替代节点自己的文件。可以作为镜头的参考音频、复刻音色所用的录音，或要转写的语音。",
  ),
  inputs: [VIEW_IN("Audio", ["Audio", "VoiceProfile"])],
  outputs: [{ name: "audio", type: "Audio", mult: "1", label: l("Audio", "音频") }],
  params: [VIEW_SIZE],
  exec: "source",
  preview: "audio",
  icon: "audio-lines",
  spec: { status: "mvp-new", relatesTo: "ref.voice · ref.music · ref.sfx", note: "1.1.0: a viewer input; a voice shows its preview." },
};

// ─── References ────────────────────────────────────────────────────────────────────────────────────────

const refThreeView: NodeDef = {
  id: "ref.threeview",
  version: "1.0.0",
  category: "reference",
  title: l("Three-view", "三视图"),
  description: l(
    "One subject in three separate pictures, one view each (front, side, back), so it looks the same in every shot.",
    "同一主体的三张图，每张一个视角（正面、侧面、背面），让它在每个镜头里保持一致。",
  ),
  detail: l(
    "One subject in three pictures, one view each: the front, the side and the back, each in its own input, with its kind, a name and what must stay the same. One picture showing several views (a character sheet) fills one input only, so make the views as separate pictures. Wire it into image and video nodes so a product or a character looks the same in every shot; its views travel front first.",
    "同一主体的三张图，每张一个视角：正面、侧面、背面各连入自己的输入，加上类型、名称和必须保持不变的特征。一张图里画了几个视角（角色设定图）只能占一个输入，所以各视角要分开生成。连接到图片和视频节点，让同一个产品或角色在每个镜头里都保持一致；视图按正面优先的顺序传递。",
  ),
  inputs: [
    { name: "front", type: "Image", mult: "?", label: l("Front", "正面"), note: l("One picture of the subject alone, facing the camera. Not a sheet of several views.", "一张图：主体单独出现，正对镜头。不要用画了几个视角的设定图。") },
    { name: "side", type: "Image", mult: "?", label: l("Side", "侧面"), note: l("One picture of the subject alone, in profile.", "一张图：主体单独出现，正侧面。") },
    { name: "back", type: "Image", mult: "?", label: l("Back", "背面"), note: l("One picture of the subject alone, from behind.", "一张图：主体单独出现，背面。") },
  ],
  outputs: [{ name: "subject", type: "Subject", mult: "1", label: l("Subject", "主体"), note: l("Image inputs receive its views.", "连接到图片输入时传递各视图。") }],
  params: [
    {
      name: "kind",
      type: "enum",
      default: "product",
      options: [opt("product", "Product", "产品"), opt("person", "Person", "人物"), opt("character", "Character", "角色"), opt("object", "Object", "物体")],
      label: l("Kind", "类型"),
      shown: "node",
      reruns: true,
    },
    { name: "name", type: "text", default: "", maxLength: 80, label: l("Name", "名称"), shown: "node", reruns: true },
    {
      name: "words",
      type: "longtext",
      default: "",
      maxLength: 500,
      label: l("Description", "描述"),
      help: l("What must stay the same: colours, materials, marks.", "必须保持不变的特征：颜色、材质、标识。"),
      shown: "inspector",
      reruns: true,
    },
  ],
  exec: "local",
  preview: "threeview",
  icon: "box",
  spec: { status: "mvp-new", relatesTo: "scene.subject", note: "A Subject defined by three named views; outputs the Subject type." },
};

const ctlLighting: NodeDef = {
  id: "ctl.lighting",
  version: "1.0.0",
  category: "reference",
  title: l("Lighting", "灯光"),
  description: l("Where the key light comes from, its colour and how soft it is.", "主光的方向、色温与柔和程度。"),
  detail: l(
    "A lighting setup: the key light (window, lamp, sun and others), its colour temperature in kelvin and its softness, with direction and fill in the inspector. Video and image models take it as words added to the prompt, and the approval sheet says so.",
    "一套灯光：主光类型（窗光、台灯、阳光等）、色温（开尔文）和柔和程度，检查器里还有方向和补光。视频和图片模型以文字形式把它加进提示词，批准面板会写明这一点。",
  ),
  inputs: [],
  outputs: [{ name: "light", type: "LightRig", mult: "1", label: l("Light", "灯光") }],
  params: [
    {
      name: "key",
      type: "enum",
      default: "window",
      options: [
        opt("window", "Window", "窗光"),
        opt("overhead", "Overhead", "顶光"),
        opt("lamp", "Lamp", "台灯"),
        opt("backlight", "Backlight", "逆光"),
        opt("sun", "Sun", "日光"),
        opt("studio", "Studio softbox", "影棚柔光"),
      ],
      label: l("Key light", "主光"),
      shown: "node",
      reruns: true,
    },
    { name: "temperature", type: "number", default: 4300, min: 2000, max: 8000, step: 100, unit: "K", label: l("Colour", "色温"), shown: "node", reruns: true },
    { name: "softness", type: "number", default: 0.7, min: 0, max: 1, step: 0.05, label: l("Softness", "柔和度"), shown: "node", reruns: true },
    { name: "direction", type: "number", default: 300, min: 0, max: 359, step: 5, unit: "°", label: l("Direction", "方向"), help: l("Azimuth: 0° from behind the camera, 90° from the right.", "方位角：0° 为机位后方，90° 为右侧。"), shown: "inspector", reruns: true },
    { name: "fill", type: "number", default: 0.4, min: 0, max: 1, step: 0.05, label: l("Fill", "补光"), help: l("Fill to key: 0 is hard shadow, 1 is flat.", "补光与主光之比：0 为强烈阴影，1 为平光。"), shown: "inspector", reruns: true },
  ],
  exec: "local",
  preview: "light",
  icon: "sun",
  spec: { status: "spec-v0.1", note: "ctl.lighting as defined, without its optional light-reference input; adds the studio key." },
};

const ctlCamera: NodeDef = {
  id: "ctl.camera",
  version: "1.0.0",
  category: "reference",
  title: l("Camera move", "运镜"),
  description: l("How the camera moves through the shot: the move, its speed, the lens and the height.", "镜头如何运动：运动方式、速度、焦段与机位高度。"),
  detail: l(
    "How the camera moves through the shot: the move (static, push in, orbit, crane and others), its speed, the lens in millimetres and the camera height. Seedance takes it as words in the prompt; on MOSS-Image the lens and height set the framing.",
    "镜头在画面中如何运动：运动方式（固定、推镜、环绕、升降等）、速度、焦段（毫米）和机位高度。Seedance 以文字形式把它加进提示词；在 MOSS-Image 上，焦段和机位高度决定构图。",
  ),
  inputs: [],
  outputs: [{ name: "camera", type: "CameraMove", mult: "1", label: l("Camera", "运镜") }],
  params: [
    {
      name: "move",
      type: "enum",
      default: "push_in",
      options: [
        opt("static", "Static", "固定"),
        opt("push_in", "Push in", "推镜"),
        opt("pull_out", "Pull out", "拉镜"),
        opt("pan_left", "Pan left", "左摇"),
        opt("pan_right", "Pan right", "右摇"),
        opt("tilt_up", "Tilt up", "上摇"),
        opt("tilt_down", "Tilt down", "下摇"),
        opt("orbit", "Orbit", "环绕"),
        opt("crane_up", "Crane up", "升镜"),
        opt("handheld", "Handheld", "手持"),
      ],
      label: l("Move", "运动"),
      shown: "node",
      reruns: true,
    },
    {
      name: "speed",
      type: "enum",
      default: "slow",
      options: [opt("slow", "Slow", "慢"), opt("medium", "Medium", "中"), opt("fast", "Fast", "快")],
      label: l("Speed", "速度"),
      shown: "node",
      reruns: true,
    },
    { name: "lens", type: "number", default: 35, min: 14, max: 135, step: 1, unit: "mm", label: l("Lens", "焦段"), shown: "node", reruns: true },
    {
      name: "height",
      type: "enum",
      default: "eye",
      options: [opt("floor", "Floor", "地面"), opt("table", "Table top", "桌面"), opt("eye", "Eye level", "平视"), opt("high", "High", "高位")],
      label: l("Height", "机位高度"),
      shown: "inspector",
      reruns: true,
    },
  ],
  exec: "local",
  preview: "camera",
  icon: "video",
  spec: {
    status: "spec-v0.1",
    note: "ctl.camera as defined. pull_out, tilt_up, tilt_down, crane_up and handheld extend VideoParams.camera (the open question 'Camera moves' in the node definitions).",
  },
};

// ─── Generate ──────────────────────────────────────────────────────────────────────────────────────────

const genImage: NodeDef = {
  id: "gen.image",
  version: "1.0.0",
  category: "generate",
  title: l("Image · MOSS-Image", "生成图片 · MOSS-Image"),
  description: l(
    "Makes a still from words with MOSS-Image, good at text in the picture. Free demo service, rate-limited.",
    "用 MOSS-Image 根据文字生成图片，擅长画面中的文字。免费演示服务，有频率限制。",
  ),
  detail: l(
    "Makes a still from words with MOSS-Image, which is good at text inside the picture. A wired subject adds its name and description to the prompt; lighting and a camera move set the look and framing. Runs free on OpenMOSS's public demo, which allows only a few pictures a day.",
    "用 MOSS-Image 根据文字生成图片，擅长画面中的文字。连接的主体会把名称和描述加入提示词；灯光和运镜决定画面氛围与构图。在 OpenMOSS 的公开演示服务上免费运行，每天只能生成少量图片。",
  ),
  inputs: [
    { name: "prompt", type: "Text", mult: "?", label: l("Prompt", "提示词") },
    { name: "subject", type: "Subject", mult: "?", label: l("Subject", "主体"), note: l("Its name and description go into the prompt.", "其名称与描述会写入提示词。") },
    { name: "light", type: "LightRig", mult: "?", label: l("Light", "灯光") },
    { name: "camera", type: "CameraMove", mult: "?", label: l("Framing", "取景"), note: l("Lens and height set the framing.", "以焦段与机位高度确定取景。") },
  ],
  outputs: [{ name: "image", type: "Image", mult: "1", label: l("Image", "图片") }],
  params: [
    PROMPT,
    {
      name: "aspect",
      type: "enum",
      default: "16:9",
      options: ["16:9", "9:16", "1:1", "4:3", "3:4"].map((r) => opt(r, r, r)),
      label: l("Aspect", "画幅"),
      shown: "node",
      reruns: true,
    },
    {
      name: "quality",
      type: "enum",
      default: "fast",
      options: [opt("fast", "Fast · 30 steps", "快速 · 30 步"), opt("quality", "Quality · 50 steps", "精细 · 50 步")],
      label: l("Quality", "质量"),
      shown: "node",
      reruns: true,
    },
    {
      name: "size",
      type: "enum",
      default: "1mp",
      options: [opt("0.5mp", "0.5 MP", "0.5 MP"), opt("1mp", "1 MP", "1 MP"), opt("2mp", "2 MP", "2 MP")],
      label: l("Size", "尺寸"),
      shown: "inspector",
      reruns: true,
    },
    {
      name: "model",
      type: "enum",
      default: "sft",
      options: [opt("sft", "MOSS-Image SFT", "MOSS-Image SFT"), opt("base", "MOSS-Image Base", "MOSS-Image Base")],
      label: l("Model", "模型"),
      shown: "inspector",
      reruns: true,
    },
    SEED,
    {
      name: "negative",
      type: "longtext",
      default: "nsfw, worst quality, bad anatomy, watermark, jpeg artifact",
      maxLength: 500,
      label: l("Avoid", "避免"),
      shown: "inspector",
      reruns: true,
    },
  ],
  exec: "api",
  capability: "image.generate",
  preview: "output-image",
  icon: "sparkles",
  spec: { status: "spec-v0.1", note: "gen.image (Keyframes) as defined, routed to MOSS-Image through its official Hugging Face Space." },
};

/** Seedream on Volcengine Ark, by model: the label in the inspector and the Ark id the gateway sends. */
export const SEEDREAM_MODELS = ["seedream-5.0", "seedream-5.0-pro", "seedream-5.0-flash"] as const;

const genSeedream: NodeDef = {
  id: "gen.seedream",
  version: "1.0.0",
  category: "generate",
  title: l("Image · Seedream", "生成图片 · Seedream"),
  description: l(
    "Makes a still from words and reference pictures with Seedream 5.0: the same face, product or style across pictures.",
    "用 Seedream 5.0 根据文字和参考图生成图片：让同一张脸、同一产品或同一风格贯穿多张图片。",
  ),
  detail: l(
    "Makes a still with Seedream 5.0 on Volcengine Ark, from words and up to ten reference pictures. Wire a picture in to keep what it shows. A three-view takes three pictures, one view each: make a character's front from words, then its side and its back, each with the front wired in and each prompt asking for that one view, and wire each into its own input of the three-view. A prompt for several views at once makes one sheet, which a three-view can't split. A wired subject sends its views as references and its words into the prompt; lighting and a camera move set the look and framing. Uses your Ark key: ¥0.30 a picture on Pro, ¥0.12 on Flash.",
    "用火山方舟上的 Seedream 5.0 根据文字和最多 10 张参考图生成图片。连进来的图片会被保持。三视图需要三张图，每张一个视角：先用文字生成角色正面，再把正面连进来，分别生成侧面和背面，每条提示词只写这一个视角，然后把每张图连到三视图对应的输入。一条提示词同时要几个视角，会画成一张设定图，三视图无法把它拆开。连接的主体会把各视图作为参考图发送，并把描述写入提示词；灯光和运镜决定画面氛围与构图。使用你的方舟密钥：Pro 每张 ¥0.30，Flash 每张 ¥0.12。",
  ),
  inputs: [
    { name: "prompt", type: "Text", mult: "?", label: l("Prompt", "提示词") },
    { name: "refs", type: "Image", mult: "*", label: l("References", "参考图"), note: l("Up to ten pictures whose face, product or style to keep.", "最多 10 张，保持其中的面孔、产品或风格。") },
    { name: "subject", type: "Subject", mult: "*", label: l("Subjects", "主体"), note: l("Their views go as references; each one's name and description into the prompt.", "其视图作为参考图发送；每个主体的名称与描述写入提示词。") },
    { name: "light", type: "LightRig", mult: "?", label: l("Light", "灯光") },
    { name: "camera", type: "CameraMove", mult: "?", label: l("Framing", "取景"), note: l("Lens and height set the framing.", "以焦段与机位高度确定取景。") },
  ],
  outputs: [{ name: "image", type: "Image", mult: "1", label: l("Image", "图片") }],
  params: [
    PROMPT,
    {
      name: "aspect",
      type: "enum",
      default: "16:9",
      options: ["16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3", "21:9"].map((r) => opt(r, r, r)),
      label: l("Aspect", "画幅"),
      shown: "node",
      reruns: true,
    },
    {
      name: "model",
      type: "enum",
      default: "seedream-5.0-pro",
      options: [
        opt("seedream-5.0-pro", "Seedream 5.0 Pro · ¥0.30", "Seedream 5.0 Pro · ¥0.30"),
        opt("seedream-5.0", "Seedream 5.0 Lite · ¥0.22", "Seedream 5.0 Lite · ¥0.22"),
        opt("seedream-5.0-flash", "Seedream 5.0 Flash · ¥0.12", "Seedream 5.0 Flash · ¥0.12"),
      ],
      label: l("Model", "模型"),
      shown: "node",
      reruns: true,
    },
    {
      name: "size",
      type: "enum",
      default: "2k",
      options: [opt("2k", "2K", "2K"), opt("4k", "4K", "4K")],
      label: l("Size", "尺寸"),
      shown: "inspector",
      reruns: true,
    },
  ],
  exec: "api",
  capability: "image.generate",
  preview: "output-image",
  icon: "images",
  spec: { status: "mvp-new", relatesTo: "gen.image", note: "Keyframes routed to Seedream 5.0 on Volcengine Ark: reference pictures keep a character or a product the same (a three-view's views, one picture each)." },
};

const genI2v: NodeDef = {
  id: "gen.i2v",
  version: "1.2.0",
  category: "generate",
  title: l("Image → video · Seedance", "图生视频 · Seedance"),
  description: l(
    "Animates a first frame into a shot, optionally ending on a last frame, following the camera and the light.",
    "以首帧图片生成镜头，可指定尾帧，并遵循运镜与灯光。",
  ),
  detail: l(
    "Animates a first frame into a shot with Seedance, optionally ending on a last frame, following the camera move and the light. Choose the model, resolution and length; a wired Length sets it in whole seconds. Priced before it runs; Seedance 2.x opens once the Ark account is activated.",
    "用 Seedance 以首帧图片生成镜头，可以指定尾帧，并遵循运镜与灯光。可选择模型、分辨率和时长；连接时长节点时按整秒取值。运行前先报价；Seedance 2.x 需要方舟账户开通后才能使用。",
  ),
  inputs: [
    { name: "keyframe", type: "Image", mult: "1", label: l("First frame", "首帧") },
    { name: "last_frame", type: "Image", mult: "?", label: l("Last frame", "尾帧") },
    { name: "prompt", type: "Text", mult: "?", label: l("Prompt", "提示词") },
    { name: "subject", type: "Subject", mult: "*", label: l("Subjects", "主体"), note: l("Words only: Seedance cannot mix frames and references.", "仅使用文字：Seedance 不能同时使用首帧与参考图。") },
    { name: "camera", type: "CameraMove", mult: "?", label: l("Camera", "运镜") },
    { name: "light", type: "LightRig", mult: "?", label: l("Light", "灯光") },
    { name: "duration", type: "Duration", mult: "?", label: l("Length", "时长"), note: l("A Length node: the clip is made to it (whole seconds, in the model's range); it replaces the duration set on the node. Wire the same one into the shot's voice-over.", "时长节点：按它生成视频（取整秒，限模型支持的范围），会替代节点上设置的时长。可与这个镜头的配音连接同一个时长节点。"), since: "1.1.0" },
  ],
  outputs: [{ name: "video", type: "Video", mult: "1", label: l("Video", "视频") }],
  params: [
    PROMPT,
    SEEDANCE_MODEL,
    RESOLUTION,
    DURATION,
    {
      name: "ratio",
      type: "enum",
      default: "adaptive",
      options: [opt("adaptive", "Follow the frame", "跟随首帧"), ...RATIOS.map((r) => opt(r, r, r))],
      label: l("Aspect", "画幅"),
      help: l("Seedance 2.5 always follows the first frame.", "Seedance 2.5 始终跟随首帧画幅。"),
      shown: "inspector",
      reruns: true,
    },
    AUDIO,
    SEED,
  ],
  exec: "api",
  capability: "video.generate",
  preview: "output-video",
  icon: "film",
  spec: { status: "spec-v0.1", note: "gen.i2v as defined, routed to Seedance on Volcengine Ark (first frame, or first and last frame)." },
};

const genT2v: NodeDef = {
  id: "gen.t2v",
  version: "1.2.0",
  category: "generate",
  title: l("Text → video · Seedance", "文生视频 · Seedance"),
  description: l(
    "Makes a shot from words, or from words plus reference images, a three-view subject, clips and sound.",
    "根据文字生成镜头，或结合参考图、三视图主体、参考视频与音频生成。",
  ),
  detail: l(
    "Makes a shot from words with Seedance, or from words plus reference images, a three-view subject, reference clips and sounds. Camera and light go in as words, a wired Length sets the duration, and it can generate synchronised sound. Priced before it runs.",
    "用 Seedance 根据文字生成镜头，也可以结合参考图、三视图主体、参考视频和参考音频。运镜和灯光以文字形式加入，连接时长节点可设定时长，还可以同时生成同步的声音。运行前先报价。",
  ),
  inputs: [
    { name: "prompt", type: "Text", mult: "?", label: l("Prompt", "提示词") },
    { name: "refs", type: "Image", mult: "*", label: l("Reference images", "参考图") },
    { name: "subject", type: "Subject", mult: "*", label: l("Subjects", "主体"), note: l("Each one's views become reference images, named in the prompt: several characters, a product and a place in one shot.", "每个主体的视图都作为参考图，并在提示词中点名：一个镜头里可以有几个角色、一个产品和一个场景。") },
    { name: "camera", type: "CameraMove", mult: "?", label: l("Camera", "运镜") },
    { name: "light", type: "LightRig", mult: "?", label: l("Light", "灯光") },
    { name: "ref_video", type: "Video", mult: "*", label: l("Reference clips", "参考视频"), note: l("Only clips generated here in the last 24 h (Seedance needs a public URL).", "仅限 24 小时内在此生成的视频（Seedance 需要公网地址）。") },
    { name: "ref_audio", type: "Audio", mult: "*", label: l("Reference sound", "参考音频") },
    { name: "duration", type: "Duration", mult: "?", label: l("Length", "时长"), note: l("A Length node: the clip is made to it (whole seconds, in the model's range); it replaces the duration set on the node. Wire the same one into the shot's voice-over.", "时长节点：按它生成视频（取整秒，限模型支持的范围），会替代节点上设置的时长。可与这个镜头的配音连接同一个时长节点。"), since: "1.1.0" },
  ],
  outputs: [{ name: "video", type: "Video", mult: "1", label: l("Video", "视频") }],
  params: [
    PROMPT,
    SEEDANCE_MODEL,
    RESOLUTION,
    DURATION,
    {
      name: "ratio",
      type: "enum",
      default: "16:9",
      options: [...RATIOS.map((r) => opt(r, r, r)), opt("adaptive", "Model decides", "由模型决定")],
      label: l("Aspect", "画幅"),
      shown: "node",
      reruns: true,
    },
    AUDIO,
    SEED,
  ],
  exec: "api",
  capability: "video.generate",
  preview: "output-video",
  icon: "wand-sparkles",
  spec: { status: "spec-v0.1", note: "gen.t2v as defined, routed to Seedance; adds optional reference inputs (minor version), mapped to omni-reference." },
};

/** The voice the Moss API's own examples use; it works for any account and needs no cloning. */
export const DEFAULT_VOICE_ID = "94aa4989-c7e9-5007-ae42-ab401823e6c9";

export const MOSS_TTS_MODELS = ["moss-tts-1.5-flash", "moss-tts-1.0-pro"] as const;

/** Pronunciation languages MOSS-TTS 1.5 Flash accepts, by their API names (it never translates). */
const TTS_LANGUAGES: Array<[string, string, string]> = [
  ["Chinese", "Chinese", "中文"],
  ["Cantonese", "Cantonese", "粤语"],
  ["English", "English", "英语"],
  ["Japanese", "Japanese", "日语"],
  ["Korean", "Korean", "韩语"],
  ["French", "French", "法语"],
  ["German", "German", "德语"],
  ["Spanish", "Spanish", "西班牙语"],
  ["Italian", "Italian", "意大利语"],
  ["Portuguese", "Portuguese", "葡萄牙语"],
  ["Russian", "Russian", "俄语"],
  ["Arabic", "Arabic", "阿拉伯语"],
  ["Thai", "Thai", "泰语"],
  ["Vietnamese", "Vietnamese", "越南语"],
  ["Malay", "Malay", "马来语"],
  ["Tagalog", "Tagalog", "他加禄语"],
  ["Hindi", "Hindi", "印地语"],
  ["Persian", "Persian", "波斯语"],
  ["Turkish", "Turkish", "土耳其语"],
  ["Hebrew", "Hebrew", "希伯来语"],
  ["Greek", "Greek", "希腊语"],
  ["Dutch", "Dutch", "荷兰语"],
  ["Swedish", "Swedish", "瑞典语"],
  ["Danish", "Danish", "丹麦语"],
  ["Finnish", "Finnish", "芬兰语"],
  ["Polish", "Polish", "波兰语"],
  ["Czech", "Czech", "捷克语"],
  ["Hungarian", "Hungarian", "匈牙利语"],
  ["Romanian", "Romanian", "罗马尼亚语"],
  ["Macedonian", "Macedonian", "马其顿语"],
  ["Swahili", "Swahili", "斯瓦希里语"],
];

const genTts: NodeDef = {
  id: "gen.tts",
  version: "1.3.0",
  category: "generate",
  title: l("Voice-over · MOSS-TTS", "配音 · MOSS-TTS"),
  description: l(
    "Speaks a line in a chosen voice with MOSS-TTS, fitted to a length if you give one. Its audio can be a shot's reference sound.",
    "用 MOSS-TTS 以所选音色朗读台词，可指定时长。生成的音频可作为镜头的参考音频。",
  ),
  detail: l(
    "Speaks a line in a chosen voice with MOSS-TTS 1.5 Flash or 1.0 Pro, fitted to a length when you give one. Delivery marks in the line are made on the take, and every take is heard back. Wire a Line, a Voice and a Length to share them; the audio can be a shot's reference sound.",
    "用 MOSS-TTS 1.5 Flash 或 1.0 Pro 以所选音色朗读台词，给定时长时会恰好贴合。台词中的语气标注在生成的音频上做出，每个版本都会听写核对。连接台词、音色和时长节点即可共用它们；生成的音频可作为镜头的参考音频。",
  ),
  inputs: [
    { name: "line", type: "Line", mult: "?", label: l("Line", "台词"), note: l("A Line node, marked for how it is said, or plain text; spoken before the line typed on the node.", "台词节点（可标注怎么说）或纯文本；先于节点上填写的台词朗读。") },
    { name: "voice", type: "VoiceProfile", mult: "?", label: l("Voice", "音色"), note: l("A Voice node (one voice for every voice-over wired to it), a designed voice or one from a recording; it replaces the voice chosen on the node.", "音色节点（连接的每个配音都用这个音色）、设计或复刻的音色；会替代节点上选择的音色。"), since: "1.1.0" },
    { name: "duration", type: "Duration", mult: "?", label: l("Length", "时长"), note: l("A Length node: the speech fits it exactly; it replaces the length set on the node. Wire the same one into the shot it goes with.", "时长节点：语音恰好占满该时长，会替代节点上设置的时长。可与对应镜头连接同一个时长节点。"), since: "1.3.0" },
    { name: "reading", type: "ReadingGuide", mult: "*", label: l("Reading", "读法"), note: l("How words are read: pinyin for names and words with several readings, words to say for numbers and brands.", "词语怎么读：人名和多音词的拼音，数字和品牌要读的文字。"), since: "1.2.0" },
  ],
  outputs: [{ name: "audio", type: "Audio", mult: "1", label: l("Audio", "音频") }],
  params: [
    {
      name: "line",
      type: "longtext",
      default: "",
      maxLength: 2000,
      label: l("Line", "台词"),
      help: l(
        "What to say, and how, for this voice-over alone (a Line node can be shared and wired into several). In the line editor, select words to stress them, soften them, draw them out, run them together, slow them or speed them up, or give their reading; type / between two characters for a pause. As text the marks read [stress]words[/stress], [light] [long] [together] [slow] [fast], [pause 0.8s] and {重庆|chong2 qing4}. Numbers voices misread are written out.",
        "这一条配音要说的话和说法（台词节点可以共用，连接到多个配音）。在台词编辑器里选中文字，可标重读、轻读、拖长、连读、放慢、加快或读音；在两字之间输入 / 加停顿。写成文字时标注为 [stress]词语[/stress]、[light] [long] [together] [slow] [fast]、[pause 0.8s] 和 {重庆|chong2 qing4}。容易读错的数字会自动写成文字。",
      ),
      shown: "node",
      reruns: true,
    },
    {
      name: "voice",
      type: "voice",
      default: DEFAULT_VOICE_ID,
      label: l("Voice", "音色"),
      help: l("Voices on your Moss API account, or a voice id from the Mossland voice library.", "Moss API 账户中的音色，或 Mossland 音色库中的音色 ID。"),
      shown: "node",
      reruns: true,
    },
    {
      name: "duration",
      type: "number",
      default: 0,
      min: 0,
      max: 120,
      step: 0.5,
      unit: "s",
      label: l("Length", "时长"),
      help: l("0 keeps the voice's own pace; a number fits the speech to it, such as its shot's length. A wired Length node replaces it.", "0 为自然语速；填写秒数则让语音恰好占满该时长，例如对应镜头的时长。连接时长节点时以它为准。"),
      shown: "node",
      reruns: true,
    },
    {
      name: "model",
      type: "enum",
      default: "moss-tts-1.5-flash",
      options: [opt("moss-tts-1.5-flash", "MOSS-TTS 1.5 Flash", "MOSS-TTS 1.5 Flash"), opt("moss-tts-1.0-pro", "MOSS-TTS 1.0 Pro", "MOSS-TTS 1.0 Pro")],
      label: l("Model", "模型"),
      help: l("Same price. 1.5 Flash takes pauses and a language; 1.0 Pro is the earlier flagship.", "价格相同。1.5 Flash 支持停顿与语言设置；1.0 Pro 为上一代旗舰。"),
      shown: "inspector",
      reruns: true,
    },
    {
      name: "language",
      type: "enum",
      default: "auto",
      options: [opt("auto", "Detect", "自动识别"), ...TTS_LANGUAGES.map(([v, en, zh]) => opt(v, en, zh))],
      label: l("Language", "语言"),
      help: l("How to pronounce the line; it is not translated. 1.5 Flash only.", "按哪种语言发音，不会翻译。仅 1.5 Flash。"),
      shown: "inspector",
      reruns: true,
    },
  ],
  exec: "api",
  capability: "speech.generate",
  preview: "output-audio",
  icon: "mic",
  spec: {
    status: "spec-v0.1",
    note: "gen.tts (Narration) on MOSS-TTS through the Moss API. The line arrives as a Line (a Line node, or Text as it is); the voice as a VoiceProfile (a Voice node from the account's library, voice design or a recording) or an account voice id; the length as a Duration (a Length node) or the duration setting, mapped to expected_duration_sec. Delivery marks (stress, light, held, run together, pace, pauses) are made on the take by the adapter: the line is voiced as written and with markers, the takes are aligned, the marked words are reshaped. No emotion or word timings yet.",
  },
};

const RESULT = (en: string, zh: string): ParamDef => ({
  name: "result",
  type: "result",
  default: null,
  label: l(en, zh),
  help: l("Written by the run; run again for a new answer.", "由运行写入；再次运行会得到新的结果。"),
  shown: "node",
  reruns: false,
});

const genVoice: NodeDef = {
  id: "gen.voice",
  version: "1.0.0",
  category: "generate",
  title: l("Voice design · MOSS", "音色设计 · MOSS"),
  description: l(
    "Creates a new voice from a description, with no real speaker behind it. Wire it into a voice-over or a dialogue.",
    "根据描述创建一个全新的音色，背后没有真人。可连接到配音或对白节点。",
  ),
  detail: l(
    "Creates a new voice from a description (age, timbre, mood, pace, accent), with no real speaker behind it, and speaks a preview line in it. Wire it into voice-overs and dialogues. Each run makes a different voice, so keep the take you like.",
    "根据描述（年龄、音色、情绪、语速、口音）创建一个全新的音色，背后没有真人，并用它说一句试听。可连接到配音和对白。每次运行都会得到不同的声音，请保留你喜欢的版本。",
  ),
  inputs: [],
  outputs: [{ name: "voice", type: "VoiceProfile", mult: "1", label: l("Voice", "音色"), note: l("Audio inputs receive its preview.", "连接到音频输入时传递试听音频。") }],
  params: [
    {
      name: "describe",
      type: "longtext",
      default: "",
      maxLength: 500,
      label: l("Describe the voice", "音色描述"),
      help: l("Age, gender, timbre, mood, pace, accent. For example: a warm, unhurried woman in her forties who smiles as she talks.", "年龄、性别、音色、情绪、语速、口音。例如：温暖从容的四十岁女声，说话时带着笑意。"),
      shown: "node",
      reruns: true,
    },
    {
      name: "preview",
      type: "longtext",
      default: "你好，很高兴认识你。今天想聊点什么？",
      maxLength: 300,
      label: l("Preview line", "试听台词"),
      help: l("What the new voice says in its preview.", "新音色在试听中说的话。"),
      shown: "node",
      reruns: true,
    },
    { name: "name", type: "text", default: "", maxLength: 60, label: l("Name", "名称"), shown: "inspector", reruns: false },
  ],
  exec: "api",
  capability: "voice.create",
  preview: "output-voice",
  icon: "audio-waveform",
  spec: {
    status: "spec-v0.1",
    note: "gen.voice on MOSS-VoiceGenerator through the Moss API: one voice per run, so the defined candidates are takes; the output VoiceProfile has no consent grant because no real speaker is behind it.",
  },
};

const refVoice: NodeDef = {
  id: "ref.voice",
  version: "1.0.0",
  category: "reference",
  title: l("Voice from a recording · MOSS", "参考音色 · MOSS"),
  description: l(
    "Makes a reusable voice from a recording of up to 30 s. Only with the speaker's consent.",
    "用一段不超过 30 秒的录音复刻出可复用的音色。须获得说话人本人同意。",
  ),
  detail: l(
    "Makes a reusable voice with MOSS from 6 to 30 seconds of clean speech. Only with the speaker's consent, a switch only you can turn on. The new voice says a preview line you choose and can be wired into voice-overs and dialogues.",
    "用 MOSS 从 6 到 30 秒的清晰语音复刻出可复用的音色。必须获得说话人本人同意，这个开关只能由你打开。新音色会说一句你选的试听句，可连接到配音和对白。",
  ),
  inputs: [
    { name: "sample", type: "Audio", mult: "1", label: l("Recording", "录音"), note: l("WAV, MP3, M4A or FLAC; 6–30 s of clean speech, under 10 MB.", "WAV、MP3、M4A 或 FLAC；6–30 秒清晰的人声，不超过 10 MB。") },
  ],
  outputs: [{ name: "voice", type: "VoiceProfile", mult: "1", label: l("Voice", "音色"), note: l("Audio inputs receive its preview.", "连接到音频输入时传递试听音频。") }],
  params: [
    {
      name: "consent",
      type: "bool",
      default: false,
      label: l("The speaker agreed", "已获本人同意"),
      help: l("Required. The person whose voice this is agreed to it being used here.", "必填。录音中的人同意在此使用其声音。"),
      shown: "node",
      reruns: false,
      personOnly: true,
    },
    { name: "name", type: "text", default: "", maxLength: 60, label: l("Name", "名称"), shown: "node", reruns: false },
    {
      name: "preview",
      type: "longtext",
      default: "你好，这是我的声音。",
      maxLength: 300,
      label: l("Preview line", "试听台词"),
      help: l("What the new voice says in its preview.", "新音色在试听中说的话。"),
      shown: "inspector",
      reruns: true,
    },
  ],
  exec: "api",
  capability: "voice.create",
  preview: "output-voice",
  icon: "mic-vocal",
  spec: {
    status: "spec-v0.1",
    note: "ref.voice through MOSI's voice cloning: the recording is an Audio input instead of a span; consent is a required switch standing in for the defined grant; the provider makes the voice, so the node runs (api) instead of local.",
  },
};

const genDialogue: NodeDef = {
  id: "gen.dialogue",
  version: "1.3.0",
  category: "generate",
  title: l("Dialogue · MOSS-TTSD", "对白 · MOSS-TTSD"),
  description: l(
    "Voices a conversation between two people with natural turns: podcasts, interviews, skits. Each take is checked against the script.",
    "生成两人之间自然轮转的对话：播客、访谈、情景短剧。每次生成都会对照台本核对。",
  ),
  detail: l(
    "Voices a conversation between two speakers: podcasts, interviews, skits. Together on MOSS-TTSD for natural turns, checked against the script; or line by line on MOSS-TTS, each speaker's lines in one take, when the script carries delivery marks or pinyin.",
    "为两位说话人生成对话：播客、访谈、情景短剧。整段在 MOSS-TTSD 上生成，轮转自然，并对照台本核对；台本带语气标注或拼音时，在 MOSS-TTS 上逐句生成，每位说话人的台词一次生成。",
  ),
  inputs: [
    { name: "script", type: "Line", mult: "?", label: l("Script", "台本"), note: l("A Line node with one “Name: words” turn per line, a table of speaker and line, or text; read before the node's own script.", "每行一句“名字：台词”的台词节点、说话人与台词两列的表格，或文本；先于节点上的台本。") },
    { name: "voice_a", type: "VoiceProfile", mult: "?", label: l("Voice A", "音色 A"), note: l("A Voice node, a designed voice or one from a recording.", "音色节点、设计或复刻的音色。") },
    { name: "voice_b", type: "VoiceProfile", mult: "?", label: l("Voice B", "音色 B"), note: l("A Voice node, a designed voice or one from a recording.", "音色节点、设计或复刻的音色。") },
    { name: "reading", type: "ReadingGuide", mult: "*", label: l("Reading", "读法"), note: l("How words are read. MOSS-TTSD takes no pinyin: a script with pinyin readings is voiced line by line.", "词语怎么读。MOSS-TTSD 不接受拼音：带拼音读法的台本会逐句生成。"), since: "1.2.0" },
  ],
  outputs: [{ name: "audio", type: "Audio", mult: "1", label: l("Audio", "音频") }],
  params: [
    {
      name: "script",
      type: "longtext",
      default: "",
      maxLength: 6000,
      label: l("Script", "台本"),
      help: l(
        "One turn per line: “Name: words”. The first name is speaker A, the second speaker B. Marks as on a voice-over (stress, light, drawn out, run together, slower, faster, pauses, readings); a script with delivery marks is voiced line by line, where they are made.",
        "每行一句：“名字：台词”。第一个名字是 A，第二个是 B。可用与配音相同的标注（重读、轻读、拖长、连读、放慢、加快、停顿、读音）；带语气标注的台本会逐句生成，标注才能生效。",
      ),
      shown: "node",
      reruns: true,
    },
    { name: "voice_a", type: "voice", default: DEFAULT_VOICE_ID, label: l("Voice A", "音色 A"), help: l("Used when no voice is wired into Voice A.", "未连接音色 A 时使用。"), shown: "inspector", reruns: true },
    { name: "voice_b", type: "voice", default: DEFAULT_VOICE_ID, label: l("Voice B", "音色 B"), help: l("Used when no voice is wired into Voice B.", "未连接音色 B 时使用。"), shown: "inspector", reruns: true },
    {
      name: "voicing",
      type: "enum",
      default: "together",
      options: [
        { value: "together", label: l("Together · MOSS-TTSD", "整段 · MOSS-TTSD") },
        { value: "lines", label: l("Line by line · MOSS-TTS", "逐句 · MOSS-TTS") },
      ],
      label: l("Voicing", "生成方式"),
      help: l(
        "Together gives natural turn-taking; the take is checked, and voiced again line by line if lines went missing. Line by line is steadier for slow or very different voices.",
        "整段生成轮转更自然；生成后会核对，缺句时自动逐句重配。逐句生成对语速慢或差异大的音色更稳定。",
      ),
      shown: "inspector",
      reruns: true,
      since: "1.1.0",
    },
  ],
  exec: "api",
  capability: "speech.generate",
  preview: "output-audio",
  icon: "messages-square",
  spec: {
    status: "spec-v0.1",
    note: "gen.dialogue on MOSS-TTSD: lines arrive as one script (a Line with one turn per line, Text, or a Table as Markdown rows), two speakers, one mixed track; the defined per-speaker stems, gap and overlap are not offered by the API.",
  },
};

const anTranscribe: NodeDef = {
  id: "an.transcribe",
  version: "1.1.0",
  category: "understand",
  title: l("Transcribe · MOSS-Transcribe", "转写 · MOSS-Transcribe"),
  description: l(
    "Turns the speech in a sound or a clip into words: the transcript, lines by speaker, or timed captions (SRT).",
    "把音频或视频里的语音转成文字：全文、按说话人分行，或带时间轴的字幕（SRT）。",
  ),
  detail: l(
    "Turns the speech in a sound or a clip into words: the whole transcript, lines by speaker, or timed captions (SRT). Diarize Pro tells speakers apart and takes key terms; a wired reading guide's words become key terms, so names come out right.",
    "把音频或视频里的语音转成文字：完整文本、按说话人分行，或带时间轴的字幕（SRT）。Diarize Pro 能区分说话人并接收关键词；连接的读法表中的词会作为关键词，让名字转写得更准。",
  ),
  inputs: [
    { name: "audio", type: "Audio", mult: "?", label: l("Sound", "音频") },
    { name: "video", type: "Video", mult: "?", label: l("Clip", "视频") },
    { name: "reading", type: "ReadingGuide", mult: "*", label: l("Reading guide", "读法表"), note: l("Its words become key terms on Diarize Pro, so names and brands are written right.", "其中的词在 Diarize Pro 上作为关键词，人名和品牌名能写对。"), since: "1.1.0" },
  ],
  outputs: [{ name: "text", type: "Text", mult: "1", label: l("Text", "文本") }],
  params: [
    {
      name: "format",
      type: "enum",
      default: "plain",
      options: [opt("plain", "Transcript", "全文"), opt("speakers", "Lines by speaker", "按说话人分行"), opt("srt", "Captions (SRT)", "字幕（SRT）")],
      label: l("Output", "输出"),
      shown: "node",
      reruns: true,
    },
    {
      name: "model",
      type: "enum",
      default: "pro",
      options: [opt("pro", "Diarize Pro", "Diarize Pro"), opt("standard", "Transcribe 1.0", "Transcribe 1.0")],
      label: l("Model", "模型"),
      help: l("Pro tells speakers apart, gives timings and takes key terms (¥2 an hour); 1.0 gives the transcript only (¥0.80 an hour).", "Pro 能区分说话人、给出时间轴并支持关键词（每小时 ¥2）；1.0 只给全文（每小时 ¥0.80）。"),
      shown: "inspector",
      reruns: true,
    },
    {
      name: "keyterms",
      type: "text",
      default: "",
      maxLength: 600,
      label: l("Key terms", "关键词"),
      help: l("Names, brands and jargon to get right, separated by commas (up to 20). Pro only.", "需要识别准确的人名、品牌和术语，用逗号分隔（最多 20 个）。仅 Pro。"),
      shown: "inspector",
      reruns: true,
    },
    RESULT("Transcript", "转写结果"),
  ],
  exec: "api",
  capability: "speech.transcribe",
  preview: "output-text",
  icon: "captions",
  spec: { status: "mvp-new", relatesTo: "out.captions", note: "Speech to words through MOSS-Transcribe: a transcript, speaker turns or SRT captions from any Audio or Video. Captions from real speech, where out.captions needs voiced lines with word timings." },
};

const anDescribe: NodeDef = {
  id: "an.describe",
  version: "1.0.0",
  category: "understand",
  title: l("Describe · MOSS-VL", "看图理解 · MOSS-VL"),
  description: l(
    "Looks at pictures or a clip and answers in words: a description, a prompt to make it again, the text in it, a critique, or your question.",
    "看图片或视频并用文字回答：画面描述、可复用的提示词、画面中的文字、改进意见，或你的问题。",
  ),
  detail: l(
    "Looks at up to five pictures, or one clip, with MOSS-VL and answers in words: a description, a prompt to make it again, the text in it, a critique, or your own question. The answer is the node's output, ready to wire into a prompt. Free for a limited time.",
    "用 MOSS-VL 看最多五张图片或一段视频，并用文字回答：画面描述、可复用的提示词、画面中的文字、改进意见，或你自己的问题。回答就是节点的输出，可直接连接到提示词。限时免费。",
  ),
  inputs: [
    { name: "images", type: "Image", mult: "*", label: l("Pictures", "图片"), note: l("Up to 5; no clip at the same time.", "最多 5 张；不能同时连接视频。") },
    { name: "video", type: "Video", mult: "?", label: l("Clip", "视频") },
    { name: "question", type: "Text", mult: "?", label: l("Question", "问题"), note: l("Added to the question on the node.", "接在节点上的问题之后。") },
  ],
  outputs: [{ name: "text", type: "Text", mult: "1", label: l("Text", "文本") }],
  params: [
    {
      name: "task",
      type: "enum",
      default: "describe",
      options: [
        opt("describe", "Describe it", "描述画面"),
        opt("prompt", "Write a prompt", "写成提示词"),
        opt("text", "Read the text", "读出文字"),
        opt("critique", "Critique it", "提出改进"),
        opt("ask", "Answer my question", "回答问题"),
      ],
      label: l("Task", "任务"),
      shown: "node",
      reruns: true,
    },
    {
      name: "question",
      type: "longtext",
      default: "",
      maxLength: 2000,
      label: l("Question", "问题"),
      help: l("Optional for the first four tasks, where it adds a focus; required for “Answer my question”.", "前四种任务中可选，用于补充关注点；“回答问题”时必填。"),
      shown: "node",
      reruns: true,
    },
    {
      name: "language",
      type: "enum",
      default: "zh",
      options: [opt("zh", "Chinese", "中文"), opt("en", "English", "英文")],
      label: l("Answer in", "回答语言"),
      shown: "inspector",
      reruns: true,
    },
    RESULT("Answer", "回答"),
  ],
  exec: "api",
  capability: "vision.describe",
  preview: "output-text",
  icon: "scan-eye",
  spec: { status: "mvp-new", note: "Pictures or a clip to words through MOSS-VL (free for a limited time): describe, reverse a prompt, read text (OCR), critique, or answer a question." },
};

const refReading: NodeDef = {
  id: "ref.reading",
  version: "1.0.0",
  category: "reference",
  title: l("Reading guide", "读法表"),
  description: l(
    "How words should be read: pinyin for names, place names and words with several readings; what to say for brands, abbreviations and numbers. Voice-overs and dialogues follow it; transcription takes its words as key terms.",
    "规定词语怎么读：人名、地名和多音词标注拼音，品牌、缩写和数字写出要读的文字。配音和对白按它朗读，转写把其中的词作为关键词。",
  ),
  detail: l(
    "A word list of how words are read: tone-numbered pinyin for names, places and words with several readings, or what to say for brands, abbreviations and symbols; numbers voices misread can be written out. Voice-overs and dialogues follow it, and transcription takes its words as key terms.",
    "一张规定词语读法的词表：人名、地名和多音词用带声调数字的拼音，品牌、缩写和符号写出要读的文字；容易读错的数字可以写成文字。配音和对白按它朗读，转写把其中的词作为关键词。",
  ),
  inputs: [],
  outputs: [{ name: "reading", type: "ReadingGuide", mult: "1", label: l("Reading guide", "读法表"), note: l("Wire into voice-overs, dialogues and transcription.", "连接到配音、对白和转写。") }],
  params: [
    {
      name: "rules",
      type: "rows",
      default: [["", ""]],
      label: l("Rules", "规则"),
      help: l(
        "Words read the same way in every line wired to the guide, each with its reading: pinyin with tone numbers replaces the characters (重庆 chong2 qing4; 5 for the neutral tone: 东西 dong1 xi5; r for erhua); anything else is said instead (MOSS 莫斯, GitHub Git Hub). A reading for one place, and how a line is delivered, are marked on the line itself.",
        "在连接到读法表的每句台词里都按同样方式读的词，每个词配一个读法：带声调数字的拼音会替换原字（重庆 chong2 qing4；轻声写 5：东西 dong1 xi5；儿化写 r）；其他文字会被改读（MOSS 莫斯，GitHub Git Hub）。只在一处的读音和整句的语气，直接标在台词上。",
      ),
      shown: "node",
      reruns: true,
    },
    {
      name: "numbers",
      type: "bool",
      default: true,
      label: l("Write out numbers", "数字写成文字"),
      help: l("Money, clock times, phone numbers and other long digit strings, which voices misread (¥210 was said 二百一, a phone number made the voice loop).", "金额、时刻、电话号码和其他长串数字容易读错（¥210 曾被读成“二百一”，一个电话号码让语音反复重读）。"),
      shown: "node",
      reruns: true,
    },
  ],
  exec: "local",
  preview: "reading",
  icon: "spell-check",
  spec: {
    status: "mvp-new",
    relatesTo: "voice.pronunciation",
    note: "A pronunciation lexicon as a reference node, applied by the speech adapters: pinyin replaces characters on MOSS-TTS (measured), MOSS-TTSD cannot take pinyin so marked dialogues are voiced line by line; pauses become punctuation where pause marks are not taken.",
  },
};

const refLine: NodeDef = {
  id: "ref.line",
  version: "1.0.0",
  category: "reference",
  title: l("Line", "台词"),
  description: l(
    "Words to be spoken, and how: stressed and softer words, held sounds, words run together, pace, pauses and readings, marked on the words in the line editor. Only voices take it: wire it into voice-overs and dialogues.",
    "要说的话和说法：重读、轻读、拖长、连读、语速、停顿和读音，在台词编辑器里直接标在字上。只有语音节点接收它：连接到配音或对白。",
  ),
  detail: l(
    "Words to be spoken, and how: stress, softer words, held sounds, words run together, slower or faster stretches, pauses and readings, marked on the words in the line editor. Only voice-overs and dialogues take it, so marks never reach a prompt. For a dialogue, write one “Name: words” turn per line.",
    "要说的话以及怎么说：重读、轻读、拖长、连读、放慢或加快、停顿和读音，都在台词编辑器里直接标在字上。只有配音和对白接收它，标注不会混进提示词。用于对白时，每行写一句“名字：台词”。",
  ),
  inputs: [],
  outputs: [{ name: "line", type: "Line", mult: "1", label: l("Line", "台词"), note: l("Voice-overs and dialogues only; prompts take Text.", "只能连接到配音和对白；提示词请用文本。") }],
  params: [
    {
      name: "text",
      type: "longtext",
      default: "",
      maxLength: 6000,
      label: l("Line", "台词"),
      help: l(
        "The words, and how they are said. In the line editor, select words to stress them, soften them, draw them out, run them together, slow them or speed them up, or give their reading; type / between two characters for a pause. A dialogue's line has one turn per line: “Name: words”. As text the marks read [stress]words[/stress], [light] [long] [together] [slow] [fast], [pause 0.8s] and {重庆|chong2 qing4}.",
        "要说的话和说法。在台词编辑器里选中文字，可标重读、轻读、拖长、连读、放慢、加快或读音；在两字之间输入 / 加停顿。对白的台词每行一句：“名字：台词”。写成文字时标注为 [stress]词语[/stress]、[light] [long] [together] [slow] [fast]、[pause 0.8s] 和 {重庆|chong2 qing4}。",
      ),
      shown: "node",
      reruns: true,
    },
  ],
  exec: "source",
  preview: "line",
  icon: "text-quote",
  spec: {
    status: "mvp-new",
    relatesTo: "story.script",
    note: "The Line type (words to be spoken) from a source node, with how they are said marked in the text (marks.ts). A dialogue's line holds its turns. Text feeds speech as it is; a Line feeds nothing but speech. Its length comes from a wired Length node, not from the line.",
  },
};

const refTimbre: NodeDef = {
  id: "ref.timbre",
  version: "1.0.0",
  category: "reference",
  title: l("Voice", "音色"),
  description: l(
    "A voice from your library (one on your Moss API account, or the default voice), chosen once and wired into every voice-over and dialogue that speaks in it. To make a new voice, use Voice design or Voice from a recording.",
    "音色库中的一个音色（Moss API 账户中的音色或默认音色）：选一次，连接到所有用它说话的配音和对白。要新建音色，请用音色设计或参考音色。",
  ),
  detail: l(
    "A voice from your library (one on your Moss API account, or the default voice), chosen once and wired into every voice-over and dialogue speaker that should sound like it. To make a new voice, use Voice design, or Voice from a recording with the speaker's consent.",
    "音色库中的一个音色（Moss API 账户里的音色或默认音色）：选一次，连接到所有应该用这个声音说话的配音和对白角色。要新建音色，请用音色设计，或在说话人同意后用参考音色复刻。",
  ),
  inputs: [],
  outputs: [{ name: "voice", type: "VoiceProfile", mult: "1", label: l("Voice", "音色"), note: l("The same voice in every voice-over and dialogue it is wired into.", "连接到的每个配音和对白都用这个音色。") }],
  params: [
    {
      name: "voice",
      type: "voice",
      default: DEFAULT_VOICE_ID,
      label: l("Voice", "音色"),
      help: l("Voices on your Moss API account (voices you designed or made from a recording are there too), or a voice id from the Mossland voice library.", "Moss API 账户中的音色（设计或复刻的音色也在其中），或 Mossland 音色库中的音色 ID。"),
      shown: "node",
      reruns: true,
    },
    { name: "name", type: "text", default: "", maxLength: 60, label: l("Role", "角色"), help: l("Who speaks in it, as the canvas shows it: a character, the narrator, the brand.", "用这个音色说话的是谁，画布上这样显示：角色、旁白或品牌。"), shown: "node", reruns: false },
  ],
  exec: "source",
  preview: "timbre",
  icon: "speech",
  spec: {
    status: "mvp-new",
    relatesTo: "ref.voice",
    note: "A VoiceProfile from the account's voice library, as a source node: one voice shared by several speech nodes instead of picked on each. Making a voice stays with gen.voice and ref.voice.",
  },
};

const refDuration: NodeDef = {
  id: "ref.duration",
  version: "1.0.0",
  category: "reference",
  title: l("Length", "时长"),
  description: l(
    "A length of time, set once and wired into everything that should last it: a shot and its voice-over, or several shots. A voice-over is fitted to it exactly; a clip is made to it within the model's range.",
    "一段时长：设一次，连接到所有需要这个长度的节点，例如一个镜头和它的配音，或几个镜头。配音会恰好占满该时长；视频在模型支持的范围内按它生成。",
  ),
  detail: l(
    "One length of time, typed or slid (0.1 s to an hour), wired into everything that should last it. A voice-over is fitted to it exactly; a Seedance clip is made to it in whole seconds within the model's range. Change it once and every wired node follows.",
    "一段时长，可直接输入或拖动设置（0.1 秒到一小时），连接到所有需要这个长度的节点。配音会恰好贴合；Seedance 视频在模型支持的范围内按整秒生成。改一处，所有连接的节点一起变。",
  ),
  inputs: [],
  outputs: [{ name: "duration", type: "Duration", mult: "1", label: l("Length", "时长"), note: l("Voice-overs and clips; it replaces their own length setting.", "连接到配音和视频，替代它们自己的时长设置。") }],
  params: [
    {
      name: "seconds",
      type: "number",
      default: 5,
      min: 0.1,
      max: 3600,
      unit: "s",
      label: l("Seconds", "秒数"),
      help: l("Any length from 0.1 s to an hour: type it, or slide within the range below.", "0.1 秒到一小时之间的任意时长：直接输入，或在下面的范围内拖动。"),
      shown: "node",
      reruns: true,
    },
    // The slider's range is the person's: its step follows it (about a hundred steps across).
    { name: "from", type: "number", default: 0.5, min: 0, max: 3600, unit: "s", label: l("Slider from", "滑块下限"), shown: "inspector", reruns: false },
    { name: "to", type: "number", default: 30, min: 0.1, max: 3600, unit: "s", label: l("Slider to", "滑块上限"), shown: "inspector", reruns: false },
  ],
  exec: "source",
  preview: "duration",
  icon: "timer",
  spec: {
    status: "mvp-new",
    relatesTo: "Duration",
    note: "The Duration type from a source node, so one length drives several nodes. Generation nodes take it in place of their own length setting: gen.tts fits the speech to it, gen.i2v and gen.t2v round it to whole seconds in the model's range.",
  },
};

// ─── Edit ──────────────────────────────────────────────────────────────────────────────────────────────

/** A crossfade between segments, in seconds (a cut is one frame). */
export const SEGMENT_FADE_S = 0.4;
/** How long a still holds when the segment sets no length. */
export const SEGMENT_STILL_S = 4;

const editSegment: NodeDef = {
  id: "edit.segment",
  version: "1.0.0",
  category: "edit",
  title: l("Linked segment", "组合片段"),
  description: l("One segment of the film: the picture, voice and music wired in play here, in order on the timeline.", "成片的一段：连进来的画面、人声和音乐在这里播放，并按顺序排在时间线上。"),
  detail: l(
    "A slot on the timeline. Wire a shot (or a still) into Picture, a voice-over into Voice and a score into Music: the segment plays them together, in its place, and the timeline under the canvas puts every segment in order and renders them into one MP4. The picture's own sound plays too; a clip wired into Music gives its soundtrack, and the same music in the next segment carries on as one bed. When a take changes, the segment plays the new one. Editing never reruns a model.",
    "时间线上的一个槽位。把镜头（或静帧）连到画面，配音连到人声，配乐连到音乐：这一段会在它的位置上把它们一起播放；画布下方的时间线按顺序排列所有片段，并渲染成一个 MP4。画面自带的声音也会播放；连到音乐的视频取其音轨，下一段连同一段音乐时会接着铺底。结果换了一条，片段就播放新的那条。剪辑不会重新调用模型。",
  ),
  inputs: [
    { name: "picture", type: "Video", mult: "?", accepts: ["Video", "Image"], label: l("Picture", "画面"), note: l("A clip, or a still that holds for the segment.", "视频，或在本段内定格的静帧。") },
    { name: "voice", type: "Audio", mult: "?", accepts: ["Audio"], label: l("Voice", "人声"), note: l("A voice-over or a line, from the segment's start (or Voice at).", "配音或台词，从本段开头（或人声起点）开始。") },
    { name: "music", type: "Audio", mult: "?", accepts: ["Audio", "Video"], label: l("Music", "音乐"), note: l("A score or a bed; a clip gives its soundtrack. The same music next door carries on.", "配乐或铺底；视频取其音轨。相邻片段连同一段音乐时会接着播放。") },
  ],
  outputs: [],
  params: [
    { name: "order", type: "int", default: 0, min: 0, max: 999, label: l("Order", "顺序"), help: l("Its place on the timeline; 0 places it by where it sits on the canvas, left to right.", "在时间线上的位置；0 表示按它在画布上的位置从左到右排列。"), shown: "node", reruns: false },
    { name: "length", type: "number", default: 0, min: 0, max: 120, step: 0.1, unit: "s", label: l("Length", "时长"), help: l("0 follows the picture: a clip its own length, a still 4 s.", "0 表示跟随画面：视频按自身时长，静帧 4 秒。"), shown: "node", reruns: false },
    {
      name: "transition",
      type: "enum",
      default: "fade",
      options: [opt("fade", "Crossfade", "叠化"), opt("cut", "Cut", "硬切")],
      label: l("Into the next", "转场"),
      shown: "node",
      reruns: false,
    },
    { name: "clip_volume", type: "number", default: 1, min: 0, max: 2, step: 0.05, label: l("Picture sound", "画面声音"), shown: "inspector", reruns: false },
    { name: "voice_volume", type: "number", default: 1, min: 0, max: 2, step: 0.05, label: l("Voice level", "人声音量"), shown: "inspector", reruns: false },
    { name: "voice_at", type: "number", default: 0, min: 0, max: 60, step: 0.1, unit: "s", label: l("Voice at", "人声起点"), shown: "inspector", reruns: false },
    { name: "music_volume", type: "number", default: 0.35, min: 0, max: 2, step: 0.05, label: l("Music level", "音乐音量"), shown: "inspector", reruns: false },
  ],
  exec: "source",
  preview: "segment",
  icon: "scissors",
  spec: { status: "mvp-new", relatesTo: "Reel 06.13 slots", note: "A segment slot (picture, voice, music); the timeline orders the segments and renders one MP4. The first, simpler form of per-track slots. Retired in r42 for edit.clip: its three parts sit on the timeline's first three tracks, and Split into tracks makes them three segments." },
  retired: { by: "edit.clip" },
};

/** The three tracks every timeline starts with; old linked segments play on them (picture, voice, music). */
export const DEFAULT_TRACKS = [
  { key: "picture", media: "picture", title: l("Picture", "画面") },
  { key: "voice", media: "sound", title: l("Voice", "人声") },
  { key: "music", media: "sound", title: l("Music", "音乐") },
] as const;
export type DefaultTrackKey = (typeof DEFAULT_TRACKS)[number]["key"];

/**
 * A default track's id, the same for a project every time: its id with the last twelve hex digits replaced (the version
 * and variant digits stay, so it is still a UUID). A track not yet stored is still addressable, and storing it (to
 * rename it, say) keeps every segment on it.
 */
export function defaultTrackId(projectId: string, key: DefaultTrackKey): string {
  const i = DEFAULT_TRACKS.findIndex((t) => t.key === key);
  return `${projectId.slice(0, 24)}7dc0000000${(i + 1).toString(16).padStart(2, "0")}`;
}

const editClip: NodeDef = {
  id: "edit.clip",
  version: "1.0.0",
  category: "edit",
  title: l("Segment", "片段"),
  description: l(
    "One piece of the film on a timeline track: the picture or sound wired in plays from its start, for its length.",
    "成片在时间线某条轨道上的一段：连进来的画面或声音从它的起点开始，按它的时长播放。",
  ),
  detail: l(
    "A piece on a timeline track. Wire a shot, a still or a sound into it: it plays from its start, for its length, on its track. Tracks are named lanes you add and rename under the canvas; a segment sits on one, anywhere along it, and the cut follows the timeline exactly: the top track's pictures in front, every sound mixed, and black and silence wherever nothing is. On a picture track a shot is seen and heard; on a sound track only heard. On one track a later segment takes over from the one before. Drag a segment along its track or onto another, and drag its ends to make it shorter or longer; Loop plays the media again when it ends first. When a take changes, the segment plays the new one; editing never reruns a model.",
    "时间线某条轨道上的一段。把镜头、静帧或声音连进来：它就在自己的轨道上，从起点开始，按时长播放。轨道是画布下方可以随意添加和改名的横条；片段放在其中一条上，位置随意，成片完全按时间线来：最上面轨道的画面在最前，所有声音混在一起，没有片段的地方就是黑场和静音。镜头放在画面轨道上有画面也有声音，放在声音轨道上只有声音。同一条轨道上，后面的片段接替前面的。把片段沿轨道拖动或拖到另一条轨道上，拖动两端可以调整时长；打开“循环”，素材比片段短时会从头再放。结果换了一条，片段就播放新的那条；剪辑不会重新调用模型。",
  ),
  inputs: [
    {
      name: "media",
      type: "Video",
      mult: "?",
      accepts: ["Video", "Image", "Audio"],
      label: l("Picture or sound", "画面或声音"),
      note: l("A clip (with its own sound), a still that holds, or a sound.", "视频（带自身声音）、定格的静帧或声音。"),
    },
  ],
  outputs: [],
  params: [
    { name: "track", type: "track", default: "", maxLength: 64, label: l("Track", "轨道"), help: l("The lane it sits on. Left empty, a picture goes on the first picture track and a sound on the first sound track.", "所在的轨道。不填时，画面放在第一条画面轨道，声音放在第一条声音轨道。"), shown: "node", reruns: false },
    { name: "start", type: "number", default: -1, min: -1, max: 3600, step: 0.1, unit: "s", label: l("Start", "起点"), help: l("Where it starts on the timeline. -1: right after the segment before it on its track.", "在时间线上的起点。-1 表示紧接在同一轨道的上一段之后。"), shown: "node", reruns: false },
    { name: "length", type: "number", default: 0, min: 0, max: 3600, step: 0.1, unit: "s", label: l("Length", "时长"), help: l("0 follows the media: a clip or a sound its own length, a still 4 s.", "0 表示跟随素材：视频和声音按自身时长，静帧 4 秒。"), shown: "node", reruns: false },
    { name: "trim", type: "number", default: 0, min: 0, max: 3600, step: 0.1, unit: "s", label: l("Starts into the media", "素材起始处"), help: l("How far into the clip or sound it begins.", "从视频或声音的第几秒开始。"), shown: "inspector", reruns: false },
    { name: "volume", type: "number", default: 1, min: 0, max: 2, step: 0.05, label: l("Volume", "音量"), help: l("A clip's own sound, or the sound's level.", "视频自身声音，或这段声音的音量。"), shown: "inspector", reruns: false },
    { name: "fade_in", type: "number", default: 0, min: 0, max: 10, step: 0.1, unit: "s", label: l("Fade in", "淡入"), help: l("A picture fades up over whatever is under it; a sound fades up from silence.", "画面从下层画面中淡入；声音从静音淡入。"), shown: "inspector", reruns: false },
    { name: "fade_out", type: "number", default: 0, min: 0, max: 10, step: 0.1, unit: "s", label: l("Fade out", "淡出"), shown: "inspector", reruns: false },
    {
      name: "loop",
      type: "bool",
      default: false,
      label: l("Loop", "循环"),
      help: l("When the media ends before the segment does, it plays again from where the segment starts in it: music under a whole scene, a looping shot.", "素材比片段先放完时，从片段在素材中的起点再放一遍：比如铺满整场戏的配乐，或循环的镜头。"),
      shown: "inspector",
      reruns: false,
    },
  ],
  exec: "source",
  preview: "segment",
  icon: "scissors",
  spec: { status: "mvp-new", relatesTo: "Reel 06.13 slots", note: "r42: a segment is one piece of media on one track, at any start and length; tracks are named and added freely, and the cut composites them as laid out." },
};

const sceneProgram: NodeDef = {
  id: "scene.program", version: "1.0.0", category: "edit",
  title: l("3D Director", "3D 导演台"),
  description: l("Stage whitebox scenes, character blocking and camera moves.", "白模布景、角色走位、运镜与镜头预演。"),
  detail: l("Open the director stage to edit independent scenes, regions, poses and a shot timeline. Export a clean local reference video.", "打开导演台，按场次编辑布景、拍摄区域、角色姿态和镜头时间线，导出干净的本地白模参考视频。"),
  inputs: [], outputs: [],
  params: [{ name: "document", type: "result", default: null, label: l("Stage document", "场景文档"), shown: "hidden", reruns: false }],
  exec: "source", preview: "stage", icon: "camera",
  spec: { status: "mvp-new", relatesTo: "scene.program", note: "Versioned, scene-scoped whitebox previs. The core initializes and validates every document mutation." },
};

export const NODE_DEFS: readonly NodeDef[] = [
  sceneProgram,
  assetText,
  assetTable,
  assetImage,
  assetVideo,
  assetAudio,
  refThreeView,
  ctlLighting,
  ctlCamera,
  refDuration,
  refLine,
  refTimbre,
  refVoice,
  refReading,
  genImage,
  genSeedream,
  genI2v,
  genT2v,
  genTts,
  genVoice,
  genDialogue,
  anTranscribe,
  anDescribe,
  editClip,
  editSegment,
];

const BY_ID = new Map(NODE_DEFS.map((d) => [d.id, d]));

export const CATEGORIES: ReadonlyArray<{ id: Category; title: L10n }> = [
  { id: "asset", title: l("Assets", "素材") },
  { id: "reference", title: l("References", "参考") },
  { id: "generate", title: l("Generate", "生成") },
  { id: "understand", title: l("Understand", "理解") },
  { id: "edit", title: l("Edit", "剪辑") },
];

export function getNodeDef(id: string): NodeDef | undefined {
  return BY_ID.get(id);
}

export function requireNodeDef(id: string): NodeDef {
  const d = BY_ID.get(id);
  if (!d) throw new Error(`unknown node type ${id}`);
  return d;
}

export function defaultParams(def: NodeDef): Record<string, unknown> {
  return Object.fromEntries(def.params.map((p) => [p.name, structuredClone(p.default)]));
}

/** A runtime validator for one parameter's value. */
export function paramSchema(p: ParamDef): z.ZodType {
  switch (p.type) {
    case "text":
    case "longtext":
      return z.string().max(p.maxLength ?? 4096);
    case "enum":
      return z.enum((p.options ?? []).map((o) => o.value) as [string, ...string[]]);
    case "number": {
      let s = z.number();
      if (p.min !== undefined) s = s.min(p.min);
      if (p.max !== undefined) s = s.max(p.max);
      return s;
    }
    case "int": {
      let s = z.int();
      if (p.min !== undefined) s = s.min(p.min);
      if (p.max !== undefined) s = s.max(p.max);
      return s;
    }
    case "bool":
      return z.boolean();
    case "seed":
      return z.int().min(0).max(2_147_483_647).nullable();
    case "columns":
      return z.array(z.string().max(60)).min(1).max(12);
    case "rows":
      return z.array(z.array(z.string().max(1000)).max(12)).max(64);
    case "voice":
      return z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
    case "track":
      return z.string().max(64);
    case "result":
      return z.unknown();
  }
}

export function inputPort(def: NodeDef, name: string): PortDef | undefined {
  return def.inputs.find((p) => p.name === name);
}

export function outputPort(def: NodeDef, name: string): PortDef | undefined {
  return def.outputs.find((p) => p.name === name);
}

export function primaryOutput(def: NodeDef): PortDef | undefined {
  return def.outputs[0];
}
