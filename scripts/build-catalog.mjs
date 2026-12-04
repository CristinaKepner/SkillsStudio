#!/usr/bin/env node
// Build resources/ (the skill library bundled with the app) from the SkillsLab research
// workspace. Runs on the maintainer's machine, where the source folders exist; the output is
// committed. Third-party text is removed on the way in:
//   - verbatim prompts, quotes, transcripts and scripts written by other creators,
//   - work titles, creator handles, profile/avatar links, source media URLs,
//   - internal hosts and local paths.
// What remains is our own analysis: structure, technique labels, paraphrased recipes, stats.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '..', 'resources');
// The research workspace that holds the source skill folders. Set SSLAB_SOURCE_ROOT to
// point at yours; the default assumes it is the directory holding this checkout.
const JZ = process.env.SSLAB_SOURCE_ROOT || path.resolve(HERE, '..', '..');

const SOURCES = [
  { pack: 'craft', title: { zh: '工艺技能（构图 / 镜头 / 光照 / 材质 / 运动 / 时序 / 转场）', en: 'Craft skills (composition, camera, light, material, motion, timing, transitions)' }, dir: `${JZ}/libtv_batch4_analysis/skills/craft`, only: /^craft-/ },
  { pack: 'genre', title: { zh: '题材工作流（旅行 vlog、MV）', en: 'Genre workflows (travel vlog, music video)' }, dir: `${JZ}/libtv_batch4_analysis/skills`, only: /^(travel-vlog|music-video)$/ },
  { pack: 'genre-drafts', title: { zh: '题材技能草稿（13 个聚类）', en: 'Genre skill drafts (13 clusters)' }, dir: `${JZ}/libtv_batch4_analysis/skills/drafts`, only: /./ },
  { pack: 'templates', title: { zh: '模板引擎（短视频模板迁移、叙事短片拉片）', en: 'Template engines (short-form restyle, narrative film breakdown)' }, dir: `${JZ}/higgsfield_replicate/skills`, only: /^(reel-restyle|narrative-film)$/ },
  { pack: 'tools', title: { zh: '工具技能（技能推荐与安装）', en: 'Tool skills (skill advisor)' }, dir: `${JZ}/libtv_batch4_analysis/skills`, only: /^skill-advisor$/ },
];

const DROP_KEYS = new Set([
  'prompt_excerpt', 'quote', 'case', 'case_name', 'node', 'platform', 'author', 'author_handle', 'username',
  'avatar_url', 'source_url', 'local', '_dialogue', 'script', 'scripts_text', 'transcript', 'lyrics', 'display_name',
  'share', 'avatar', 'profile_url', 'creator', 'nickname', 'user_id', 'badge', 'pill_url', 'video_url', 'thumb', 'thumbnail',
]);
const SKIP_EXT = /\.(pyc|jpg|jpeg|png|webp|mp4|mov|gif|zip)$/i;

let stats = { files: 0, droppedKeys: 0, droppedLines: 0, scrubbed: 0 };

