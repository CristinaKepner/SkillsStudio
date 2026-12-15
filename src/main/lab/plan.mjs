import { skillTarget } from './motion-skills.mjs';
import { parseOverlay } from './overlay.mjs';
import { randomUUID } from 'node:crypto';
// Planning stations of the Lab: director → shots → camera → lighting → sound.
// One call drafts the whole plan from the brief and the recipe (videos + skills the user picked);
// a stage can then be re-planned alone, keeping every other stage as it is.
import fs from 'node:fs';
import path from 'node:path';
import { createMessage, baseParams, parseJsonReply } from '../llm.mjs';
import { PLAN_SCHEMA, PLAN_STAGES } from './schema.mjs';
import { footageText, FOOTAGE_RULES, clampSource } from './footage.mjs';

const STAGE_FIELDS = {
  cast: ['characters', 'state'],
  shots: ['act', 'seconds', 'what', 'shot_size', 'transition', 'characters', 'setting', 'skills', 'source', 'story', 'state'],
  camera: ['camera'],
  lighting: ['lighting'],
  sound: ['dialogue', 'sfx', 'music_cue'],
};
const STAGE_ZH = { director: '导演规划', cast: '角色与连续性（人物设定、每一镜的人物状态）', shots: '镜头规划', camera: '运镜规划', lighting: '光效', sound: '声音（对白、音效、BGM）' };

const ROLE_HINT = {
  结构: 'borrow its beat structure, act lengths and pacing',
  运镜: 'borrow its camera language',
  光效: 'borrow its lighting and colour',
  声音: 'borrow its sound design and music use',
  风格: 'borrow its look: medium, palette, texture',
  节奏: 'borrow its editing rhythm and hooks',
  题材: 'borrow its genre conventions',
  表演: 'borrow its acting and character direction',
  转场: 'borrow its transitions',
};

/** Text describing one recipe item for the planner: skill text or a reverse card digest. */
export function ingredientText(ing, resources) {
  if (skillTarget(ing) === 'remotion') return `动画 agent 可用技能：${ing.title || ing.id}（需要此能力时规划 Remotion 分镜，由动画 agent 执行）。`;
  const base = ing.abs || (ing.path ? path.join(resources, ing.path) : null);
  let out = `### [${ing.id}] ${ing.title}（借：${ing.role} — ${ROLE_HINT[ing.role] || 'use what fits'}）\n`;
  if (ing.note) out += `用户说明：${ing.note}\n`;
  const card = ing._card || (base && readJson(path.join(base, 'card.json')));
  if (card) {
    out += `参考视频拆解：${card.one_line}\n格式：${card.format?.aspect} · ${card.format?.duration_s}s · ${card.format?.shot_count} 镜 · ${card.format?.pace}\n钩子：${card.hook}\n结构：${(card.structure || []).join(' → ')}\n`;
    out += `镜头轨：\n${(card.shots || []).slice(0, 24).map((s) => `- ${s.start_s}–${s.end_s}s ${s.shot_size} ${s.camera_move}｜${s.subject_action}｜光：${s.lighting}｜入：${s.transition_in}`).join('\n')}\n`;
    out += `风格：${card.style?.palette}；${card.style?.lighting}；${card.style?.lens_and_texture}\n声音：${card.sound_guess}\n技法：${(card.techniques || []).map((t) => `${t.name}：${t.how}`).join('；').slice(0, 1500)}\n`;
    return out;
  }
  if (ing.kind === 'video' && ing.analysis) {
    out += `用户自己的参考视频：${ing.analysis}\n`;
    return out;
  }
  try {
    const md = fs.readFileSync(path.join(base, 'SKILL.md'), 'utf8').replace(/^---[\s\S]*?---/, '').replace(/\n{3,}/g, '\n\n');
    out += md.slice(0, 5000);
  } catch {}
  return out;
}

/** A short menu of library skills per station, so the planner can cite ones the user did not pick. */
export function skillMenu(catalog, brief, limit = 5) {
  const words = new Set(String(brief).toLowerCase().split(/[\s，。,.;；、]+/).filter((w) => w.length > 1));
  const score = (s) => {
    const text = `${s.title || ''} ${s.blurb || ''} ${s.description || ''}`.toLowerCase();
    let n = 0;
    for (const w of words) if (text.includes(w)) n++;
    return n + (s.preview ? 0.2 : 0);
  };
  const lines = [];
  for (const st of PLAN_STAGES) {
    const pick = catalog.skills.filter((s) => skillTarget(s) === 'director' && s.labels?.stage?.includes(st)).map((s) => [score(s), s]).sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, s]) => s);
    if (pick.length) lines.push(`${STAGE_ZH[st]}：${pick.map((s) => `[${s.id}] ${s.title || s.name}——${s.blurb || String(s.description).slice(0, 60)}`).join('；')}`);
  }
  return lines.join('\n');
}

function readJson(f) {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; }
}

