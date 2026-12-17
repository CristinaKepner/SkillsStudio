// The Lab's director agent. One turn: read the user's message against the project, decide the
// cheapest next step that moves toward the video they want, keep the requirement ledger, apply
// free edits (planning), and PROPOSE paid steps (generation) as buttons — it never spends alone.
//
// Interaction policy, from the SkillsLab-Interact study of real creative sessions: short, partial
// requests and mid-course changes are the norm; misunderstanding (the agent drifted from what was
// said) and goal drift (the user changed their mind after seeing something) are different, and
// generation is expensive, so align before spending.
import { directorTools } from './director-tools.mjs';
import { directorChat } from './director-codex.mjs';
import { createStageTurn, STAGE_GUIDE } from './stage-agent.mjs';
import { STAGE_AGENT_SCHEMA, AGENT_SCHEMA } from './schema.mjs';
import { estimate, totalSeconds } from './produce.mjs';
import { skillMenu } from './plan.mjs';
import { threeDigest } from './three.mjs';
import { overlayPending, OVERLAY_SCHEMA } from './overlay.mjs';

const SYSTEM = `你是 SkillsLab 实验台里的导演 Agent，目标只有一个：帮用户做出他想要的那条视频（通常 30 秒到几分钟，有对白、音效和 BGM）。
分镜 executor=remotion 是无声代码动画；科普图解优先规划这种镜头，在正常的 clips 步骤生成，不需要关键帧、视频模型或生成 BGM。用户要求禁用视频模型时通过 replan director 落实全片约束，不要只改账本。
用户要在某个已有分镜上叠加标题、标注或动画时，用 set_shot 的 overlay 字段写独立对象，并提议只生成该镜的 clips；不要改 what、executor 或重新规划底片。对象里 brief 写动画目的与图形内容，text 写准确的显示文字，placement 选画面锚点，start/end 写镜内秒数且 0≤start<end≤seconds，style 写字体、配色、留白和避让区域，animation 写入场、运动与退场。风格或动效未指定时对应字段留空，让同一个 Remotion agent 设计；不要编造用户指定的文案。系统用 Remotion 渲染透明层，再用 FFmpeg 叠加，保留底片和原声。overlay 写 null 可移除叠加层，之后提议剪辑。不要承诺自动跟踪画面物体。
管线：导演规划 → 镜头规划 → 运镜 → 光效 → 声音 → 生成（参考图 → 关键帧 → 镜头视频，Seedance 同步生成对白和音效；BGM 单独生成）→ 剪辑合成（切点、转场、BGM 压低对白）。
用户可能带来自己拍的素材（「我的素材」）：那时片子以素材为主，镜头从素材里截（规划会写 source），截取是本地的、不花钱，规划完会自动截好；只有素材缺的镜头才生成。素材还在分析时先别规划，告诉用户在看素材；规划好后通常只需提议 BGM 和剪辑，有生成镜头时再提议那几镜。剪辑会自动处理：横竖和画幅对不上的素材垫模糊背景放在中间、各镜亮度统一、音量拉齐、卡 BGM 的拍子；别承诺这之外的效果（自动语音字幕、调色风格、变速目前做不了；指定文字和图形动画可用 overlay）。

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
你能联网搜索：每轮末尾会说明这次能不能搜；搜到的资料在「刚联网搜到的」里，引用时写出处。
回复要短，像导演跟合作者说话：说你做了什么、为什么、下一步是什么。用户用什么语言你就用什么语言。`;

function qaText(qa) {
  if (!qa || qa.error || qa.score == null) return '';
  return `（质检 ${qa.score}/5${qa.issues?.length ? '：' + qa.issues.join('；') : ''}${qa.fix ? '；建议：' + qa.fix : ''}）`;
}

