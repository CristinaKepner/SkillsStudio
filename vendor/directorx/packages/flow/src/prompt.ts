import type { CameraMoveValue, LightRigValue, SubjectValue } from "@dx/contracts";

/**
 * Structured controls → words. Seedance and MOSS-Image take camera and light as words (07.8: "unsupported
 * controls are reported, never silently dropped": the adapter adds a note saying so). The language follows
 * the person's own prompt, so a Chinese prompt never gets English camera notes bolted on.
 */

export type PromptLang = "zh" | "en";

export function detectLang(...texts: string[]): PromptLang {
  const all = texts.join("");
  const cjk = (all.match(/[㐀-鿿]/g) ?? []).length;
  const latin = (all.match(/[A-Za-z]/g) ?? []).length;
  return cjk > 0 && cjk * 2 >= latin ? "zh" : "en";
}

const MOVE: Record<string, [string, string]> = {
  static: ["static camera, no camera movement", "固定机位，镜头不动"],
  push_in: ["camera pushes in toward the subject", "镜头推近主体"],
  pull_out: ["camera pulls out to reveal the scene", "镜头拉远，展现环境"],
  pan_left: ["camera pans left", "镜头向左摇"],
  pan_right: ["camera pans right", "镜头向右摇"],
  tilt_up: ["camera tilts up", "镜头向上摇"],
  tilt_down: ["camera tilts down", "镜头向下摇"],
  orbit: ["camera orbits around the subject", "镜头环绕主体运动"],
  crane_up: ["camera cranes up and rises above the scene", "镜头升起，俯瞰场景"],
  handheld: ["handheld camera with a slight natural shake", "手持拍摄，带轻微自然晃动"],
};
const SPEED: Record<string, [string, string]> = { slow: ["slowly", "缓慢地"], medium: ["steadily", "匀速地"], fast: ["quickly", "快速地"] };
const HEIGHT: Record<string, [string, string]> = {
  floor: ["low angle from the floor", "贴地低角度"],
  table: ["at table-top height", "桌面高度"],
  eye: ["at eye level", "平视角度"],
  high: ["from a high angle", "高角度俯拍"],
};
const KEY: Record<string, [string, string]> = {
  window: ["soft window light", "窗户透进的自然光"],
  overhead: ["overhead top light", "顶光"],
  lamp: ["warm practical lamp light", "暖色台灯光"],
  backlight: ["backlight with a bright rim", "逆光，带明亮轮廓光"],
  sun: ["direct sunlight", "直射阳光"],
  studio: ["studio softbox lighting", "影棚柔光箱照明"],
};
const KIND: Record<string, [string, string]> = { product: ["product", "产品"], person: ["person", "人物"], character: ["character", "角色"], object: ["object", "物体"] };

const pick = (m: Record<string, [string, string]>, k: string, lang: PromptLang, fallback = k) => (m[k] ? m[k]![lang === "en" ? 0 : 1] : fallback);

function lensWords(mm: number, lang: PromptLang): string {
  const kind = mm <= 24 ? ["wide-angle", "广角"] : mm <= 50 ? ["standard", "标准"] : mm <= 85 ? ["portrait", "人像"] : ["telephoto", "长焦"];
  return lang === "en" ? `${kind[0]} ${mm}mm lens` : `${mm}mm ${kind[1]}镜头`;
}

export function cameraWords(c: CameraMoveValue, lang: PromptLang, motion = true): string {
  const lens = lensWords(c.lens, lang);
  const height = pick(HEIGHT, c.height, lang);
  if (!motion) return lang === "en" ? `Framing: ${lens}, ${height}.` : `取景：${lens}，${height}。`;
  const move = pick(MOVE, c.move, lang);
  const speed = c.move === "static" || c.move === "handheld" ? "" : pick(SPEED, c.speed, lang);
  return lang === "en"
    ? `Camera: ${speed ? speed + ", " : ""}${move}; ${lens}, ${height}.`
    : `运镜：${speed}${move}；${lens}，${height}。`;
}

function sector(deg: number, lang: PromptLang): string {
  const names = lang === "en"
    ? ["from the front", "from the front right", "from the right", "from behind on the right", "from behind", "from behind on the left", "from the left", "from the front left"]
    : ["正面", "右前方", "右侧", "右后方", "后方", "左后方", "左侧", "左前方"];
  return names[Math.round((((deg % 360) + 360) % 360) / 45) % 8]!;
}

