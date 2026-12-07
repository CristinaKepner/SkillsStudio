import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { getNodeDef, newId, PROTOCOL, type ActorContext, type Approval, type CanvasView, type PlanView, type Quote } from "@dx/contracts";
import type { LocalGateway } from "@dx/gateway";
import { Core, Executor, renderTimeline, type ExecutorOptions } from "@dx/local-core";
import { layoutBelow } from "@dx/flow/board";

/**
 * Live scenarios: real creative workflows on the MOSS models, each built as its own project (a canvas you
 * can open in DirectorX) by the person's own operations, priced, approved and run against the real APIs.
 *
 *   dx scenarios list
 *   dx scenarios run [<id> …] [--root <dir>] [--skip-images] [--resume]
 *   dx scenarios report [--root <dir>]
 *
 * Keys come from MOSS_API_KEY and HF_TOKEN. MOSS-Image runs on a shared free GPU quota: when it runs out,
 * the remaining scenarios with pictures are built but not run, and say so in the report.
 */

export interface ScenarioNode {
  ref: string;
  type: string;
  title: string;
  params?: Record<string, unknown>;
  /** A sample file from the repository, imported as this asset node's content. */
  file?: string;
  /** Where it goes on the canvas; laid out with the rest when not given. */
  x?: number;
  y?: number;
}

export interface Scenario {
  id: string;
  title: string;
  en: string;
  brief: string;
  /** What this scenario checks, for the report. */
  checks: string;
  nodes: ScenarioNode[];
  wires: Array<[from: string, to: string, port?: string]>;
  /** A second step after the first run: e.g. make a clip from the outputs and look at it. */
  then?: "slideshow";
  /** Nodes built and wired but not run (a model not enabled yet), with why. */
  hold?: { refs: string[]; why: string };
  /** The project's budget cap for this scenario, in yuan (a project starts at ¥20). */
  cap?: number;
}

const v = (ref: string, title: string, describe: string, sample: string, name = title): ScenarioNode => ({ ref, type: "gen.voice", title, params: { describe, preview: sample, name } });
const tts = (ref: string, title: string, params: Record<string, unknown>): ScenarioNode => ({ ref, type: "gen.tts", title, params });
const asr = (ref: string, title: string, params: Record<string, unknown> = {}): ScenarioNode => ({ ref, type: "an.transcribe", title, params });
const vl = (ref: string, title: string, params: Record<string, unknown>): ScenarioNode => ({ ref, type: "an.describe", title, params });
const img = (ref: string, title: string, prompt: string, params: Record<string, unknown> = {}): ScenarioNode => ({ ref, type: "gen.image", title, params: { prompt, aspect: "3:4", size: "1mp", quality: "fast", ...params } });
const at = (x: number, y: number, n: ScenarioNode): ScenarioNode => ({ ...n, x, y });
/** A Seedream picture (Pro): a turnaround view, a product or a set. */
const dream = (ref: string, title: string, prompt: string, aspect: string): ScenarioNode => ({ ref, type: "gen.seedream", title, params: { prompt, aspect, model: "seedream-5.0-pro" } });
/** A Seedance 2.0 shot at 720p, 16:9, with sound. */
const shot = (ref: string, title: string, duration: number, prompt: string): ScenarioNode => ({ ref, type: "gen.t2v", title, params: { model: "seedance-2.0", resolution: "720p", ratio: "16:9", duration, audio: true, prompt } });
const line = (ref: string, title: string, text: string, x: number, y: number): ScenarioNode => ({ ref, type: "ref.line", title, params: { text }, x, y });
const length = (ref: string, title: string, seconds: number, x: number, y: number): ScenarioNode => ({ ref, type: "ref.duration", title, params: { seconds }, x, y });