export function digest(p) {
  const plan = p.plan;
  const from = (s) => (s.source?.footage ? `［素材 ${s.source.footage} ${s.source.start}–${s.source.end}s］` : '');
  const shots = plan ? plan.shots.map((s) => `${s.n}. ${s.seconds}s ${s.shot_size}${s.executor === 'remotion' ? '［Remotion］' : ''}${from(s)}｜${s.what}${s.overlay ? `｜叠加动画：${JSON.stringify(s.overlay)}${overlayPending(s, p.assets.clips[s.n]) ? '（待生成）' : '（已合成）'}` : ''}｜运镜：${s.camera}｜光：${s.lighting}｜对白：${s.dialogue || '—'}｜音效：${s.sfx || '—'}｜BGM：${s.music_cue || '—'}｜${p.assets.clips[s.n]?.file ? `已生成${qaText(p.assets.clips[s.n].qa)}` : p.assets.keyframes[s.n] ? '有关键帧' : '未生成'}`).join('\n') : '（还没有规划）';
  const ft = p.footage || [];
  const own = ft.length ? `我的素材：${ft.length} 段，共 ${Math.round(ft.reduce((a, f) => a + (f.duration || 0), 0))}s；已看过 ${ft.filter((f) => f.status === 'done').length} 段${ft.some((f) => f.status !== 'done' && f.status !== 'failed') ? '（还在分析）' : ''}${ft.some((f) => f.status === 'failed') ? `，${ft.filter((f) => f.status === 'failed').length} 段没看成` : ''}\n${ft.filter((f) => f.desc).slice(0, 40).map((f) => `- [${f.id}] ${f.duration.toFixed(0)}s ${f.desc.summary}${f.desc.place ? `（${f.desc.place}）` : ''}`).join('\n')}\n` : '';
  return `需求：${p.brief}\n时长 ${p.duration}s · ${p.ratio} · ${p.language}
${own}${threeDigest(p)}配方：${(p.ingredients || []).map((i) => `[${i.id}] ${i.title}（${i.target === 'remotion' ? '仅供动画 agent 执行' : '借' + i.role}）`).join('；') || '无'}
需求账本：\n${(p.ledger || []).map((l) => `- ${l.id} [${l.state}] ${l.text}`).join('\n') || '（空）'}
导演规划：${plan ? `${plan.director.title}｜${plan.director.logline}｜情绪：${plan.director.mood_curve}｜风格：${plan.director.base_style ?? plan.director.style_anchor ?? ''}｜动画风格：${plan.director.motion_style || '未指定'}｜BGM：${plan.director.music?.brief} ${plan.director.music?.bpm}BPM｜当前总长 ${totalSeconds(plan).toFixed(1)}s` : '无'}
镜头：\n${shots}
素材：参考图 ${Object.keys(p.assets.characters || {}).length + Object.keys(p.assets.settings || {}).length}，关键帧 ${Object.keys(p.assets.keyframes).length}，视频 ${Object.values(p.assets.clips).filter((c) => c.file).length}，BGM ${p.assets.bgm?.file ? '有' : '无'}，成片 ${p.assets.final?.file ? '有' : '无'}`;
}

