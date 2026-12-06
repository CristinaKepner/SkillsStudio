#!/usr/bin/env node
// Stage 3 — distil: group all reverse-engineered cards into technique clusters and distil one
// installable skill per cluster with the app's own distiller.
//
//   node scripts/library/distill-clusters.mjs [--model gpt-6.1-sol] [--min 4] [--max-clusters 24]
//
// Clustering is done by the model over a compact digest of every card (title, one-liner,
// technique names, format), so clusters follow transferable technique, not source dataset.
// Output: distilled/<skill>/ (SKILL.md, references/, provenance.json) and distilled/_clusters.json.
import fs from 'node:fs';
import path from 'node:path';
import { DIRS, args, pool, readJson, writeJson, mossKeys, MOSS_BASE } from './config.mjs';
import { makeClient } from '../../src/main/llm.mjs';
import { distillSkill, writeSkillFolder } from '../../src/main/distill/distill.mjs';
import { chatJSON, keyFor } from './moss.mjs';

const A = args();
const MODEL = A.model || 'gpt-6.1-sol';
const MIN = Number(A.min || 4);
process.env.SSLAB_MOSS_SESSION ||= 'sslab-library-distill';

const cards = [];
for (const id of fs.readdirSync(DIRS.runs).sort()) {
  const c = readJson(path.join(DIRS.runs, id, 'card.json'));
  if (c && c.techniques) cards.push({ id, card: c });
}
console.log(`${cards.length} cards`);

const clustersFile = path.join(DIRS.distilled, '_clusters.json');
let clusters = readJson(clustersFile);
if (!clusters || A.recluster) {
  const digest = cards.map(({ id, card }) => ({ id, t: card.title, o: String(card.one_line).slice(0, 120), f: `${card.format?.aspect} ${card.format?.duration_s}s ${card.format?.shot_count}镜`, k: (card.techniques || []).slice(0, 5).map((x) => x.name) }));
  const { json } = await chatJSON({
    model: MODEL,
    maxTokens: 16000,
    system: 'You organise a library of reverse-engineered AI-video template cards into clusters that each teach ONE transferable video-generation technique family (e.g. "hook-first vertical packaging", "single-motif narrative transitions", "speed-ramp action choreography", "product macro reveal", "beat-synced outfit montage"). A card may belong to at most two clusters. Every cluster needs at least ' + MIN + ' cards. Prefer 14–24 clusters. Names and descriptions in Chinese.',
    user: `Cards:\n${JSON.stringify(digest)}\n\nReply JSON {"clusters":[{"key":"kebab-ascii","name":"中文名","technique":"one sentence: what a creator learns","note":"instruction for the distiller: what to generalise, what to ignore","members":["card id", …]}]}`,
  });
  clusters = (json.clusters || []).map((c) => ({ ...c, members: (c.members || []).filter((m) => cards.find((x) => x.id === m)) })).filter((c) => c.members.length >= MIN);
  writeJson(clustersFile, clusters);
}
console.log(`${clusters.length} clusters: ${clusters.map((c) => `${c.name}(${c.members.length})`).join(', ')}`);

const client = makeClient({ provider: 'gateway', apiKey: await keyFor(MODEL), baseURL: MOSS_BASE });
const res = await pool(clusters, Number(A.concurrency || 4), async (c) => {
  const marker = path.join(DIRS.distilled, '_done', `${c.key}.json`);
  if (fs.existsSync(marker)) return readJson(marker);
  const members = c.members.map((m) => ({ card: cards.find((x) => x.id === m).card, source: {}, review: { rating: null, notes: '' } }));
  const userNote = `${c.technique}\n${c.note || ''}\n这是从 ${members.length} 条参考视频里归纳的「${c.name}」技能：只写可迁移的做法（结构、镜头、运镜、光效、声音与 BGM、生成管线、提示词模板、验收清单），不要写任何单条视频的具体内容和作者信息。`;
  const { skill, model } = await distillSkill({ client, model: MODEL, cards: members, userNote, language: 'Chinese', effort: 'high', maxTokens: 20000 });
  const dir = writeSkillFolder({ root: DIRS.distilled, skill, cards: members, model });
  const out = { key: c.key, name: skill.name, dir, members: c.members.length };
  writeJson(marker, out);
  console.log(`✓ ${c.name} → ${skill.name} (${members.length} cards)`);
  return out;
});
const bad = res.filter((r) => !r.ok);
console.log(`distilled ${res.length - bad.length}/${res.length}${bad.length ? ' — ' + bad[0].error : ''}`);