function scrubString(s) {
  const before = s;
  s = s
    .replace(/https?:\/\/10\.\d+\.\d+\.\d+(:\d+)?[^\s"')\]]*/g, '')
    .replace(/\/inspire\/[A-Za-z0-9_./-]+/g, '<local>')
    .replace(/https?:\/\/[a-z0-9.-]*mosshub[a-z0-9.-]*[^\s"')\]]*/gi, '<gateway>');
  if (s !== before) stats.scrubbed++;
  return s;
}

function cleanJson(v, ctx) {
  if (Array.isArray(v)) return v.map((x) => cleanJson(x, ctx));
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (DROP_KEYS.has(k)) {
        stats.droppedKeys++;
        continue;
      }
      // Creator prompts live under "prompt" in exemplar and template files; our own prompt
      // files live in prompts/ directories and keep them.
      if ((k === 'prompt' || k === 'text') && !ctx.ownPrompts) {
        stats.droppedKeys++;
        continue;
      }
      if (k === 'url' && typeof x === 'string' && !/^https:\/\/(github\.com|raw\.githubusercontent\.com)\//.test(x)) {
        stats.droppedKeys++;
        continue;
      }
      if (k === 'source' && typeof x === 'string' && x.startsWith('/')) {
        stats.droppedKeys++;
        continue;
      }
      out[k] = cleanJson(x, ctx);
    }
    return out;
  }
  if (typeof v === 'string') return scrubString(v);
  return v;
}

// Exemplar bullet lines in craft SKILL.md files quote creators' prompts and name their works:
//   - 「…」 —— recipe（《work》，event，分位 0.99，video · mixed2video）
function cleanMarkdown(md) {
  const lines = md.split('\n');
  const out = [];
  let removedRun = 0;
  for (const l of lines) {
    if (/^\s*-\s*「.*」\s*——/.test(l) || /^\s*-\s*.*（《.*》，/.test(l)) {
      removedRun++;
      stats.droppedLines++;
      continue;
    }
    if (removedRun) {
      out.push(`- （${removedRun} 条范例：原作者的提示词原文与作品名未随公开版发布；结构化要点见 exemplars.json 的 recipe 字段。 / ${removedRun} exemplar quotes from other creators are omitted in the public build.）`);
      removedRun = 0;
    }
    out.push(l);
  }
  if (removedRun) out.push(`- （${removedRun} 条范例原文未随公开版发布。）`);
  return scrubString(out.join('\n'));
}

function copyTree(src, dst, rel = '') {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === '__pycache__' || e.name === '_src' || e.name === 'node_modules') continue;
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      copyTree(s, d, r);
      continue;
    }
    if (SKIP_EXT.test(e.name)) continue;
    const st = fs.statSync(s);
    if (st.size > 2 * 1024 * 1024) continue;
    stats.files++;
    if (e.name.endsWith('.json')) {
      const ownPrompts = r.split('/').includes('prompts') || /(^|\/)(spec|tasks|styles|catalog)\.json$/.test(r) || r.startsWith('examples/brief');
      try {
        const j = JSON.parse(fs.readFileSync(s, 'utf8'));
        fs.writeFileSync(d, JSON.stringify(cleanJson(j, { ownPrompts }), null, 1));
      } catch {
        fs.writeFileSync(d, scrubString(fs.readFileSync(s, 'utf8')));
      }
    } else if (e.name.endsWith('.md')) {
      fs.writeFileSync(d, cleanMarkdown(fs.readFileSync(s, 'utf8')));
    } else {
      fs.writeFileSync(d, scrubString(fs.readFileSync(s, 'utf8')));
    }
  }
}