// Animation planning requires the local Codex and Remotion runtime.
export const MOTION_RULE = `科普示意图、动态图解、排版动画或需要精确连续变化的镜头优先用 executor=remotion。它用代码画无声画面，可写标签，不产生配音。写实或需要对白的镜头用 video。用户要求不用视频模型时 director.forbidVideoModel=true，所有非素材镜头用 remotion。
在原视频、素材或整镜动画上加标题、标注、图形动画时，单独写 shots[].overlay 对象；不需要叠加时写 null。brief 写动画目的与图形内容，text 写准确的显示文字，placement 选画面锚点，start/end 写镜内秒数且 0≤start<end≤seconds，style 写字体、配色、留白和避让区域，animation 写入场、运动与退场。风格或动效没指定时对应字段留空，让动画 agent 设计。overlay 只生成透明前景并本地合成，executor 仍决定底片来源，不要把叠加要求写进 what 或改成整镜 remotion。`;

const SYSTEM = `你是一位 AI 视频导演兼制片，为生成式视频（Seedance 2.5 这类能同步生成对白、音效和环境声的模型）做完整的制作规划。
规划要能直接拿去生成：每一镜只做一件事，画面写可观察的东西，不写抽象形容词；运镜一镜一种主运镜；光效与相邻镜头保持连续；对白短到能在这一镜说完；BGM 单独生成，镜头里的声音只写对白、音效和环境声。
字段各管各的：director.base_style 只写底片的摄影、镜头、色调与质感；动画的蓝图、排版、标签和运动规则只写在 director.motion_style 或该镜的 overlay。即使旧规划的 style_anchor 混写两者，也要拆开，不要原样复制。普通视频的 what、人物和场景描述只写底片可见的主体、动作和场景，不要重复画幅、镜头型号、胶片颗粒这类风格描述；运镜只写在 camera，光只写在 lighting。
镜头语言要有设计：景别和运镜随情绪曲线变化（建立 → 推进 → 高潮 → 收束），除非配方或需求明确要求，不要整片都用固定机位；转场按段落和节奏选（切、溶、匹配剪辑、甩镜）。
配方里的每个参考视频和技能都要用上，按它的「借」角色取用，并在 director.notes 里说明各自贡献了什么；技能菜单里的技能可以引用（写进 shots[].skills）。
镜头总时长要等于目标时长（±2 秒）；单镜 2–15 秒；角色和场景都给 id 并写清外观，保证一致性。
不要出现真实名人、品牌标识和受版权保护的角色；画面里不要字幕和文字，除非需求明确要。
故事要连贯：director.premise 写清谁想要什么、阻碍是什么、怎么收尾；每一镜的 story 写这一镜让故事发生了什么变化，并且由上一镜自然引出（因→果）；前面埋下的东西后面要用上（写进 director.setups）。
角色要一致：每个角色的 identity 写死不会变的外貌（年龄感、体型、脸型、肤色、发色发型、眼镜、痣疤），wardrobe 写默认服装和随身物件，越具体越好；look 是 identity+wardrobe 的一句话合写。
每一镜的 state 给出这一镜每个出场角色开场时的状态：服装（默认与上一次出场相同，换装必须有剧情原因并写在 story 里）、情绪、手里拿的东西（上一镜拿着的东西不能凭空消失或出现）、位置与动作（接上一镜结束时的位置）。同一场景里时间、天气、光线不要跳。
用与需求相同的语言写所有可读内容。`;

function planContext(p, catalog, resources, persona = '') {
  const recipe = (p.ingredients || []).map((i) => ingredientText(i, resources)).join('\n\n') || '（没有配方，按需求自由规划）';
  const ledger = (p.ledger || []).filter((l) => l.state !== '已作废').map((l) => `- [${l.state}] ${l.text}`).join('\n') || '（暂无）';
  const found = (p.research || []).slice(-3).map((r) => `- 搜「${r.query}」：${String(r.summary).slice(0, 500)}`).join('\n');
  const shot = footageText(p.footage);
  const picks = (p.castPicks || []).map((c) => `- [${c.id}] ${c.name}${c.role ? `（${c.role}）` : ''}：外貌 ${c.identity}；默认服装 ${c.wardrobe}${c.voice ? `；声音 ${c.voice}` : ''}`).join('\n');
  return `${persona ? `## 我的导演（这位用户的长期偏好与生成经验；本次需求优先）\n${persona}\n\n` : ''}${picks ? `## 指定演员（必须使用：id、名字、外貌原样写进 director.characters，可以再加别的角色）\n${picks}\n\n` : ''}${found ? `## 联网查到的资料（导演搜的；用得上就用，别照抄）\n${found}\n\n` : ''}${shot ? `## 用户自己拍的素材\n${shot}\n\n${FOOTAGE_RULES}\n\n` : '## 素材\n没有用户素材：每一镜都是生成的，source.footage 留空。\n\n'}## 需求\n${p.brief}\n目标时长：${p.duration} 秒 · 画幅：${p.ratio} · 语言：${p.language}\n\n## 需求账本（必须遵守「生效」项；「待定」项按最合理的假设处理）\n${ledger}\n\n## 配方\n${recipe}\n\n## 技能菜单\n${skillMenu(catalog, p.brief)}`;
}