export function lightWords(l: LightRigValue, lang: PromptLang): string {
  const key = pick(KEY, l.key, lang);
  const soft = l.softness >= 0.66 ? (lang === "en" ? "soft and diffused" : "柔和漫射") : l.softness >= 0.33 ? (lang === "en" ? "medium-soft" : "适中") : lang === "en" ? "hard with crisp shadows" : "硬光，阴影清晰";
  const fill = l.fill <= 0.3 ? (lang === "en" ? "low fill, deep shadows" : "补光少，暗部深") : l.fill >= 0.7 ? (lang === "en" ? "high fill, flat and even" : "补光充足，光比平") : lang === "en" ? "gentle fill" : "适度补光";
  const tone = l.temperature <= 3500 ? (lang === "en" ? "warm" : "暖调") : l.temperature >= 6000 ? (lang === "en" ? "cool" : "冷调") : lang === "en" ? "neutral" : "中性";
  return lang === "en"
    ? `Lighting: ${key} ${sector(l.direction, lang)}, ${soft}, ${l.temperature}K ${tone}, ${fill}.`
    : `灯光：${sector(l.direction, lang)}的${key}，${soft}，${l.temperature}K ${tone}，${fill}。`;
}

export function subjectWords(sub: SubjectValue, lang: PromptLang, withImages: boolean, named = false): string {
  const kind = pick(KIND, sub.kind, lang);
  const name = sub.name ? (lang === "en" ? `"${sub.name}"` : `「${sub.name}」`) : "";
  const views = (["front", "side", "back"] as const).filter((v) => sub.views[v]);
  const viewWords = lang === "en"
    ? views.join(", ")
    : views.map((v) => ({ front: "正面", side: "侧面", back: "背面" })[v]).join("、");
  const head = lang === "en" ? `The ${kind}${name ? " " + name : ""}` : `${kind}${name}`;
  const words = sub.words ? (lang === "en" ? `: ${sub.words}` : `：${sub.words}`) : "";
  // With several subjects in one shot, each says whose pictures to keep.
  const keep = withImages && views.length
    ? lang === "en"
      ? named && name
        ? ` Keep ${name}'s appearance identical to their reference images (${viewWords} views).`
        : ` Keep its appearance identical to the reference images (${viewWords} views).`
      : named && name
        ? `外观与参考图中${name}的${viewWords}保持完全一致。`
        : `外观与参考图（${viewWords}）保持完全一致。`
    : "";
  return lang === "en" ? `${head}${words}.${keep}` : `${head}${words}。${keep}`;
}

export interface ComposeInput {
  texts: string[];
  prompt: string;
  subject?: SubjectValue;
  /** Several subjects in one shot (characters, a product, a place); with `subject`, it comes first. */
  subjects?: SubjectValue[];
  subjectImages?: boolean;
  camera?: CameraMoveValue;
  cameraMotion?: boolean;
  light?: LightRigValue;
  maxChars: number;
}

/** Wired text first, then the node's own prompt, then subject, camera and light, one clause each. */
export function composePrompt(c: ComposeInput): { prompt: string; lang: PromptLang; truncated: boolean } {
  const subjects = [...(c.subject ? [c.subject] : []), ...(c.subjects ?? [])];
  const lang = detectLang(...c.texts, c.prompt, ...subjects.flatMap((s) => [s.words ?? "", s.name ?? ""]));
  const parts = [...c.texts.map((t) => t.trim()), c.prompt.trim()].filter(Boolean);
  for (const s of subjects) parts.push(subjectWords(s, lang, !!c.subjectImages, subjects.length > 1));
  if (c.camera) parts.push(cameraWords(c.camera, lang, c.cameraMotion !== false));
  if (c.light) parts.push(lightWords(c.light, lang));
  let prompt = parts.join(lang === "en" ? "\n" : "\n");
  let truncated = false;
  if ([...prompt].length > c.maxChars) {
    prompt = [...prompt].slice(0, c.maxChars).join("");
    truncated = true;
  }
  return { prompt, lang, truncated };
}
