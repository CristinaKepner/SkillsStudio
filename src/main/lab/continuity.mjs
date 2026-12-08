// Continuity: the story state a film has to keep from shot to shot. The plan carries a fixed
// identity and default wardrobe per character, and for every shot each character's state at its
// start (wardrobe, emotion, what they hold, where they are) plus what the shot changes in the story.
// Here that state is checked (cheaply, every time the plan changes) and, on request, repaired by
// the model with the smallest edits that make it consistent again.
import { createMessage, baseParams, parseJsonReply } from '../llm.mjs';

const norm = (s) => String(s || '').toLowerCase().replace(/[\s，。,.;；、:："'“”()（）]+/g, '');
const CHANGE = /换|脱|穿上|穿起|披上|摘|戴上|拿起|放下|放回|放在|搁|松开|空出|端起|抓起|递|交给|扔|丢|收起|喝完|吃完|打碎|弄湿|淋湿|change|take[s]? off|put[s]? on|remove|drop|hand[s]? |give|gives|throw|pick[s]? up|puts? down/i;
const grams = (t) => { const g = new Set(); for (let i = 0; i < t.length - 1; i++) g.add(t.slice(i, i + 2)); return g; };
// The same thing described again: one text contained in the other, or most of the shorter one's
// two-character pieces found in the longer (a rewording or added detail, not a change).
const same = (a, b) => {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return true;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const [s1, s2] = x.length <= y.length ? [x, y] : [y, x];
  const A = grams(s1);
  const B = grams(s2);
  if (!A.size) return true;
  let n = 0;
  for (const g of A) if (B.has(g)) n++;
  return n / A.size >= 0.5;
};
// The same object named in both ("转着一支红铅笔" → "红铅笔笔尖抵在纸上"): a shared run of three or more
// characters once hands, verbs and counters are taken out.
const FILLER = /左手|右手|双手|单手|手里|手中|手上|指间|拿着|握着|端着|捧着|抱着|攥着|提着|一支|一只|一个|一把|一杯|一张|一本|的|着|在|holding|holds|a |an |the /gi;
const sameThing = (a, b) => {
  const x = norm(a).replace(FILLER, '|');
  const y = norm(b).replace(FILLER, '|');
  for (const part of x.split('|')) {
    for (let i = 0; i + 3 <= part.length; i++) { const t = part.slice(i, i + 3); if (/^[\u4e00-\u9fff]{3}$/.test(t) && y.includes(t)) return true; }
  }
  const words = new Set(String(b).toLowerCase().match(/[a-z]{5,}/g) || []);
  if ((String(a).toLowerCase().match(/[a-z]{5,}/g) || []).some((w) => words.has(w))) return true;
  return false;
};
// What someone holds is often written with extra narration ("双手已不承受纸箱重量"): it continues
// if any one thing from before (a clause) is still there.
const keeps = (before, after) => {
  if (same(before, after) || sameThing(before, after)) return true;
  const B = grams(norm(after));
  return String(before).split(/[；;，,。、]|以及|和|并且/).map(norm).filter((c) => c.length >= 4).some((c) => {
    const A = grams(c);
    let n = 0;
    for (const g of A) if (B.has(g)) n++;
    return n / A.size >= 0.6;
  });
};

/**
 * Issues in the plan's continuity, in shot order: [{n, kind, who, text, en}]. kind: unknown |
 * wardrobe | holding | setup. Old plans without state just give fewer issues.
 */
export function continuityIssues(plan) {
  const out = [];
  if (!plan?.shots?.length) return out;
  const d = plan.director || {};
  const chars = new Map((d.characters || []).map((c) => [c.id, c]));
  const name = (id) => chars.get(id)?.name || id;
  // id -> {n, wardrobe, holding, story, used}. A change is explained by the current shot's story, or
  // by the story of the shot where the character was last seen (the change happened during it),
  // unless that story already explained a change of its own.
  const last = new Map();
  plan.shots.forEach((s) => {
    const story = `${s.story || ''} ${s.what || ''}`;
    for (const id of s.characters || []) {
      if (!chars.has(id)) out.push({ n: s.n, kind: 'unknown', who: id, text: `第 ${s.n} 镜出现了没设定的角色「${id}」`, en: `Shot ${s.n} has a character that is not set up: ${id}` });
      const st = (s.state || []).find((x) => x.id === id);
      if (!st) continue;
      const before = last.get(id);
      let used = false;
      if (before) {
        // The change can also be written into the state itself ("红铅笔搁在纸边").
        const here = CHANGE.test(`${story} ${st.action || ''} ${st.holding || ''}`);
        const explained = here || (!before.used && CHANGE.test(`${before.story} ${before.holding || ''}`));
        const changed = (st.wardrobe && before.wardrobe && !same(st.wardrobe, before.wardrobe)) || (before.holding && !keeps(before.holding, st.holding || ''));
        used = changed && here;
        if (st.wardrobe && before.wardrobe && !same(st.wardrobe, before.wardrobe) && !explained) {
          out.push({ n: s.n, kind: 'wardrobe', who: id, text: `第 ${s.n} 镜${name(id)}的服装从「${before.wardrobe}」变成了「${st.wardrobe}」，剧情里没交代`, en: `Shot ${s.n}: ${name(id)}'s wardrobe changes from "${before.wardrobe}" to "${st.wardrobe}" without a reason in the story` });
        }
        if (before.holding && !st.holding && !explained) {
          out.push({ n: s.n, kind: 'holding', who: id, text: `第 ${s.n} 镜${name(id)}手里的「${before.holding}」不见了`, en: `Shot ${s.n}: what ${name(id)} was holding (${before.holding}) is gone` });
        } else if (before.holding && st.holding && !keeps(before.holding, st.holding) && !explained) {
          out.push({ n: s.n, kind: 'holding', who: id, text: `第 ${s.n} 镜${name(id)}手里从「${before.holding}」变成了「${st.holding}」`, en: `Shot ${s.n}: ${name(id)} now holds ${st.holding} instead of ${before.holding}` });
        }
      }
      last.set(id, { n: s.n, wardrobe: st.wardrobe || before?.wardrobe || chars.get(id)?.wardrobe, holding: st.holding, story, used });
    }
  });
  const count = plan.shots.length;
  for (const su of d.setups || []) {
    if (!su.payoff_shot || su.payoff_shot > count || su.payoff_shot <= su.setup_shot) {
      out.push({ n: Math.min(count, Math.max(1, su.setup_shot || 1)), kind: 'setup', who: '', text: `第 ${su.setup_shot} 镜埋下的「${su.what}」后面没有回收`, en: `What shot ${su.setup_shot} sets up (${su.what}) is never paid off` });
    }
  }
  return out.sort((a, b) => a.n - b.n);
}

const FIX_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['edits', 'summary'],
  properties: {
    summary: { type: 'string' },
    edits: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['n', 'fields'], properties: { n: { type: 'integer' }, fields: { type: 'string', description: 'JSON object text with any of: what, story, state (array of {id, wardrobe, emotion, holding, action}), characters' } } },
    },
  },
};

