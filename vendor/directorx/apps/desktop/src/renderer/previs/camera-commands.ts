import type { HandheldRigSettings } from "./handheld-rig";

type VoiceCommand =
  | { kind: "style"; style: HandheldRigSettings["style"] }
  | { kind: "lens" | "height" | "speedStep" | "shakeStep" | "aspect"; value: number }
  | { kind: "focus"; automatic: boolean }
  | { kind: "follow"; name: string };

const styles: Array<[RegExp, HandheldRigSettings["style"]]> = [
  [/三脚架|固定机位|tripod/, "tripod"], [/云台|gimbal/, "gimbal"], [/斯坦尼康|稳定器|漂浮|steadicam|floating/, "steadicam"],
  [/手持|肩扛|handheld|shoulder/, "handheld"], [/跑拍|跟跑|running/, "run"],
  [/穿越机|fpv/, "fpv"], [/无人机|航拍|drone/, "drone"],
];
const lenses: Array<[number, RegExp]> = [
  [135, /一百三十五|一三五|(?:one |a )?hundred (?:and )?thirty five/],
  [85, /八十五|eighty five/], [50, /五十|fifty/], [35, /三十五|thirty five/], [28, /二十八|二八|twenty eight/],
];

/** Deliberately finite vocabulary. Unrecognized speech must leave camera settings alone. */
export function cameraVoiceCommand(raw: string): VoiceCommand | null {
  const text = raw.normalize("NFKC").toLowerCase().replace(/[-，。！？!,?]/g, " ").trim().replace(/\s+/g, " ");
  if (!text) return null;
  if (/取消跟拍|停止跟拍|stop following/.test(text)) return {kind:"follow", name:""};
  const subject = text.match(/(?:跟拍|盯住|跟着|follow\s+)(.+)$/)?.[1]?.trim();
  if (subject) return {kind:"follow", name:subject};
  for (const [pattern,style] of styles) if (pattern.test(text)) return {kind:"style",style};
  // The local Mandarin recognizer sometimes confuses the lens name, number and unit.
  // Accept those homophones only when a lens cue, value and unit occur together.
  const spokenLens = text.match(/(?:镜头|近头|焦距|交局).{0,8}?([一二三四五六七八九百十武时]+)\s*(?:毫米|好米)/);
  if (spokenLens) {
    const number = spokenLens[1]!.replace(/武/g, "五").replace(/时/g, "十");
    const lens = lenses.find(([, spoken]) => number.match(spoken)?.[0] === number);
    if (lens) return {kind:"lens", value:lens[0]};
  }
  if (/毫米|焦距|焦段|镜头|millimet|millimetre|lens|\bmm\b/.test(text)) {
    const n = Number(text.match(/\d+(?:\.\d+)?/)?.[0]) || lenses.find(([,spoken]) => spoken.test(text))?.[0];
    if (n && n >= 18 && n <= 135) return {kind:"lens",value:n};
  }
  if (/广角|wide angle/.test(text)) return {kind:"lens",value:28};
  if (/长焦|telephoto/.test(text)) return {kind:"lens",value:135};
  if (/竖屏|竖着拍|portrait/.test(text)) return {kind:"aspect",value:9/16};
  if (/横屏|横着拍|landscape/.test(text)) return {kind:"aspect",value:16/9};
  if (/低机位|蹲下|降低机位|low angle|lower the camera/.test(text)) return {kind:"height",value:.65};
  if (/高机位|举高|抬高机位|high angle|raise the camera/.test(text)) return {kind:"height",value:2.3};
  if (/人眼|正常高度|eye level/.test(text)) return {kind:"height",value:1.65};
  if (/快一点|加快|faster|speed up/.test(text)) return {kind:"speedStep",value:1};
  if (/慢一点|放慢|slower|slow down/.test(text)) return {kind:"speedStep",value:-1};
  if (/稳一点|别晃|更稳|steadier|less shake/.test(text)) return {kind:"shakeStep",value:-1};
  if (/晃一点|更晃|more shake/.test(text)) return {kind:"shakeStep",value:1};
  if (/自动对焦|auto ?focus/.test(text)) return {kind:"focus",automatic:true};
  if (/锁定焦点|手动对焦|lock focus|manual focus/.test(text)) return {kind:"focus",automatic:false};
  return null;
}
