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
  director: { base_style: 'warm film grain', motion_style: 'animated engineering diagram', characters: [{ id: 'a', name: 'Mei', look: 'short black hair, green apron' }], settings: [{ id: 'cafe', name: 'café', look: 'wood counter' }], music: { brief: 'piano', bpm: 90 } },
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
  assert.equal(e.images, 3); // character and setting references + keyframe of shot 2
  assert.equal(e.videoSeconds, 7 + bgmParts(9.5)[0]);
  assert.equal(e.cost, null);
  assert.equal(estimate(p, 'clips', [2], { priceVideoSecond: 1 }).cost, 7);
});

test('prompts carry continuity and sound, never request text', () => {
  const k = keyframePrompt(plan, plan.shots[1], '16:9');
  assert.match(k, /Mei — short black hair/); // an old plan's one-line look still works
  // A plan with fixed identity and per-shot state: both reach the keyframe and the clip.
  const p2 = structuredClone(plan);
  Object.assign(p2.director.characters[0], { identity: 'mid-30s, short black bob, round glasses', wardrobe: 'mustard cardigan' });
  p2.shots[1].state = [{ id: 'a', wardrobe: 'mustard cardigan, apron on top', emotion: 'smiling', holding: 'a cup', action: 'behind the counter' }];
  const k2 = keyframePrompt(p2, p2.shots[1], '16:9', ['Mei', 'setting café']);
  assert.match(k2, /round glasses/);
  assert.match(k2, /apron on top/);
  assert.match(k2, /holding a cup/);
  assert.match(k2, /same person as in their reference image/);
  assert.match(clipPrompt(p2, p2.shots[1], '中文'), /round glasses.*holding a cup/s);
  assert.match(k, /warm film grain/);
  assert.match(k, /no on-screen text/);
  const c = clipPrompt(plan, plan.shots[1], '中文');
  assert.match(c, /Mandarin/);
  assert.match(c, /早，老样子？/);
  assert.match(c, /wind chime/);
  assert.match(c, /No background music/);
  // The room is written out, so a clip made without its first frame still stays in the same place.
  const p3 = structuredClone(plan);
  p3.director.settings = [{ id: 'cafe', name: 'Corner café', look: 'pale oak counter, brass lamps' }];
  p3.shots[1].setting = 'cafe';
  assert.match(clipPrompt(p3, p3.shots[1], '中文'), /Setting \(the same place in every shot\): Corner café — pale oak counter/);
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
    execFileSync(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=d=3:s=${i === 4 ? '360x640' : i === 1 ? '1278x720' : i % 2 ? '640x360' : '320x240'}:r=24`, ...audio, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...(audio.length ? ['-c:a', 'aac'] : []), path.join(ws, rel)]);
    p.assets.clips[i + 1] = { file: rel };
  });
  execFileSync(ff, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=220:d=15', '-c:a', 'aac', path.join(ws, 'lab', p.id, 'bgm.m4a')]);
  p.assets.bgm = { file: `lab/${p.id}/bgm.m4a` };
  st.save(p);
  const events = [];
  await edit({ project: p, store: st, ffmpeg: ff, save: (x) => st.save(x), emit: (e) => events.push(e) });
  assert.ok(fs.statSync(path.join(ws, p.assets.final.file)).size > 1000);
  assert.equal(p.assets.final.timeline.total, 9);
  // The tall clip sits whole over a blurred fill; 4:3 and 16:9 clips fill the frame.
  assert.deepEqual(p.assets.final.timeline.segs.map((x) => x.fit), ['fill', 'fill', 'fill', 'fill', 'blur']);
  assert.equal(events.at(-1).status, 'done');
});

test('cut plan: cuts on beats, ends on a bar, keeps dialogue whole, trims the settling frames', async () => {
  const { planCuts, exposureFix, levelFix } = await import('../src/main/lab/cutplan.mjs');
  const beats = Array.from({ length: 80 }, (_, i) => 0.5 + i * 0.6); // 100 BPM, first bar at beat 0
  const music = { beats, period: 0.6, barPhase: 0 };
  const shots = [{ n: 1, seconds: 2.9, transition: 'cut' }, { n: 2, seconds: 3.1, dialogue: '你好', transition: 'cut' }, { n: 3, seconds: 2.2, transition: 'dissolve' }, { n: 4, seconds: 3.3, transition: 'cut' }];
  const lens = { 1: 5, 2: 5, 3: 5, 4: 5 };
  const r = planCuts({ shots, lens, music, prefs: { beats: true, trimHead: true } });
  assert.equal(r.musicStart, 0.5);
  let t = 0;
  r.segs.forEach((s, i) => {
    t += s.dur - (i > 0 && shots[i].transition === 'dissolve' ? 0.5 : 0);
    if (i < r.segs.length - 1) assert.ok(Math.abs(((t + 1e-6) / 0.6) % 1) < 0.01 || Math.abs((t / 0.6) % 1 - 1) < 0.01, `cut ${i + 1} at ${t} is on a beat`);
  });
  assert.ok(Math.abs((r.end / 2.4) - Math.round(r.end / 2.4)) < 0.01, `ends on a bar (${r.end})`);
  assert.ok(r.segs[1].dur >= 3.1, 'the shot with dialogue is not shortened');
  assert.ok(r.segs.every((s) => s.start === 0.2), 'settling frames trimmed');
  const plain = planCuts({ shots, lens: { 1: 2.9, 2: 3.1, 3: 2.2, 4: 3.3 }, music: null, prefs: {} });
  assert.deepEqual(plain.segs.map((s) => s.dur), [2.9, 3.1, 2.2, 3.3]);
  assert.ok(plain.segs.every((s) => s.start === 0), 'no room, nothing trimmed');
  assert.deepEqual(exposureFix([100, 100, 60, 100]), [0, 0, 0.35, 0]);
  assert.equal(levelFix(-30, { talk: true }), 10);
  assert.equal(levelFix(-15, { talk: false, music: true }), -10);
  assert.equal(levelFix(null, {}), 0);
});

test('beat finder: a clear beat is found, a drone is not trusted', async (t) => {
  const { analyzeBeats } = await import('../src/main/lab/beats.mjs');
  const rate = 22050;
  const click = new Float32Array(rate * 12).map((_, i) => { const tt = i / rate; return 0.6 * Math.sin(2 * Math.PI * 1000 * tt) * Math.exp(-40 * (tt % 0.5)); });
  const r = analyzeBeats(click, rate);
  assert.ok(Math.abs(r.bpm - 120) < 2, `tempo ${r.bpm}`);
  assert.ok(r.confidence >= 6 && r.pump >= 1.8);
  const drone = new Float32Array(rate * 12).map((_, i) => 0.4 * Math.sin((2 * Math.PI * 220 * i) / rate));
  const d = analyzeBeats(drone, rate);
  assert.ok(!d || d.confidence < 6 || d.pump < 1.8, `drone confidence ${d && d.confidence} pump ${d && d.pump}`);
});

test('FCPXML export: every shot trimmed to what the edit used, BGM connected, markers for dissolves', async () => {
  const { toFcpxml } = await import('../src/main/lab/fcpxml.mjs');
  const timeline = { segs: [{ n: 1, file: 'lab/x/clips/01.mp4', start: 0.2, dur: 3, clipLen: 5, transition: 'cut', gain: -6 }, { n: 2, file: 'lab/x/clips/02.mp4', start: 0.2, dur: 2.5, clipLen: 5, transition: 'dissolve' }], bgmFile: 'lab/x/bgm/bgm.m4a', music: { start: 0.6 } };
  const xml = toFcpxml({ title: 'A & B', timeline, abs: (r) => `/w/${r}`, size: [1920, 1080] });
  assert.match(xml, /<fcpxml version="1.9">/);
  assert.match(xml, /name="A &amp; B"/);
  assert.match(xml, /offset="90\/30s" name="shot 02" start="6\/30s" duration="75\/30s"/);
  assert.match(xml, /lane="-1"[^>]*start="18\/30s" duration="165\/30s"/);
  assert.match(xml, /Cross Dissolve 0.5s/);
  assert.match(xml, /adjust-volume amount="-6dB"/);
  // The clip is referenced by its file URL, whatever the platform makes of the path (a drive letter on Windows).
  const { pathToFileURL } = await import('node:url');
  assert.ok(xml.includes(pathToFileURL('/w/lab/x/clips/01.mp4').href), 'clip file URL');
  assert.throws(() => toFcpxml({ timeline: {}, abs: (r) => r, size: [1, 1] }), /合成/);
});
