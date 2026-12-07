import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { bgmParts, clipSeconds, estimate, keyframePrompt, clipPrompt, totalSeconds } from '../src/main/lab/produce.mjs';
import { applyLedger } from '../src/main/lab/agent.mjs';
import { staleAfter, skillMenu } from '../src/main/lab/plan.mjs';
import { LabStore } from '../src/main/lab/store.mjs';
import { PLAN_SCHEMA, AGENT_SCHEMA } from '../src/main/lab/schema.mjs';
import { makeClient, createMessage } from '../src/main/llm.mjs';
import { createMoss, firstJson } from '../src/main/media/moss.mjs';
import { cleanLabels } from '../scripts/library/taxonomy.mjs';

const plan = {
  director: { style_anchor: 'warm film grain', characters: [{ id: 'a', name: 'Mei', look: 'short black hair, green apron' }], settings: [{ id: 'cafe', name: 'café', look: 'wood counter' }], music: { brief: 'piano', bpm: 90 } },
  shots: [
    { n: 1, seconds: 3, what: 'Mei opens the shutter', shot_size: 'MS', camera: 'slow tilt up', lighting: 'blue dawn', dialogue: '', sfx: 'metal shutter', characters: ['a'], setting: 'cafe', transition: 'fade' },
    { n: 2, seconds: 6.5, what: 'A guest enters', shot_size: 'MCU', camera: 'push in', lighting: 'sun through door', dialogue: '早，老样子？', sfx: 'wind chime', characters: ['a'], setting: 'cafe', transition: 'cut' },
  ],
};

test('clip and bgm lengths respect model limits', () => {
  assert.equal(clipSeconds(2), 4);
  assert.equal(clipSeconds(6.5), 7);
  assert.equal(clipSeconds(40), 15);
  assert.deepEqual(bgmParts(20), [22]);
  const parts = bgmParts(70);
  assert.ok(parts.every((x) => x >= 8 && x <= 30));
  // parts overlap by 2 s crossfades and still cover the film
  assert.ok(parts.reduce((a, b) => a + b, 0) - 2 * (parts.length - 1) >= 70);
  assert.equal(totalSeconds(plan), 9.5);
});

test('estimate counts only what is missing', () => {
  const p = { plan, assets: { characters: {}, keyframes: { 1: 'x.png' }, clips: { 1: { file: 'a.mp4' } }, bgm: null } };
  const e = estimate(p, 'all', null, {});
  assert.equal(e.images, 2); // one character + keyframe of shot 2
  assert.equal(e.videoSeconds, 7 + bgmParts(9.5)[0]);
  assert.equal(e.cost, null);
  assert.equal(estimate(p, 'clips', [2], { priceVideoSecond: 1 }).cost, 7);
});

test('prompts carry continuity and sound, never request text', () => {
  const k = keyframePrompt(plan, plan.shots[1], '16:9');
  assert.match(k, /Mei: short black hair/);
  assert.match(k, /warm film grain/);
  assert.match(k, /no on-screen text/);
  const c = clipPrompt(plan, plan.shots[1], '中文');
  assert.match(c, /Mandarin/);
  assert.match(c, /早，老样子？/);
  assert.match(c, /wind chime/);
  assert.match(c, /No background music/);
});

test('ledger add, update, drop', () => {
  let l = applyLedger([], [{ op: 'add', text: '竖屏', state: '生效' }, { op: 'add', text: '客人说话', state: '待定' }], 1);
  assert.deepEqual(l.map((x) => x.id), ['L1', 'L2']);
  l = applyLedger(l, [{ op: 'update', id: 'L2', text: '客人不说话', state: '生效' }, { op: 'drop', id: 'L1' }, { op: 'update', id: 'L9', text: 'ignored' }], 2);
  assert.equal(l.find((x) => x.id === 'L1').state, '已作废');
  assert.equal(l.find((x) => x.id === 'L2').text, '客人不说话');
  assert.equal(l.length, 2);
});

test('stage invalidation order', () => {
  assert.deepEqual(staleAfter('camera'), ['lighting', 'sound', 'generate', 'edit']);
  assert.deepEqual(staleAfter('edit'), []);
});

