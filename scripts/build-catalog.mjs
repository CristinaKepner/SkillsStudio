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
import { spawnSync } from 'node:child_process';
import { TAXONOMY, STAGE_ZH } from './library/taxonomy.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '..', 'resources');
// The research workspace that holds the source skill folders. Set SSLAB_SOURCE_ROOT to
// point at yours; the default assumes it is the directory holding this checkout.
const JZ = process.env.SSLAB_SOURCE_ROOT || path.resolve(HERE, '..', '..');

const SOURCES = [
  { pack: 'craft', title: { zh: '工艺技能（构图 / 镜头 / 光照 / 材质 / 运动 / 时序 / 转场）', en: 'Craft skills (composition, camera, light, material, motion, timing, transitions)' }, dir: `${JZ}/libtv_batch4_analysis/skills/craft`, only: /^craft-/ },
  { pack: 'genre', title: { zh: '题材工作流（旅行 vlog、MV）', en: 'Genre workflows (travel vlog, music video)' }, dir: `${JZ}/libtv_batch4_analysis/skills`, only: /^(travel-vlog|music-video)$/ },
  { pack: 'genre-drafts', title: { zh: '题材技能草稿（13 个聚类）', en: 'Genre skill drafts (13 clusters)' }, dir: `${JZ}/libtv_batch4_analysis/skills/drafts`, only: /./ },
  { pack: 'templates', title: { zh: '模板引擎（短视频模板迁移、叙事短片拉片）', en: 'Template engines (short-form restyle, narrative film breakdown)' }, dir: `${process.env.SSLAB_HF_DIR || `${JZ}/higgsfield_replicate`}/skills`, only: /^(reel-restyle|narrative-film)$/ },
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


// Every Director catalog entry also becomes its own small skill, so the library can install
// exactly the one a project needs (the playbook above bundles them all as references).
const AXIS_ZH = { workflow: '流程骨架', director: '导演方法', visual: '视觉风格', genre: '题材形式', role: '工种方法', qa: '检查门禁', effect: '特效模板' };
function buildDirectorSkills(entries) {
  const catalogPath = `${JZ}/SkillsLab/data/catalog.json`;
  if (!fs.existsSync(catalogPath)) return 0;
  const cat = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const used = new Set();
  let n = 0;
  for (const s of cat.skills) {
    let name = String(s.id).replace(/^flova-\d+-/, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    if (!name || used.has(name)) name = String(s.id).toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 60);
    used.add(name);
    const t = s.title || {};
    const g = s.guidance || {};
    const trig = s.triggers || {};
    const tz = (trig.zh || []).slice(0, 10);
    const te = (trig.en || []).slice(0, 10);
    const first = scrubString((g.zh || g.en || [''])[0] || '').replace(/\s+/g, ' ').slice(0, 220);
    const desc = `${t.zh || name}${t.en ? ` / ${t.en}` : ''}（${AXIS_ZH[s.axis] || s.axis}）：${first}${tz.length || te.length ? ` 当用户提到${[...tz, ...te].join('、')}时使用。` : ''}`;
    const lines = [
      '---',
      `name: ${name}`,
      `description: ${JSON.stringify(desc.slice(0, 900))}`,
      '---',
      '',
      `# ${t.zh || name}${t.en ? ` · ${t.en}` : ''}`,
      '',
      `维度：${AXIS_ZH[s.axis] || s.axis} · 价值：${s.value || '—'} · 适用输入：${(s.input || []).join('、') || '任意'}`,
      '',
    ];
    if (s.styleAnchor) lines.push('## 风格锚点', '', scrubString(s.styleAnchor.zh || ''), '', scrubString(s.styleAnchor.en || ''), '');
    if ((g.zh || []).length) lines.push('## 做法', '', ...g.zh.map((x) => `- ${scrubString(x)}`), '');
    if ((g.en || []).length) lines.push('## Guidance', '', ...g.en.map((x) => `- ${scrubString(x)}`), '');
    if (s.canvas && s.canvas.pattern) lines.push('## 节点配方', '', '```text', scrubString(s.canvas.pattern), '```', '');
    if (tz.length || te.length) lines.push('## 触发词', '', [...tz, ...te].join(' · '), '');
    const src = s.source || {};
    lines.push('## 来源', '', `${src.kind === 'project-skill' ? '项目技能' : src.kind === 'external' ? '外部技能仓库（只借规则，不复制原文）' : '技能目录'}${src.license ? ` · 许可：${src.license}` : ''}。由 SkillsLab 导出，规则经过整理。`, '');
    const dir = path.join(OUT, 'skills', 'director', name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'SKILL.md'), lines.join('\n'));
    entries.push({ id: name, pack: 'director', name, path: `skills/director/${name}`, description: desc.slice(0, 600), files: 1, installable: true, axis: s.axis });
    n++;
  }
  return n;
}


