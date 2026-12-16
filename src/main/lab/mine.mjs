// The user's own skills ("我的"): import from a folder, a SKILL.md or a zip, then classify into the
// library's vocabulary so the library can filter them and the Lab can recommend them per station.
//
// Classification happens in two passes: a keyword guess right away (works offline, so an imported
// skill is never unfiled), then the chat model refines it in the background. The result is kept
// next to the skill as sslab-labels.json; the user can edit it, which pins it.
import fs from 'node:fs';
import { skillTarget } from './code2anything-skills.mjs';
import path from 'node:path';
import { TAXONOMY, cleanLabels } from './taxonomy.mjs';
import { createMessage, baseParams, parseJsonReply } from '../llm.mjs';
import { readZipIndex, installZipBuffer } from '../registry.mjs';

export const LABELS_FILE = 'sslab-labels.json';
const NAME_RE = /^[a-z0-9][a-z0-9._-]{0,60}$/i;

// Words that point at each vocabulary value, besides the value itself.
const HINTS = {
  use: { 广告: ['ad ', 'commercial', '广告'], 产品展示: ['product', '产品', '开箱'], 品牌片: ['brand', '品牌'], 短剧: ['drama', '短剧'], 叙事短片: ['short film', 'narrative', '叙事', '故事'], MV: ['music video', ' mv'], Vlog: ['vlog', '旅行'], 社媒爆款: ['viral', 'tiktok', 'reels', '抖音', '爆款', '钩子', 'hook'], 教程解说: ['tutorial', 'explainer', '教程', '解说'], 纪录: ['documentary', '纪录'], 游戏: ['game', '游戏'], 动画: ['animation', '动画'], 口播数字人: ['talking head', 'avatar', '口播', '数字人'] },
  craft: { 导演规划: ['director', '导演', '剧本', 'logline', '结构'], 镜头规划: ['storyboard', 'shot list', '分镜', '景别'], 运镜: ['camera', 'handheld', '手持', 'steadicam', 'dolly', 'push-in', 'push in', 'tracking', 'orbit', 'crane', 'pan', 'tilt', '推镜', '跟拍', '环绕', '航拍', 'fpv', '运镜'], 构图: ['composition', '构图', 'framing'], 光效: ['lighting', 'light', '光', '色温'], 色彩: ['color grade', 'colour', 'palette', '调色', '色彩'], 表演: ['acting', 'performance', '表演', '表情'], 转场: ['transition', '转场', 'match cut'], 节奏剪辑: ['edit', 'pacing', 'rhythm', '剪辑', '节奏', '卡点'], 声音: ['sound', 'audio', 'music', 'bgm', 'sfx', '音效', '配乐', '对白'], 字幕图形: ['subtitle', 'typography', 'caption', '字幕', '文字'], 特效: ['vfx', 'effect', '特效', '粒子'], 一致性: ['consistency', 'consistent', '一致', '角色锁定'] },
  look: { 写实电影: ['cinematic', 'photoreal', '电影感', '写实'], 动漫: ['anime', '动漫', '二次元'], '3D': ['3d', 'cgi', 'render'], 手绘插画: ['illustration', 'hand-drawn', '手绘', '插画'], 复古胶片: ['film grain', 'vintage', 'retro', '胶片', '复古'], 赛博科幻: ['cyberpunk', 'sci-fi', 'neon', '赛博', '科幻', '霓虹'], 国风水墨: ['ink', '水墨', '国风'], 定格黏土: ['claymation', 'stop motion', '黏土', '定格'], 极简: ['minimal', '极简'] },
  pipe: { 文生视频: ['text-to-video', 't2v', '文生'], 图生视频: ['image-to-video', 'i2v', '图生'], 首尾帧: ['first frame', 'last frame', '首帧', '尾帧'], 多参考: ['multi-reference', '多参考', '参考图'], 视频参考: ['video reference', 'vid2vid', '视频参考'], 逐镜关键帧: ['keyframe', '关键帧'], 音频驱动: ['lip sync', 'lipsync', 'audio-driven', '口型'] },
};
const CRAFT_STAGE = { 导演规划: 'director', 镜头规划: 'shots', 构图: 'shots', 运镜: 'camera', 光效: 'lighting', 色彩: 'lighting', 声音: 'sound', 转场: 'edit', 节奏剪辑: 'edit', 字幕图形: 'edit', 特效: 'generate', 一致性: 'generate', 表演: 'shots' };

