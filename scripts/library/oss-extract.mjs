#!/usr/bin/env node
// Stage 2b — open-source techniques: read permissively licensed video-prompting repos and
// rewrite each reusable technique as one of our own skills.
//
//   node scripts/library/oss-extract.mjs [--model claude-opus-5-5] [--concurrency 6]
//
// Rules (same policy as build-catalog.mjs): rules and structure only, in our own words; no
// verbatim prompts, no creator names; every skill keeps its repo, license and file list in
// provenance so NOTICE.md can attribute it. Output: oss/<name>/{SKILL.md, skill.json}.
import fs from 'node:fs';
import path from 'node:path';
import { DIRS, args, pool, writeJson, readJson } from './config.mjs';
import { chatJSON } from './moss.mjs';

const A = args();
const MODEL = A.model || 'claude-opus-5-5';
const CHUNK = 60000;

const REPOS = [
  { dir: 'jnMetaCode_ai-shortfilm-prompts', repo: 'jnMetaCode/ai-shortfilm-prompts', license: 'MIT', globs: [/^templates\/.*\.zh\.md$/, /^[^/]+\.zh\.md$/, /^skills\/.*\.md$/] },
  { dir: 'dexhunter_seedance2-skill', repo: 'dexhunter/seedance2-skill', license: 'MIT', globs: [/^zh\/SKILL\.md$/] },
  { dir: 'AtlasCloudAI_awesome-seedance-2.5-prompts-skills', repo: 'AtlasCloudAI/awesome-seedance-2.5-prompts-skills', license: 'CC BY 4.0', globs: [/^skills\/.*\.md$/] },
  { dir: 'geekjourneyx_awesome-ai-video-prompts', repo: 'geekjourneyx/awesome-ai-video-prompts', license: 'MIT', globs: [/^docs\/.*\.md$/] },
  { dir: 'osidemedia_higgsfield-ai-prompt-skill', repo: 'osidemedia/higgsfield-ai-prompt-skill', license: 'MIT', globs: [/^skills\/.*\.md$/] },
];

const SYSTEM = `You turn open-source AI-video prompting guides into a library of small, installable agent skills for a video-generation studio.
Each skill is ONE reusable technique that changes what a generated video looks or sounds like: a camera move, a transition, a lighting setup, a structure/beat template for a genre, a sound/BGM/SFX approach, a VFX effect, a character-consistency or multi-shot method, a prompt structure for a model.
Write everything in Simplified Chinese (keep standard English film terms in parentheses). Use your own words: never copy a prompt or a sentence from the source; describe the method so an agent can apply it to any subject. No creator names, no brand names, no URLs.
Skip anything that is not a video technique (marketing, installation, account setup, pricing, tool UI). Skip techniques that only work in one proprietary app unless the idea transfers to Seedance-class models.`;

const SCHEMA_HINT = `Reply with one JSON object: {"skills":[{
 "name": "kebab-case ascii, ≤40 chars, names the technique",
 "title_zh": "short Chinese name", "title_en": "short English name",
 "kind": "camera|transition|lighting|structure|sound|vfx|consistency|prompting|style|acting",
 "summary": "1–2 sentences: what it produces and why it works",
 "when": ["user phrases / situations that should trigger it"],
 "steps": ["concrete steps the agent follows when planning or prompting"],
 "prompt_template": "a generation prompt template IN YOUR OWN WORDS with {placeholders}; describe observable things; include camera, light and sound slots",
 "camera": "camera / lens guidance or \\"—\\"", "lighting": "lighting guidance or \\"—\\"", "sound": "dialogue / SFX / BGM guidance or \\"—\\"",
 "duration_s": 5, "ratio": "16:9|9:16|1:1|any",
 "qa": ["checks that tell whether a generated clip shows the technique"],
 "pitfalls": ["common failure and the fix"],
 "tags": {"use": ["广告|短剧|MV|Vlog|叙事短片|社媒爆款|产品|教程|纪录|游戏|动画"], "craft": ["镜头|构图|光照|运动|转场|节奏|声音|字幕图形|特效|一致性"], "look": ["写实电影|动漫|3D|手绘|复古|赛博|水墨|定格"], "pipe": ["文生视频|图生视频|首尾帧|多参考|视频参考|逐镜关键帧|音频驱动"]},
 "source_files": ["paths of the source files this came from"]
}]}
Return 3–25 skills per chunk; quality over quantity; no near-duplicates inside one reply.`;