test('skill menu picks by stage label and brief words', () => {
  const catalog = { skills: [
    { id: 'a', title: '子弹时间', blurb: '环绕凝固', labels: { stage: ['camera'] }, description: '' },
    { id: 'b', title: '咖啡广告', blurb: '咖啡 产品', labels: { stage: ['director'] }, description: '' },
  ] };
  const m = skillMenu(catalog, '咖啡 品牌短片');
  assert.match(m, /导演规划：\[b\]/);
  assert.match(m, /运镜规划：\[a\]/);
});

test('lab store create, fork and path safety', () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-'));
  const s = new LabStore(ws);
  const p = s.create({ brief: 'x', duration: 30 });
  p.plan = plan;
  s.save(p);
  const f = s.fork(p.id, 'try push-in');
  assert.equal(f.parent, p.id);
  assert.equal(f.root, p.id);
  assert.equal(f.version, 2);
  assert.deepEqual(f.plan, plan);
  assert.equal(s.list().length, 2);
  assert.throws(() => s.abs('../outside'));
  assert.throws(() => s.dir('../x'));
});

test('lab schemas are strict', () => {
  const walk = (o) => {
    if (o && o.type === 'object') {
      assert.equal(o.additionalProperties, false);
      assert.deepEqual([...o.required].sort(), Object.keys(o.properties).sort());
      Object.values(o.properties).forEach(walk);
    }
    if (o && o.items) walk(o.items);
    if (o && o.anyOf) o.anyOf.forEach(walk);
  };
  walk(PLAN_SCHEMA);
  walk(AGENT_SCHEMA);
});

test('taxonomy drops labels outside the vocabulary', () => {
  const l = cleanLabels({ use: ['广告', '外星'], craft: ['运镜', '运镜'], stage: ['camera', 'x'] });
  assert.deepEqual(l.use, ['广告']);
  assert.deepEqual(l.craft, ['运镜']);
  assert.deepEqual(l.stage, ['camera']);
  assert.deepEqual(l.look, []);
});

test('openai-compatible translation', async () => {
  let seen;
  const fetchImpl = async (url, init) => {
    seen = { url, body: JSON.parse(init.body), auth: init.headers.authorization };
    return new Response(JSON.stringify({ model: 'gpt-x', choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }], usage: { prompt_tokens: 3, completion_tokens: 2 } }), { status: 200 });
  };
  const c = makeClient({ provider: 'openai', apiKey: 'k', baseURL: 'https://gw.example/v1/', fetchImpl });
  const m = await createMessage(c, { model: 'gpt-x', max_tokens: 10, system: 'sys', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }, { type: 'image', source: { media_type: 'image/jpeg', data: 'AAA' } }] }], __jsonHint: 'JSON please' });
  assert.equal(seen.url, 'https://gw.example/v1/chat/completions');
  assert.equal(seen.auth, 'Bearer k');
  assert.match(seen.body.messages[0].content, /sys[\s\S]*JSON please/);
  assert.equal(seen.body.messages[1].content[1].image_url.url, 'data:image/jpeg;base64,AAA');
  assert.deepEqual(seen.body.response_format, { type: 'json_object' });
  assert.equal(m.content[0].text, '{"ok":true}');
  assert.equal(m.__structuredStripped, true);
});

test('gemini translation', async () => {
  let seen;
  const fetchImpl = async (url, init) => {
    seen = { url, body: JSON.parse(init.body), key: init.headers['x-goog-api-key'] };
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: 'ready' }] }, finishReason: 'STOP' }] }), { status: 200 });
  };
  const c = makeClient({ provider: 'gemini', apiKey: 'g', baseURL: 'https://gem.example', fetchImpl });
  const m = await createMessage(c, { model: 'gemini-z', max_tokens: 10, messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'yo' }, { role: 'user', content: 'again' }] });
  assert.equal(seen.url, 'https://gem.example/v1beta/models/gemini-z:generateContent');
  assert.equal(seen.key, 'g');
  assert.deepEqual(seen.body.contents.map((x) => x.role), ['user', 'model', 'user']);
  assert.equal(m.content[0].text, 'ready');
});