export const SCENARIOS: Scenario[] = [
  {
    id: "01",
    title: "新品口播 · 三种时长",
    en: "One product line fitted to 5, 10 and 15 seconds",
    brief: "茉莉花茶秋季新品的口播，分别做成 5 秒、10 秒、15 秒三个版本，并转写核对文字。",
    checks: "TTS fitted to a length (expected_duration_sec); transcription as a words check",
    nodes: [
      tts("t5", "口播 · 5 秒", { line: "秋天的第一杯茉莉花茶。", duration: 5, language: "Chinese" }),
      tts("t10", "口播 · 10 秒", { line: "秋天的第一杯茉莉花茶，七次窨制，花香沁入每一片茶叶。", duration: 10, language: "Chinese" }),
      tts("t15", "口播 · 15 秒", { line: "秋天的第一杯茉莉花茶，来自福州的老茶园。七次窨制，花香沁入每一片茶叶。打开罐子，就是一整个清晨。", duration: 15, language: "Chinese" }),
      asr("c5", "核对 · 5 秒"),
      asr("c10", "核对 · 10 秒"),
      asr("c15", "核对 · 15 秒"),
    ],
    wires: [
      ["t5", "c5", "audio"],
      ["t10", "c10", "audio"],
      ["t15", "c15", "audio"],
    ],
  },
  {
    id: "02",
    title: "一句标语 · 六种语言",
    en: "One tagline in six languages, three checked by transcription",
    brief: "同一句标语用中文、粤语、英语、日语、韩语、法语各说一遍，抽三种转写核对。",
    checks: "TTS 1.5 Flash language control; transcription of English, Japanese and Cantonese",
    nodes: [
      tts("zh", "中文", { line: "好茶，慢慢喝。", language: "Chinese" }),
      tts("yue", "粤语", { line: "好茶，要慢慢饮。", language: "Cantonese" }),
      tts("en", "English", { line: "Good tea is worth the wait.", language: "English" }),
      tts("ja", "日本語", { line: "いいお茶は、ゆっくり味わおう。", language: "Japanese" }),
      tts("ko", "한국어", { line: "좋은 차는 천천히 음미하세요.", language: "Korean" }),
      tts("fr", "Français", { line: "Le bon thé se savoure lentement.", language: "French" }),
      asr("cen", "核对 · English"),
      asr("cja", "核对 · 日本語"),
      asr("cyue", "核对 · 粤语"),
    ],
    wires: [
      ["en", "cen", "audio"],
      ["ja", "cja", "audio"],
      ["yue", "cyue", "audio"],
    ],
  },
  {
    id: "03",
    title: "有声书 · Flash 与 Pro",
    en: "An audiobook passage on both TTS models",
    brief: "同一段散文分别用 MOSS-TTS 1.5 Flash 和 1.0 Pro 朗读，对比自然度并转写核对。",
    checks: "TTS 1.5 Flash against 1.0 Pro on a long passage; transcription of both",
    nodes: [
      { ref: "text", type: "asset.text", title: "散文 · 院子里的茉莉", params: { text: "那年秋天，外婆在院子里晒茶。竹匾一层层摆开，茉莉花的香气顺着风，从巷口一直飘到河边。我蹲在旁边数花瓣，她就笑着说：“别数了，花香是数不清的。”后来我走了很远的路，喝过很多地方的茶，可每次闻到茉莉，还是会想起那个下午的阳光。" } },
      tts("flash", "朗读 · 1.5 Flash", { model: "moss-tts-1.5-flash", language: "Chinese" }),
      tts("pro", "朗读 · 1.0 Pro", { model: "moss-tts-1.0-pro" }),
      asr("cf", "核对 · Flash"),
      asr("cp", "核对 · Pro"),
    ],
    wires: [
      ["text", "flash", "line"],
      ["text", "pro", "line"],
      ["flash", "cf", "audio"],
      ["pro", "cp", "audio"],
    ],
  },
  {
    id: "04",
    title: "睡前冥想 · 停顿与语速",
    en: "A bedtime meditation with a designed voice and long pauses",
    brief: "为冥想 App 设计一个温柔低沉的声音，朗读带停顿标记的引导词，并生成字幕时间轴。",
    checks: "Voice design wired into TTS; [pause] marks; SRT timings show the pauses",
    nodes: [
      v("voice", "冥想引导音色", "温柔、低沉的女声，三十多岁，语速很慢，声音里带着呼吸感，像在耳边轻声说话", "现在，慢慢地吸气。"),
      tts("guide", "冥想引导词", { line: "现在，请找一个舒服的姿势。[pause 1.5s]慢慢地吸气，[pause 1.0s]感受空气进入身体。[pause 2.0s]再慢慢地呼出来。[pause 2.0s]让肩膀放松，[pause 1.0s]让今天的事情，都留在门外。", language: "Chinese" }),
      asr("srt", "字幕 · 时间轴", { format: "srt" }),
    ],
    wires: [
      ["voice", "guide", "voice"],
      ["guide", "srt", "audio"],
    ],
  },
  {
    id: "05",
    title: "咖啡品牌 · 三种品牌声音",
    en: "Three candidate brand voices saying the same greeting",
    brief: "为一家精品咖啡品牌设计三种候选声音，用同一句问候试听比较。",
    checks: "Voice design from different descriptions, same preview line",
    nodes: [
      v("warm", "温暖咖啡师", "二十多岁的女孩，温暖亲切，像熟悉的咖啡师在柜台后打招呼，带着笑意", "早安，你的第一杯咖啡，我们已经准备好了。"),
      v("host", "活力主播", "充满活力的年轻男主播，语调上扬，节奏明快，很有感染力", "早安，你的第一杯咖啡，我们已经准备好了。"),
      v("lux", "高级感旁白", "成熟稳重的男声，低沉缓慢，带着高级感，像奢侈品广告的旁白", "早安，你的第一杯咖啡，我们已经准备好了。"),
    ],
    wires: [],
  },
  {
    id: "06",
    title: "游戏角色 · 战斗台词",
    en: "Game character barks for two designed characters",
    brief: "为游戏中的兽人战士和精灵治疗师设计声音，各录两句战斗台词。",
    checks: "Expressive designed voices; short lines with pauses",
    nodes: [
      v("orc", "兽人战士", "粗犷的兽人战士，成年男声，嗓音沙哑浑厚，充满力量感，像在战场上怒吼", "为了部落！"),
      v("elf", "精灵治疗师", "空灵的精灵治疗师，年轻女声，轻柔优雅，带着回响，像在吟唱", "愿星光守护你。"),
      tts("o1", "兽人 · 冲锋", { line: "为了部落！[pause 0.5s]冲啊！" }),
      tts("o2", "兽人 · 受伤", { line: "呃……这点伤，算不了什么。" }),
      tts("e1", "精灵 · 治疗", { line: "愿星光守护你。[pause 0.8s]伤口正在愈合。" }),
      tts("e2", "精灵 · 警告", { line: "小心，前方有埋伏。" }),
    ],
    wires: [
      ["orc", "o1", "voice"],
      ["orc", "o2", "voice"],
      ["elf", "e1", "voice"],
      ["elf", "e2", "voice"],
    ],
  },
  {
    id: "07",
    title: "新闻播报 · 30 秒与字幕",
    en: "A 30-second news read by a designed anchor, with captions",
    brief: "一条 30 秒的本地新闻口播，由设计的主播声音播报，再转成 SRT 字幕。",
    checks: "A long line fitted to 30 s; SRT captions from Diarize Pro",
    nodes: [
      v("anchor", "新闻主播", "专业的新闻主播，女声，字正腔圆，语速平稳，带着权威感", "各位观众晚上好，欢迎收看今天的新闻。"),
      tts("news", "新闻 · 30 秒", { line: "本周起，福州举办第十二届茉莉花茶文化节。活动为期七天，开幕式在三坊七巷举行，来自全国的二十多家茶企带来了秋季新茶。主办方介绍，今年首次设置了窨制体验区，市民可以亲手体验把茉莉花香“锁”进茶叶的传统工艺。", duration: 30, language: "Chinese" }),
      asr("srt", "字幕 · SRT", { format: "srt", keyterms: "三坊七巷, 窨制, 茉莉花茶" }),
    ],
    wires: [
      ["anchor", "news", "voice"],
      ["news", "srt", "audio"],
    ],
  },
  {
    id: "08",
    title: "茶馆情景短剧",
    en: "A two-person comedy skit voiced in one take",
    brief: "一段茶馆老板和挑剔顾客的情景短剧，两个设计音色，一次生成整段对白。",
    checks: "MOSS-TTSD with two designed voices and a typed script; diarized transcript back",
    nodes: [
      v("boss", "茶馆老板", "热情爽朗的中年茶馆老板，北方口音，说话带笑，嗓门有点大", "来来来，新到的秋茶，您尝尝！"),
      v("girl", "挑剔姑娘", "挑剔又可爱的年轻姑娘，语速快，爱抬杠，声音清脆", "老板，上次你也是这么说的。"),
      {
        ref: "skit",
        type: "gen.dialogue",
        title: "短剧 · 新到的秋茶",
        params: { script: "老板：来来来，新到的秋茶，您尝尝！\n姑娘：老板，上次你也说是新到的。\n老板：上次那是秋天的，这次是深秋的！\n姑娘：那下次是不是冬天的？\n老板：下次……下次是明年秋天的！\n姑娘：行吧，冲你这张嘴，来一罐。" },
      },
      asr("check", "核对 · 按说话人", { format: "speakers" }),
    ],
    wires: [
      ["boss", "skit", "voice_a"],
      ["girl", "skit", "voice_b"],
      ["skit", "check", "audio"],
    ],
  },
  {
    id: "09",
    title: "English lesson · ordering tea",
    en: "An English conversation for learners, with captions",
    brief: "A short English dialogue for learners ordering tea, two designed voices, with SRT captions.",
    checks: "English voice design and dialogue; English SRT captions",
    nodes: [
      v("teacher", "Teacher", "A friendly British woman in her thirties, clear and patient, speaking slowly for language learners", "Hello! Let's practise ordering tea today."),
      v("student", "Student", "A cheerful young man with a light Chinese accent, a little nervous but eager", "Hi, I'd like to try. Is it hard?"),
      {
        ref: "talk",
        type: "gen.dialogue",
        title: "Dialogue · at the tea shop",
        params: { script: "Teacher: Good afternoon! What would you like to drink?\nStudent: Hmm, could I have a cup of jasmine tea, please?\nTeacher: Of course. Would you like it hot or iced?\nStudent: Hot, please. And not too sweet.\nTeacher: Great. That will be four dollars.\nStudent: Here you are. Thank you!" },
      },
      asr("srt", "Captions · SRT", { format: "srt" }),
    ],
    wires: [
      ["teacher", "talk", "voice_a"],
      ["student", "talk", "voice_b"],
      ["talk", "srt", "audio"],
    ],
  },
  {
    id: "10",
    title: "双人播客 · 茶的故事",
    en: "A two-host podcast from a script table, with a cover and a title check",
    brief: "播客《一杯茶的时间》开场：台本写在表格里，两位主持人音色，配一张封面并核对封面文字。",
    checks: "A Table wired as a dialogue script; diarized transcript; MOSS-Image cover; MOSS-VL reads the cover text",
    nodes: [
      v("ale", "主持人 · 阿乐", "三十岁左右的男主持人，声音清朗，语气轻松幽默", "欢迎收听，我是阿乐。"),
      v("yu", "主持人 · 小雨", "知性的女主持人，声音柔和，表达清晰有条理", "我是小雨。"),
      {
        ref: "script",
        type: "asset.table",
        title: "台本",
        params: {
          columns: ["说话人", "台词"],
          rows: [
            ["阿乐", "欢迎收听《一杯茶的时间》，我是阿乐。"],
            ["小雨", "我是小雨。今天我们聊一个特别香的话题——茉莉花茶。"],
            ["阿乐", "说到茉莉花茶，很多人以为就是把花和茶混在一起，其实没那么简单。"],
            ["小雨", "对，好的茉莉花茶要窨制好几次，茶叶一遍遍吸收花香。"],
            ["阿乐", "所以喝的时候，香气是从茶里出来的，而不是飘在表面。"],
            ["小雨", "下期节目，我们去福州的茶园看看。"],
          ],
        },
      },
      { ref: "show", type: "gen.dialogue", title: "播客 · 开场" },
      asr("notes", "节目文字稿", { format: "speakers", keyterms: "窨制, 茉莉花茶" }),
      img("cover", "播客封面", "播客封面设计，标题文字“一杯茶的时间”，极简风格，一杯冒着热气的茉莉花茶，米白色背景，大量留白", { aspect: "1:1" }),
      vl("ocr", "核对封面文字", { task: "text" }),
    ],
    wires: [
      ["script", "show", "script"],
      ["ale", "show", "voice_a"],
      ["yu", "show", "voice_b"],
      ["show", "notes", "audio"],
      ["cover", "ocr", "images"],
    ],
  },
  {
    id: "11",
    title: "访谈转写 · 三种输出",
    en: "One interview transcribed three ways, with key terms",
    brief: "记者采访老茶师的一段对话，分别转成全文、按说话人分行和 SRT 字幕，比较两种转写模型和关键词。",
    checks: "Transcribe 1.0 against Diarize Pro; key terms; all three output formats",
    nodes: [
      v("reporter", "记者", "沉稳的女记者，三十多岁，语速适中，提问简洁清楚", "王师傅，您好。"),
      v("master", "王师傅", "六十岁的老茶师，男声，福州口音，说话慢，带着笑意", "你好你好，坐吧。"),
      {
        ref: "talk",
        type: "gen.dialogue",
        title: "访谈 · 老茶师",
        params: {
          script:
            "记者：王师傅，您做茉莉花茶多少年了？\n王师傅：四十多年喽，从我父亲那辈就开始做。\n记者：都说好的花茶要七窨，七窨到底是什么？\n王师傅：就是把茉莉花和茶坯拌在一起，让茶吸花香，一次叫一窨，七窨就是来回七次。\n记者：那闽茗的秋茶，跟别家有什么不一样？\n王师傅：我们用的是当天傍晚开的花，香气最足，一点都不能等。",
        },
      },
      asr("plain", "全文 · Transcribe 1.0", { format: "plain", model: "standard" }),
      asr("speakers", "按说话人 · Diarize Pro", { format: "speakers", keyterms: "七窨, 闽茗, 茶坯, 窨制" }),
      asr("srt", "字幕 · Diarize Pro", { format: "srt", keyterms: "七窨, 闽茗, 茶坯, 窨制" }),
    ],
    wires: [
      ["reporter", "talk", "voice_a"],
      ["master", "talk", "voice_b"],
      ["talk", "plain", "audio"],
      ["talk", "speakers", "audio"],
      ["talk", "srt", "audio"],
    ],
  },
  {
    id: "12",
    title: "对白重配 · 换两个声音",
    en: "Re-voicing a conversation: transcribe it, then voice it again",
    brief: "把一段已有的两人对话转写成按说话人分行的台本，再用两个新设计的声音重新配音。",
    checks: "Diarized transcript wired straight into a dialogue as its script (S01/S02 turns)",
    nodes: [
      v("a1", "原声 · 店员", "年轻的奶茶店女店员，活泼热情，语速快", "欢迎光临！"),
      v("b1", "原声 · 顾客", "大学生男孩，有点犹豫，说话慢吞吞", "嗯……我想想。"),
      {
        ref: "orig",
        type: "gen.dialogue",
        title: "原对白",
        params: { script: "店员：欢迎光临！今天想喝点什么？\n顾客：嗯……有没有不太甜的？\n店员：推荐茉莉绿茶，三分糖，清爽不腻。\n顾客：那就这个，再加一份珍珠。\n店员：好嘞，请稍等两分钟！" },
      },
      asr("turns", "转写 · 按说话人", { format: "speakers" }),
      v("a2", "新声 · 店员", "成熟干练的咖啡店店长，女声，语速平稳，礼貌周到", "您好，欢迎光临。"),
      v("b2", "新声 · 顾客", "爽朗的中年大叔，嗓门大，说话直接", "来杯茶！"),
      { ref: "redub", type: "gen.dialogue", title: "重配对白" },
    ],
    wires: [
      ["a1", "orig", "voice_a"],
      ["b1", "orig", "voice_b"],
      ["orig", "turns", "audio"],
      ["turns", "redub", "script"],
      ["a2", "redub", "voice_a"],
      ["b2", "redub", "voice_b"],
    ],
  },
  {
    id: "13",
    title: "录音复刻 · 一致性检查",
    en: "A voice made from a recording (a synthetic one), then reused",
    brief: "用设计出的纪录片旁白录一段 12 秒左右的样音，再从这段录音复刻音色，用复刻音色说新的句子并转写核对。样音是合成声音，没有真人。",
    checks: "Voice from a recording (consent switch on; the recording is synthetic); a new line in the cloned voice",
    nodes: [
      v("narrator", "纪录片旁白", "沉稳的纪录片男声旁白，四十岁左右，吐字清晰，语调平和", "在中国东南的山谷里。"),
      tts("sample", "样音 · 约 12 秒", { line: "在中国东南的山谷里，茶农们清晨四点就开始采茶。露水还挂在叶尖上，他们说，这个时候的茶，最有灵气。", language: "Chinese" }),
      { ref: "clone", type: "ref.voice", title: "复刻 · 旁白", params: { consent: true, name: "纪录片旁白 · 复刻", preview: "从山谷到杯中，一片茶叶要走过很长的路。" } },
      tts("new", "复刻音色 · 新句子", { line: "每一片茶叶，都记得它出生的那座山。", language: "Chinese" }),
      asr("check", "核对 · 新句子"),
    ],
    wires: [
      ["narrator", "sample", "voice"],
      ["sample", "clone", "sample"],
      ["clone", "new", "voice"],
      ["new", "check", "audio"],
    ],
  },
  {
    id: "14",
    title: "海报文字 · 四种风格",
    en: "One title in four poster styles, read back by MOSS-VL",
    brief: "同一个中文标题“秋季上新”放进四种风格的海报，再让 MOSS-VL 逐字读出画面文字，检查文字渲染。",
    checks: "MOSS-Image text rendering across styles; MOSS-VL as an OCR check",
    nodes: [
      img("ink", "水墨", "中国水墨画风格的海报，竖排大字标题“秋季上新”，一枝茉莉花，大量留白，宣纸质感，朱红色印章"),
      img("flat", "扁平插画", "扁平插画风格的海报，顶部大字标题“秋季上新”，一罐绿色茶叶罐和白色茉莉花，明快配色，几何图形"),
      img("photo", "写实摄影", "高端产品摄影海报，木桌上的绿色茶叶罐，顶部大字标题“秋季上新”，柔和的窗光，浅景深"),
      img("neon", "赛博霓虹", "赛博朋克风格海报，霓虹灯字“秋季上新”，雨夜街道上的茶馆招牌，紫色与青色的灯光"),
      vl("r1", "读字 · 水墨", { task: "text" }),
      vl("r2", "读字 · 扁平", { task: "text" }),
      vl("r3", "读字 · 写实", { task: "text" }),
      vl("r4", "读字 · 霓虹", { task: "text" }),
    ],
    wires: [
      ["ink", "r1", "images"],
      ["flat", "r2", "images"],
      ["photo", "r3", "images"],
      ["neon", "r4", "images"],
    ],
  },
  {
    id: "15",
    title: "MOSS-Image · SFT 与 Base",
    en: "The same prompt on MOSS-Image SFT and Base, critiqued",
    brief: "同一段提示词分别用 MOSS-Image SFT 和 Base 模型生成，再请 MOSS-VL 以美术指导的眼光点评。",
    checks: "Both MOSS-Image models at 50 steps; MOSS-VL critique",
    nodes: [
      img("sft", "SFT · 竹林泡茶", "一位穿着汉服的年轻女子在竹林中泡茶，侧逆光，电影感，细节丰富", { model: "sft", aspect: "16:9", quality: "quality" }),
      img("base", "Base · 竹林泡茶", "一位穿着汉服的年轻女子在竹林中泡茶，侧逆光，电影感，细节丰富", { model: "base", aspect: "16:9", quality: "quality" }),
      vl("c1", "点评 · SFT", { task: "critique" }),
      vl("c2", "点评 · Base", { task: "critique" }),
    ],
    wires: [
      ["sft", "c1", "images"],
      ["base", "c2", "images"],
    ],
  },
  {
    id: "16",
    title: "产品图反推 · 风格迁移",
    en: "Reverse a prompt from a product photo, then remake it in two styles",
    brief: "从一张茶罐产品照反推出提示词，再加上风格词生成冬季氛围图和电商白底主图。",
    checks: "MOSS-VL prompt writing from an imported photo; its words wired into MOSS-Image (planned before they exist)",
    nodes: [
      { ref: "photo", type: "asset.image", title: "产品照 · 茶罐", file: "tin-front.png" },
      vl("prompt", "反推提示词", { task: "prompt" }),
      img("winter", "冬季氛围", "，冬日雪景，窗外飘雪，温暖的室内灯光，节日氛围", { aspect: "1:1" }),
      img("white", "电商白底图", "，极简纯白背景的电商主图，产品正面居中，柔和的棚拍光", { aspect: "1:1" }),
      vl("review", "点评 · 白底图", { task: "critique", question: "是否适合作为电商主图？" }),
    ],
    wires: [
      ["photo", "prompt", "images"],
      ["prompt", "winter", "prompt"],
      ["prompt", "white", "prompt"],
      ["white", "review", "images"],
    ],
  },
  {
    id: "17",
    title: "角色三视图 · 熊猫茶童",
    en: "A character's front, side and back views, checked for consistency",
    brief: "为原创角色“熊猫茶童”生成正面、侧面、背面三张图，组成三视图，再请 MOSS-VL 检查是否一致。",
    checks: "Three MOSS-Image views with one seed; ref.threeview; MOSS-VL compares three pictures",
    nodes: [
      img("front", "正面", "原创卡通角色：一只穿着蓝色背带裤的小熊猫茶童，手里抱着一把茶壶，简洁的卡通风格，纯白背景，全身，正面视图", { aspect: "1:1", seed: 20261017 }),
      img("side", "侧面", "原创卡通角色：一只穿着蓝色背带裤的小熊猫茶童，手里抱着一把茶壶，简洁的卡通风格，纯白背景，全身，侧面视图", { aspect: "1:1", seed: 20261017 }),
      img("back", "背面", "原创卡通角色：一只穿着蓝色背带裤的小熊猫茶童，手里抱着一把茶壶，简洁的卡通风格，纯白背景，全身，背面视图", { aspect: "1:1", seed: 20261017 }),
      { ref: "three", type: "ref.threeview", title: "三视图 · 熊猫茶童", params: { kind: "character", name: "熊猫茶童", words: "蓝色背带裤，抱着茶壶" } },
      vl("check", "一致性检查", { task: "ask", question: "这三张图是同一个角色的正面、侧面和背面吗？逐条指出不一致的地方。" }),
    ],
    wires: [
      ["front", "three", "front"],
      ["side", "three", "side"],
      ["back", "three", "back"],
      ["front", "check", "images"],
      ["side", "check", "images"],
      ["back", "check", "images"],
    ],
  },
  {
    id: "18",
    title: "分镜关键帧 · 茶的一天",
    en: "Four storyboard keyframes from a shot list, judged together",
    brief: "根据四个镜头的分镜表生成关键帧（16:9），再请 MOSS-VL 判断整体风格是否统一。",
    checks: "Four 16:9 keyframes; MOSS-VL reviewing four pictures at once",
    nodes: [
      {
        ref: "list",
        type: "asset.table",
        title: "分镜表",
        params: {
          columns: ["镜头", "画面", "秒数"],
          rows: [
            ["1", "清晨的福州茶园，薄雾中采茶的手", "3"],
            ["2", "竹匾上摊开的茉莉花，阳光透过花瓣", "3"],
            ["3", "茶叶与茉莉花层层堆叠窨制", "3"],
            ["4", "一杯冲好的茉莉花茶，热气缓缓升腾", "4"],
          ],
        },
      },
      img("k1", "镜头 1", "清晨的福州茶园，薄雾中一双采茶的手，电影感，暖色调，柔和的侧光", { aspect: "16:9" }),
      img("k2", "镜头 2", "竹匾上摊开的白色茉莉花，阳光透过花瓣，电影感，暖色调，微距", { aspect: "16:9" }),
      img("k3", "镜头 3", "茶叶与白色茉莉花层层堆叠，传统窨制工艺，电影感，暖色调", { aspect: "16:9" }),
      img("k4", "镜头 4", "一杯冲好的茉莉花茶放在木桌上，热气缓缓升腾，电影感，暖色调，浅景深", { aspect: "16:9" }),
      vl("judge", "风格统一吗", { task: "ask", question: "这四张图是同一支广告的分镜关键帧。它们的光线、色调和风格是否统一？哪一张最需要重做？" }),
    ],
    wires: [
      ["k1", "judge", "images"],
      ["k2", "judge", "images"],
      ["k3", "judge", "images"],
      ["k4", "judge", "images"],
    ],
  },
  {
    id: "19",
    title: "童话角色 · 声音与插画",
    en: "A fairy tale's three character voices and one illustration",
    brief: "童话《小狐狸和老猫头鹰》：讲述人、小狐狸、老猫头鹰三个音色各说一句，再配一张绘本插画。",
    checks: "Three designed character voices driving TTS; a storybook illustration",
    nodes: [
      v("granny", "讲述人 · 外婆", "慈祥的老奶奶，声音温暖略带沙哑，讲故事时不紧不慢", "从前，在一片大森林里，住着一只小狐狸。"),
      v("fox", "小狐狸", "调皮机灵的小男孩，七八岁，语速快，充满好奇", "哇，这是什么？"),
      v("owl", "老猫头鹰", "年老睿智的猫头鹰，男声低沉缓慢，带一点回音感", "孩子，慢一点。"),
      tts("l1", "讲述", { line: "月亮升起来了，小狐狸悄悄溜出了家门。" }),
      tts("l2", "小狐狸", { line: "老猫头鹰，老猫头鹰，你看见星星掉下来了吗？" }),
      tts("l3", "老猫头鹰", { line: "孩子，那不是星星，是萤火虫在给你照路呢。" }),
      img("pic", "绘本插画", "儿童绘本插画，月光下的森林，一只橙色的小狐狸仰头看着树枝上的老猫头鹰，萤火虫在飞，柔和的水彩风格，温暖的色调", { aspect: "4:3" }),
    ],
    wires: [
      ["granny", "l1", "voice"],
      ["fox", "l2", "voice"],
      ["owl", "l3", "voice"],
    ],
  },
  {
    id: "20",
    title: "有声绘本一页",
    en: "A picture-book page: illustration, words from the picture, read aloud",
    brief: "先生成一页绘本插画，让 MOSS-VL 看图写两三句讲给孩子听的话，再用设计的妈妈声音读出来。",
    checks: "MOSS-Image → MOSS-VL → TTS in one run: the line is priced before the words exist",
    nodes: [
      img("page", "绘本插画", "儿童绘本插画：小女孩和外婆在院子里晒茉莉花，竹匾，夕阳，温暖的水彩风格", { aspect: "4:3" }),
      vl("story", "看图写故事", { task: "ask", question: "用讲故事的口吻，写两三句适合念给五岁孩子听的话，不要标题。" }),
      v("mom", "讲故事的妈妈", "温柔的年轻妈妈声音，讲睡前故事，语速舒缓，亲切", "宝贝，我们来讲故事啦。"),
      tts("read", "读出来", { language: "Chinese" }),
    ],
    wires: [
      ["page", "story", "images"],
      ["story", "read", "line"],
      ["mom", "read", "voice"],
    ],
  },
  {
    id: "21",
    title: "电商素材包 · 茶罐",
    en: "An e-commerce kit from one product photo: selling points, voice-over, two scenes",
    brief: "从一张茶罐产品照出发：MOSS-VL 提炼卖点并写场景提示词，生成方图和竖版两张场景图，再用主播声音念出卖点。",
    checks: "One photo feeding two MOSS-VL tasks; words into both MOSS-Image and TTS",
    nodes: [
      { ref: "photo", type: "asset.image", title: "产品照 · 茶罐", file: "tin-front.png" },
      vl("points", "三个卖点", { task: "ask", question: "列出这个产品最打动人的三个卖点，每条不超过十五个字，只输出三行。" }),
      vl("scene", "场景提示词", { task: "prompt", question: "放进一个生活方式场景" }),
      img("square", "场景图 · 方图", "，生活方式场景，阳光书桌，温暖自然", { aspect: "1:1" }),
      img("tall", "场景图 · 竖版封面", "，竖版短视频封面，顶部留出标题空间", { aspect: "9:16" }),
      v("host", "电商主播", "亲切的电商主播，女声，语速稍快，热情但不夸张", "家人们，今天给大家推荐一款好茶。"),
      tts("vo", "卖点口播", { duration: 10, language: "Chinese" }),
    ],
    wires: [
      ["photo", "points", "images"],
      ["photo", "scene", "images"],
      ["scene", "square", "prompt"],
      ["scene", "tall", "prompt"],
      ["points", "vo", "line"],
      ["host", "vo", "voice"],
    ],
  },
  {
    id: "22",
    title: "视频理解与字幕",
    en: "A narrated clip made from a product photo, summarised and captioned",
    brief: "用一张茶罐产品照和一段旁白合成一个视频片段（本机合成，就像在任何剪辑软件里做的那样），再让 MOSS-VL 总结视频内容，并把视频转成 SRT 字幕。",
    checks: "MOSS-VL on a clip; transcription of a video file",
    nodes: [
      { ref: "still", type: "asset.image", title: "产品照 · 茶罐", file: "tin-front.png" },
      tts("narr", "旁白", { line: "这罐茉莉花茶，来自福州的老茶园。七次窨制，花香沁入每一片茶叶。打开它，就是一整个清晨。", language: "Chinese" }),
    ],
    wires: [],
    then: "slideshow",
  },
  {
    id: "23",
    title: "早间电台 · 整段与逐句",
    en: "One radio script voiced together and line by line, side by side",
    brief: "早间电台节目的一段串场：同一份台本分别整段生成（MOSS-TTSD，自动核对）和逐句生成（MOSS-TTS），对比自然度和完整性。",
    checks: "Dialogue voicing together (checked, with the line-by-line fallback) against line by line; diarized transcripts of both",
    nodes: [
      v("anna", "主播 · 安娜", "三十岁左右的女主播，声音明亮，语速适中，干净利落", "早上好，欢迎收听城市早班车。"),
      v("leo", "主播 · 大雷", "幽默的男主播，语速较快，语气轻松，爱开玩笑", "今天的天气，简直是为出门准备的。"),
      {
        ref: "together",
        type: "gen.dialogue",
        title: "串场 · 整段",
        params: {
          script:
            "安娜：早上好，这里是《城市早班车》，我是安娜。\n大雷：我是大雷。今天北京晴，最高气温二十二度，适合出门走走。\n安娜：说到出门，最近很多人周末都去郊外露营。\n大雷：对，记得带上保温杯，泡一壶热茶，山里早晚温差大。\n安娜：好的，接下来是一首轻松的歌。\n大雷：祝大家今天一路顺畅！",
        },
      },
      {
        ref: "lines",
        type: "gen.dialogue",
        title: "串场 · 逐句",
        params: {
          voicing: "lines",
          script:
            "安娜：早上好，这里是《城市早班车》，我是安娜。\n大雷：我是大雷。今天北京晴，最高气温二十二度，适合出门走走。\n安娜：说到出门，最近很多人周末都去郊外露营。\n大雷：对，记得带上保温杯，泡一壶热茶，山里早晚温差大。\n安娜：好的，接下来是一首轻松的歌。\n大雷：祝大家今天一路顺畅！",
        },
      },
      asr("t1", "转写 · 整段", { format: "speakers" }),
      asr("t2", "转写 · 逐句", { format: "speakers" }),
    ],
    wires: [
      ["anna", "together", "voice_a"],
      ["leo", "together", "voice_b"],
      ["anna", "lines", "voice_a"],
      ["leo", "lines", "voice_b"],
      ["together", "t1", "audio"],
      ["lines", "t2", "audio"],
    ],
  },
  {
    id: "24",
    title: "中英混合播客",
    en: "A tech podcast that switches between Chinese and English mid-sentence",
    brief: "科技播客的一段对话，中文里夹着大量英文术语；生成后用带关键词的 Diarize Pro 出 SRT 字幕，看英文词是否转写正确。",
    checks: "Code-switching dialogue on MOSS-TTSD and the script check on mixed text; English key terms in captions",
    nodes: [
      v("editor", "主编", "科技媒体的女主编，声音知性，表达清晰，偶尔中英夹杂", "今天我们聊聊 AI agent。"),
      v("engineer", "工程师", "在硅谷工作的年轻华人工程师，男声，语速快，说话中英夹杂", "说实话，这个 workflow 很好用。"),
      {
        ref: "talk",
        type: "gen.dialogue",
        title: "播客 · AI 做 PPT",
        params: {
          script:
            "主编：今天我们聊聊，AI agent 到底能不能帮我们做 PPT。\n工程师：说实话，现在的 agent 写 outline 很强，但 layout 还是要人来调。\n主编：那你自己平时用哪个 workflow？\n工程师：我一般先让它写 draft，再自己 review 一遍，最后导出成 Keynote。\n主编：听起来 human in the loop 还是很重要。\n工程师：没错，taste 这件事，暂时还替代不了。",
        },
      },
      asr("srt", "字幕 · 关键词", { format: "srt", keyterms: "AI agent, outline, layout, workflow, draft, review, Keynote, human in the loop, taste" }),
    ],
    wires: [
      ["editor", "talk", "voice_a"],
      ["engineer", "talk", "voice_b"],
      ["talk", "srt", "audio"],
    ],
  },
  {
    id: "25",
    title: "长篇旁白 · 三分钟纪录片",
    en: "A three-minute documentary narration in one run, transcribed two ways",
    brief: "纪录片《茉莉之城》的一段约 700 字旁白，一次生成；再用 Transcribe 1.0 和 Diarize Pro 各转写一遍，核对长音频是否完整。",
    checks: "A long voice-over (about 700 characters) in one MOSS-TTS run; whether it is complete; ASR on a long take",
    nodes: [
      v("narrator", "纪录片旁白 · 男声", "沉稳厚重的纪录片男声旁白，五十岁左右，语速舒缓，吐字清晰，富有画面感", "在中国东南沿海，有一座被茉莉花香包围的城市。"),
      tts("story", "旁白 · 茉莉之城", { line: "在中国东南沿海，有一座被茉莉花香包围的城市——福州。每年六月到九月，是茉莉花开得最盛的时候。清晨，花农们趁着露水还没干，就已经在田里忙碌。他们要赶在中午之前，把含苞待放的花蕾一朵朵摘下来。为什么要摘花苞，而不是盛开的花？老茶师说，茉莉花的香气，是在夜里慢慢吐出来的。白天摘下的花苞，到了傍晚才会开放，这个时候，它的香气最浓。傍晚时分，茶厂里灯火通明。工人们把花苞和已经烘干的绿茶，一层茶、一层花地铺开。几个小时后，茶叶吸饱了花香，花朵也渐渐萎去。人们再把花渣筛出来，把茶叶重新烘干。这样的过程，叫做一窨。好的茉莉花茶，要经过五次、七次，甚至九次窨制。每多一次，茶汤里的花香就更深一层，也更柔和一分。一百多年前，福州的茉莉花茶沿着闽江出海，走进了北方的胡同和南洋的茶楼。那时候，人们说，喝一口福州的花茶，就像把整个夏天的夜晚，都装进了杯子里。今天，茶园里有了新的机器，窨制的温度和时间也可以精确控制。但老茶师们依然坚持，在最后一道工序里，用手去摸、用鼻子去闻。因为他们相信，花香和茶香之间的那一点平衡，只有人才能分辨。如果你有机会去福州，不妨在一个夏天的傍晚，走进一间老茶厂。闻一闻那股混合着花香和茶香的空气，你就会明白，为什么这座城市，会把茉莉花当作自己的名字。", language: "Chinese" }),
      asr("plain", "全文 · Transcribe 1.0", { format: "plain", model: "standard" }),
      asr("srt", "字幕 · Diarize Pro", { format: "srt", keyterms: "窨制, 一窨, 闽江, 福州" }),
    ],
    wires: [
      ["narrator", "story", "voice"],
      ["story", "plain", "audio"],
      ["story", "srt", "audio"],
    ],
  },
  {
    id: "26",
    title: "客服语音菜单",
    en: "A phone menu: four prompts in one brand voice",
    brief: "闽茗茶业客服热线的四段语音提示，用同一个品牌客服音色生成，其中一段中英混合。",
    checks: "One designed brand voice across four TTS prompts; a Chinese–English prompt transcribed back",
    nodes: [
      v("agent", "客服 · 闽茗", "沉稳专业的年轻女声客服，语速适中，亲切有礼，吐字清楚", "您好，这里是闽茗茶业客服中心。"),
      tts("p1", "欢迎语", { line: "您好，欢迎致电闽茗茶业。普通话服务请按1，For English service, please press 2.", language: "Chinese" }),
      tts("p2", "主菜单", { line: "查询订单请按1，售后服务请按2，人工服务请按0。", language: "Chinese" }),
      tts("p3", "发货通知", { line: "您的订单已发货，预计三天内送达，感谢您的耐心等待。", language: "Chinese" }),
      tts("p4", "排队提示", { line: "当前来电较多，请您稍候，我们会尽快为您接通。", language: "Chinese" }),
      asr("check", "核对欢迎语", { format: "plain" }),
    ],
    wires: [
      ["agent", "p1", "voice"],
      ["agent", "p2", "voice"],
      ["agent", "p3", "voice"],
      ["agent", "p4", "voice"],
      ["p1", "check", "audio"],
    ],
  },
  {
    id: "27",
    title: "情绪演绎 · 一句台词五种演法",
    en: "One line performed with five emotions by five designed voices",
    brief: "同一句台词“我真的没想到，你会回来。”分别设计成惊喜、愤怒、冷淡、耳语和话剧腔五种演法，再逐一转写，看极端情绪（尤其耳语）是否还能听清。",
    checks: "Voice design range on one line; transcription of each preview (is a whisper still intelligible?)",
    nodes: [
      v("joy", "惊喜", "年轻女生，惊喜万分，声音发颤，快要哭出来", "我真的没想到，你会回来。"),
      v("anger", "愤怒", "愤怒的中年男人，压低嗓音，一字一顿，咬牙切齿", "我真的没想到，你会回来。"),
      v("cold", "冷淡", "冷淡疏离的年轻男人，语气平静，没有起伏", "我真的没想到，你会回来。"),
      v("whisper", "耳语", "轻声耳语的女声，气声很重，像在说一个秘密", "我真的没想到，你会回来。"),
      v("stage", "话剧腔", "话剧演员，男声，夸张的舞台腔，抑扬顿挫", "我真的没想到，你会回来。"),
      asr("a1", "听写 · 惊喜", { format: "plain", model: "standard" }),
      asr("a2", "听写 · 愤怒", { format: "plain", model: "standard" }),
      asr("a3", "听写 · 冷淡", { format: "plain", model: "standard" }),
      asr("a4", "听写 · 耳语", { format: "plain", model: "standard" }),
      asr("a5", "听写 · 话剧腔", { format: "plain", model: "standard" }),
    ],
    wires: [
      ["joy", "a1", "audio"],
      ["anger", "a2", "audio"],
      ["cold", "a3", "audio"],
      ["whisper", "a4", "audio"],
      ["stage", "a5", "audio"],
    ],
  },
  {
    id: "28",
    title: "儿童广播剧 · 旁白与对白",
    en: "A children's radio play: a narrator track and a character dialogue",
    brief: "儿童广播剧《第一场雪》：外婆讲旁白，小兔和大熊对话。大熊的声音低沉缓慢，正好检验整段对白的自动核对。",
    checks: "Narration and dialogue as a radio play's two tracks; a slow, deep voice in MOSS-TTSD",
    nodes: [
      v("granny", "旁白 · 外婆", "慈祥的老奶奶，声音温暖略带沙哑，讲故事时不紧不慢", "森林里下了第一场雪。"),
      v("bunny", "小兔", "活泼可爱的小女孩，五六岁，声音清脆，说话蹦蹦跳跳", "大熊哥哥，你在做什么呀？"),
      v("bear", "大熊", "憨厚的大熊，男声低沉缓慢，温柔，说话慢吞吞", "我在堆一个雪人。"),
      tts("intro", "旁白", { line: "森林里下了第一场雪。小兔推开门，看见大熊正在门口堆雪人。", language: "Chinese" }),
      {
        ref: "talk",
        type: "gen.dialogue",
        title: "对白 · 小兔和大熊",
        params: { script: "小兔：大熊哥哥，你在做什么呀？\n大熊：我在堆一个雪人，送给冬天当礼物。\n小兔：那我帮你找两颗松果当眼睛！\n大熊：好呀，再找一根胡萝卜当鼻子。\n小兔：雪人会不会冷呀？\n大熊：不会的，它最喜欢冬天了。" },
      },
      asr("check", "核对对白", { format: "speakers" }),
    ],
    wires: [
      ["granny", "intro", "voice"],
      ["bunny", "talk", "voice_a"],
      ["bear", "talk", "voice_b"],
      ["talk", "check", "audio"],
    ],
  },
  {
    id: "29",
    title: "看图改稿 · 两轮迭代",
    en: "An art-direction loop: critique a poster, rewrite the prompt, make it again",
    brief: "先生成一张冬季新品海报，让 MOSS-VL 以美术指导的眼光点评，再把点评当作重点交给 MOSS-VL 改写提示词，生成第二稿并再次点评。",
    checks: "MOSS-VL critique wired into a prompt rewrite; a second MOSS-Image draft from MOSS-VL's words",
    nodes: [
      img("v1", "第一稿", "茉莉花茶冬季新品海报，标题文字“茉莉初雪”，雪景，一杯热茶，冬季氛围"),
      vl("crit1", "点评 · 第一稿", { task: "critique" }),
      vl("rewrite", "改写提示词", { task: "prompt" }),
      img("v2", "第二稿", "", {}),
      vl("crit2", "点评 · 第二稿", { task: "critique" }),
    ],
    wires: [
      ["v1", "crit1", "images"],
      ["v1", "rewrite", "images"],
      ["crit1", "rewrite", "question"],
      ["rewrite", "v2", "prompt"],
      ["v2", "crit2", "images"],
    ],
  },
  {
    id: "30",
    title: "方言口音 · 四种设计音色",
    en: "Four regional accents designed from words, then speaking the same line",
    brief: "设计四川、东北、台湾和广东口音的普通话音色，再用它们说同一句台词，检验口音能否从音色设计带到配音里。",
    checks: "Voice design for accents; whether an accent carries into MOSS-TTS lines; transcription of accented speech",
    nodes: [
      v("sc", "四川大叔", "四川口音的中年大叔，说话幽默，带着浓浓的川味", "这个茶嘛，巴适得很！"),
      v("db", "东北大姐", "东北口音的热情大姐，嗓门大，说话爽快", "哎呀妈呀，这茶老香了！"),
      v("tw", "台湾女生", "台湾腔的年轻女生，语气软软的，尾音上扬", "这个茶真的好香喔。"),
      v("gd", "广东老伯", "广东口音的普通话老伯，说话慢，带一点粤语腔调", "呢个茶，好香啊。"),
      tts("l1", "四川 · 同一句", { line: "这杯茉莉花茶，闻起来真香，我再来一杯！" }),
      tts("l2", "东北 · 同一句", { line: "这杯茉莉花茶，闻起来真香，我再来一杯！" }),
      tts("l3", "台湾 · 同一句", { line: "这杯茉莉花茶，闻起来真香，我再来一杯！" }),
      tts("l4", "广东 · 同一句", { line: "这杯茉莉花茶，闻起来真香，我再来一杯！" }),
      asr("c1", "听写 · 四川", { format: "plain", model: "standard" }),
      asr("c4", "听写 · 广东", { format: "plain", model: "standard" }),
    ],
    wires: [
      ["sc", "l1", "voice"],
      ["db", "l2", "voice"],
      ["tw", "l3", "voice"],
      ["gd", "l4", "voice"],
      ["l1", "c1", "audio"],
      ["l4", "c4", "audio"],
    ],
  },
  {
    id: "31",
    title: "读法对照 · 常见误读",
    en: "Common misreadings, each line voiced as written and with a reading guide",
    brief: "七类最常见的读错：地名、姓氏、多义词、数字、品牌、工艺词、停顿与重音。每句各生成两遍：原样，以及接上读法表（或标记）之后，方便逐句试听对比；数字和品牌各转写一遍，看文字上的差别。",
    checks: "ref.reading rules (pinyin and words to say) and numbers written out, against the same lines sent as written; [pause] and **stress** marks",
    nodes: [
      {
        ref: "guide",
        type: "ref.reading",
        title: "读法表",
        params: {
          rules: [
            ["六安", "lu4 an1"],
            ["丽水", "li2 shui3"],
            ["台州", "tai1 zhou1"],
            ["蚌埠", "beng4 bu4"],
            ["曾先生", "zeng1 xian1 sheng5"],
            ["单老师", "shan4 lao3 shi1"],
            ["解经理", "xie4 jing1 li3"],
            ["区经理", "ou1 jing1 li3"],
            ["地道", "di4 dao5"],
            ["东西", "dong1 xi5"],
            ["MOSS", "mo4 si1"],
            ["GitHub", "Git Hub"],
            ["窨制", "xun1 zhi4"],
            ["七窨", "qi1 xun1"],
            ["闽茗", "min3 ming2"],
          ],
          numbers: true,
        },
      },
      { ref: "raw", type: "ref.reading", title: "不改写（对照）", params: { rules: [["", ""]], numbers: false } },
      tts("place0", "地名 · 原样", { line: "下周我们去六安、丽水和台州出差，顺路经过蚌埠。", language: "Chinese" }),
      tts("place1", "地名 · 按读法表", { line: "下周我们去六安、丽水和台州出差，顺路经过蚌埠。", language: "Chinese" }),
      tts("surname0", "姓氏 · 原样", { line: "曾先生、单老师和解经理都到了，区经理还在路上。", language: "Chinese" }),
      tts("surname1", "姓氏 · 按读法表", { line: "曾先生、单老师和解经理都到了，区经理还在路上。", language: "Chinese" }),
      tts("meaning0", "多义词 · 原样", { line: "这家店的豆腐脑很地道，你买的东西也不错。", language: "Chinese" }),
      tts("meaning1", "多义词 · 按读法表", { line: "这家店的豆腐脑很地道，你买的东西也不错。", language: "Chinese" }),
      tts("number0", "数字 · 原样", { line: "订单金额¥1,299，下午13:30前发货，客服热线400-800-1234，手机13800138000。", language: "Chinese" }),
      tts("number1", "数字 · 按读法表", { line: "订单金额¥1,299，下午13:30前发货，客服热线400-800-1234，手机13800138000。", language: "Chinese" }),
      tts("brand0", "品牌 · 原样", { line: "MOSS 团队把代码放在 GitHub 上，用 MOSS-TTS 1.5 Flash 生成配音。", language: "Chinese" }),
      tts("brand1", "品牌 · 按读法表", { line: "MOSS 团队把代码放在 GitHub 上，用 MOSS-TTS 1.5 Flash 生成配音。", language: "Chinese" }),
      tts("craft0", "工艺词 · 原样", { line: "茉莉花茶要窨制七次，闽茗的七窨花茶最香。", language: "Chinese" }),
      tts("craft1", "工艺词 · 按读法表", { line: "茉莉花茶要窨制七次，闽茗的七窨花茶最香。", language: "Chinese" }),
      tts("stress0", "停顿与重音 · 原样", { line: "这件事是我做的，不是他。", language: "Chinese" }),
      tts("stress1", "停顿与重音 · 按读法表", { line: "这件事**是我**做的[pause 0.4s]不是他。", language: "Chinese" }),
      asr("number0t", "听写 · 数字原样", { format: "plain", model: "standard" }),
      asr("number1t", "听写 · 数字按读法表", { format: "plain", model: "standard" }),
      asr("brand0t", "听写 · 品牌原样", { format: "plain", model: "standard" }),
      asr("brand1t", "听写 · 品牌按读法表", { format: "plain", model: "standard" }),
    ],
    wires: [
      ["raw", "place0", "reading"],
      ["guide", "place1", "reading"],
      ["raw", "surname0", "reading"],
      ["guide", "surname1", "reading"],
      ["raw", "meaning0", "reading"],
      ["guide", "meaning1", "reading"],
      ["raw", "number0", "reading"],
      ["guide", "number1", "reading"],
      ["raw", "brand0", "reading"],
      ["guide", "brand1", "reading"],
      ["raw", "craft0", "reading"],
      ["guide", "craft1", "reading"],
      ["raw", "stress0", "reading"],
      ["guide", "stress1", "reading"],
      ["number0", "number0t", "audio"],
      ["number1", "number1t", "audio"],
      ["brand0", "brand0t", "audio"],
      ["brand1", "brand1t", "audio"],
    ],
  },
  {
    id: "32",
    title: "茶事播客 · 读法表",
    en: "A podcast with a reading guide: names and craft words said right, and transcribed right",
    brief: "播客《茶事》采访闽茗的老茶师，台本里有品牌名、工艺词和 MOSS。读法表接入对白（因为有拼音读法，自动改为逐句生成），也接入转写作为关键词，与不接读法表的转写对比。",
    checks: "A reading guide on a dialogue (pinyin readings → voiced line by line) and on transcription (its words as key terms)",
    nodes: [
      v("host", "主持人", "三十岁左右的女主持人，声音清亮，语速适中，亲切自然", "欢迎收听《茶事》。"),
      v("master", "王师傅", "六十岁的福州老茶师，男声，说话慢，带着笑意", "大家好，我是老王。"),
      {
        ref: "guide",
        type: "ref.reading",
        title: "读法表 · 茶事",
        params: {
          rules: [
            ["闽茗", "min3 ming2"],
            ["七窨", "qi1 xun1"],
            ["窨制", "xun1 zhi4"],
            ["MOSS", "mo4 si1"],
          ],
          numbers: true,
        },
      },
      {
        ref: "talk",
        type: "gen.dialogue",
        title: "播客 · 闽茗的花茶",
        params: {
          script:
            "主持人：欢迎收听《茶事》，今天请到了闽茗的王师傅。\n王师傅：大家好，我在福州做了四十年茉莉花茶。\n主持人：听说闽茗的花茶要七窨，七窨到底是什么？\n王师傅：就是窨制七次，让茶叶一遍遍吸足花香。\n主持人：最近你们还用 MOSS 的模型做了短视频？\n王师傅：对，配音就是 MOSS 生成的，年轻人教我用的。",
        },
      },
      asr("plainT", "转写 · 不接读法表", { format: "speakers" }),
      asr("guideT", "转写 · 读法表作关键词", { format: "speakers" }),
    ],
    wires: [
      ["host", "talk", "voice_a"],
      ["master", "talk", "voice_b"],
      ["guide", "talk", "reading"],
      ["talk", "plainT", "audio"],
      ["talk", "guideT", "audio"],
      ["guide", "guideT", "reading"],
    ],
  },
  {
    id: "33",
    title: "语气标注 · 对照试听",
    en: "Delivery marks, each line voiced as written and as marked, to listen side by side",
    brief:
      "配音里最常见的语气问题，每类一对：左边按原文生成，右边加了语气标注（重读、轻读、拖长、连读、放慢、加快、停顿），可以逐行对比试听。标注在台词编辑器里一眼可见；每句都会先按原文生成，再生成一版带短停顿的用来定位，然后在音频上调整，最后听写核对。最后是一段两人对白，带标注时自动逐句生成。",
    checks: "Delivery marks made on the take (stress, light, long, together, slow, fast, pause), against the same lines as written; a reading guide with delivery marks; a dialogue with marks voiced line by line",
    nodes: [
      { ref: "headA", type: "asset.text", title: "原样", x: 40, y: 40, params: { text: "原样：按台词原文生成，不加标注。" } },
      { ref: "headB", type: "asset.text", title: "标注", x: 672, y: 40, params: { text: "标注：同一句台词，加上语气标注（重读、轻读、拖长、连读、放慢、加快、停顿）。点开节点，在“标注”里看和改。" } },
      at(40, 200, tts("contrast0", "对比重读 · 原样", { line: "这件事是我做的，不是他。", language: "Chinese" })),
      at(672, 200, tts("contrast1", "对比重读 · 标注", { line: "这件事是[stress]我[/stress]做的，不是[stress]他[/stress]。", language: "Chinese" })),
      at(40, 500, tts("sell0", "卖点重读 · 原样", { line: "第一次喝，就会爱上这个味道。", language: "Chinese" })),
      at(672, 500, tts("sell1", "卖点重读 · 标注", { line: "[stress]第一次[/stress]喝，就会[stress]爱上[/stress]这个味道。", language: "Chinese" })),
      at(40, 800, tts("aside0", "轻读插入语 · 原样", { line: "这款茶，说实话，比我想的还要好喝。", language: "Chinese" })),
      at(672, 800, tts("aside1", "轻读插入语 · 标注", { line: "这款茶，[light]说实话[/light]，比我想的[stress]还要[/stress]好喝。", language: "Chinese" })),
      at(40, 1100, tts("wow0", "感叹拖长 · 原样", { line: "哇，这也太香了吧！", language: "Chinese" })),
      at(672, 1100, tts("wow1", "感叹拖长 · 标注", { line: "[long 2.2]哇[/long]，这也[long]太[/long]香了吧！", language: "Chinese" })),
      at(40, 1400, tts("rush0", "一口气连读 · 原样", { line: "快点，快点，再不走就要迟到了！", language: "Chinese" })),
      at(672, 1400, tts("rush1", "一口气连读 · 标注", { line: "[together][fast]快点，快点，再不走就要迟到了[/fast][/together]！", language: "Chinese" })),
      at(40, 1700, tts("memory0", "回忆放慢 · 原样", { line: "我真的很喜欢这杯茶，它让我想起了小时候。", language: "Chinese" })),
      at(672, 1700, tts("memory1", "回忆放慢 · 标注", { line: "我[stress]真的[/stress]很喜欢这杯茶，[slow]它让我想起了[long]小时候[/long][/slow]。", language: "Chinese" })),
      at(40, 2000, tts("fine0", "附加说明加快 · 原样", { line: "新品八折，活动详情以店内公告为准，数量有限，先到先得。", language: "Chinese" })),
      at(672, 2000, tts("fine1", "附加说明加快 · 标注", { line: "新品[stress]八折[/stress]，[fast 1.35]活动详情以店内公告为准，数量有限，先到先得[/fast]。", language: "Chinese" })),
      at(40, 2300, tts("reveal0", "揭晓前停顿 · 原样", { line: "今年最好喝的茶，就是这一杯。", language: "Chinese" })),
      at(672, 2300, tts("reveal1", "揭晓前停顿 · 标注", { line: "今年最好喝的茶，就是[pause 0.8s][stress]这一杯[/stress]。", language: "Chinese" })),
      {
        ref: "guide",
        type: "ref.reading",
        title: "读法表 · 闽茗",
        x: 356,
        y: 2640,
        params: {
          rules: [
            ["闽茗", "min3 ming2"],
            ["七窨", "qi1 xun1"],
          ],
          numbers: true,
        },
      },
      at(40, 2600, tts("end0", "片尾口播 · 原样", { line: "闽茗茉莉，七窨花香，一口难忘。", language: "Chinese" })),
      at(672, 2600, tts("end1", "片尾口播 · 标注加读法表", { line: "[slow]闽茗茉莉[/slow][pause 0.4s]，[stress]七窨[/stress]花香，[slow 0.7]一口[long]难忘[/long][/slow]。", language: "Chinese" })),
      at(356, 2900, v("clerk", "店员", "二十多岁的女店员，声音甜，热情，语速稍快", "欢迎光临！")),
      at(356, 3170, v("guest", "顾客", "三十岁左右的男顾客，声音低沉，说话不紧不慢", "我随便看看。")),
      {
        ref: "talk",
        type: "gen.dialogue",
        title: "店里的对白 · 标注",
        x: 672,
        y: 3000,
        params: {
          script: "店员：欢迎光临！今天的茉莉花茶[stress]刚到[/stress]，您尝尝？\n顾客：嗯……[slow]我先闻闻[/slow]。\n店员：好的，[light]您慢慢来[/light]，不着急。\n顾客：[long]哇[/long]，真香，就要这个了！",
        },
      },
    ],
    wires: [
      ["guide", "end1", "reading"],
      ["clerk", "talk", "voice_a"],
      ["guest", "talk", "voice_b"],
    ],
  },
  {
    id: "34",
    title: "台词 · 音色 · 时长 · 拆成参考节点",
    en: "A line, a voice and a length as their own nodes, shared by several voice-overs and shots",
    brief:
      "一支三个镜头的茉莉花茶短片：每句旁白是一个台词节点，语气直接标在字上；三条配音共用一个音色节点；每个镜头的时长是一个时长节点，同时连着配音和视频，配音按它生成。最后一段两人对白：台本也是台词节点，店员用同一个音色节点，顾客用设计的音色。视频节点要等 Seedance 开通后再生成。",
    checks: "ref.line feeding gen.tts and gen.dialogue (Line type, delivery and reading marks); one ref.timbre shared by three voice-overs and a dialogue speaker; ref.duration fitting each voice-over (expected_duration_sec) and wired into its clip",
    nodes: [
      { ref: "voice", type: "ref.timbre", title: "旁白 · 店员", params: { name: "旁白、店员" }, x: 40, y: 40 },
      line("l1", "镜头一 · 茶园", "[slow]清晨六点[/slow]，福州的茶园，还带着露水。", 40, 220),
      length("d1", "镜头一 · 时长", 5, 40, 420),
      at(380, 220, tts("v1", "旁白 · 镜头一", { language: "Chinese" })),
      { ref: "c1", type: "gen.t2v", title: "镜头一 · 茶园", params: { prompt: "清晨的福州茶园，茶叶上挂着露水，薄雾，缓慢推近", ratio: "16:9" }, x: 740, y: 220 },
      line("l2", "镜头二 · 窨制", "茉莉花和茶叶，[stress]一层一层[/stress]铺开，[pause 0.5s]要{窨|xun1}上[stress]七次[/stress]，花香才进得去。", 40, 620),
      length("d2", "镜头二 · 时长", 6, 40, 820),
      at(380, 620, tts("v2", "旁白 · 镜头二", { language: "Chinese" })),
      { ref: "c2", type: "gen.t2v", title: "镜头二 · 窨制", params: { prompt: "茶坊里，茉莉花与茶叶一层层铺开，手工翻拌，暖光", ratio: "16:9" }, x: 740, y: 620 },
      line("l3", "镜头三 · 片尾", "[stress]{七窨|qi1 xun1}[/stress]茉莉，[slow 0.75]一口[long]难忘[/long][/slow]。", 40, 1020),
      length("d3", "镜头三 · 时长", 4, 40, 1220),
      at(380, 1020, tts("v3", "旁白 · 片尾", { language: "Chinese" })),
      { ref: "c3", type: "gen.t2v", title: "镜头三 · 片尾", params: { prompt: "一罐茉莉花茶放在木桌上，热茶冒着白气，特写，柔和窗光", ratio: "16:9" }, x: 740, y: 1020 },
      line("l4", "店里的对白", "店员：欢迎光临！今天的茉莉花茶[stress]刚到[/stress]，您尝尝？\n顾客：嗯……[slow]我先闻闻[/slow]。\n店员：好的，[light]您慢慢来[/light]。\n顾客：[long]哇[/long]，真香，就要这个了！", 40, 1420),
      at(40, 1640, v("guest", "顾客", "三十岁左右的男顾客，声音低沉，说话不紧不慢", "我随便看看。")),
      { ref: "talk", type: "gen.dialogue", title: "店里的对白", x: 380, y: 1420 },
    ],
    wires: [
      ["l1", "v1"],
      ["voice", "v1"],
      ["d1", "v1"],
      ["d1", "c1"],
      ["l2", "v2"],
      ["voice", "v2"],
      ["d2", "v2"],
      ["d2", "c2"],
      ["l3", "v3"],
      ["voice", "v3"],
      ["d3", "v3"],
      ["d3", "c3"],
      ["l4", "talk"],
      ["voice", "talk", "voice_a"],
      ["guest", "talk", "voice_b"],
    ],
    hold: { refs: ["c1", "c2", "c3"], why: "Seedance waits for Ark to be enabled: the clips are built and wired to their lengths, not run" },
  },

  // ─── Seedance on Volcengine Ark: video, each clip watched in a Video node wired to it ───────────────────────
  // Drafts on 2.0 fast or mini at 720p (¥2.50–4.03 for 5 s); 2.0 and 2.5 where the shot asks for it. Each scenario
  // sets its own cap, and `--max-yuan` caps the session.
  {
    id: "35",
    title: "雨巷茶摊 · 霓虹夜雨",
    en: "A night tea stall in a neon-lit rainy alley: a character, a scene, a camera move and sound, from words",
    brief: "深夜的雨巷里，一位老茶师在小茶摊上高冲一壶热茶。霓虹倒映在积水里，雨声、炭火声和水声都要听得见。5 秒，Seedance 2.0 fast 先看效果。",
    checks: "gen.t2v from words: a scene and a character in an asset.text, the node's own prompt for sound and style, ctl.camera as words; the clip watched in a Video node wired to it",
    cap: 10,
    nodes: [
      at(40, 40, { ref: "scene", type: "asset.text", title: "场景与人物", params: { text: "深夜的老城雨巷，霓虹招牌的洋红与青蓝倒映在石板路的积水里，被雨点打碎。巷口一个小茶摊，炭炉上的铜壶冒着白汽。七十岁的老茶师，银白短发，黑色围裙配旧毛衣，提起铜壶高冲，细长的水线注入白瓷盖碗，茶叶翻腾。" } }),
      at(40, 330, { ref: "cam", type: "ctl.camera", title: "缓慢推近", params: { move: "push_in", speed: "slow", lens: 35, height: "eye" } }),
      at(380, 40, { ref: "clip", type: "gen.t2v", title: "镜头 · 雨巷茶摊", params: { model: "seedance-2.0-fast", resolution: "720p", ratio: "16:9", duration: 5, audio: true, prompt: "雨声、炭火噼啪声和水流声清晰可闻。电影感，浅景深，夜景，湿润的空气里有细小的雨丝。" } }),
      at(740, 40, { ref: "watch", type: "asset.video", title: "看片 · 雨巷茶摊" }),
    ],
    wires: [
      ["scene", "clip", "prompt"],
      ["cam", "clip", "camera"],
      ["clip", "watch"],
    ],
  },
  {
    id: "36",
    title: "茶罐首尾帧 · 晨光环绕",
    en: "First and last frame: the product photo's front view becomes its side view as the camera circles",
    brief: "用茶罐的正面照作首帧、侧面照作尾帧，让镜头绕着茶罐转半圈，晨光扫过罐盖，茉莉花瓣飘落。",
    checks: "gen.i2v first and last frame from two imported photos (1:1, ratio adaptive); the clip watched in a Video node",
    cap: 10,
    nodes: [
      at(40, 40, { ref: "front", type: "asset.image", title: "首帧 · 正面", file: "tin-front.png" }),
      at(40, 400, { ref: "side", type: "asset.image", title: "尾帧 · 侧面", file: "tin-side.png" }),
      at(400, 120, { ref: "clip", type: "gen.i2v", title: "镜头 · 晨光环绕", params: { model: "seedance-2.0-fast", resolution: "720p", ratio: "adaptive", duration: 5, audio: true, prompt: "镜头缓缓绕着茶罐转动半圈，晨光从左侧扫过金色的罐盖，几片洁白的茉莉花瓣从上方轻轻飘落，背景的竹影随风摇曳。安静、精致，能听到远处的鸟鸣。" } }),
      at(760, 120, { ref: "watch", type: "asset.video", title: "看片 · 晨光环绕" }),
    ],
    wires: [
      ["front", "clip", "keyframe"],
      ["side", "clip", "last_frame"],
      ["clip", "watch"],
    ],
  },
  {
    id: "37",
    title: "产品参考图 · 山涧晨雾",
    en: "Two product photos as references: the same tin, placed in a new scene that never existed",
    brief: "用茶罐的两张照片作参考图，把它放进山涧边的晨雾里：青苔石头、松林光束、水珠滑落，罐身要和照片一致。",
    checks: "gen.t2v omni-reference with two reference images, ctl.lighting (backlight at dawn) and ctl.camera (slow pull-out) as words",
    cap: 10,
    nodes: [
      at(40, 40, { ref: "front", type: "asset.image", title: "参考 · 正面", file: "tin-front.png" }),
      at(40, 400, { ref: "side", type: "asset.image", title: "参考 · 侧面", file: "tin-side.png" }),
      at(40, 760, { ref: "light", type: "ctl.lighting", title: "清晨逆光", params: { key: "backlight", temperature: 4800, softness: 0.6, direction: 160, fill: 0.35 } }),
      at(40, 920, { ref: "cam", type: "ctl.camera", title: "缓慢拉远", params: { move: "pull_out", speed: "slow", lens: 50, height: "table" } }),
      at(400, 300, { ref: "clip", type: "gen.t2v", title: "镜头 · 山涧晨雾", params: { model: "seedance-2.0-fast", resolution: "720p", ratio: "16:9", duration: 5, audio: true, prompt: "参考图中的这只茶罐立在山涧边长满青苔的石头上，罐身外观与参考图完全一致。晨雾在溪面上缓缓流动，阳光穿过松林形成一道道光束，水珠沿罐身滑落，溪水潺潺。" } }),
      at(760, 300, { ref: "watch", type: "asset.video", title: "看片 · 山涧晨雾" }),
    ],
    wires: [
      ["front", "clip", "refs"],
      ["side", "clip", "refs"],
      ["light", "clip", "light"],
      ["cam", "clip", "camera"],
      ["clip", "watch"],
    ],
  },
  {
    id: "38",
    title: "一镜三景 · 采茶姑娘的一天",
    en: "One 10-second clip in three shots, the same character from dawn to dusk (Seedance 2.0)",
    brief: "一个 10 秒的片子分三个镜头：清晨在梯田采茶、正午在竹匾上晾青、傍晚给外婆斟茶。同一位姑娘贯穿始终，长相和衣着不能变。",
    checks: "a character defined once as a Subject (ref.threeview with name and words, no pictures); a three-shot prompt in one clip; a Length node setting 10 s; Seedance 2.0 at 720p",
    cap: 15,
    nodes: [
      at(40, 40, { ref: "girl", type: "ref.threeview", title: "人物 · 采茶姑娘", params: { kind: "character", name: "阿茶", words: "二十岁出头的采茶姑娘，皮肤微黑，一条长辫子垂在肩后，穿靛蓝扎染布衫，戴宽檐竹编斗笠，笑起来眼睛弯弯" } }),
      at(40, 300, { ref: "shots", type: "asset.text", title: "分镜 · 三个镜头", params: { text: "镜头一，清晨：薄雾笼罩梯田茶园，她在茶垄间弯腰采摘嫩芽，指尖沾着露水。镜头二，正午：竹匾上摊满新叶，她用手轻轻翻动，阳光透过竹棚洒下斑驳光影。镜头三，傍晚：老屋檐下，她为白发的外婆斟一杯热茶，两人相视而笑，窗外满天晚霞。" } }),
      length("len", "时长 · 10 秒", 10, 40, 560),
      at(400, 200, { ref: "clip", type: "gen.t2v", title: "镜头 · 阿茶的一天", params: { model: "seedance-2.0", resolution: "720p", ratio: "16:9", duration: 10, audio: true, prompt: "三个镜头之间干净地切换，同一位姑娘贯穿始终，长相与服装保持一致。纪录片质感，自然光，能听到风声、竹匾沙沙声和倒茶声。" } }),
      at(760, 200, { ref: "watch", type: "asset.video", title: "看片 · 阿茶的一天" }),
    ],
    wires: [
      ["shots", "clip", "prompt"],
      ["girl", "clip", "subject"],
      ["len", "clip", "duration"],
      ["clip", "watch"],
    ],
  },
  {
    id: "39",
    title: "水墨山水 · 笔墨成画",
    en: "An ink-wash painting that paints itself, on Seedance 2.5",
    brief: "一幅水墨山水在宣纸上自己生长：远山晕染、江雾流动、一叶扁舟划入，只用水墨，不要写实。配低回的古琴。",
    checks: "a painterly style held for a whole clip; Seedance 2.5 at 720p; a slow pan as words",
    cap: 12,
    nodes: [
      at(40, 40, { ref: "cam", type: "ctl.camera", title: "缓慢右摇", params: { move: "pan_right", speed: "slow", lens: 50, height: "eye" } }),
      at(380, 40, { ref: "clip", type: "gen.t2v", title: "镜头 · 水墨山水", params: { model: "seedance-2.5", resolution: "720p", ratio: "16:9", duration: 5, audio: true, prompt: "一幅中国水墨画在宣纸上自己生长：浓淡墨色层层晕开，远山一重重浮现，江面薄雾流动，一叶扁舟从画面左侧缓缓划入，渔翁戴斗笠撑篙，留白处飞过两只白鹭。始终保持水墨画质感与宣纸纹理，没有任何写实元素。背景是低回的古琴声。" } }),
      at(740, 40, { ref: "watch", type: "asset.video", title: "看片 · 水墨山水" }),
    ],
    wires: [
      ["cam", "clip", "camera"],
      ["clip", "watch"],
    ],
  },
  {
    id: "40",
    title: "竖屏对照 · 竹林旗袍舞 · 三个模型",
    en: "The same 9:16 shot on Seedance 2.0 mini, 2.0 fast and 2.0, side by side",
    brief: "同一个竖屏镜头：穿墨绿丝绸旗袍的舞者在竹林里旋转，逆光、落叶、发丝飞扬。分别用 2.0 mini、2.0 fast、2.0 生成，放在一起比较。",
    checks: "one prompt and one camera move feeding three gen.t2v nodes on three models (9:16, 720p); three Video nodes side by side for comparison; price per model",
    cap: 15,
    nodes: [
      at(40, 40, { ref: "dance", type: "asset.text", title: "舞者与竹林", params: { text: "一位穿墨绿色丝绸旗袍的舞者在竹林中旋转起舞，裙摆与长发随风飞扬，竹叶纷纷飘落。逆光，阳光从竹叶缝隙间洒下，空气里漂浮着细小的尘埃，丝绸泛着光泽。" } }),
      at(40, 330, { ref: "cam", type: "ctl.camera", title: "环绕舞者", params: { move: "orbit", speed: "slow", lens: 35, height: "eye" } }),
      at(380, 40, { ref: "mini", type: "gen.t2v", title: "2.0 mini", params: { model: "seedance-2.0-mini", resolution: "720p", ratio: "9:16", duration: 5, audio: true, prompt: "风声与竹叶沙沙声。" } }),
      at(380, 440, { ref: "fast", type: "gen.t2v", title: "2.0 fast", params: { model: "seedance-2.0-fast", resolution: "720p", ratio: "9:16", duration: 5, audio: true, prompt: "风声与竹叶沙沙声。" } }),
      at(380, 840, { ref: "std", type: "gen.t2v", title: "2.0", params: { model: "seedance-2.0", resolution: "720p", ratio: "9:16", duration: 5, audio: true, prompt: "风声与竹叶沙沙声。" } }),
      at(740, 40, { ref: "wmini", type: "asset.video", title: "看片 · mini", params: { size: 240 } }),
      at(1010, 40, { ref: "wfast", type: "asset.video", title: "看片 · fast", params: { size: 240 } }),
      at(1280, 40, { ref: "wstd", type: "asset.video", title: "看片 · 2.0", params: { size: 240 } }),
    ],
    wires: [
      ["dance", "mini", "prompt"],
      ["dance", "fast", "prompt"],
      ["dance", "std", "prompt"],
      ["cam", "mini", "camera"],
      ["cam", "fast", "camera"],
      ["cam", "std", "camera"],
      ["mini", "wmini"],
      ["fast", "wfast"],
      ["std", "wstd"],
    ],
  },
  {
    id: "41",
    title: "镜头续写 · 纸船漂流",
    en: "A shot continued from the one before: the first clip is the second clip's reference video",
    brief: "第一个镜头：雨夜石板路上，一只纸船顺着水沟漂流。第二个镜头以第一个为参考视频续写：纸船漂过青石桥洞，雨停了，阳光出来。",
    checks: "gen.t2v with a reference video made earlier in the same run (its provider URL, resolved at submission); video-input pricing; both clips watched",
    cap: 15,
    nodes: [
      at(40, 40, { ref: "a", type: "gen.t2v", title: "镜头一 · 雨中纸船", params: { model: "seedance-2.0-fast", resolution: "720p", ratio: "16:9", duration: 5, audio: true, prompt: "下雨的夜晚，石板路边的水沟里，一只白色的折纸小船顺着水流漂动，雨点在水面溅起一圈圈涟漪，路灯的暖光在水中摇晃。低机位特写，镜头跟随纸船。雨声清晰。" } }),
      at(400, 40, { ref: "wa", type: "asset.video", title: "看片 · 镜头一" }),
      at(40, 520, { ref: "b", type: "gen.t2v", title: "镜头二 · 雨过天晴", params: { model: "seedance-2.0-fast", resolution: "720p", ratio: "16:9", duration: 5, audio: true, prompt: "接着参考视频继续：同一只纸船漂进一座青石小桥的桥洞，穿出桥洞时雨停了，阳光从云缝里照下来，水面泛起金光，镜头继续跟随纸船。鸟叫声渐起。" } }),
      at(400, 520, { ref: "wb", type: "asset.video", title: "看片 · 镜头二" }),
    ],
    wires: [
      ["a", "wa"],
      ["wa", "b", "ref_video"],
      ["b", "wb"],
    ],
  },
  {
    id: "42",
    title: "旁白驱动 · 打开一罐好茶",
    en: "A voice-over made first, then a shot made to it: the narration is the clip's reference sound",
    brief: "先用 MOSS-TTS 配一句旁白，再让 Seedance 以产品照为参考、以旁白为参考音频，生成一个打开茶罐的清晨镜头，时长与旁白一致。",
    checks: "gen.tts into gen.t2v's reference sound (with a reference image, which Seedance 2.0 needs alongside audio); one Length node fitting both; the narration heard in an Audio node",
    cap: 10,
    nodes: [
      line("words", "旁白 · 一罐好茶", "秋天的第一罐茉莉花茶。打开它，[slow]就是一整个清晨[/slow]。", 40, 40),
      length("len", "时长 · 5 秒", 5, 40, 230),
      at(380, 40, tts("vo", "旁白 · MOSS-TTS", { language: "Chinese" })),
      at(740, 40, { ref: "hear", type: "asset.audio", title: "试听 · 旁白" }),
      at(380, 400, { ref: "photo", type: "asset.image", title: "参考 · 茶罐", file: "tin-front.png" }),
      at(740, 330, { ref: "clip", type: "gen.t2v", title: "镜头 · 清晨开罐", params: { model: "seedance-2.0-fast", resolution: "720p", ratio: "16:9", duration: 5, audio: true, prompt: "温暖的厨房清晨，一只手轻轻打开参考图中的这只茶罐，热水注入玻璃杯，茶叶缓缓舒展，蒸汽在窗光里升起。画面节奏跟随参考音频里的旁白。" } }),
      at(1100, 330, { ref: "watch", type: "asset.video", title: "看片 · 清晨开罐" }),
    ],
    wires: [
      ["words", "vo", "line"],
      ["len", "vo", "duration"],
      ["len", "clip", "duration"],
      ["vo", "hear"],
      ["hear", "clip", "ref_audio"],
      ["photo", "clip", "refs"],
      ["clip", "watch"],
    ],
  },
  // The flagship (r32): one project where every feature is a real step of a production, and nothing is imported. From
  // a written brief the run makes two characters' turnarounds, the product and the set (Seedream), two designed voices,
  // six lines with readings and delivery marks (MOSS-TTS), five shots in which the characters speak their own lines
  // (Seedance 2.0, the line as reference sound), a score and a title card (MOSS-Image), and checks them (MOSS-VL,
  // MOSS-Transcribe). Run again from nothing, it should make the same film.
  {
    id: "43",
    title: "旗舰 · 微短剧《还茶》",
    en: "Flagship: a mini-drama, 'Returning the Tea', made entirely here from a written brief",
    brief:
      "雨夜，老城区一间开了五十年的茶铺。年轻的店主林小满正准备打烊，一位浑身湿透的老人推门进来，放下一只手绘茉莉花的旧铁皮茶罐。原来五十年前，小满的外婆借给他一罐茶；今天，他来还茶。全部素材都由工作流生成：角色三视图、道具、场景、声音、台词、镜头、配乐和片尾卡。",
    checks:
      "everything generated from words, in one locked look (a style node wired into every prompt): Seedream turnarounds (front from words; side and back from the front) into three-views; designed voices; lines with a reading guide (曾 zeng1, 还 huan2) and delivery marks; Seedance 2.0 shots with several subjects and the set as references and each line as reference sound; a Seedance score; a Seedream title card; MOSS-VL and MOSS-Transcribe as checks; six segments on the timeline (picture, voice, music) rendered into one MP4",
    cap: 60,
    nodes: [
      // ── the brief, the reading guide and the two lights ──
      at(40, 40, { ref: "brief", type: "asset.text", title: "剧本 · 《还茶》", params: { text: "雨夜，老城区一间开了五十年的茶铺。年轻的店主林小满正准备打烊，一位浑身湿透的老人推门进来，放下一只手绘茉莉花的旧铁皮茶罐。原来五十年前，小满的外婆借给他一罐茶；今天，他来还茶。\n\n片段一 · 雨夜：小满在柜台后擦茶盏，老人推门进来。（独白）\n片段二 · 来客：老人放下茶罐，讨一壶茉莉花茶。\n片段三 · 认出：小满认出外婆的茶罐。\n片段四 · 还茶：老人说出五十年前的事。\n片段五 · 茶好了：小满为他泡好一杯茶。\n片段六 · 片尾：标题卡与一句旁白。" } }),
      at(40, 300, { ref: "look", type: "asset.text", title: "风格 · 3D 动画电影", params: { text: "风格：温暖治愈的 3D 动画电影风格，角色造型略带卡通但质感细腻（皮肤、毛衣、呢子、木头、铁皮都有真实的材质），柔和的电影光影，色调温暖。" } }),
      at(40, 520, { ref: "guide", type: "ref.reading", title: "读法表", params: { rules: [["曾伯", "zeng1 bo2"], ["曾爷爷", "zeng1 ye2 ye5"]], numbers: true } }),
      at(40, 720, { ref: "studio", type: "ctl.lighting", title: "设定光 · 影棚柔光", params: { key: "studio", temperature: 5600, softness: 0.85, direction: 330, fill: 0.6 } }),
      at(40, 920, { ref: "night", type: "ctl.lighting", title: "场景光 · 夜雨暖灯", params: { key: "lamp", temperature: 3000, softness: 0.6, direction: 300, fill: 0.3 } }),

      // ── 林小满: turnaround (Seedream: front from words; side and back from the front) and three-view ──
      at(420, 40, dream("xm_f", "小满 · 正面", "角色设定图，正面全身像，纯白背景，人物居中站立，双手自然下垂，面部清晰。人物：林小满，二十六岁的茶铺店主，齐肩黑发松松挽在脑后，别一支银色茉莉花发簪，奶白色粗针毛衣外系靛蓝亚麻围裙，深色长裙，布鞋，眉眼清秀，神情温柔。", "3:4")),
      at(760, 40, dream("xm_s", "小满 · 侧面", "同一人物的角色设定图，左侧面全身像，纯白背景，影棚柔光。长相、发型、发簪和衣着与参考图完全一致。", "3:4")),
      at(1100, 40, dream("xm_b", "小满 · 背面", "同一人物的角色设定图，背面全身像，纯白背景，影棚柔光，能看到挽起的头发、发簪和围裙的系带。衣着与参考图完全一致。", "3:4")),
      at(1440, 40, { ref: "xm", type: "ref.threeview", title: "人物 · 林小满", params: { kind: "character", name: "林小满", words: "二十六岁的茶铺店主，齐肩黑发挽在脑后，别银色茉莉花发簪，奶白色毛衣外系靛蓝亚麻围裙" } }),

      // ── 曾伯 ──
      at(420, 440, dream("zb_f", "曾伯 · 正面", "角色设定图，正面全身像，纯白背景，人物居中站立，面部清晰。人物：曾伯，七十多岁的老人，银白短发，清瘦，眉眼温和，穿一件被雨打湿的旧灰色呢子大衣，深色长裤，旧皮鞋，双手空着自然下垂。", "3:4")),
      at(760, 440, dream("zb_s", "曾伯 · 侧面", "同一位老人的角色设定图，左侧面全身像，纯白背景，影棚柔光。长相、发型和衣着与参考图完全一致。", "3:4")),
      at(1100, 440, dream("zb_b", "曾伯 · 背面", "同一位老人的角色设定图，背面全身像，纯白背景，影棚柔光，能看到被雨打湿的大衣后背。衣着与参考图完全一致。", "3:4")),
      at(1440, 440, { ref: "zb", type: "ref.threeview", title: "人物 · 曾伯", params: { kind: "character", name: "曾伯", words: "七十多岁的老人，银白短发，清瘦，眉眼温和，穿被雨打湿的旧灰色呢子大衣" } }),

      // ── the tin (the product) and the set ──
      at(420, 840, dream("tin_f", "茶罐 · 正面", "产品照，纯白无缝背景，画面里只有这只茶罐，没有灯具和其他物件。一只圆柱形旧铁皮茶罐的正面：奶白底色，罐身手绘白色茉莉花与绿叶，竖排小字「茉莉」，铜色罐盖边缘有自然磨损，带着岁月感。", "1:1")),
      at(760, 840, dream("tin_s", "茶罐 · 侧面", "同一只茶罐的侧面产品照，纯白无缝背景，画面里只有这只茶罐，能看到罐身手绘的茉莉花延续到侧面，以及罐盖的厚度。外观与参考图完全一致。", "1:1")),
      at(1440, 840, { ref: "tin", type: "ref.threeview", title: "道具 · 茉莉茶罐", params: { kind: "product", name: "茉莉茶罐", words: "圆柱形旧铁皮茶罐，奶白底色，手绘白色茉莉花与绿叶，竖排小字「茉莉」，铜色罐盖" } }),
      at(420, 1200, dream("set", "场景 · 老茶铺", "电影场景概念图：雨夜，老城区一间开了五十年的老茶铺内景。木质柜台，柜台上一只冒着热气的铜壶和白瓷盖碗，身后整面木架摆满各式茶罐，木格窗外下着夜雨，雨水顺着玻璃流下。屋里只亮着暖黄的台灯和一盏老式吊灯，空无一人。", "16:9")),

      // ── voices (MOSS voice design) ──
      at(1820, 40, v("v_xm", "声音 · 林小满", "二十多岁的年轻女声，温柔清亮，语速平缓，咬字清楚，带一点江南口音的软糯，说话轻轻的。", "外婆的茶铺，我守了三年。", "林小满")),
      at(1820, 440, v("v_zb", "声音 · 曾伯", "七十多岁的老年男声，低沉温和，略带沙哑，语速很慢，字字清楚，说话时带着笑意。", "姑娘，还营业吗？", "曾伯")),

      // ── lines: readings ({还|huan2}, and 曾 through the guide) and delivery marks ──
      line("l0", "独白 · 小满", "外婆的茶铺，[pause 0.3s]我守了[stress]三年[/stress]。", 2160, 40),
      line("l1", "台词一 · 曾伯", "姑娘，还营业吗？[pause 0.4s]想跟你讨一壶[stress]茉莉花茶[/stress]。", 2160, 260),
      line("l2", "台词二 · 小满", "这个罐子……[pause 0.5s][slow 0.85]是我[stress]外婆[/stress]的。[/slow]", 2160, 480),
      line("l3", "台词三 · 曾伯", "五十年前，[pause 0.3s]你外婆借我一罐茶。[pause 0.5s]今天，[stress]我来{还|huan2}[/stress]。", 2160, 700),
      line("l4", "台词四 · 小满", "曾爷爷，[pause 0.3s]您尝尝，[pause 0.2s]还是不是[long]当年[/long]的味道。", 2160, 920),
      line("l5", "片尾 · 旁白", "有些茶，[pause 0.4s]要等五十年，[pause 0.3s][stress]才{还|huan2}得上[/stress]。", 2160, 1140),
      at(2500, 40, tts("t0", "独白 · MOSS-TTS", { language: "Chinese" })),
      at(2500, 260, tts("t1", "台词一 · MOSS-TTS", { language: "Chinese" })),
      at(2500, 480, tts("t2", "台词二 · MOSS-TTS", { language: "Chinese" })),
      at(2500, 700, tts("t3", "台词三 · MOSS-TTS", { language: "Chinese" })),
      at(2500, 920, tts("t4", "台词四 · MOSS-TTS", { language: "Chinese" })),
      at(2500, 1140, tts("t5", "片尾 · MOSS-TTS", { language: "Chinese" })),
      at(2860, 700, { ref: "hear3", type: "asset.audio", title: "试听 · 我来还" }),

      // ── cameras and a shared length ──
      at(3240, 40, { ref: "cam1", type: "ctl.camera", title: "运镜 · 缓慢推近", params: { move: "push_in", speed: "slow", lens: 35, height: "eye" } }),
      at(3240, 260, { ref: "cam2", type: "ctl.camera", title: "运镜 · 中近景", params: { move: "static", speed: "slow", lens: 50, height: "eye" } }),
      at(3240, 480, { ref: "cam3", type: "ctl.camera", title: "运镜 · 特写推近", params: { move: "push_in", speed: "slow", lens: 85, height: "eye" } }),
      at(3240, 700, { ref: "cam4", type: "ctl.camera", title: "运镜 · 双人环绕", params: { move: "orbit", speed: "slow", lens: 35, height: "eye" } }),
      at(3240, 920, { ref: "cam5", type: "ctl.camera", title: "运镜 · 缓慢拉远", params: { move: "pull_out", speed: "slow", lens: 50, height: "eye" } }),
      length("len5", "时长 · 5 秒", 5, 3240, 1140),
      length("len7", "时长 · 7 秒", 7, 3240, 1300),

      // ── shots: Seedance 2.0 with the characters, the tin and the set as references; each line as reference sound ──
      at(3600, 40, shot("s1", "镜头一 · 雨夜茶铺", 5, "雨夜，老茶铺里只亮着暖黄的台灯。林小满在柜台后低头擦着白瓷茶盏，窗外雨水顺着木格窗流下。门口的风铃轻轻响起，一个浑身湿透的银发老人推门进来，站在门口望着她。环境声：雨声、风铃声，没有人说话。")),
      at(3600, 260, shot("s2", "镜头二 · 来客", 7, "曾伯走到柜台前，把一只手绘茉莉花的旧铁皮茶罐轻轻放在柜台上，抬起头，对柜台后的林小满说出参考音频里的台词，口型与台词同步。中近景，雨声在背景里。")),
      at(3600, 480, shot("s3", "镜头三 · 认出", 5, "特写：林小满双手捧起那只茶罐，慢慢转过来，看到罐身手绘的茉莉花，愣住了，眼眶微红，轻声说出参考音频里的台词，口型与台词同步。")),
      at(3600, 700, shot("s4", "镜头四 · 还茶", 7, "曾伯看着林小满，温和地笑着，说出参考音频里的台词，口型与台词同步。两人隔着柜台，暖黄的灯光，窗外夜雨，柜台上放着那只茶罐。")),
      at(3600, 920, shot("s5", "镜头五 · 茶好了", 7, "林小满用那罐茶冲好一杯茉莉花茶，双手把白瓷茶杯递给曾伯，说出参考音频里的台词，口型与台词同步。热气在暖光里升起，曾伯接过茶杯，眼里含笑。")),
      at(3600, 1140, { ref: "score", type: "gen.t2v", title: "配乐 · 古琴与雨", params: { model: "seedance-2.0-fast", resolution: "480p", ratio: "16:9", duration: 15, audio: true, prompt: "雨水顺着老茶铺木格窗的玻璃缓缓流下，窗内暖黄的灯光模糊成柔和的光斑。声音只要配乐：低回舒缓的古琴独奏，伴着细细的雨声，温暖、怀旧、略带伤感；没有人声，没有台词。" } }),
      // The title card on Seedream (it sets Chinese type well): MOSS-Image's free demo allows a few pictures a day, too
      // few for a film that must rebuild from nothing.
      at(3600, 1360, dream("card", "片尾 · 标题卡", "电影片尾标题卡：深墨色宣纸纹理背景，正中竖排书法大字「还茶」，下方一行小字「茉莉 · 秋天的第一罐」，左下角一枝手绘白色茉莉花，大面积留白，雅致安静。", "16:9")),

      // ── watching and checking ──
      at(3960, 700, { ref: "w4", type: "asset.video", title: "看片 · 还茶", params: { size: 420 } }),
      at(3960, 1360, { ref: "wcard", type: "asset.image", title: "看片 · 标题卡" }),
      at(3960, 1000, { ref: "check", type: "an.describe", title: "检查 · MOSS-VL", params: { task: "ask", question: "视频里出现了几个人？分别描述他们的长相、发型和衣着，以及柜台上茶罐的样子。", language: "zh" } }),
      at(3960, 1700, { ref: "subs", type: "an.transcribe", title: "字幕 · MOSS-Transcribe", params: { format: "srt", model: "pro" } }),

      // ── the edit: six segments on the timeline (picture, voice, music), cut like a film ──
      at(4480, 40, { ref: "g1", type: "edit.segment", title: "片段一 · 雨夜", params: { order: 1, transition: "cut", voice_at: 0.2, music_volume: 0.5 } }),
      at(4480, 330, { ref: "g2", type: "edit.segment", title: "片段二 · 来客", params: { order: 2, transition: "cut", music_volume: 0.16 } }),
      at(4480, 620, { ref: "g3", type: "edit.segment", title: "片段三 · 认出", params: { order: 3, transition: "cut" } }),
      at(4480, 910, { ref: "g4", type: "edit.segment", title: "片段四 · 还茶", params: { order: 4, transition: "cut" } }),
      at(4480, 1200, { ref: "g5", type: "edit.segment", title: "片段五 · 茶好了", params: { order: 5, transition: "fade", music_volume: 0.22 } }),
      at(4480, 1490, { ref: "g6", type: "edit.segment", title: "片段六 · 片尾", params: { order: 6, length: 7.5, voice_at: 0.8, music_volume: 0.5 } }),
    ],
    wires: [
      // one look for every picture and shot
      ...["xm_f", "xm_s", "xm_b", "zb_f", "zb_s", "zb_b", "tin_f", "tin_s", "set", "s1", "s2", "s3", "s4", "s5"].map((to): [string, string, string] => ["look", to, "prompt"]),
      // turnarounds
      ["studio", "xm_f", "light"], ["xm_f", "xm_s", "refs"], ["xm_f", "xm_b", "refs"],
      ["xm_f", "xm", "front"], ["xm_s", "xm", "side"], ["xm_b", "xm", "back"],
      ["studio", "zb_f", "light"], ["zb_f", "zb_s", "refs"], ["zb_f", "zb_b", "refs"],
      ["zb_f", "zb", "front"], ["zb_s", "zb", "side"], ["zb_b", "zb", "back"],
      ["studio", "tin_f", "light"], ["tin_f", "tin_s", "refs"], ["tin_f", "tin", "front"], ["tin_s", "tin", "side"],
      ["night", "set", "light"],
      // voices and lines
      ["l0", "t0", "line"], ["l1", "t1", "line"], ["l2", "t2", "line"], ["l3", "t3", "line"], ["l4", "t4", "line"], ["l5", "t5", "line"],
      ["v_xm", "t0", "voice"], ["v_zb", "t1", "voice"], ["v_xm", "t2", "voice"], ["v_zb", "t3", "voice"], ["v_xm", "t4", "voice"], ["v_xm", "t5", "voice"],
      ["guide", "t0", "reading"], ["guide", "t1", "reading"], ["guide", "t2", "reading"], ["guide", "t3", "reading"], ["guide", "t4", "reading"], ["guide", "t5", "reading"],
      ["t3", "hear3"],
      // shots
      ["xm", "s1", "subject"], ["zb", "s1", "subject"], ["set", "s1", "refs"], ["night", "s1", "light"], ["cam1", "s1", "camera"],
      ["zb", "s2", "subject"], ["tin", "s2", "subject"], ["xm", "s2", "subject"], ["set", "s2", "refs"], ["night", "s2", "light"], ["cam2", "s2", "camera"], ["t1", "s2", "ref_audio"], ["len7", "s2", "duration"], ["len7", "t1", "duration"],
      ["xm", "s3", "subject"], ["tin", "s3", "subject"], ["set", "s3", "refs"], ["night", "s3", "light"], ["cam3", "s3", "camera"], ["t2", "s3", "ref_audio"], ["len5", "s3", "duration"], ["len5", "t2", "duration"],
      ["zb", "s4", "subject"], ["xm", "s4", "subject"], ["tin", "s4", "subject"], ["set", "s4", "refs"], ["night", "s4", "light"], ["cam4", "s4", "camera"], ["t3", "s4", "ref_audio"], ["len7", "s4", "duration"], ["len7", "t3", "duration"],
      ["xm", "s5", "subject"], ["zb", "s5", "subject"], ["tin", "s5", "subject"], ["set", "s5", "refs"], ["night", "s5", "light"], ["cam5", "s5", "camera"], ["t4", "s5", "ref_audio"], ["len7", "s5", "duration"], ["len7", "t4", "duration"],
      ["night", "score", "light"],
      // watching and checking
      ["s4", "w4"], ["card", "wcard"],
      ["s4", "check", "video"], ["s4", "subs", "video"], ["guide", "subs", "reading"],
      // the edit: shots into picture, the monologue and the tagline into voice, the score under the opening and the end
      ["s1", "g1", "picture"], ["t0", "g1", "voice"], ["score", "g1", "music"],
      ["s2", "g2", "picture"], ["score", "g2", "music"],
      ["s3", "g3", "picture"],
      ["s4", "g4", "picture"],
      ["s5", "g5", "picture"], ["score", "g5", "music"],
      ["card", "g6", "picture"], ["t5", "g6", "voice"], ["score", "g6", "music"],
    ],
  },
];