function listFiles(root, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listFiles(root, r));
    else out.push(r);
  }
  return out;
}

function chunks(repo) {
  const root = path.join(DIRS.external, repo.dir);
  const files = listFiles(root).filter((f) => repo.globs.some((g) => g.test(f))).sort();
  const out = [];
  let cur = { files: [], text: '' };
  for (const f of files) {
    let t = fs.readFileSync(path.join(root, f), 'utf8').replace(/https?:\/\/\S+/g, '').replace(/\n{3,}/g, '\n\n');
    if (t.length > CHUNK) t = t.slice(0, CHUNK);
    if (cur.text.length + t.length > CHUNK && cur.files.length) { out.push(cur); cur = { files: [], text: '' }; }
    cur.files.push(f);
    cur.text += `\n\n===== FILE: ${f} =====\n${t}`;
  }
  if (cur.files.length) out.push(cur);
  return out.map((c, i) => ({ ...c, repo, id: `${repo.dir}#${i}` }));
}

const cacheDir = path.join(DIRS.oss, '_chunks');
fs.mkdirSync(cacheDir, { recursive: true });
const all = REPOS.flatMap(chunks);
console.log(`${all.length} chunks from ${REPOS.length} repos`);
const res = await pool(all, Number(A.concurrency || 6), async (c) => {
  const f = path.join(cacheDir, c.id.replace(/[^a-z0-9_.-]/gi, '_') + '.json');
  const cached = readJson(f);
  if (cached) return cached;
  const { json, usage } = await chatJSON({ model: MODEL, system: SYSTEM, user: `${SCHEMA_HINT}\n\nSource repository: ${c.repo.repo} (${c.repo.license}).\n${c.text}`, maxTokens: 32000 });
  const out = { chunk: c.id, repo: c.repo.repo, license: c.repo.license, files: c.files, skills: json.skills || [], usage };
  writeJson(f, out);
  console.log(`✓ ${c.id}: ${out.skills.length} skills`);
  return out;
});
const failed = res.filter((r) => !r.ok);
if (failed.length) console.log(`${failed.length} chunks failed:`, failed.map((r) => r.error).slice(0, 3));

// Merge: one skill per name; on a name clash keep the richer one and merge provenance.
const byName = new Map();
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
for (const r of res.filter((x) => x.ok).map((x) => x.value)) {
  for (const s of r.skills) {
    const name = norm(s.name || s.title_en);
    if (!name || !s.steps?.length) continue;
    const prov = { repo: r.repo, license: r.license, files: s.source_files?.length ? s.source_files : r.files };
    const prev = byName.get(name);
    const size = (x) => JSON.stringify(x).length;
    if (!prev) byName.set(name, { ...s, name, provenance: [prov] });
    else {
      const keep = size(s) > size(prev) ? { ...s, name } : prev;
      keep.provenance = [...(prev.provenance || []), prov];
      byName.set(name, keep);
    }
  }
}

function skillMd(s) {
  const L = (xs) => (xs || []).map((x) => `- ${x}`).join('\n');
  const desc = `${s.title_zh} / ${s.title_en}：${s.summary} 当用户提到${(s.when || []).slice(0, 8).join('、')}时使用。`.replace(/\s+/g, ' ').slice(0, 900);
  return `---
name: ${s.name}
description: ${JSON.stringify(desc)}
---

# ${s.title_zh} · ${s.title_en}

${s.summary}

## 什么时候用

${L(s.when)}

## 做法

${(s.steps || []).map((x, i) => `${i + 1}. ${x}`).join('\n')}

## 提示词模板

\`\`\`text
${s.prompt_template}
\`\`\`

## 镜头 · 光 · 声音

- 镜头：${s.camera}
- 光效：${s.lighting}
- 声音：${s.sound}
- 建议时长与画幅：${s.duration_s || 5} 秒 · ${s.ratio || 'any'}

## 验收清单

${L(s.qa)}

## 常见坑

${L(s.pitfalls)}

## 来源

${(s.provenance || []).map((p) => `- ${p.repo}（${p.license}）：${(p.files || []).slice(0, 4).join('、')}`).join('\n')}

按上述许可改写，只保留方法，不含原文提示词。
`;
}

let n = 0;
for (const s of byName.values()) {
  const dir = path.join(DIRS.oss, s.name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), skillMd(s));
  writeJson(path.join(dir, 'skill.json'), s);
  n++;
}
console.log(`oss: ${n} skills written to ${DIRS.oss}`);