export function frontmatter(md) {
  const m = String(md || '').match(/^---\s*\n([\s\S]*?)\n---/);
  const out = {};
  if (!m) return out;
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2].replace(/^["']|["']$/g, '').trim();
  }
  return out;
}

/** Offline guess: count vocabulary hits in the skill text. */
export function guessLabels(text) {
  const t = ` ${String(text || '').toLowerCase()} `;
  const out = {};
  for (const [k, vals] of Object.entries(HINTS)) {
    const hits = Object.entries(vals).map(([v, words]) => [v, [v.toLowerCase(), ...words].reduce((n, w) => n + (t.split(w.toLowerCase()).length - 1), 0)]).filter(([, n]) => n > 0);
    out[k] = hits.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([v]) => v);
  }
  out.stage = [...new Set(out.craft.map((c) => CRAFT_STAGE[c]).filter(Boolean))].slice(0, 3);
  if (!out.stage.length) out.stage = ['director'];
  return cleanLabels(out);
}

function titleFrom(fm, md, name) {
  const d = String(fm.description || '').trim();
  const m = d.match(/^(.{2,24}?)(?:\s\/\s|（|：|:|。|\.|,|，)/);
  const h1 = String(md || '').replace(/^---[\s\S]*?---/, '').match(/^#\s+(.+)$/m);
  return (h1 ? h1[1] : m ? m[1] : d.slice(0, 20) || name).trim().slice(0, 24);
}

const enumArr = (values) => ({ type: 'array', items: { type: 'string', enum: values } });
const CLASSIFY_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['title', 'blurb', 'level', 'labels'],
  properties: {
    title: { type: 'string' }, blurb: { type: 'string' }, level: { type: 'string', enum: ['入门', '进阶'] },
    labels: { type: 'object', additionalProperties: false, required: Object.keys(TAXONOMY), properties: Object.fromEntries(Object.entries(TAXONOMY).map(([k, t]) => [k, enumArr(t.values)])) },
  },
};
const SYSTEM = `You file one skill into a video-generation skill library. The skill helps an agent plan or generate AI video.
Return: title — a short, specific display name in the skill's language (≤ 14 Chinese characters or ≤ 5 English words); blurb — one sentence (≤ 48 characters) saying what the viewer will SEE or HEAR when it is applied; level — 入门 or 进阶; labels — 0–3 values per key, only from this vocabulary (stage = the Lab stations the skill helps: director planning, shot planning, camera, lighting, sound, generation, edit):
${Object.entries(TAXONOMY).map(([k, t]) => `${k} (${t.zh}): ${t.values.join(' | ')}`).join('\n')}
Reply with one JSON object only.`;

/** Model pass. Falls back to the guess if the model fails. */
export async function classifySkill({ client, model, name, md }) {
  const fm = frontmatter(md);
  const guess = { title: titleFrom(fm, md, name), blurb: String(fm.description || '').slice(0, 80), labels: guessLabels(`${name} ${md}`), level: '入门', by: 'guess' };
  if (!client) return guess;
  try {
    const params = {
      ...baseParams(model, { effort: 'low' }),
      max_tokens: 2000,
      system: SYSTEM,
      messages: [{ role: 'user', content: `name: ${name}\n\n${String(md).slice(0, 6000)}` }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: CLASSIFY_SCHEMA } },
      __jsonHint: `Reply with one JSON object only, matching this schema:\n${JSON.stringify(CLASSIFY_SCHEMA)}`,
    };
    const out = parseJsonReply(await createMessage(client, params));
    const labels = cleanLabels(out.labels);
    if (!labels.stage.length) labels.stage = guess.labels.stage;
    return { title: String(out.title || guess.title).slice(0, 24), blurb: String(out.blurb || guess.blurb).slice(0, 80), labels, level: out.level === '进阶' ? '进阶' : '入门', by: 'model' };
  } catch (e) {
    return { ...guess, error: String(e.message || e).slice(0, 200) };
  }
}

export function readLabels(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, LABELS_FILE), 'utf8')); } catch { return null; }
}
export function writeLabels(dir, l) {
  fs.writeFileSync(path.join(dir, LABELS_FILE), JSON.stringify({ ...l, at: new Date().toISOString() }, null, 1));
}