// Batch reverse-engineering results (scripts/batch-reverse.mjs) become a "reverse examples" pack:
// one draft skill per reference video, with its template card. No media is copied.
// Skills distilled from those batches (scripts/batch-distill.mjs) become a "distilled" pack.
const DATASET_ZH = { 'higgsfield-presets': '爆款短视频', 'higgsfield-films': 'AI 叙事短片', libtv: '赛事作品', atlas: 'Seedance 示例视频', youmind: '社区 Seedance 视频' };
// The skill-library workspace (scripts/library/*): reverse runs, open-source skills, distilled
// skills, labels and previews. SSLAB_BATCH_DIR still works for an older batch folder.
const LIBRARY = process.env.SSLAB_LIBRARY_DIR || path.resolve(HERE, '..', '..', 'skillslab_library');
function buildFromBatch(entries, packs) {
  const dir = process.env.SSLAB_BATCH_DIR || LIBRARY;
  if (!dir || !fs.existsSync(dir)) return;
  const runs = path.join(dir, 'runs');
  const used = new Set();
  let n = 0;
  if (fs.existsSync(runs)) {
    for (const id of fs.readdirSync(runs).sort()) {
      const cardPath = path.join(runs, id, 'card.json');
      const draftPath = path.join(runs, id, 'SKILL.draft.md');
      if (!fs.existsSync(cardPath) || !fs.existsSync(draftPath)) continue;
      const card = cleanJson(JSON.parse(fs.readFileSync(cardPath, 'utf8')), { ownPrompts: true });
      let item = {};
      try { item = JSON.parse(fs.readFileSync(path.join(runs, id, 'item.json'), 'utf8')); } catch {}
      const ds = (item.meta && item.meta.dataset) || 'reference';
      let name = String(card.skill_draft && card.skill_draft.name || id).toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 56);
      while (used.has(name)) name += '-2';
      used.add(name);
      const out = path.join(OUT, 'skills', 'references', name);
      fs.mkdirSync(out, { recursive: true });
      const md = fs.readFileSync(draftPath, 'utf8').replace(/^name: .*$/m, `name: ${name}`);
      const lic = item.meta && item.meta.license ? `\n\n## 来源\n\n逆向自一条${DATASET_ZH[ds] || '参考视频'}${/CC BY/.test(item.meta.license) ? `（素材许可：${item.meta.license}）` : ''}。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。\n` : '';
      fs.writeFileSync(path.join(out, 'SKILL.md'), cleanMarkdown(md) + lic);
      fs.writeFileSync(path.join(out, 'card.json'), JSON.stringify(card, null, 1));
      entries.push({ id: name, pack: 'references', name, path: `skills/references/${name}`, description: `${card.title}（逆向自一条${DATASET_ZH[ds] || '参考视频'}）：${card.one_line || ''}`.slice(0, 600), files: 2, installable: true, dataset: ds });
      n++;
    }
  }
  if (n) packs.push({ id: 'references', title: { zh: `逆向样例（${n} 条）`, en: `Reverse-engineered examples (${n})` } });
  const distilled = path.join(dir, 'distilled');
  let m = 0;
  if (fs.existsSync(distilled)) {
    for (const name of fs.readdirSync(distilled).sort()) {
      const src = path.join(distilled, name);
      if (!fs.existsSync(path.join(src, 'SKILL.md'))) continue;
      copyTree(src, path.join(OUT, 'skills', 'distilled', name));
      const fm = frontmatter(fs.readFileSync(path.join(src, 'SKILL.md'), 'utf8'));
      entries.push({ id: name, pack: 'distilled', name, path: `skills/distilled/${name}`, description: fm.description || '', files: countFiles(path.join(OUT, 'skills', 'distilled', name)), installable: true });
      m++;
    }
  }
  if (m) packs.push({ id: 'distilled', title: { zh: `批量蒸馏（${m} 个）`, en: `Distilled from batches (${m})` } });
}

