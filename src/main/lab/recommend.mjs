// Per-station help for the Lab pipeline: one observation about the current plan ("insight") and a
// ranked list of library skills for that station. Cheap and deterministic, so it can run on every
// render: no model call. Each recommendation carries one short reason the UI shows as a tag.
import { similar } from './persona.mjs';
import { continuityIssues } from './continuity.mjs';

export const STAGE_ROLE = { director: '结构', cast: '表演', shots: '结构', camera: '运镜', lighting: '光效', sound: '声音', generate: '风格', edit: '转场' };
const STATIC = /固定|静止|static|locked|no move|不动/i;

function ranges(nums) {
  const out = [];
  for (const n of nums) {
    const last = out[out.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else out.push([n, n]);
  }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join('、');
}

/** One observation per station, or null. want: words that a fitting skill would contain. */
export function insights(p) {
  const out = {};
  const plan = p.plan;
  if (!plan) {
    if (!(p.ingredients || []).length) out.director = { text: '还没有参考。挑一条参考视频，结构和风格会稳很多', en: 'No references yet. One reference video steadies structure and look', want: ['结构', '钩子', '叙事'] };
    return out;
  }
  const shots = plan.shots || [];
  const total = shots.reduce((a, s) => a + (Number(s.seconds) || 0), 0);
  // cast: missing character settings first, then the first continuity issue
  const thin = (plan.director?.characters || []).filter((c) => !c.identity || String(c.identity).length < 12);
  const cont = continuityIssues(plan);
  if (thin.length) out.cast = { text: `${thin.map((c) => c.name).join('、')}的外貌还没写死，后面几镜容易不像同一个人`, en: `${thin.map((c) => c.name).join(', ')} need a fixed look, or they will drift between shots`, want: ['一致', '角色', '定妆', 'consistency', 'character'] };
  else if (cont.length) out.cast = { text: cont.length > 1 ? `${cont[0].text}（共 ${cont.length} 处）` : cont[0].text, en: cont[0].en, want: ['一致', '连贯', '服装', 'continuity'], issues: cont.length };
  if (p.duration && Math.abs(total - p.duration) > Math.max(3, p.duration * 0.1)) out.director = { text: `现在总长 ${Math.round(total)} 秒，目标 ${p.duration} 秒`, en: `Runs ${Math.round(total)} s; the target is ${p.duration} s`, want: ['节奏', '结构'] };
  else if (!(p.ingredients || []).length) out.director = { text: '没有参考，加一条风格参考会更有辨识度', en: 'No references; a style reference makes it more distinctive', want: ['风格', '结构'] };

  const long = shots.filter((s) => s.seconds > 10).map((s) => s.n);
  if (long.length) out.shots = { text: `第 ${ranges(long)} 镜超过 10 秒，生成容易漂，拆成两镜？`, en: `Shot ${ranges(long)} runs over 10 s and tends to drift; split it?`, want: ['分镜', '节奏', '景别'], shots: long };
  else {
    const sizes = new Set(shots.map((s) => String(s.shot_size || '').toUpperCase()));
    if (shots.length >= 5 && sizes.size <= 2) out.shots = { text: `${shots.length} 镜只用了 ${sizes.size} 种景别，画面会平`, en: `${shots.length} shots use ${sizes.size} shot sizes; it will look flat`, want: ['景别', '构图', '分镜'] };
  }

  // camera: a run of three static shots, or one move everywhere
  let run = [];
  let worst = [];
  for (const s of shots) {
    if (STATIC.test(s.camera || '') || !String(s.camera || '').trim()) run.push(s.n);
    else run = [];
    if (run.length > worst.length) worst = [...run];
  }
  if (worst.length >= 3) out.camera = { text: `第 ${ranges(worst)} 镜都是固定机位，节奏会塌，挑一个运镜？`, en: `Shots ${ranges(worst)} are all locked off and the pace sags; add a move?`, want: ['推', '跟', '环绕', '运镜', 'dolly', 'push', 'tracking', 'orbit'], shots: worst };
  else if (shots.length >= 4 && new Set(shots.map((s) => String(s.camera || '').slice(0, 4))).size === 1) out.camera = { text: '每一镜运镜都一样，试试换一种？', en: 'Every shot has the same move; vary it?', want: ['运镜', '环绕', '升', '航拍'] };

  const dark = shots.filter((s) => !String(s.lighting || '').trim()).map((s) => s.n);
  if (dark.length) out.lighting = { text: `第 ${ranges(dark)} 镜没写光，生成时会随机`, en: `Shot ${ranges(dark)} has no lighting; it will come out random`, want: ['光', '色温', 'lighting'], shots: dark };
  else if (!/K\b|色温|暖|冷|warm|cool|tungsten|daylight/i.test(shots.map((s) => s.lighting).join(' '))) out.lighting = { text: '光效里没写色温，前后镜容易跳色', en: 'No colour temperature in the lighting; colour may jump between shots', want: ['色温', '色彩', '光'] };

  const quiet = shots.filter((s) => !String(s.sfx || '').trim()).map((s) => s.n);
  if (quiet.length >= Math.max(2, shots.length / 2)) out.sound = { text: `${quiet.length} 镜没有音效，片子会发空`, en: `${quiet.length} shots have no sound effects; it will feel empty`, want: ['音效', '声音', '环境声', 'sfx'], shots: quiet };
  else if (!plan.director?.music?.brief) out.sound = { text: '还没定 BGM', en: 'No BGM yet', want: ['BGM', '音乐', '配乐'] };

  const weak = shots.filter((s) => p.assets?.clips?.[s.n]?.qa?.score != null && p.assets.clips[s.n].qa.score <= 3).map((s) => s.n);
  const unlike = shots.filter((s) => p.assets?.clips?.[s.n]?.qa?.identity_ok === false).map((s) => s.n);
  const refused = shots.filter((s) => p.assets?.clips?.[s.n]?.fallback === 'text_only').map((s) => s.n);
  if (unlike.length) out.generate = { text: `第 ${ranges(unlike)} 镜的人物和定妆照不像：在「角色」里锁定一张满意的定妆照，再重做这几镜`, en: `Shot ${ranges(unlike)}: the character does not match the reference; lock a reference in Cast and remake`, want: ['一致', '参考', '定妆'], shots: unlike };
  else if (weak.length) out.generate = { text: `第 ${ranges(weak)} 镜质检分低，先改写这几镜再重做`, en: `Shot ${ranges(weak)} scored low; rewrite before remaking`, want: ['一致性', '参考', '关键帧'], shots: weak };
  else if (refused.length) out.generate = { text: `第 ${ranges(refused)} 镜首帧被拒，改成了纯文生`, en: `Shot ${ranges(refused)}: first frame refused, made from text only`, want: ['参考', '一致性'], shots: refused };

  const trans = new Set(shots.slice(1).map((s) => s.transition || 'cut'));
  if (p.assets?.final?.missing?.length) out.edit = { text: `成片缺第 ${ranges(p.assets.final.missing)} 镜`, en: `The film is missing shot ${ranges(p.assets.final.missing)}`, want: [] };
  else if (shots.length >= 5 && trans.size === 1 && trans.has('cut')) out.edit = { text: '全是硬切，段落之间试试匹配剪辑或溶？', en: 'All hard cuts; try a match cut or dissolve between sections?', want: ['转场', '匹配', 'match', '溶'] };
  return out;
}

const text = (s) => `${s.title || ''} ${s.blurb || ''} ${s.name || ''} ${String(s.description || '').slice(0, 200)}`;

/**
 * Ranked skills for one station. catalog.skills may include the user's own ("mine-…").
 * persona: {skills: {id: {n}}, taste: [text]} or null.
 */
export function recommend({ catalog, project: p, stage, persona, insight, limit = 10 }) {
  const have = new Set((p.ingredients || []).map((i) => i.id));
  const recipe = (p.ingredients || []).map((i) => catalog.skills.find((s) => s.id === i.id)).filter(Boolean);
  const recipeLabels = new Set(recipe.flatMap((s) => [...(s.labels?.look || []), ...(s.labels?.use || [])]));
  const d = p.plan?.director || {};
  const shotText = (p.plan?.shots || []).map((s) => ({ director: s.what, shots: `${s.shot_size} ${s.what}`, camera: s.camera, lighting: s.lighting, sound: `${s.sfx} ${s.music_cue}`, generate: s.what, edit: s.transition }[stage] || '')).join(' ').slice(0, 800);
  const query = `${p.brief} ${d.title || ''} ${d.logline || ''} ${d.base_style ?? d.style_anchor ?? ''} ${d.mood_curve || ''} ${shotText}`;
  const want = insight?.want || [];
  const used = persona?.skills || {};
  const taste = persona?.taste || [];
  const scored = [];
  for (const s of catalog.skills) {
    if (have.has(s.id) || s.installable === false) continue;
    // The cast station has no label of its own: character skills are the consistency and acting ones.
    const fits = stage === 'cast' ? (s.labels?.craft || []).some((c) => c === '一致性' || c === '表演') : (s.labels?.stage || []).includes(stage);
    if (!fits) continue;
    const reasons = [];
    const add = (why, w) => reasons.push([why, w]);
    const t = text(s);
    const rel = similar(query, t);
    if (rel > 0) add('同题材', rel * 3);
    if (want.length && want.some((w) => t.toLowerCase().includes(w.toLowerCase()))) add('补这一环', 2.5);
    const mine = [...(s.labels?.look || []), ...(s.labels?.use || [])];
    const shared = mine.filter((x) => recipeLabels.has(x)).length;
    if (shared) add('配方同款', 1.2 * shared);
    const n = used[s.id]?.n || 0;
    if (n) add('我常用', Math.min(3, n) * 0.9);
    const liked = taste.find((x) => similar(x, t) > 0.35);
    if (liked) add('合你口味', 1.5);
    if (s.pack === 'mine') add('我的', 1.4);
    const base = (s.preview?.video ? 0.4 : s.preview ? 0.2 : 0) + (s.level === '入门' ? 0.05 : 0);
    const score = base + reasons.reduce((a, [, w]) => a + w, 0);
    reasons.sort((a, b) => b[1] - a[1]);
    const why = reasons[0]?.[0] || '这一环';
    // The reason in words, for the top tag: what it answers, which recipe item it is like, how often.
    const twin = why === '配方同款' ? recipe.find((r) => [...(r.labels?.look || []), ...(r.labels?.use || [])].some((x) => mine.includes(x))) : null;
    const problem = String(insight?.text || '').split(/[，,。？?]/)[0];
    const reason = {
      补这一环: [problem ? `对上：${problem}` : '补上这一环缺的', problem ? `Answers: ${String(insight?.en || '').split(/[,;.?]/)[0]}` : 'Fills what this station lacks'],
      配方同款: [twin ? `和配方里的「${twin.title || twin.name}」同类` : '和配方同类', twin ? `Like "${twin.title || twin.name}" in your recipe` : 'Like your recipe'],
      我常用: [`你用过 ${n} 次`, `You used it ${n} times`],
      合你口味: [`合你的口味：${String(liked || '').slice(0, 16)}`, `Fits your taste: ${String(liked || '').slice(0, 24)}`],
      我的: ['你导入的技能', 'One of yours'],
      同题材: ['题材和这一片相近', 'Close to this film'],
      这一环: ['适合这一环', 'Fits this station'],
    }[why];
    scored.push({ score, why, reason: { zh: reason[0], en: reason[1] }, fix: reasons.some(([w]) => w === '补这一环'), tags: reasons.map(([w]) => w), s });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(({ score, why, reason, fix, tags, s }) => ({ id: s.id, title: s.title || s.name, blurb: s.blurb || '', preview: s.preview || null, pack: s.pack, why, reason, fix, tags, score: Math.round(score * 100) / 100, role: STAGE_ROLE[stage] }));
}

/** Character looks from the reference videos, ranked for a query (brief, role, look). */
export function rankArchetypes(items, query, limit = 16) {
  return items.map((a) => ({ a, score: similar(query, `${a.archetype} ${a.identity} ${a.wardrobe} ${a.medium} ${(a.genres || []).join(' ')} ${a.title || ''}`) + (a.thumb ? 0.05 : 0) }))
    .sort((x, y) => y.score - x.score).slice(0, limit).map(({ a, score }) => ({ ...a, score: Math.round(score * 100) / 100 }));
}