const PERSON: ActorContext = { kind: "person", id: "local-person", sessionId: newId() };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const run = promisify(execFile);

export interface NodeReport {
  title: string;
  type: string;
  status: string;
  cost: number;
  failure?: string;
  result?: string;
  voice?: string;
  seconds?: number;
  size?: string;
  file?: string;
  /** How the adopted take was made, when that is worth saying (a dialogue checked or voiced again line by line). */
  take?: string;
}

export interface ScenarioReport {
  id: string;
  title: string;
  en: string;
  checks: string;
  dir: string;
  ran: boolean;
  note?: string;
  /** The cut, when the project has segments: one MP4 in its exports/. */
  cut?: string;
  /** What the scenario's run was priced at, and the most it could cost (before it ran, or instead of running). */
  estimateYuan?: number;
  maximumYuan?: number;
  spentYuan: number;
  seconds: number;
  nodes: NodeReport[];
}

export interface RunOptions {
  root: string;
  samples: string;
  gateway: LocalGateway;
  only?: string[];
  skipImages?: boolean;
  /** Reopen a scenario's existing project and run what is not current, instead of building a new one. */
  resume?: boolean;
  /** Build and price each scenario, run nothing: what it would cost, before any money is spent. */
  priceOnly?: boolean;
  /** A ceiling for the whole session, in yuan: a scenario whose run could take the total past it is built, not run. */
  maxYuan?: number;
  /** How often the engine looks at jobs (tests poll their stand-in vendors fast). */
  executor?: ExecutorOptions;
  log?: (line: string) => void;
}