function frontmatter(md) {
  const m = md.match(/^---\n([\s\S]*?)\n---/);
  const fm = {};
  if (m) {
    for (const line of m[1].split('\n')) {
      const k = line.match(/^([a-zA-Z_-]+):\s*(.*)$/);
      if (k) fm[k[1]] = k[2].replace(/^["']|["']$/g, '');
    }
  }
  return fm;
}

function countFiles(dir) {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) n += e.isDirectory() ? countFiles(path.join(dir, e.name)) : 1;
  return n;
}

// The 149-entry Director skill catalog becomes one reference skill: an index plus one file
// per axis. Its rules were distilled from public skill repos (rules only, no copied text).
function buildPlaybook(entries) {
  const catalogPath = `${JZ}/SkillsLab/data/catalog.json`;
  if (!fs.existsSync(catalogPath)) return;
  const cat = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const dir = path.join(OUT, 'skills', 'playbook', 'director-playbook');
  fs.mkdirSync(path.join(dir, 'references'), { recursive: true });
  const byAxis = {};
  for (const s of cat.skills) (byAxis[s.axis] ||= []).push(s);
  const axisLines = [];
  for (const [axis, list] of Object.entries(byAxis)) {
    const a = cat.axes[axis] || { zh: axis, en: axis, note: '' };
    axisLines.push(`- **${a.zh} / ${a.en}** (${list.length}) — ${a.note} → \`references/${axis}.md\``);
    const body = [`# ${a.zh} / ${a.en}`, '', a.note, ''];
    for (const s of list) {
      const t = s.title || {};
      body.push(`## ${t.zh || s.id}${t.en ? ` / ${t.en}` : ''}`, '');
      const trig = s.triggers || {};
      if ((trig.zh || []).length || (trig.en || []).length) body.push(`触发 / Triggers: ${[...(trig.zh || []), ...(trig.en || [])].join('、')}`, '');
      const g = s.guidance || {};
      for (const line of g.zh || []) body.push(`- ${scrubString(line)}`);
      if ((g.en || []).length) {
        body.push('');
        for (const line of g.en) body.push(`- ${scrubString(line)}`);
      }
      body.push('');
    }
    fs.writeFileSync(path.join(dir, 'references', `${axis}.md`), body.join('\n'));
  }
  const md = `---
name: director-playbook
description: "AI 视频导演手册：149 条按七个维度（流程骨架、导演方法、视觉风格、题材形式、工种方法、检查门禁、特效模板）组织的生成式影视规则。规划或审查任何 AI 视频（广告、短剧、vlog、MV、解释片）时使用：先按需求选维度，再读对应 references 文件。 A 149-rule playbook for planning and reviewing AI-generated video, organised by workflow, director method, visual style, genre, craft role, QA gate and effect template."
---

# Director playbook / 导演手册

149 条规则，来自 SkillsLab 对 19 个公开技能仓库与内部评测的整理（只借规则，不复制原文）。每个维度至多选一条主规则，叠加通用生产规则。

## 怎么用 / How to use

1. 从用户需求判断题材形式、时长、画幅。
2. 每个维度最多挑一条最贴切的规则（见下方索引），通读其 guidance。
3. 规划镜头与提示词时逐条落实；审片时把检查门禁当作清单。

## 维度索引 / Axes

${axisLines.join('\n')}
`;
  fs.writeFileSync(path.join(dir, 'SKILL.md'), md);
  entries.push({ id: 'director-playbook', pack: 'playbook', name: 'director-playbook', path: 'skills/playbook/director-playbook', description: frontmatter(md).description, files: countFiles(dir) });
}

function main() {
  fs.rmSync(path.join(OUT, 'skills'), { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'skills'), { recursive: true });
  const entries = [];
  const packs = [];
  for (const src of SOURCES) {
    if (!fs.existsSync(src.dir)) {
      console.warn(`skip ${src.pack}: ${src.dir} not found`);
      continue;
    }
    packs.push({ id: src.pack, title: src.title });
    for (const name of fs.readdirSync(src.dir).sort()) {
      if (!src.only.test(name)) continue;
      const sdir = path.join(src.dir, name);
      if (!fs.statSync(sdir).isDirectory()) continue;
      const hasSkill = fs.existsSync(path.join(sdir, 'SKILL.md'));
      const dst = path.join(OUT, 'skills', src.pack, name);
      copyTree(sdir, dst);
      const md = hasSkill ? fs.readFileSync(path.join(dst, 'SKILL.md'), 'utf8') : '';
      const fm = frontmatter(md);
      entries.push({ id: name, pack: src.pack, name: fm.name || name, path: `skills/${src.pack}/${name}`, description: fm.description || '', files: countFiles(dst), installable: hasSkill });
    }
  }
  packs.push({ id: 'playbook', title: { zh: '导演手册（149 条规则）', en: 'Director playbook (149 rules)' } });
  buildPlaybook(entries);
  const catalog = { schema: 'sslab.catalog/1', built: new Date().toISOString().slice(0, 10), packs, skills: entries };
  fs.writeFileSync(path.join(OUT, 'catalog.json'), JSON.stringify(catalog, null, 2));
  console.log(`catalog: ${entries.length} skills in ${packs.length} packs; files ${stats.files}, dropped keys ${stats.droppedKeys}, dropped quote lines ${stats.droppedLines}, scrubbed strings ${stats.scrubbed}`);
}

main();