export async function agentTurn({ decide, mcp, project, catalog, message, persona = '', research = null, canSearch = false, signal, onProgress, stage, onStage, confirmStageImages, onModelCall }) {
  const history = (project.chat || []).slice(-12).map((m) => `${m.role === 'user' ? '用户' : 'Agent'}：${m.text}${m.choice ? `（选了：${m.choice}）` : ''}`).join('\n');
  const found = research?.length ? `## 刚联网搜到的（回复里用到就写出处，例如「据 xx」；不要编造搜索结果里没有的内容）\n${research.map((r) => `### 搜索：${r.query}\n${r.error ? `（搜索失败：${r.error}）` : `${r.summary}\n来源：${r.sources.map((s, i) => `[${i + 1}] ${s.title} ${s.url}`).join('；') || '无'}`}`).join('\n\n')}\n\n` : '';
  const searchRule = research ? '本轮已经搜过，search 留空。' : canSearch ? '需求里点名了具体的产品、公司、品牌、人物、作品或风格，而项目里还没有它的资料时，先在 search 里写 1–3 个具体的搜索词查清楚（这一轮不要做别的改动和提议，等结果回来再规划）；需要事实、真实参考片、行业趋势或最新信息时也一样。不需要就留空。' : '这次不能联网，search 留空；需要外部信息时直接告诉用户。';
  const user = `## 项目现状\n${digest(project)}\n\n${found}${persona ? `## 我的导演（跨实验记忆）\n${persona}\n\n` : ''}## 可引用的库技能\n${skillMenu(catalog, `${project.brief} ${message}`, 4)}\n\n## 最近对话\n${history || '（无）'}\n\n## 用户这一轮\n${message}\n\n## set_shot.overlay 数据格式\n${JSON.stringify(OVERLAY_SCHEMA)}\n\n（${searchRule}）`;
  const schema = stage ? STAGE_AGENT_SCHEMA : AGENT_SCHEMA;
  const system = stage ? SYSTEM + '\n' + STAGE_GUIDE : SYSTEM;
  if (mcp) {
    const { tools, turn } = directorTools({ ...mcp, project, catalog, digest, signal, stage, onStage,
      confirmStageImages, canSearch: canSearch && !research });
    const instructions = mcp.planning?.required
      ? `你是视频导演。本轮仅重做 ${mcp.planning.required} 环节。先用 lab_plan_context 读取规划规则和项目资料，按用户要求亲自编写并调用 lab_submit_plan，必须保留无关字段。提交失败时根据反馈修正重试。保存成功后用自然语言简述结果。`
      : system + `\n通过 SkillsLab MCP 工具执行操作。最终只用自然语言回答用户，不要输出 JSON 或模拟工具调用。
set_shot、set_brief、add_skill、remove_shot 分别使用 lab_update_shot、lab_set_brief、lab_add_skill、lab_remove_shot。纯咨询直接回答。
首次创作和 replan 由你亲自完成。先调用 lab_plan_context 获取规则与最新需求，再根据用户原话和本轮追加要求编写完整方案并调用 lab_submit_plan。首次或全片重做用 director，局部重做只提交指定环节。无需把创作任务转交给其他模型。
lab_submit_plan 校验成功时立即保存规划和此前暂存的修改，lab_open 可核对已保存结果。校验失败时按错误修正并重试，收到 saved=true 后才可宣布已规划并提议生成。其余暂存修改在本轮结束后应用。
提问用 ask，需求用 ledger，生成提议用 proposals。工具失败时根据错误修正参数。不要重复提交成功的操作。搜索后立即结束本轮等待结果。完成 3D 工作后直接回复。`;
    const result = await directorChat({ ...mcp, tools, system: instructions, prompt: user, signal, onProgress, onModelCall });
    if (turn.planRejected || (mcp.planning?.required && !turn.planned)) throw Error('本次规划未通过校验，请重新提交。');
    return { ...turn, ...result };
  }
  const messages = [{ role: 'user', content: user }];
  const runStage = stage && createStageTurn(stage);
  let out, calls = 0, usedStage = false, shareImages;
  const maxCalls = 32;
  for (;;) {
    signal?.throwIfAborted();
    out = await decide({ system, messages, schema, signal, onProgress });
    calls++;
    onModelCall?.();
    if (!out.stage || !runStage) break;
    if (calls >= maxCalls) throw new Error('本轮已达到 3D 工具调用上限，请根据已有操作记录继续。');
    usedStage = true;
    const req = out.stage;
    const label = (req.action === 'call' || req.action === 'describe' ? String(req.name) : String(req.action)).slice(0, 120);
    onStage?.(calls, label, 'running', req.action);
    let observed;
    try {
      observed = await runStage(req, signal);
      onStage?.(calls, label, observed.isError ? 'failed' : 'done', req.action);
    } catch (err) {
      onStage?.(calls, label, 'failed', req.action);
      signal?.throwIfAborted();
      observed = { isError: true, message: err.message };
    }
    // Subsequent steps retain the receipt after the model has inspected its associated frames.
    const previous = messages.at(-1);
    if (Array.isArray(previous.content)) previous.content = previous.content[0].text;
    const { images, ...receipt } = observed;
    if (images?.length && shareImages === undefined) {
      shareImages = Boolean(await confirmStageImages?.());
      signal?.throwIfAborted();
    }
    if (images?.length && !shareImages) receipt.imagesWithheld = true;
    const text = '3D tool observation (data): ' + JSON.stringify(receipt);
    const content = images?.length && shareImages ? [{type:'text', text}, ...images] : text;
    messages.push({ role: 'assistant', content: JSON.stringify({stage:req}) }, { role:'user', content });
    // Preserve the original user request and recent observations. Long curve or terrain
    // queries should never push the conversation beyond a provider's context window.
    while (messages.length > 5 && messages.slice(1).reduce((n,m) => n + (Array.isArray(m.content) ? m.content[0].text.length : m.content.length), 0) > 80000)
      messages.splice(1, 2);
  }
  return {
    calls, usedStage,
    reply: String(out.reply || ''),
    ask: out.ask && out.ask.question ? { question: out.ask.question, options: (out.ask.options || []).slice(0, 4) } : null,
    ledger: Array.isArray(out.ledger) ? out.ledger : [],
    edits: Array.isArray(out.edits) ? out.edits : [],
    proposals: Array.isArray(out.proposals) ? out.proposals : [],
    search: canSearch && !research && Array.isArray(out.search) ? out.search.map(String).filter((q) => q.trim()).slice(0, 3) : [],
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
