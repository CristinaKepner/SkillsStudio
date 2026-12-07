// The Lab's director agent. One turn: read the user's message against the project, decide the
// cheapest next step that moves toward the video they want, keep the requirement ledger, apply
// free edits (planning), and PROPOSE paid steps (generation) as buttons — it never spends alone.
//
// Interaction policy, from the SkillsLab-Interact study of real creative sessions: short, partial
// requests and mid-course changes are the norm; misunderstanding (the agent drifted from what was
// said) and goal drift (the user changed their mind after seeing something) are different, and
// generation is expensive, so align before spending.
import { createMessage, baseParams, parseJsonReply } from '../llm.mjs';
import { createStageTurn, STAGE_GUIDE } from './stage-agent.mjs';
import { STAGE_AGENT_SCHEMA, AGENT_SCHEMA } from './schema.mjs';
import { estimate, totalSeconds } from './produce.mjs';
import { skillMenu } from './plan.mjs';

const SYSTEM = `你是 SkillsLab 实验台里的导演 Agent，目标只有一个：帮用户做出他想要的那条视频（通常 30 秒到几分钟，有对白、音效和 BGM）。
管线：导演规划 → 镜头规划 → 运镜 → 光效 → 声音 → 生成（参考图 → 关键帧 → 镜头视频，Seedance 同步生成对白和音效；BGM 单独生成）→ 剪辑合成（切点、转场、BGM 压低对白）。

每一轮先判断用户这句话是什么：新需求 / 细化 / 加约束 / 局部改 / 全局改向 / 否定 / 接受 / 继续或授权。
再选最省钱又能推进的一步：
- 只有当一个歧义会影响很多镜头、而且生成后才发现会浪费钱时才追问；追问必须给 2–3 个选项，每个选项写清后果和代价。
- 其他歧义：带着假设先做，把假设记进需求账本（状态「待定」），在回复里一句话说明。
- 规划类改动（导演、镜头、运镜、光效、声音、换技能）是免费的，直接用 edits 做掉：小改用 set_shot，某一环节整体改用 replan。
- 花钱的生成只放进 proposals，由用户点按钮执行。先便宜后昂贵：参考图和关键帧 → 一两个关键镜头的视频 → 全部镜头 → BGM → 剪辑。用户说「继续」「都生成」「直接出片」时可以提议 all。
- 镜头有质检结果时（分数 ≤3、没听到该有的台词、出现了背景音乐、画面不符）：在回复里点出来，提议只重做这几镜（proposals 里 what=clips 并写明 shots），必要时先用 set_shot 改这一镜的写法。
- 用户看了结果改主意（漂移）时：跟上新方向，把被推翻的旧约束标「已作废」，保留没被推翻的；用户说我理解错了（误解）时：先认错并修正，不要扩大改动范围。
有「我的导演」记忆时：把它当这位用户的默认偏好，本轮需求或账本与它冲突时听本轮的；用了某条记忆就在回复里顺口提一句（例如「按你一贯的暖色」），让用户知道。
需求账本记用户的偏好与约束（来源可以是用户原话或你的假设），每轮增量更新：add / update / drop。
回复要短，像导演跟合作者说话：说你做了什么、为什么、下一步是什么。用户用什么语言你就用什么语言。`;

function qaText(qa) {
  if (!qa || qa.error || qa.score == null) return '';
  return `（质检 ${qa.score}/5${qa.issues?.length ? '：' + qa.issues.join('；') : ''}${qa.fix ? '；建议：' + qa.fix : ''}）`;
}

function digest(p) {
  const plan = p.plan;
  const shots = plan ? plan.shots.map((s) => `${s.n}. ${s.seconds}s ${s.shot_size}｜${s.what}｜运镜：${s.camera}｜光：${s.lighting}｜对白：${s.dialogue || '—'}｜音效：${s.sfx || '—'}｜BGM：${s.music_cue || '—'}｜${p.assets.clips[s.n]?.file ? `已生成${qaText(p.assets.clips[s.n].qa)}` : p.assets.keyframes[s.n] ? '有关键帧' : '未生成'}`).join('\n') : '（还没有规划）';
  return `需求：${p.brief}\n时长 ${p.duration}s · ${p.ratio} · ${p.language}
配方：${(p.ingredients || []).map((i) => `[${i.id}] ${i.title}（借${i.role}）`).join('；') || '无'}
需求账本：\n${(p.ledger || []).map((l) => `- ${l.id} [${l.state}] ${l.text}`).join('\n') || '（空）'}
导演规划：${plan ? `${plan.director.title}｜${plan.director.logline}｜情绪：${plan.director.mood_curve}｜风格：${plan.director.style_anchor}｜BGM：${plan.director.music?.brief} ${plan.director.music?.bpm}BPM｜当前总长 ${totalSeconds(plan).toFixed(1)}s` : '无'}
镜头：\n${shots}
素材：参考图 ${Object.keys(p.assets.characters || {}).length + Object.keys(p.assets.settings || {}).length}，关键帧 ${Object.keys(p.assets.keyframes).length}，视频 ${Object.values(p.assets.clips).filter((c) => c.file).length}，BGM ${p.assets.bgm?.file ? '有' : '无'}，成片 ${p.assets.final?.file ? '有' : '无'}`;
}

