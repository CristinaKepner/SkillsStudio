#!/usr/bin/env node
// Distil one skill per group of batch-reverse results (grouped by manifest meta.dataset).
//   node scripts/batch-distill.mjs --runs <runs dir> --manifest <manifest.jsonl> --out <dir>
import fs from 'node:fs';
import path from 'node:path';
import { makeClient } from '../src/main/llm.mjs';
import { distillSkill, writeSkillFolder } from '../src/main/distill/distill.mjs';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, arr) => (x.startsWith('--') ? [...a, [x.slice(2), arr[i + 1]]] : a), []));
const read = (f) => fs.readFileSync(f, 'utf8').trim();
const client = makeClient({ apiKey: read(process.env.SKILLSLAB_API_KEY_FILE), baseURL: process.env.SKILLSLAB_BASE_URL || '' });
const items = read(args.manifest).split('\n').map((l) => JSON.parse(l));
const NOTES = {
  'higgsfield-presets': '从这批爆款竖屏短视频里归纳一个可复用的「爆款短视频包装」技能：钩子、结构、字幕与图形层、口播节奏。只写可迁移的做法。',
  'higgsfield-films': '从这批 AI 叙事短片最出彩的段落里归纳一个「AI 叙事短片镜头语言」技能：叙事结构、视角、母题、转场与声音。只写可迁移的做法。',
  libtv: '从这批 AI 视频赛事高分作品里归纳一个「赛事级 AI 短片」技能：选题、视觉一致性、镜头调度、转场与节奏。只写可迁移的做法。',
};
fs.mkdirSync(args.out, { recursive: true });
const groups = {};
for (const it of items) {
  const card = path.join(args.runs, it.id, 'card.json');
  if (!fs.existsSync(card)) continue;
  (groups[it.meta.dataset] ||= []).push({ card: JSON.parse(fs.readFileSync(card, 'utf8')), source: {}, review: { rating: null, notes: '' } });
}
await Promise.all(Object.entries(groups).filter(([g]) => !args.only || args.only.split(',').includes(g)).map(async ([g, cards]) => {
  try {
    const { skill, model } = await distillSkill({ client, model: 'claude-opus-5-5', cards, userNote: NOTES[g] || '', language: 'Chinese', effort: 'high' });
    const dir = writeSkillFolder({ root: args.out, skill, cards, model });
    console.log(`✓ ${g}: ${skill.name} (${cards.length} cards) → ${dir}`);
  } catch (e) {
    console.log(`✕ ${g}: ${e.message.slice(0, 300)}`);
  }
}));
