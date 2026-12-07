// 我的导演: a personal agent that gets better the more the user works with it.
//
// It learns from signals the Lab already produces, never from anything outside the app:
//   taste   — constraints the user set (ledger items in force), choices they made, skills they added
//   lessons — what went wrong in generation (low QA scores, refused first frames) and what fixed it
// Raw signals are kept as observations. Two things turn them into memory: repetition (the same
// thing seen again, in another experiment, promotes it) and reflection (every few turns and after a
// film, the chat model rewrites the memory from the observations: merge, generalise, drop one-offs).
// Memory decays when it is not seen again, and what the user forgets stays forgotten.
// Everything sits in <workspace>/agent/persona.json, readable and editable by hand.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createMessage, baseParams, parseJsonReply } from '../llm.mjs';

const HALF_LIFE_DAYS = 30;
const MAX_OBS = 240;
const MAX_FEED = 80;

const norm = (s) => String(s || '').toLowerCase().replace(/[\s，。,.!！?？、；;：:"'“”‘’（）()]+/g, '');
function grams(s) {
  const t = norm(s);
  const g = new Set();
  for (let i = 0; i < t.length - 1; i++) g.add(t.slice(i, i + 2));
  if (t.length === 1) g.add(t);
  return g;
}
export function similar(a, b) {
  const A = grams(a);
  const B = grams(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const x of A) if (B.has(x)) n++;
  return n / Math.min(A.size, B.size);
}
const id = () => crypto.randomBytes(4).toString('hex');
const now = () => new Date().toISOString();
const days = (iso) => (Date.now() - Date.parse(iso || 0)) / 864e5;

export function weight(item) {
  return (item.n || 1) * Math.pow(0.5, days(item.last) / HALF_LIFE_DAYS);
}

function empty() {
  return { schema: 'sslab.persona/1', enabled: true, taste: [], lessons: [], skills: {}, observations: [], feed: [], forgotten: [], stats: { experiments: 0, turns: 0, films: 0, learned: 0, reflections: 0 }, lastReflect: null, turnsSinceReflect: 0 };
}

export class Persona {
  constructor(workspace) {
    this.file = path.join(workspace, 'agent', 'persona.json');
    this.reflecting = null;
  }

  load() {
    try { return { ...empty(), ...JSON.parse(fs.readFileSync(this.file, 'utf8')) }; } catch { return empty(); }
  }

  save(p) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(p, null, 1));
    fs.renameSync(tmp, this.file);
    return p;
  }

  /** What the UI shows: memory sorted by current weight, with a 0–1 strength. */
  view() {
    const p = this.load();
    const shape = (list) => {
      const w = list.map(weight);
      const max = Math.max(1, ...w);
      return list.map((x, i) => ({ ...x, weight: w[i], strength: Math.min(1, w[i] / max) })).sort((a, b) => b.weight - a.weight);
    };
    return { enabled: p.enabled, taste: shape(p.taste), lessons: shape(p.lessons), skills: Object.entries(p.skills).sort((a, b) => b[1].n - a[1].n).slice(0, 12).map(([k, v]) => ({ id: k, ...v })), feed: p.feed.slice(-30).reverse(), stats: { ...p.stats, learned: p.taste.length + p.lessons.length }, reflecting: !!this.reflecting, lastReflect: p.lastReflect };
  }

  setEnabled(on) {
    const p = this.load();
    p.enabled = !!on;
    return this.save(p);
  }

  forget(which) {
    let p = this.load();
    if (which === 'all') {
      p = { ...empty(), enabled: p.enabled, forgotten: [...p.forgotten, ...p.taste.map((x) => x.text), ...p.lessons.map((x) => x.text)].slice(-200) };
    } else {
      for (const k of ['taste', 'lessons']) {
        const hit = p[k].find((x) => x.id === which);
        if (hit) p.forgotten.push(hit.text);
        p[k] = p[k].filter((x) => x.id !== which);
      }
      if (p.skills[which]) delete p.skills[which];
    }
    return this.save(p);
  }

  /**
   * Record one signal. kind:
   *   ledger {text, project}    — a requirement the user set, in force
   *   choice {question, label, project}
   *   skill  {id, title, project}
   *   qa     {shot, score, issues[], project}
   *   refusal{project}
   *   film   {title, project}
   *   turn   {project}
   * Returns true when it is time to reflect.
   */
  note(kind, d = {}) {
    const p = this.load();
    if (!p.enabled) return false;
    const feed = (text, icon) => p.feed.push({ at: now(), kind, icon: icon || kind, text: String(text).slice(0, 120) });
    const observe = (bucket, text) => {
      text = String(text || '').trim().slice(0, 140);
      if (!text || p.forgotten.some((f) => similar(f, text) > 0.8)) return;
      const list = p[bucket];
      const known = list.find((x) => similar(x.text, text) > 0.6);
      if (known) {
        // Evidence counts experiments, not mentions: saying it again in the same one only refreshes it.
        known.last = now();
        if (d.project && !(known.projects || []).includes(d.project)) {
          known.projects = [...(known.projects || []), d.project].slice(-8);
          known.n = (known.n || 1) + 1;
          feed(`${known.text} ×${known.n}`, 'up');
        }
        return;
      }
      // Promote an observation once it shows up again in a different experiment.
      const prev = p.observations.filter((o) => o.bucket === bucket && similar(o.text, text) > 0.6);
      p.observations.push({ bucket, text, project: d.project || '', at: now() });
      if (prev.some((o) => o.project !== (d.project || ''))) {
        const projects = [...new Set([...prev.map((o) => o.project), d.project].filter(Boolean))];
        list.push({ id: id(), text, n: Math.max(2, projects.length), first: prev[0].at, last: now(), src: kind, projects });
        feed(`记住：${text}`, 'learn');
      }
    };
    if (kind === 'ledger') { observe('taste', d.text); }
    else if (kind === 'choice') { observe('taste', `${d.question ? d.question.replace(/[？?]$/, '') + '：' : ''}${d.label}`); feed(`选了「${d.label}」`, 'pick'); }
    else if (kind === 'skill' && d.id) {
      const s = (p.skills[d.id] ||= { title: d.title || d.id, n: 0 });
      s.n++;
      s.last = now();
      feed(`把「${s.title}」放进配方`, 'add');
    } else if (kind === 'qa') {
      for (const issue of (d.issues || []).slice(0, 2)) observe('lessons', issue);
      feed(`第 ${d.shot} 镜质检 ${d.score}/5`, 'qa');
    } else if (kind === 'refusal') {
      observe('lessons', '写实人物做首帧容易被视频模型拒绝：先试文生或换插画感参考');
    } else if (kind === 'film') {
      p.stats.films++;
      feed(`成片《${d.title || ''}》`, 'film');
    } else if (kind === 'experiment') {
      p.stats.experiments++;
    } else if (kind === 'turn') {
      p.stats.turns++;
      p.turnsSinceReflect = (p.turnsSinceReflect || 0) + 1;
    }
    p.observations = p.observations.slice(-MAX_OBS);
    p.feed = p.feed.slice(-MAX_FEED);
    this.save(p);
    return p.enabled && (kind === 'film' || p.turnsSinceReflect >= 8) && p.observations.length >= 3;
  }

  /** Text for the director's and planner's prompts. Empty when there is nothing worth saying. */
  digest(catalog) {
    const p = this.load();
    if (!p.enabled) return '';
    const taste = p.taste.filter((x) => weight(x) >= 1.2).sort((a, b) => weight(b) - weight(a)).slice(0, 10);
    const lessons = p.lessons.filter((x) => weight(x) >= 0.8).sort((a, b) => weight(b) - weight(a)).slice(0, 8);
    const skills = Object.entries(p.skills).filter(([, v]) => v.n >= 2).sort((a, b) => b[1].n - a[1].n).slice(0, 6);
    if (!taste.length && !lessons.length && !skills.length) return '';
    const name = (k, v) => catalog?.skills?.find((s) => s.id === k)?.title || v.title || k;
    return [
      taste.length ? `这位用户的长期口味（来自以往实验；本次需求和账本优先，冲突时以本次为准）：\n${taste.map((x) => `- ${x.text}（${x.n} 次）`).join('\n')}` : '',
      lessons.length ? `以往生成学到的经验（规划时主动避开）：\n${lessons.map((x) => `- ${x.text}`).join('\n')}` : '',
      skills.length ? `常用技能：${skills.map(([k, v]) => `[${k}] ${name(k, v)}`).join('；')}` : '',
    ].filter(Boolean).join('\n');
  }

  /** Usage counts for recommendations. */
  usage() {
    const p = this.load();
    return { enabled: p.enabled, skills: p.skills, taste: p.taste.filter((x) => weight(x) >= 1).map((x) => x.text) };
  }

  /**
   * Reflection: the chat model rewrites taste and lessons from the observations. Keeps counts,
   * never brings back what was forgotten, and never runs twice at once.
   */
  async reflect({ client, model }) {
    if (this.reflecting || !client) return null;
    this.reflecting = (async () => {
      const p = this.load();
      if (!p.enabled) return null;
      const cur = (list) => list.map((x) => `- [${x.id}] ${x.text}（${x.n} 次，最近 ${Math.round(days(x.last))} 天前）`).join('\n') || '（空）';
      const user = `## 现有口味\n${cur(p.taste)}\n\n## 现有经验\n${cur(p.lessons)}\n\n## 最近的观察（时间顺序）\n${p.observations.slice(-80).map((o) => `- (${o.bucket}) ${o.text}`).join('\n')}\n\n## 用户删掉、不许再记的\n${p.forgotten.slice(-40).map((f) => `- ${f}`).join('\n') || '（无）'}`;
      const item = { type: 'object', additionalProperties: false, required: ['text', 'from', 'evidence'], properties: { text: { type: 'string' }, from: { type: 'array', items: { type: 'string' } }, evidence: { type: 'integer' } } };
      const schema = { type: 'object', additionalProperties: false, required: ['taste', 'lessons'], properties: { taste: { type: 'array', items: item }, lessons: { type: 'array', items: item } } };
      const params = {
        ...baseParams(model, { effort: 'low' }),
        max_tokens: 4000,
        system: `你维护一位视频创作者的「个人导演」记忆。根据观察更新两张清单：
口味（taste）：这个人跨实验稳定的偏好与禁忌，比如色调、节奏、运镜、对白多少、时长、画幅、不要什么。只记会在下一个片子里再用到的；只属于某一个片子的内容（片名、具体台词、具体角色）不记。
经验（lessons）：生成时反复出现的问题和有效的对策，写成「问题 → 对策」。
每条一句话，短、具体、可执行。合并重复项，能概括就概括；from 写它来自哪些现有条目的 id（新条目写空数组）；evidence 写支持它的观察次数。
口味最多 12 条，经验最多 8 条。不要写回用户删掉的内容。用中文。只回一个 JSON 对象。`,
        messages: [{ role: 'user', content: user }],
        output_config: { effort: 'low', format: { type: 'json_schema', schema } },
        __jsonHint: `Reply with one JSON object only, matching this schema:\n${JSON.stringify(schema)}`,
      };
      const out = parseJsonReply(await createMessage(client, params));
      const fresh = this.load();
      const rebuild = (bucket, list, cap) => (Array.isArray(list) ? list : []).slice(0, cap).map((x) => {
        const old = fresh[bucket].filter((o) => (x.from || []).includes(o.id) || similar(o.text, x.text) > 0.6);
        return {
          id: old[0]?.id || id(), text: String(x.text || '').slice(0, 140),
          n: Math.max(Number(x.evidence) || 1, ...old.map((o) => o.n || 1)),
          first: old[0]?.first || now(), last: old.reduce((m, o) => (o.last > m ? o.last : m), old.length ? '' : now()) || now(),
          src: 'reflect', projects: [...new Set(old.flatMap((o) => o.projects || []))],
        };
      }).filter((x) => x.text && !fresh.forgotten.some((f) => similar(f, x.text) > 0.8));
      const before = fresh.taste.length + fresh.lessons.length;
      fresh.taste = rebuild('taste', out.taste, 12);
      fresh.lessons = rebuild('lessons', out.lessons, 8);
      fresh.turnsSinceReflect = 0;
      fresh.lastReflect = now();
      fresh.stats.reflections = (fresh.stats.reflections || 0) + 1;
      fresh.feed.push({ at: now(), kind: 'reflect', icon: 'reflect', text: `整理记忆：${before} → ${fresh.taste.length + fresh.lessons.length} 条` });
      return this.save(fresh);
    })();
    try { return await this.reflecting; } finally { this.reflecting = null; }
  }
}