// Open-source techniques (scripts/library/oss-extract.mjs): our rewrites of permissively licensed
// prompting guides. Each SKILL.md already carries its repo and license; THIRD_PARTY.md lists them.
function buildOss(entries, packs) {
  const dir = path.join(LIBRARY, 'oss');
  if (!fs.existsSync(dir)) return;
  const repos = new Map();
  let n = 0;
  for (const name of fs.readdirSync(dir).sort()) {
    const src = path.join(dir, name);
    if (name.startsWith('_') || !fs.existsSync(path.join(src, 'SKILL.md'))) continue;
    const dst = path.join(OUT, 'skills', 'oss', name);
    fs.mkdirSync(dst, { recursive: true });
    fs.writeFileSync(path.join(dst, 'SKILL.md'), scrubString(fs.readFileSync(path.join(src, 'SKILL.md'), 'utf8')));
    let meta = {};
    try { meta = JSON.parse(fs.readFileSync(path.join(src, 'skill.json'), 'utf8')); } catch {}
    for (const p of meta.provenance || []) repos.set(p.repo, p.license);
    const fm = frontmatter(fs.readFileSync(path.join(dst, 'SKILL.md'), 'utf8'));
    entries.push({ id: `oss-${name}`, pack: 'oss', name, path: `skills/oss/${name}`, description: fm.description || '', files: 1, installable: true, kind: meta.kind || null, sources: (meta.provenance || []).map((p) => p.repo) });
    n++;
  }
  if (!n) return;
  packs.push({ id: 'oss', title: { zh: `开源技法（${n} 个）`, en: `Open-source techniques (${n})` } });
  const lines = ['# Third-party sources of the open-source techniques pack', '', 'Each skill in skills/oss is our own rewrite of a technique described in one of these repositories; no prompt text is copied. Attribution as their licenses require:', ''];
  for (const [repo, lic] of [...repos].sort()) lines.push(`- https://github.com/${repo} — ${lic}`);
  fs.writeFileSync(path.join(OUT, 'skills', 'oss', 'THIRD_PARTY.md'), lines.join('\n') + '\n');
}