async function ask(client, model, system, user, schema, { signal, onProgress } = {}) {
  const params = {
    ...baseParams(model, { effort: 'high' }),
    max_tokens: 32000,
    system,
    messages: [{ role: 'user', content: user }],
    output_config: { effort: 'high', format: { type: 'json_schema', schema } },
    __jsonHint: `Reply with one JSON object only, no prose and no code fence, matching this schema:\n${JSON.stringify(schema)}`,
  };
  let msg = await createMessage(client, params, { signal, onProgress });
  try {
    return parseJsonReply(msg);
  } catch {
    msg = await createMessage(client, { ...params, messages: [...params.messages, { role: 'assistant', content: msg.content }, { role: 'user', content: 'Send the same content again as one valid JSON object matching the schema.' }] }, { signal, onProgress });
    return parseJsonReply(msg);
  }
}

export function setExecutor(shot, executor) {
  shot.executor = executor;
  if (executor === 'remotion') shot.motionId ||= randomUUID();
  else delete shot.motionId;
}

export function normalizeShots(shots, footage, forbidVideoModel, motion = false) {
  return (shots || []).map(({ motionId, overlayId, ...s }, i) => {
    const shot = clampSource({ ...s, n: i + 1, seconds: Math.max(2, Math.min(15, Number(s.seconds) || 5)), characters: s.characters || [], skills: s.skills || [], transition: s.transition || 'cut' }, footage);
    setExecutor(shot, motion && !shot.source.footage && (forbidVideoModel || s.executor === 'remotion') ? 'remotion' : 'video');
    shot.overlay = parseOverlay(s.overlay ?? null, shot.seconds);
    if (shot.overlay) shot.overlayId = randomUUID();
    return shot;
  });
}

export async function planAll({ client, model, project, catalog, resources, persona, motion = false, signal, onProgress }) {
  const out = await ask(client, model, motion ? `${SYSTEM}\n${MOTION_RULE}` : SYSTEM, `${planContext(project, catalog, resources, persona)}\n\n请输出完整制作规划。`, PLAN_SCHEMA, { signal, onProgress });
  if (!out.director || !Array.isArray(out.shots) || !out.shots.length) throw new Error('The planner returned an incomplete plan.');
  return { director: out.director, shots: normalizeShots(out.shots, project.footage, out.director.forbidVideoModel, motion) };
}

/** Re-plan one station. Director re-plans everything below it; other stations touch only their fields. */
export async function replanStage({ client, model, project, catalog, resources, stage, instruction, persona, motion = false, signal, onProgress }) {
  if (stage === 'director' || !project.plan) {
    const p = { ...project, brief: `${project.brief}\n\n修改要求：${instruction || '重新规划'}` };
    return planAll({ client, model, project: p, catalog, resources, persona, motion, signal, onProgress });
  }
  if (!PLAN_STAGES.includes(stage)) throw new Error('unknown stage ' + stage);
  const fields = STAGE_FIELDS[stage];
  const user = `${planContext(project, catalog, resources, persona)}\n\n## 当前规划\n${JSON.stringify(project.plan)}\n\n只重做「${STAGE_ZH[stage]}」这一环节${instruction ? `，要求：${instruction}` : ''}。${stage === 'shots' ? '可以增删和调整镜头（运镜、光效、声音字段先沿用或按新镜头补齐）。' : `只改每一镜的 ${fields.join(' / ')} 字段，其他字段原样保留，镜头数量不变。`}输出完整规划（${stage === 'cast' ? 'director.characters / settings / premise / setups 按要求改，其余 director 字段原样保留' : 'director 原样保留，除非要求涉及 director.music'}）。`;
  const out = await ask(client, model, motion ? `${SYSTEM}\n${MOTION_RULE}` : SYSTEM, user, PLAN_SCHEMA, { signal, onProgress });
  if (!Array.isArray(out.shots) || !out.shots.length) throw new Error('The planner returned no shots.');
  if (stage === 'shots') return { director: { ...project.plan.director, ...(out.director || {}), forbidVideoModel: project.plan.director.forbidVideoModel || out.director?.forbidVideoModel || false }, shots: normalizeShots(out.shots, project.footage, project.plan.director.forbidVideoModel || out.director?.forbidVideoModel, motion) };
  const shots = project.plan.shots.map((s, i) => {
    const o = out.shots.find((x) => x.n === s.n) || out.shots[i] || {};
    const patch = {};
    for (const f of fields) if (o[f] !== undefined) patch[f] = o[f];
    return { ...s, ...patch };
  });
  let director = stage === 'sound' && out.director?.music ? { ...project.plan.director, music: out.director.music } : project.plan.director;
  if (stage === 'cast' && out.director) director = { ...project.plan.director, characters: out.director.characters || project.plan.director.characters, settings: out.director.settings || project.plan.director.settings, premise: out.director.premise || project.plan.director.premise, setups: out.director.setups || project.plan.director.setups };
  return { director, shots };
}

/** Which stations a change invalidates. */
export function staleAfter(stage) {
  const order = ['director', 'cast', 'shots', 'camera', 'lighting', 'sound', 'generate', 'edit'];
  return order.slice(order.indexOf(stage) + 1);
}