/** The model repairs continuity with the fewest shot edits. Returns {edits: [{n, fields}], summary}. */
export async function fixContinuity({ client, model, plan, issues, signal, onProgress }) {
  const params = {
    ...baseParams(model, { effort: 'medium' }),
    max_tokens: 12000,
    system: `你是电影场记兼剧本监督。根据角色设定修好分镜的连续性：服装、手里的东西、位置、情绪都要从上一镜自然接下来，换装或物品变化必须在 story 里写出原因；故事每一镜都要由上一镜引出；埋下的东西要回收。只改有问题的镜头和必要字段，改得越少越好，不改镜头数量和时长。用与原文相同的语言。只回一个 JSON 对象。`,
    messages: [{ role: 'user', content: `## 角色设定\n${JSON.stringify((plan.director?.characters || []).map(({ id, name, identity, wardrobe }) => ({ id, name, identity, wardrobe })))}\n\n## 故事\n${plan.director?.premise || ''}\n伏笔：${JSON.stringify(plan.director?.setups || [])}\n\n## 分镜\n${JSON.stringify(plan.shots.map(({ n, what, story, characters, state }) => ({ n, what, story, characters, state })))}\n\n## 已发现的问题\n${issues.map((i) => `- ${i.text}`).join('\n') || '（规则没查出问题；请再看一遍故事是否连贯）'}` }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: FIX_SCHEMA } },
    __jsonHint: `Reply with one JSON object only, matching this schema:\n${JSON.stringify(FIX_SCHEMA)}`,
  };
  const out = parseJsonReply(await createMessage(client, params, { signal, onProgress }));
  const edits = [];
  for (const e of out.edits || []) {
    let fields = {};
    try { fields = typeof e.fields === 'string' ? JSON.parse(e.fields) : e.fields || {}; } catch {}
    const keep = Object.fromEntries(Object.entries(fields).filter(([k]) => ['what', 'story', 'state', 'characters'].includes(k)));
    if (Number.isInteger(e.n) && Object.keys(keep).length) edits.push({ n: e.n, fields: keep });
  }
  return { edits, summary: String(out.summary || '') };
}