test('media client routes by model and fails over on 402', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const key = init.headers.Authorization.slice(7);
    calls.push([url.replace('https://m.example/v1', ''), key]);
    if (url.endsWith('/models')) return new Response(JSON.stringify({ data: key === 'k1' ? [{ id: 'img' }] : [{ id: 'img' }, { id: 'vid' }] }));
    if (url.endsWith('/images/generations') && key === 'k1') return new Response(JSON.stringify({ error: { code: 'insufficient_quota' } }), { status: 402 });
    if (url.endsWith('/images/generations')) return new Response(JSON.stringify({ data: [{ b64_json: Buffer.from('png').toString('base64') }] }));
    return new Response('{}', { status: 404 });
  };
  const m = createMoss({ base: 'https://m.example/v1', keys: ['k1', 'k2'], fetchImpl });
  assert.equal(await m.keyFor('vid'), 'k2');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'moss-')), 'a.png');
  await m.generateImage({ prompt: 'x', model: 'img', file });
  assert.equal(fs.readFileSync(file, 'utf8'), 'png');
  assert.ok(calls.some(([u, k]) => u === '/images/generations' && k === 'k2'));
  assert.deepEqual(firstJson('```json\n{"a":1}\n```'), { a: 1 });
});

test('a 402 sidelines a key only briefly, and the real error shows when all are out', async () => {
  let funded = false;
  let posts = 0;
  const fetchImpl = async (url) => {
    if (url.endsWith('/models')) return new Response(JSON.stringify({ data: [{ id: 'img' }] }));
    posts++;
    return funded ? new Response(JSON.stringify({ data: [{ b64_json: Buffer.from('ok').toString('base64') }] })) : new Response(JSON.stringify({ error: { code: 'insufficient_quota' } }), { status: 402 });
  };
  const m = createMoss({ base: 'https://m.example/v1', keys: ['k1', 'k2'], fetchImpl });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'moss-')), 'a.png');
  await assert.rejects(m.generateImage({ prompt: 'x', model: 'img', file }), /HTTP 402/);
  assert.equal(posts, 2); // each key once, no loop
  funded = true; // the user tops up: works at once, no restart
  await m.generateImage({ prompt: 'x', model: 'img', file });
  assert.equal(fs.readFileSync(file, 'utf8'), 'ok');
});

test('the edit joins cuts and dissolves in any order, with or without sound, with BGM', async (t) => {
  const { findTools } = await import('../src/main/media/tools.mjs');
  const { edit } = await import('../src/main/lab/produce.mjs');
  const { execFileSync } = await import('node:child_process');
  const ff = findTools({ refresh: true }).ffmpeg;
  if (!ff) return t.skip('no ffmpeg on this machine');
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'edit-'));
  const st = new LabStore(ws);
  const p = st.create({ brief: 'x', duration: 12, ratio: '16:9' });
  const trans = ['cut', 'cut', 'dissolve', 'cut', 'fade'];
  p.plan = { director: { title: 't' }, shots: trans.map((tr, i) => ({ n: i + 1, seconds: 2, transition: tr })) };
  fs.mkdirSync(path.join(ws, 'lab', p.id, 'clips'), { recursive: true });
  trans.forEach((_, i) => {
    const rel = `lab/${p.id}/clips/${i + 1}.mp4`;
    const audio = i === 3 ? [] : ['-f', 'lavfi', '-i', 'sine=f=440:d=3'];
    execFileSync(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=d=3:s=${i % 2 ? '640x360' : '320x240'}:r=24`, ...audio, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...(audio.length ? ['-c:a', 'aac'] : []), path.join(ws, rel)]);
    p.assets.clips[i + 1] = { file: rel };
  });
  execFileSync(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=220:d=15', '-c:a', 'aac', path.join(ws, 'lab', p.id, 'bgm.m4a')]);
  p.assets.bgm = { file: `lab/${p.id}/bgm.m4a` };
  st.save(p);
  const events = [];
  await edit({ project: p, store: st, ffmpeg: ff, save: (x) => st.save(x), emit: (e) => events.push(e) });
  assert.ok(fs.statSync(path.join(ws, p.assets.final.file)).size > 1000);
  assert.equal(p.assets.final.timeline.total, 9);
  assert.equal(events.at(-1).status, 'done');
});