// Labels (scripts/library/classify.mjs) and previews (scripts/library/previews.mjs) are keyed by
// entry id. Previews are copied as small files: previews/<id>.jpg and previews/<id>.mp4, plus a
// 400 px WebP thumbnail, thumbs/<id>.webp. The installers carry only the thumbnails; the app
// fetches full stills and clips from the preview address (see servePreview in main.mjs).
const FFMPEG = process.env.SSLAB_FFMPEG || 'ffmpeg';
function thumb(src, dst) {
  if (fs.existsSync(dst) && fs.statSync(dst).mtimeMs >= fs.statSync(src).mtimeMs) return true;
  const r = spawnSync(FFMPEG, ['-v', 'error', '-y', '-i', src, '-vf', "scale='if(gte(iw,ih),min(400,iw),-2)':'if(gte(iw,ih),-2,min(400,ih))'", '-c:v', 'libwebp', '-quality', '60', dst]);
  return r.status === 0 && fs.existsSync(dst);
}
function attachLabelsAndPreviews(entries) {
  let labels = {};
  try { labels = JSON.parse(fs.readFileSync(path.join(LIBRARY, 'labels', 'labels.json'), 'utf8')); } catch {}
  const pdir = path.join(OUT, 'previews');
  fs.rmSync(pdir, { recursive: true, force: true });
  fs.mkdirSync(pdir, { recursive: true });
  const tdir = path.join(OUT, 'thumbs');
  fs.mkdirSync(tdir, { recursive: true });
  const keep = new Set();
  const n = { images: 0, videos: 0, labelled: 0 };
  for (const e of entries) {
    const l = labels[e.id];
    if (l) {
      Object.assign(e, { title: l.title, blurb: l.blurb, labels: l.labels, level: l.level });
      n.labelled++;
    }
    const src = path.join(LIBRARY, 'previews', e.id);
    const safe = e.id.replace(/[^a-z0-9_-]/gi, '_');
    const preview = {};
    if (fs.existsSync(path.join(src, 'poster.jpg'))) {
      fs.copyFileSync(path.join(src, 'poster.jpg'), path.join(pdir, `${safe}.jpg`));
      preview.image = `previews/${safe}.jpg`;
      if (thumb(path.join(src, 'poster.jpg'), path.join(tdir, `${safe}.webp`))) { preview.thumb = `thumbs/${safe}.webp`; keep.add(`${safe}.webp`); }
      n.images++;
    }
    if (fs.existsSync(path.join(src, 'preview.mp4'))) {
      fs.copyFileSync(path.join(src, 'preview.mp4'), path.join(pdir, `${safe}.mp4`));
      preview.video = `previews/${safe}.mp4`;
      n.videos++;
    }
    try {
      const spec = JSON.parse(fs.readFileSync(path.join(src, 'spec.json'), 'utf8'));
      preview.ratio = spec.ratio;
      preview.generated = true;
    } catch {}
    if (preview.image) e.preview = preview;
  }
  for (const f of fs.readdirSync(tdir)) if (!keep.has(f)) fs.rmSync(path.join(tdir, f));
  n.thumbs = keep.size;
  return n;
}

// Character looks pulled from the reference cards (scripts/library/extract-cast.mjs), for the Lab's
// Cast station: resources/cast.json, each tied to the reference video it came from. Thin
// descriptions (no concrete look) are left out.
function writeCast(entries) {
  const src = path.join(LIBRARY, 'cast', 'archetypes.json');
  let data = {};
  try { data = JSON.parse(fs.readFileSync(src, 'utf8')); } catch { return 0; }
  const byId = new Map(entries.map((e) => [e.id, e]));
  const items = [];
  for (const [id, chars] of Object.entries(data)) {
    const e = byId.get(id);
    if (!e) continue;
    chars.forEach((c, i) => {
      if (String(c.identity || '').length < 10 || /[甲乙丙丁]$/.test(c.archetype) && String(c.identity).length < 16) return;
      items.push({ key: `${id}#${i}`, source: id, title: e.title || e.name, thumb: e.preview?.thumb || null, archetype: c.archetype, identity: c.identity, wardrobe: c.wardrobe, medium: c.medium, acting: c.acting, genres: c.genres || [] });
    });
  }
  fs.writeFileSync(path.join(OUT, 'cast.json'), JSON.stringify({ schema: 'sslab.cast/1', items }));
  return items.length;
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
  buildFromBatch(entries, packs);
  buildOss(entries, packs);
  const nd = buildDirectorSkills(entries);
  if (nd) packs.push({ id: 'director', title: { zh: `导演技能（${nd} 条，可单独安装）`, en: `Director skills (${nd}, install one at a time)` } });
  const np = attachLabelsAndPreviews(entries);
  const catalog = { schema: 'sslab.catalog/2', built: new Date().toISOString().slice(0, 10), packs, taxonomy: TAXONOMY, stageNames: STAGE_ZH, skills: entries };
  const nc = writeCast(entries);
  console.log(`cast: ${nc} character looks`);
  console.log(`previews: ${np.images} stills, ${np.videos} videos, ${np.thumbs} thumbs; labels: ${np.labelled}/${entries.length}`);
  fs.writeFileSync(path.join(OUT, 'catalog.json'), JSON.stringify(catalog, null, 2));
  console.log(`catalog: ${entries.length} skills in ${packs.length} packs; files ${stats.files}, dropped keys ${stats.droppedKeys}, dropped quote lines ${stats.droppedLines}, scrubbed strings ${stats.scrubbed}`);
}

main();