function hasImages(s: Scenario): boolean {
  return s.nodes.some((n) => n.type === "gen.image");
}

/** Build every scenario as a project under `root`, run it, and write a report next to them. */
export async function runScenarios(opts: RunOptions): Promise<ScenarioReport[]> {
  const log = opts.log ?? ((l: string) => console.log(l));
  mkdirSync(opts.root, { recursive: true });
  const reports: ScenarioReport[] = [];
  let imagesPaused = !!opts.skipImages;
  // What the session may still spend: each run's maximum must fit, and what it billed comes off.
  const session = { left: opts.maxYuan ?? null };
  for (const sc of SCENARIOS) {
    if (opts.only?.length && !opts.only.includes(sc.id)) continue;
    const mode: RunMode = imagesPaused && hasImages(sc) ? "no-new-pictures" : "all";
    log(`\n▶ ${sc.id} · ${sc.title}${mode === "all" ? "" : "  (MOSS-Image is paused: only what needs no new picture runs)"}`);
    const r = await runScenario(sc, opts, mode, log, session);
    if (session.left !== null) session.left -= r.spentYuan;
    reports.push(r);
    if (!imagesPaused && r.nodes.some((n) => n.type === "gen.image" && n.failure && /quota|exceeded|ZeroGPU/i.test(n.failure))) {
      imagesPaused = true;
      log("  ⚠ MOSS-Image quota reached: the remaining picture scenarios are built, not run.");
    }
    writeFileSync(join(opts.root, "_reports", `${sc.id}.json`), JSON.stringify(r, null, 2));
  }
  writeIndex(opts.root);
  return reports;
}