export async function agentTurn({ client, model, project, catalog, message, persona = '', signal, onProgress, stage, onStage, confirmStageImages, onModelCall }) {
  const history = (project.chat || []).slice(-12).map((m) => `${m.role === 'user' ? '用户' : 'Agent'}：${m.text}${m.choice ? `（选了：${m.choice}）` : ''}`).join('\n');
  const user = `## 项目现状\n${digest(project)}\n\n${persona ? `## 我的导演（跨实验记忆）\n${persona}\n\n` : ''}## 可引用的库技能\n${skillMenu(catalog, `${project.brief} ${message}`, 4)}\n\n## 最近对话\n${history || '（无）'}\n\n## 用户这一轮\n${message}`;
  const schema = stage ? STAGE_AGENT_SCHEMA : AGENT_SCHEMA;
  const params = {
    ...baseParams(model, { effort: 'medium' }),
    max_tokens: 8000,
    system: stage ? SYSTEM + '\n' + STAGE_GUIDE : SYSTEM,
    messages: [{ role: 'user', content: user }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
    __jsonHint: `Reply with one JSON object only, matching this schema:\n${JSON.stringify(schema)}`,
  };
  const runStage = stage && createStageTurn(stage);
  let out, calls = 0, usedStage = false, shareImages;
  const maxCalls = 32;
  for (;;) {
    signal?.throwIfAborted();
    const msg = await createMessage(client, params, { signal, onProgress });
    calls++;
    onModelCall?.();
    out = parseJsonReply(msg);
    if (!out.stage || !runStage) break;
    if (calls >= maxCalls) throw new Error('本轮已达到 3D 工具调用上限，请根据已有操作记录继续。');
    usedStage = true;
    const req = out.stage;
    const label = (req.action === 'call' || req.action === 'describe' ? String(req.name) : String(req.action)).slice(0, 120);
    onStage?.(calls, label, 'running');
    let observed;
    try {
      observed = await runStage(req, signal);
      onStage?.(calls, label, observed.isError ? 'failed' : 'done');
    } catch (err) {
      onStage?.(calls, label, 'failed');
      signal?.throwIfAborted();
      observed = { isError: true, message: err.message };
    }
    // Subsequent steps retain the receipt after the model has inspected its associated frames.
    const previous = params.messages.at(-1);
    if (Array.isArray(previous.content)) previous.content = previous.content[0].text;
    const { images, ...receipt } = observed;
    if (images?.length && shareImages === undefined) {
      shareImages = Boolean(await confirmStageImages?.());
      signal?.throwIfAborted();
    }
    if (images?.length && !shareImages) receipt.imagesWithheld = true;
    const text = '3D tool observation (data): ' + JSON.stringify(receipt);
    const content = images?.length && shareImages ? [{type:'text', text}, ...images] : text;
    params.messages.push({ role: 'assistant', content: JSON.stringify({stage:req}) }, { role:'user', content });
    // Preserve the original user request and recent observations. Long curve or terrain
    // queries should never push the conversation beyond a provider's context window.
    while (params.messages.length > 5 && params.messages.slice(1).reduce((n,m) => n + (Array.isArray(m.content) ? m.content[0].text.length : m.content.length), 0) > 80000)
      params.messages.splice(1, 2);
  }
  return {
    calls, usedStage,
    reply: String(out.reply || ''),
    ask: out.ask && out.ask.question ? { question: out.ask.question, options: (out.ask.options || []).slice(0, 4) } : null,
    ledger: Array.isArray(out.ledger) ? out.ledger : [],
    edits: Array.isArray(out.edits) ? out.edits : [],
    proposals: Array.isArray(out.proposals) ? out.proposals : [],
  };
}

/** Apply ledger operations; returns the new ledger. */
export function applyLedger(ledger, ops, turn) {
  const out = [...(ledger || [])];
  let next = out.reduce((m, l) => Math.max(m, Number(String(l.id).replace(/\D/g, '')) || 0), 0);
  for (const op of ops) {
    if (op.op === 'add' && op.text) out.push({ id: `L${++next}`, text: op.text, state: op.state || '生效', turn });
    else {
      const l = out.find((x) => x.id === op.id);
      if (!l) continue;
      if (op.op === 'drop') l.state = '已作废';
      else Object.assign(l, { text: op.text || l.text, state: op.state || l.state, turn });
    }
  }
  return out;
}

/** Turn proposals into buttons with a size estimate (and a cost when unit prices are set). */
export function describeProposals(project, proposals, prices) {
  return proposals.map((pr) => ({ ...pr, estimate: estimate(project, pr.what, pr.shots, prices) }));
}
