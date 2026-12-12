import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

import { guessLabels, importSkills, mineEntries, classifySkill, frontmatter, writeLabels, readLabels } from '../src/main/lab/mine.mjs';
import { Persona, similar, weight } from '../src/main/lab/persona.mjs';
import { insights, recommend } from '../src/main/lab/recommend.mjs';
import { planDetails } from '../src/main/lab/ipc.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sslab-'));

// A minimal stored (method 0) zip writer, enough for import tests.
function zip(files) {
  const parts = [];
  const central = [];
  let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const nm = Buffer.from(name);
    const crc = zlib.crc32 ? zlib.crc32(data) : 0;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nm.length, 26);
    parts.push(lh, nm, data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    central.push(ch, nm);
    off += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

const MD = (name, desc) => `---\nname: ${name}\ndescription: ${desc}\n---\n\n# ${name}\n\nBody.`;

test('offline guess files a skill into the vocabulary and always gives a station', () => {
  const l = guessLabels('Slow dolly push-in with warm tungsten lighting for a product commercial');
  assert.ok(l.craft.includes('运镜'));
  assert.ok(l.craft.includes('光效'));
  assert.ok(l.use.includes('广告') || l.use.includes('产品展示'));
  assert.ok(l.stage.includes('camera'));
  assert.deepEqual(guessLabels('').stage, ['director']);
});

test('import takes a folder, a bare SKILL.md and a wrapped zip, without clobbering names', async () => {
  const root = tmp();
  const src = tmp();
  fs.mkdirSync(path.join(src, 'a'));
  fs.writeFileSync(path.join(src, 'a', 'SKILL.md'), MD('neon-rain', '雨夜霓虹光：湿地面反光'));
  fs.writeFileSync(path.join(src, 'b.md'), MD('hook-3s', '三秒钩子开场'));
  fs.writeFileSync(path.join(src, 'c.zip'), zip({ 'wrapped/SKILL.md': MD('handheld', 'Handheld breathing camera'), 'wrapped/notes.md': 'x' }));
  assert.deepEqual(importSkills(path.join(src, 'a'), root), ['neon-rain']);
  assert.deepEqual(importSkills(path.join(src, 'a'), root), ['neon-rain-2']);
  assert.deepEqual(importSkills(path.join(src, 'b.md'), root), ['hook-3s']);
  assert.deepEqual(importSkills(path.join(src, 'c.zip'), root), ['handheld']);
  assert.ok(fs.existsSync(path.join(root, 'handheld', 'notes.md')));
  assert.throws(() => importSkills(tmp(), root), /SKILL\.md/);
  const entries = mineEntries(root);
  assert.equal(entries.length, 4);
  const e = entries.find((x) => x.name === 'handheld');
  assert.equal(e.path, 'mine:handheld');
  assert.equal(e.pack, 'mine');
  assert.ok(e.labels.stage.includes('camera'));
  // Saved labels win over the guess.
  writeLabels(path.join(root, 'handheld'), { title: '手持呼吸感', blurb: '', labels: { stage: ['camera'], craft: ['运镜'] }, by: 'user' });
  assert.equal(mineEntries(root).find((x) => x.name === 'handheld').title, '手持呼吸感');
  assert.equal(readLabels(path.join(root, 'handheld')).by, 'user');
  // Without a model the classifier falls back to the guess.
  const c = await classifySkill({ client: null, model: 'x', name: 'neon-rain', md: MD('neon-rain', 'neon lighting') });
  assert.equal(c.by, 'guess');
  assert.equal(frontmatter(MD('x', 'y')).name, 'x');
});

test('the personal agent promotes what repeats across experiments, decays, and forgets for good', () => {
  const ws = tmp();
  const per = new Persona(ws);
  per.note('ledger', { text: '不要字幕', project: 'p1' });
  assert.equal(per.view().taste.length, 0, 'one mention is only an observation');
  per.note('ledger', { text: '不要加字幕', project: 'p1' });
  assert.equal(per.view().taste.length, 0, 'same experiment does not count twice');
  per.note('ledger', { text: '画面里不要字幕', project: 'p2' });
  const v = per.view();
  assert.equal(v.taste.length, 1);
  assert.ok(v.taste[0].n >= 2);
  per.note('ledger', { text: '不要字幕', project: 'p3' });
  assert.equal(per.view().taste[0].n, v.taste[0].n + 1);
  per.note('skill', { id: 'craft-push', title: '慢推', project: 'p1' });
  per.note('skill', { id: 'craft-push', title: '慢推', project: 'p2' });
  const d = per.digest({ skills: [{ id: 'craft-push', title: '慢推到特写' }] });
  assert.match(d, /字幕/);
  assert.match(d, /慢推到特写/);
  // forget sticks: the same thing seen again is not learned again
  per.forget(per.view().taste[0].id);
  per.note('ledger', { text: '不要字幕', project: 'p4' });
  per.note('ledger', { text: '不要字幕', project: 'p5' });
  assert.equal(per.view().taste.length, 0);
  // off means off
  per.setEnabled(false);
  per.note('skill', { id: 'x', project: 'p1' });
  assert.equal(per.digest(), '');
  // decay: an item last seen 60 days ago weighs a quarter
  const old = { n: 4, last: new Date(Date.now() - 60 * 864e5).toISOString() };
  assert.ok(Math.abs(weight(old) - 1) < 0.05);
  assert.ok(similar('偏暖色调', '暖色调') > 0.6);
});

test('reflection rewrites memory from observations and keeps counts', async () => {
  const ws = tmp();
  const per = new Persona(ws);
  for (const p of ['a', 'b', 'c']) per.note('ledger', { text: '偏暖色，低饱和', project: p });
  per.note('qa', { shot: 3, score: 2, issues: ['人物脸变了'], project: 'a' });
  per.note('qa', { shot: 1, score: 2, issues: ['人物脸变了'], project: 'b' });
  const reply = { taste: [{ text: '偏暖、低饱和的色调', from: [per.view().taste[0].id], evidence: 1 }, { text: '只有一个片子用过的片名', from: [], evidence: 1 }], lessons: [{ text: '人物容易变脸 → 每镜都带角色参考图', from: [], evidence: 2 }] };
  const answer = { content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn', usage: {} };
  const api = { stream: () => ({ finalMessage: async () => answer }), create: async () => answer };
  const fakeClient = { __provider: 'anthropic', __sslabBase: 'fake', messages: api, beta: { messages: api } };
  await per.reflect({ client: fakeClient, model: 'm' });
  const v = per.view();
  assert.ok(v.taste.some((x) => x.text === '偏暖、低饱和的色调' && x.n >= 3), 'merged item keeps the old count');
  assert.equal(v.lessons.length, 1);
  assert.equal(v.stats.reflections, 1);
});

const project = (over = {}) => ({
  id: 'p', brief: '雨夜咖啡馆两个陌生人', duration: 30, ingredients: [], ledger: [],
  plan: { director: { title: '雨停之前', acts: [{ name: '相遇', seconds: 10 }], mood_curve: '安静 → 温暖', music: { brief: 'piano', bpm: 90 } },
    shots: [1, 2, 3, 4, 5].map((n) => ({ n, seconds: 6, shot_size: 'MS', what: '咖啡馆窗边', camera: n > 1 && n < 5 ? '固定机位' : '慢推', lighting: n === 5 ? '' : '暖色台灯 3200K', sfx: n === 1 ? '雨声' : '', dialogue: '', transition: 'cut' })) },
  assets: { keyframes: {}, clips: {}, final: null }, ...over,
});

test('insights spot flat camera, missing light, quiet sound and hard cuts', () => {
  const ins = insights(project());
  assert.match(ins.camera.text, /2–4/);
  assert.match(ins.lighting.text, /5/);
  // Each observation names its shots, so the station panel can mark them.
  assert.deepEqual(ins.camera.shots, [2, 3, 4]);
  assert.deepEqual(ins.lighting.shots, [5]);
  assert.ok(ins.sound);
  assert.ok(ins.edit);
  assert.equal(insights({ ...project(), plan: null }).director.text.includes('参考'), true);
});

test('recommendations stay on the station, skip the recipe and say why', () => {
  const catalog = { skills: [
    { id: 'push', title: '慢推到特写', blurb: '镜头慢推', labels: { stage: ['camera'], look: ['写实电影'] }, preview: { image: 'a.jpg' } },
    { id: 'orbit', title: '环绕揭示', blurb: '环绕主体', labels: { stage: ['camera'] } },
    { id: 'light', title: '雨夜霓虹光', blurb: '湿地面反光', labels: { stage: ['lighting'] } },
    { id: 'mine-x', pack: 'mine', title: '我的手持', blurb: '手持', labels: { stage: ['camera'] } },
    { id: 'ref', title: '参考', labels: { stage: ['camera'], look: ['写实电影'] } },
  ] };
  const p = project({ ingredients: [{ id: 'ref' }] });
  const recs = recommend({ catalog, project: p, stage: 'camera', persona: { skills: { orbit: { n: 3 } }, taste: [] }, insight: insights(p).camera });
  const ids = recs.map((r) => r.id);
  assert.ok(!ids.includes('light') && !ids.includes('ref'));
  assert.equal(recs.find((r) => r.id === 'push').why, '补这一环');
  assert.ok(recs.find((r) => r.id === 'orbit').tags.includes('我常用'));
  assert.ok(recs.find((r) => r.id === 'mine-x').tags.includes('我的'));
  assert.ok(recs.find((r) => r.id === 'push').tags.includes('配方同款'));
  // A reason in words for the top tag, and whether it answers the station's problem.
  const push = recs.find((r) => r.id === 'push');
  assert.equal(push.reason.zh, '对上：第 2–4 镜都是固定机位');
  assert.equal(push.fix, true);
  assert.equal(recs.find((r) => r.id === 'mine-x').reason.zh, '你导入的技能');
  const orbit = recs.find((r) => r.id === 'orbit');
  assert.equal(orbit.reason.zh, orbit.why === '我常用' ? '你用过 3 次' : orbit.reason.zh);
  const like = recommend({ catalog, project: p, stage: 'camera', persona: null, insight: null }).find((r) => r.id === 'push');
  assert.equal(like.reason.zh, '和配方里的「参考」同类');
});

test('plan details give one line per station', () => {
  const d = planDetails(project().plan);
  assert.equal(d.shots, '5 镜 · 30s');
  assert.match(d.camera, /固定 3/);
  assert.match(d.sound, /90 BPM/);
});

test('continuity: unexplained wardrobe change, vanished prop, unknown character, unpaid setup', async () => {
  const { continuityIssues } = await import('../src/main/lab/continuity.mjs');
  const plan = {
    director: { characters: [{ id: 'lin', name: '林', identity: 'x', wardrobe: '芥末黄开衫' }, { id: 'zhou', name: '周', identity: 'y', wardrobe: '深灰雨衣' }], setups: [{ what: '门铃', setup_shot: 1, payoff_shot: 0 }] },
    shots: [
      { n: 1, characters: ['lin'], story: '林开店', state: [{ id: 'lin', wardrobe: '芥末黄开衫', holding: '一杯咖啡' }] },
      { n: 2, characters: ['lin', 'zhou'], story: '周进门', state: [{ id: 'lin', wardrobe: '芥末黄开衫', holding: '' }, { id: 'zhou', wardrobe: '深灰雨衣' }] },
      { n: 3, characters: ['zhou'], story: '周脱下雨衣坐下', state: [{ id: 'zhou', wardrobe: '米色毛衣' }] },
      { n: 4, characters: ['zhou', 'ghost'], story: '两人聊天', state: [{ id: 'zhou', wardrobe: '深灰雨衣' }] },
    ],
  };
  const kinds = continuityIssues(plan).map((i) => `${i.n}:${i.kind}`);
  assert.ok(kinds.includes('2:holding'), 'the coffee vanished');
  assert.ok(!kinds.includes('3:wardrobe'), 'taking the raincoat off is explained');
  assert.ok(kinds.includes('4:wardrobe'), 'the raincoat came back with no reason');
  assert.ok(kinds.includes('4:unknown'));
  assert.ok(kinds.includes('1:setup'));
  assert.deepEqual(continuityIssues({ shots: [] }), []);
});

test('cast recommendations are consistency and acting skills; looks rank by the brief', async () => {
  const { recommend, rankArchetypes, insights } = await import('../src/main/lab/recommend.mjs');
  const catalog = { skills: [
    { id: 'lock', title: '定妆照锁脸', labels: { craft: ['一致性'], stage: ['generate'] } },
    { id: 'act', title: '微表情递进', labels: { craft: ['表演'], stage: ['shots'] } },
    { id: 'cam', title: '推镜', labels: { craft: ['运镜'], stage: ['camera'] } },
  ] };
  const p = { brief: '雨夜便利店', ingredients: [], plan: { director: { characters: [{ id: 'a', name: '林', identity: '' }] }, shots: [{ n: 1, characters: ['a'], seconds: 4 }] }, assets: { clips: {}, keyframes: {} } };
  const ids = recommend({ catalog, project: p, stage: 'cast' }).map((r) => r.id);
  assert.deepEqual(ids.sort(), ['act', 'lock']);
  assert.match(insights(p).cast.text, /林/);
  const looks = rankArchetypes([{ key: 'k1', archetype: '便利店夜班店员', identity: '二十多岁', wardrobe: '绿色制服' }, { key: 'k2', archetype: '太空机甲', identity: '金属', wardrobe: '装甲' }], '雨夜便利店 店员', 2);
  assert.equal(looks[0].key, 'k1');
});

test('continuity: the same object handled differently, and a put-down written into the state, are not issues', async () => {
  const { continuityIssues } = await import('../src/main/lab/continuity.mjs');
  const st = (n, holding, story = '') => ({ n, characters: ['a'], story, state: [{ id: 'a', holding }] });
  const plan = (...shots) => ({ director: { characters: [{ id: 'a', name: 'A' }] }, shots });
  assert.deepEqual(continuityIssues(plan(st(1, '右手指间转着一支削得很短的红铅笔'), st(2, '右手一支削短的红铅笔，笔尖抵在纸上'), st(3, '红铅笔搁在纸边，右手空出来按纸'), st(4, ''))), []);
  assert.deepEqual(continuityIssues(plan(st(1, '右手一把黑伞'), st(2, '右手一只纸箱'))).map((x) => x.kind), ['holding']);
});