/** My skills as catalog entries. path is "mine:<name>" so the library can tell them apart. */
export function mineEntries(root) {
  const out = [];
  let names = [];
  try { names = fs.readdirSync(root); } catch { return out; }
  for (const name of names) {
    const dir = path.join(root, name);
    let md;
    try { md = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'); } catch { continue; }
    const fm = frontmatter(md);
    const l = readLabels(dir);
    out.push({
      id: `mine-${name}`, pack: 'mine', name, target: skillTarget({ target: l?.target || fm['target-agent'], name: fm.name, id: name, title: l?.title }), path: `mine:${name}`, description: String(fm.description || '').slice(0, 600),
      title: l?.title || titleFrom(fm, md, name), blurb: l?.blurb || String(fm.description || '').slice(0, 80),
      labels: l?.labels || guessLabels(`${name} ${md}`), level: l?.level || '入门', installable: true,
      classified: l?.by || 'none', preview: null,
    });
  }
  return out;
}

export function libraryCatalog(base, resources, mineRoot) {
  const motion = mineEntries(path.join(resources, 'motion-skills')).map(s => ({ ...s, id: s.name, pack: 'motion-builtins', target: 'remotion', path: `motion-skills/${s.name}` }));
  return { ...base,
    packs: [{ id: 'mine', title: { zh: '我的', en: 'Mine' } }, ...(motion.length ? [{ id: 'motion-builtins', title: { zh: '内置动画', en: 'Bundled animation' } }] : []), ...base.packs],
    skills: [...(mineRoot ? mineEntries(mineRoot) : []), ...motion, ...base.skills.map(s => ({ ...s, target: skillTarget(s) }))],
  };
}

function uniqueName(root, want) {
  let base = String(want || 'skill').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[-_.]+|-+$/g, '').slice(0, 50) || 'skill';
  if (!NAME_RE.test(base)) base = 'skill';
  let n = base;
  for (let i = 2; fs.existsSync(path.join(root, n)); i++) n = `${base}-${i}`;
  return n;
}

function copyTree(src, dst, depth = 0) {
  if (depth > 6) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(s, d, depth + 1);
    else if (e.isFile() && fs.statSync(s).size <= 8 * 1024 * 1024) fs.copyFileSync(s, d);
  }
}

/**
 * Copy skills found at src into root. src: a skill folder, a folder of skill folders, a .md file,
 * or a .zip. Returns the new folder names.
 */
export function importSkills(src, root) {
  fs.mkdirSync(root, { recursive: true });
  const st = fs.statSync(src);
  const out = [];
  if (st.isDirectory()) {
    if (fs.existsSync(path.join(src, 'SKILL.md'))) {
      const fm = frontmatter(fs.readFileSync(path.join(src, 'SKILL.md'), 'utf8'));
      const name = uniqueName(root, fm.name || path.basename(src));
      copyTree(src, path.join(root, name));
      fs.rmSync(path.join(root, name, LABELS_FILE), { force: true });
      out.push(name);
    } else {
      for (const e of fs.readdirSync(src, { withFileTypes: true })) {
        if (e.isDirectory() && fs.existsSync(path.join(src, e.name, 'SKILL.md'))) out.push(...importSkills(path.join(src, e.name), root));
      }
    }
  } else if (/\.md$/i.test(src)) {
    const md = fs.readFileSync(src, 'utf8');
    const fm = frontmatter(md);
    const name = uniqueName(root, fm.name || path.basename(src, path.extname(src)).replace(/^SKILL$/i, 'skill'));
    fs.mkdirSync(path.join(root, name), { recursive: true });
    fs.writeFileSync(path.join(root, name, 'SKILL.md'), md);
    out.push(name);
  } else if (/\.zip$/i.test(src)) {
    // Skill zips come with or without a wrapper folder; the folder holding SKILL.md names it.
    const buf = fs.readFileSync(src);
    const md = readZipIndex(buf).map((e) => e.name.replace(/\\/g, '/')).filter((n) => /(^|\/)SKILL\.md$/.test(n)).sort((a, b) => a.length - b.length)[0];
    if (!md) throw new Error('压缩包里没有 SKILL.md。');
    const inner = md.includes('/') ? md.split('/')[0] : path.basename(src, '.zip');
    const tmp = path.join(root, `.incoming-${Date.now()}`);
    try {
      const { dir } = installZipBuffer({ buf, name: inner, destRoot: tmp });
      const fm = frontmatter(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'));
      const name = uniqueName(root, fm.name || inner);
      fs.renameSync(dir, path.join(root, name));
      fs.rmSync(path.join(root, name, LABELS_FILE), { force: true });
      out.push(name);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
  if (!out.length) throw new Error('没有找到技能（需要 SKILL.md）。');
  return out;
}