/** Rewrites the folder's README from every scenario reported under it, not only the ones run this time. */
export function writeIndex(root: string): string {
  const dir = join(root, "_reports");
  const all = (existsSync(dir) ? readdirSync(dir) : [])
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as ScenarioReport);
  const canvases = readdirSync(root).filter((f) => f.endsWith(".dxproj"));
  const path = join(root, "README.md");
  writeFileSync(path, summaryMarkdown(all, canvases));
  return path;
}

type RunMode = "all" | "no-new-pictures";

async function runScenario(sc: Scenario, opts: RunOptions, mode: RunMode, log: (l: string) => void, session: { left: number | null } = { left: null }): Promise<ScenarioReport> {
  mkdirSync(join(opts.root, "_reports"), { recursive: true });
  const name = `${sc.id} · ${sc.title}`.replace(/[/\\:*?"<>|]/g, " ").trim();
  const existing = opts.resume ? readdirSync(opts.root).find((f) => f.startsWith(`${sc.id} · `) && f.endsWith(".dxproj")) : undefined;
  let dir = existing ? join(opts.root, existing) : join(opts.root, `${name}.dxproj`);
  for (let n = 2; !existing && existsSync(dir); n++) dir = join(opts.root, `${name} ${n}.dxproj`);
  const started = Date.now();
  const core = existing ? Core.open(dir, { gateway: opts.gateway }) : Core.create(dir, { gateway: opts.gateway, title: `${sc.id} · ${sc.title}`, brief: sc.brief });
  const exec = new Executor(core, { tickMs: 300, ...(opts.executor ?? {}) });
  exec.start();
  const send = async <V>(operation: string, payload: Record<string, unknown>): Promise<V> => {
    const view = core.view();
    const res = await core.dispatch({ protocol: PROTOCOL, commandId: newId(), projectId: view.projectId, branchId: view.branchId, expectedHead: view.head, operation, payload }, PERSON);
    if (!res.ok) throw new Error(`${operation}: ${res.error.code} ${JSON.stringify(res.error.details)}`);
    return res.value as V;
  };
  const ids = new Map<string, string>();
  let note: string | undefined;
  let cut: string | undefined;
  let priced: { estimate: number; maximum: number } | undefined;
  const limits: RunLimits = { priceOnly: opts.priceOnly, leftYuan: session.left, priced: (estimate, maximum) => (priced = { estimate, maximum }) };
  try {
    if (!existing) await build(sc.nodes, sc.wires, ids, core, send, opts.samples);
    if (sc.cap && !existing) {
      const b = core.view().budget;
      await send("budget.set", { cap: { currency: "CNY", micros: Math.round(sc.cap * 1e6) }, expectedRevision: b.revision });
    }
    // Held nodes are left out of the run; what they feed is left out too.
    const held = sc.hold ? new Set(core.view().nodes.filter((n) => sc.hold!.refs.some((r) => ids.get(r) === n.id || n.title === sc.nodes.find((x) => x.ref === r)?.title)).map((n) => n.id)) : null;
    const unheld = held ? core.view().nodes.filter((n) => getNodeDef(n.type)?.exec === "api" && !held.has(n.id)).map((n) => n.id) : undefined;
    if (mode === "all") {
      note = await runAll(core, send, exec, unheld, limits);
      if (sc.hold) note = [note, sc.hold.why].filter(Boolean).join("; ");
      const hasClip = core.view().nodes.some((n) => n.type === "asset.video");
      if (!note && sc.then === "slideshow" && !hasClip) note = await slideshow(core, send, exec);
      // A project with segments ends in its cut: the timeline rendered into one MP4 in the project's exports/.
      if (!limits.priceOnly && core.view().timeline.segments.length) {
        try {
          cut = (await renderTimeline(core, { quality: "export" })).file;
        } catch (err) {
          note = [note, `the cut was not rendered: ${err instanceof Error ? err.message : String(err)}`].filter(Boolean).join("; ");
        }
      }
    } else {
      const targets = withoutNewPictures(core.view()).filter((id) => !held?.has(id));
      const ran = targets.length ? await runAll(core, send, exec, targets, limits) : "nothing here runs without a new picture";
      note = ["MOSS-Image is paused: ran only what needs no new picture", ran].filter(Boolean).join("; ");
    }
  } catch (err) {
    note = `error: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    await exec.stop();
  }
  const view = core.view();
  core.close();
  const report: ScenarioReport = {
    id: sc.id,
    title: sc.title,
    en: sc.en,
    checks: sc.checks,
    dir,
    ran: !/nothing here runs|priced only|would take the session/.test(note ?? "") && (mode === "all" || !/nothing here runs/.test(note ?? "")),
    ...(note ? { note } : {}),
    ...(cut ? { cut } : {}),
    ...(priced ? { estimateYuan: priced.estimate, maximumYuan: priced.maximum } : {}),
    spentYuan: view.budget.spent.micros / 1e6,
    seconds: Math.round((Date.now() - started) / 1000),
    nodes: view.nodes.filter((n) => getNodeDef(n.type)?.exec === "api").map((n) => nodeReport(n, view)),
  };
  for (const n of report.nodes) log(`  ${n.status === "ready" ? "✓" : n.status === "failed" ? "✗" : "·"} ${n.title} [${n.type}] ${n.status}${n.cost ? ` ¥${n.cost.toFixed(4)}` : ""}${n.seconds ? ` ${n.seconds}s` : ""}${n.size ? ` ${n.size}` : ""}${n.voice ? ` voice “${n.voice}”` : ""}${n.take ? ` (${n.take})` : ""}${n.failure ? ` — ${n.failure}` : ""}${n.result ? `\n      “${n.result.replace(/\s+/g, " ").slice(0, 160)}”` : ""}`);
  if (note) log(`  note: ${note}`);
  if (cut) log(`  cut: ${cut}`);
  return report;
}

async function build(
  nodes: ScenarioNode[],
  wires: Scenario["wires"],
  ids: Map<string, string>,
  core: Core,
  send: <V>(operation: string, payload: Record<string, unknown>) => Promise<V>,
  samples: string,
  near?: CanvasView,
): Promise<void> {
  const outputs = new Map<string, string>();
  for (const n of nodes) {
    if (!n.file) continue;
    const a = await send<{ assetHash: string }>("asset.import", { fileGrantId: core.registerFileGrant(join(samples, n.file)) });
    outputs.set(n.ref, a.assetHash);
  }
  for (const n of nodes) ids.set(n.ref, newId());
  const pos = layoutBelow(
    nodes.map((n) => ({ ref: n.ref, type: n.type, ...(n.x !== undefined && n.y !== undefined ? { x: n.x, y: n.y } : {}) })),
    wires.map(([from, to, port]) => ({ from, to, ...(port ? { port } : {}) })),
    near ?? core.view(),
  );
  const patches: Array<Record<string, unknown>> = nodes.map((n) => ({
    operation: "add",
    targetId: ids.get(n.ref)!,
    data: {
      nodeType: n.type,
      version: getNodeDef(n.type)!.version,
      title: n.title,
      position: pos.get(n.ref) ?? { x: 40, y: 40 },
      ...(n.params ? { parameters: n.params } : {}),
      ...(outputs.has(n.ref) ? { output: outputs.get(n.ref) } : {}),
    },
  }));
  for (const [from, to, port] of wires)
    patches.push({ operation: "connect", targetId: newId(), data: { source: ids.get(from) ?? from, target: ids.get(to) ?? to, ...(port ? { targetPort: port } : {}) } });
  // A patch takes at most 100 changes: a large canvas goes in as several, nodes before the wires between them.
  for (let i = 0; i < patches.length; i += 100) await send("graph.patch", { impactId: newId(), patches: patches.slice(i, i + 100) });
}

/**
 * The API nodes that can run without a new picture: no MOSS-Image node that still has to run anywhere upstream
 * (for while the Space's GPU quota is spent).
 */
export function withoutNewPictures(view: CanvasView): string[] {
  const byId = new Map(view.nodes.map((n) => [n.id, n]));
  const memo = new Map<string, boolean>();
  const needs = (id: string): boolean => {
    const known = memo.get(id);
    if (known !== undefined) return known;
    memo.set(id, false);
    const n = byId.get(id);
    const v = (n?.type === "gen.image" && n.status !== "ready") || view.edges.some((e) => e.target === id && needs(e.source));
    memo.set(id, v);
    return v;
  };
  return view.nodes.filter((n) => getNodeDef(n.type)?.exec === "api" && !needs(n.id)).map((n) => n.id);
}

interface RunLimits {
  /** Price only: report the plan and run nothing. */
  priceOnly?: boolean;
  /** What the session may still spend, in yuan; null for no ceiling. */
  leftYuan?: number | null;
  priced?: (estimateYuan: number, maximumYuan: number) => void;
}

/** Price everything that can run (or the nodes named, and what they need), approve it as the person, run it and wait. */
async function runAll(core: Core, send: <V>(operation: string, payload: Record<string, unknown>) => Promise<V>, exec: Executor, targets?: string[], limits: RunLimits = {}): Promise<string | undefined> {
  const plan = core.read({ kind: "run.plan", scope: targets ? { kind: "node", targetIds: targets.slice(0, 128) } : { kind: "all", targetIds: [] } }) as PlanView;
  if (!plan.steps.length) return plan.blocked.length ? `nothing could run: ${plan.blocked.map((b) => `${b.reason.code} ${JSON.stringify(b.reason.details)}`).join("; ")}` : "nothing to run";
  const estimate = plan.estimate.micros / 1e6;
  const maximum = plan.maximum.micros / 1e6;
  limits.priced?.(estimate, maximum);
  if (limits.priceOnly) return `priced only: ¥${estimate.toFixed(2)} (at most ¥${maximum.toFixed(2)}) for ${plan.steps.length} step(s)${plan.blocked.length ? `; blocked: ${plan.blocked.map((b) => b.reason.code).join(", ")}` : ""}`;
  if (limits.leftYuan !== null && limits.leftYuan !== undefined && maximum > limits.leftYuan)
    return `not run: at most ¥${maximum.toFixed(2)} would take the session past its ceiling (¥${Math.max(0, limits.leftYuan).toFixed(2)} left)`;
  const quote = await send<Quote>("run.estimate", { scope: plan.scope, planFingerprint: plan.planFingerprint });
  const approval = await send<Approval>("render.approve", { quote, policyVersion: "mvp-approval/1" });
  const v = core.view();
  await send("run.start", { run: { projectId: v.projectId, branchId: v.branchId, originHead: v.head, intentRevision: v.intentRevision, quoteId: quote.id, planFingerprint: quote.planFingerprint, approval } });
  const until = Date.now() + 25 * 60_000;
  await sleep(100);
  while (!exec.idle()) {
    if (Date.now() > until) return "timed out after 25 minutes";
    await sleep(500);
  }
  return plan.blocked.length ? `blocked at planning: ${plan.blocked.map((b) => b.reason.code).join(", ")}` : undefined;
}

/**
 * The second step of scenario 22: a clip made on this Mac from the scenario's still and narration (what a
 * person would do in any editor), imported, then summarised by MOSS-VL and captioned by transcription.
 */
async function slideshow(core: Core, send: <V>(operation: string, payload: Record<string, unknown>) => Promise<V>, exec: Executor): Promise<string | undefined> {
  const view = core.view();
  const still = view.nodes.find((n) => (n.type === "gen.image" || n.type === "asset.image") && n.output)?.output?.assetHash;
  const narr = view.nodes.find((n) => n.type === "gen.tts")?.output?.assetHash;
  if (!still || !narr) return "the still or the narration was not made, so no clip";
  const out = join(tmpdir(), `dx-slideshow-${newId()}.mp4`);
  await run("ffmpeg", ["-y", "-loglevel", "error", "-loop", "1", "-i", core.assetPath(still)!, "-i", core.assetPath(narr)!, "-c:v", "libx264", "-tune", "stillimage", "-pix_fmt", "yuv420p", "-vf", "scale=1280:-2", "-c:a", "aac", "-b:a", "128k", "-shortest", out]);
  const clip = await send<{ assetHash: string }>("asset.import", { fileGrantId: core.registerFileGrant(out) });
  const more: ScenarioNode[] = [
    { ref: "clip", type: "asset.video", title: "合成片段" },
    vl("watch", "视频内容总结", { task: "describe" }),
    asr("subs", "视频字幕 · SRT", { format: "srt" }),
  ];
  const extra = new Map<string, string>();
  for (const n of more) extra.set(n.ref, newId());
  const pos = layoutBelow(
    more.map((n) => ({ ref: n.ref, type: n.type })),
    [
      { from: "clip", to: "watch", port: "video" },
      { from: "clip", to: "subs", port: "video" },
    ],
    view,
  );
  await send("graph.patch", {
    impactId: newId(),
    patches: [
      ...more.map((n) => ({
        operation: "add",
        targetId: extra.get(n.ref)!,
        data: { nodeType: n.type, version: getNodeDef(n.type)!.version, title: n.title, position: pos.get(n.ref) ?? { x: 40, y: 600 }, ...(n.params ? { parameters: n.params } : {}), ...(n.ref === "clip" ? { output: clip.assetHash } : {}) },
      })),
      { operation: "connect", targetId: newId(), data: { source: extra.get("clip"), target: extra.get("watch"), targetPort: "video" } },
      { operation: "connect", targetId: newId(), data: { source: extra.get("clip"), target: extra.get("subs"), targetPort: "video" } },
    ],
  });
  return runAll(core, send, exec);
}

function nodeReport(n: CanvasView["nodes"][number], view: CanvasView): NodeReport {
  const a = n.output ? view.assets[n.output.assetHash] : null;
  const take = n.output ? n.takes.find((t) => t.assetHash === n.output!.assetHash) : undefined;
  const result = (n.params["result"] as { text?: string } | null | undefined)?.text;
  const f = n.status === "failed" ? n.lastFailure : n.cannotRun;
  const d = (f?.details ?? {}) as Record<string, unknown>;
  return {
    title: n.title ?? n.type,
    type: n.type,
    status: n.status,
    cost: (n.runs?.spent.micros ?? n.takes.reduce((s, t) => s + t.cost.micros, 0)) / 1e6,
    ...(f ? { failure: [f.code, d["reason"], d["message"], d["vendorCode"]].filter(Boolean).join(" · ").slice(0, 300) } : {}),
    ...(result ? { result } : {}),
    ...(a?.voice ? { voice: a.voice.name } : {}),
    ...(a?.durationUs ? { seconds: Math.round(a.durationUs / 1e5) / 10 } : {}),
    ...(a?.width && a.height ? { size: `${a.width}×${a.height}` } : {}),
    ...(take?.note ? { take: take.note.en } : {}),
  };
}

/**
 * The folder's index: one row per scenario (its latest run), then what every node of that run made. Earlier runs
 * of a scenario stay as their own canvases ("08 · … 2.dxproj" is the second run) and are listed with it.
 */
export function summaryMarkdown(reports: ScenarioReport[], canvases: string[] = []): string {
  const cell = (t: string) => t.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
  const spent = reports.reduce((n, r) => n + r.spentYuan, 0);
  const lines = [
    "# DirectorX scenarios",
    "",
    "Each folder is a DirectorX project: open it with File → Open. Built and run by `dx scenarios run` against the live MOSS APIs; each run is its own canvas.",
    "",
    `Latest runs spent ¥${spent.toFixed(4)} in all.`,
    "",
    "| # | Scenario | What it checks | Ran | Nodes | Spent | Canvases |",
    "| --- | --- | --- | --- | --- | --- | --- |",
  ];
  const runsOf = (r: ScenarioReport) => {
    const latest = r.dir.split(/[\\/]/).pop() ?? "";
    const all = canvases.filter((c) => c.startsWith(`${r.id} · `)).sort((a, b) => (a === latest ? -1 : b === latest ? 1 : b.localeCompare(a)));
    return (all.length ? all : [latest]).map((c) => (c === latest ? `**${c}** (latest)` : c)).join("<br>");
  };
  for (const r of reports) {
    const ok = r.nodes.filter((n) => n.status === "ready").length;
    lines.push(`| ${r.id} | ${cell(r.title)}<br>${cell(r.en)} | ${cell(r.checks)} | ${r.ran ? "yes" : "no"}${r.note ? `: ${cell(r.note)}` : ""} | ${ok}/${r.nodes.length} ready | ¥${r.spentYuan.toFixed(4)} | ${runsOf(r)} |`);
  }
  lines.push("", "## What each node made (latest run)", "");
  for (const r of reports) {
    lines.push(`### ${r.id} · ${r.title}`, "", `${r.en}.`, "");
    for (const n of r.nodes) {
      const facts = [n.status, n.cost ? `¥${n.cost.toFixed(4)}` : "", n.seconds ? `${n.seconds} s` : "", n.size ?? "", n.voice ? `voice “${n.voice}”` : "", n.take ?? ""].filter(Boolean).join(" · ");
      lines.push(`- ${n.status === "ready" ? "✓" : n.status === "failed" ? "✗" : "·"} **${n.title}** \`${n.type}\` ${facts}${n.failure ? ` — ${n.failure}` : ""}`);
      if (n.result) lines.push(`  > ${n.result.trim().replace(/\n+/g, " / ").slice(0, 600)}`);
    }
    if (r.note) lines.push("", `Note: ${r.note}`);
    lines.push("");
  }
  return lines.join("\n") + "\n";
}
