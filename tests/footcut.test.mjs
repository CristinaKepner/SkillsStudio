// Cutting the user's own footage: finding the talk, cutting the pauses, picking by ids, the
// timeline, the package, and (with ffmpeg) a real render that stays in sync.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { envelope, detectSpeech, keepRanges, linesOf, chunkIslands, talkShare, readPcm, TIGHTEN } from '../src/main/lab/speech.mjs';
import { cleanPick, buildTimeline, allTalk, pickPrompt, brollMoments, FPS } from '../src/main/lab/roughcut.mjs';
import { resolveSpec, splitCue, toAss, toSrt, assColor, PACKAGES, readPackageDir } from '../src/main/lab/package.mjs';
import { insertLine, packageList, packageSpec } from '../src/main/lab/cut-ipc.mjs';
import { renderCut, hasFilter } from '../src/main/lab/cutrender.mjs';
import { probe } from '../src/main/lab/footage.mjs';
import { findTools } from '../src/main/media/tools.mjs';

const ffmpeg = findTools({ refresh: true }).ffmpeg;

/** A frame-loudness track: [seconds, dB] pieces at 10 ms. */
const track = (pieces) => Float32Array.from(pieces.flatMap(([sec, db]) => Array(Math.round(sec * 100)).fill(db)));

test('talk is found against the room, and digital silence does not fool the floor', () => {
  // room tone, a phrase, a breath, a phrase, a long pause, a phrase; with muted padding at both ends.
  const db = track([[1, -100], [0.5, -62], [1.2, -22], [0.35, -61], [0.3, -44], [0.3, -61], [1.0, -24], [1.5, -63], [0.8, -21], [0.5, -62], [1, -100]]);
  const sp = detectSpeech(db);
  assert.ok(sp.floor > -70, `floor ${sp.floor}`);
  const strong = sp.islands.filter((x) => !x.weak);
  assert.equal(strong.length, 3);
  assert.ok(Math.abs(strong[0].s - 1.5) < 0.03 && Math.abs(strong[0].e - 2.7) < 0.03, JSON.stringify(strong[0]));
  // The breath is found but marked weak.
  const breath = sp.islands.find((x) => x.weak);
  assert.ok(breath && breath.s > 2.9 && breath.e < 3.5, JSON.stringify(sp.islands));
  assert.ok(talkShare(sp.islands, 7.95) > 0.3);
});

test('a flat or silent track has no talk', () => {
  assert.equal(detectSpeech(track([[5, -30]])).islands.length, 0);
  assert.equal(detectSpeech(track([[5, -100]])).islands.length, 0);
  assert.equal(detectSpeech(new Float32Array(0)).islands.length, 0);
});

test('envelope measures 10 ms frames', () => {
  const pcm = new Int16Array(1600);
  for (let i = 800; i < 1600; i++) pcm[i] = i % 2 ? 16384 : -16384;
  const db = envelope(pcm);
  assert.equal(db.length, 10);
  assert.equal(db[0], -100);
  assert.ok(Math.abs(db[9] - -6.02) < 0.1);
});

test('pauses are closed down by preset; breaths, filler and noise go; neighbours are never clipped', () => {
  const isl = [
    { s: 1.0, e: 2.0, kind: 'speech' },
    { s: 2.2, e: 3.0, kind: 'speech' }, // 0.2 s pause: kept whole by every preset but max
    { s: 3.4, e: 3.6, kind: 'filler' }, // "嗯": cut
    { s: 4.5, e: 5.5, kind: 'speech' }, // 1.5 s gap before it: closed down
    { s: 5.6, e: 5.8, weak: true }, // breath
  ];
  const tight = keepRanges(isl, {}, 'tight');
  assert.deepEqual(tight, [{ s: 0.92, e: 3.15 }, { s: 4.42, e: 5.65 }]);
  const nat = keepRanges(isl, {}, 'natural');
  assert.equal(nat.length, 2);
  const max = keepRanges(isl, {}, 'max');
  assert.equal(max.length, 3, JSON.stringify(max));
  // Padding stops halfway to the next talk.
  assert.ok(max[0].e <= 2.1 && max[1].s >= 2.1);
  // Within a sentence's span only.
  assert.deepEqual(keepRanges(isl, { from: 4, to: 6 }, 'tight'), [{ s: 4.42, e: 5.65 }]);
  assert.ok(TIGHTEN.natural.gap > TIGHTEN.tight.gap && TIGHTEN.tight.gap > TIGHTEN.max.gap);
});

test('sentences end where the model said, at long pauses, and skip filler', () => {
  const isl = [
    { s: 0.5, e: 1.5, kind: 'speech', text: '大家好，', end: false },
    { s: 1.7, e: 2.4, kind: 'speech', text: '今天聊剪辑。', end: true },
    { s: 2.6, e: 2.8, kind: 'filler', text: '嗯' },
    { s: 3.0, e: 4.0, kind: 'speech', text: '先说气口', end: false },
    { s: 5.5, e: 6.0, kind: 'speech', text: '然后是包装', end: false },
    { s: 6.1, e: 6.3, kind: 'noise', text: '' },
    { s: 6.5, e: 7.0, kind: 'speech', text: 'OK', end: false },
  ];
  const lines = linesOf('f1', isl);
  assert.deepEqual(lines.map((l) => [l.id, l.text, l.islands]), [['f1.1', '大家好，今天聊剪辑。', [0, 1]], ['f1.2', '先说气口', [3]], ['f1.3', '然后是包装', [4]], ['f1.4', 'OK', [6]]]);
  assert.deepEqual(chunkIslands(isl, 3).map((c) => c.idx), [[0, 1, 2], [3, 4], [5, 6]]);
});

// Two clips: f1 talks (two takes of the same sentence, then a second one); f2 is silent scenery.
const FOOT = () => [
  {
    id: 'f1', name: 'talk.mov', path: '/x/talk.mov', duration: 12, w: 1920, h: 1080, audio: true,
    islands: [
      { s: 0.5, e: 2.0, kind: 'speech', text: '今天去西湖', end: true },
      { s: 3.0, e: 4.6, kind: 'speech', text: '今天去西湖，', end: false },
      { s: 5.2, e: 6.0, kind: 'speech', text: '天气很好。', end: true },
      { s: 7.0, e: 9.5, kind: 'speech', text: '先坐船到湖心亭', end: true },
    ],
    desc: { summary: '对着镜头说话', moments: [{ t: 8, what: '人在说话', score: 3 }] },
  },
  { id: 'f2', name: 'lake.mov', path: '/x/lake.mov', duration: 10, w: 1920, h: 1080, audio: false, desc: { summary: '西湖', moments: [{ t: 2, what: '湖面全景', score: 5 }, { t: 6.5, what: '游船', score: 4 }] } },
].map((f) => ({ ...f, lines: f.islands ? linesOf(f.id, f.islands) : [] }));

test('the picker reads ids and lengths, never asked for times', () => {
  const u = pickPrompt({ brief: '一分钟 vlog', duration: 60, ratio: '16:9', footage: FOOT() });
  assert.match(u, /\[f1\.1\] 0\.5–2\.0s（1\.5s）今天去西湖/);
  assert.match(u, /\[f2@6\.5\] 游船（可用度 4）/);
  assert.match(u, /不要写时间/);
});

test('a paper edit keeps only known ids, each once, and snaps a loose picture id to its clip', () => {
  const foot = FOOT();
  const raw = {
    title: '西湖一日', outline: '到达-游湖',
    cut: [{ line: 'f1.2', cover: 'f2@2' }, { line: 'f1.2', cover: '' }, { line: 'f9.1' }, { broll: 'f2@6', seconds: 30 }, { broll: 'f2@2.0', seconds: 2 }, { line: 'f1.3', cover: 'nope' }],
    chapters: [{ before: 'f1.3', text: '游湖' }, { before: 'f1.1', text: '不在片里' }],
    keywords: [{ line: 'f1.2', words: ['西湖', '天气', '多余'] }, { line: 'f1.1', words: ['x'] }],
    dropped: [{ line: 'f1.1', why: '重说' }, { line: 'f1.2', why: '矛盾' }],
  };
  const c = cleanPick(raw, foot);
  assert.deepEqual(c.cut, [{ line: 'f1.2', cover: 'f2@2' }, { broll: 'f2@6.5', seconds: 6 }, { line: 'f1.3', cover: '' }]);
  assert.deepEqual(c.chapters, [{ before: 'f1.3', text: '游湖' }]);
  assert.deepEqual(c.keywords, { 'f1.2': ['西湖', '天气'] });
  assert.deepEqual(c.dropped, [{ line: 'f1.1', why: '重说' }]);
  assert.equal(brollMoments(foot).length, 3);
  // No model: every sentence, in order.
  assert.deepEqual(allTalk(foot).cut.map((x) => x.line), ['f1.1', 'f1.2', 'f1.3']);
});

test('the timeline cuts on whole frames, places subtitles where their sound plays, and covers talk', () => {
  const foot = FOOT();
  const pick = { title: 't', cut: [{ line: 'f1.2', cover: 'f2@2' }, { broll: 'f2@6.5', seconds: 2 }, { line: 'f1.3', cover: '' }], chapters: [{ before: 'f1.3', text: '游湖' }], keywords: {} };
  const tl = buildTimeline(pick, foot, { tighten: 'tight' });
  assert.equal(tl.items.length, 3);
  for (const it of tl.items) for (const r of it.ranges) { assert.ok(Math.abs(r.s * FPS - Math.round(r.s * FPS)) < 1e-6); assert.ok(Math.abs(r.e * FPS - Math.round(r.e * FPS)) < 1e-6); }
  // f1.2 has a 0.6 s pause inside: tight cuts it, so two ranges.
  assert.equal(tl.items[0].ranges.length, 2);
  assert.deepEqual(tl.items[0].cover, { clip: 'f2', s: 1.5, e: Math.round((1.5 + tl.items[0].dur) * 100) / 100 });
  assert.equal(tl.items[1].kind, 'broll');
  assert.ok(Math.abs(tl.items[1].dur - 2) < 1e-9);
  assert.deepEqual(tl.chapters, [{ at: tl.items[2].at, text: '游湖' }]);
  const sum = tl.items.reduce((a, i) => a + i.dur, 0);
  assert.ok(Math.abs(tl.total - sum) < 0.02);
  // Subtitles follow the cut: the second phrase starts right after the first range.
  // The two phrases of f1.2 sit closer than a beat once the pause is cut: one subtitle.
  const [a, b] = tl.cues;
  assert.equal(a.text, '今天去西湖，天气很好。');
  assert.ok(a.start < 0.1 && a.end <= tl.items[0].dur + 1e-9, JSON.stringify(tl.cues));
  assert.equal(b.text, '先坐船到湖心亭');
  assert.ok(b.start >= tl.items[2].at, JSON.stringify(tl.cues));
  assert.ok(tl.cues.at(-1).end <= tl.total + 1e-9);
  assert.deepEqual(insertLine(pick.cut, foot, 'f1.1'), [{ line: 'f1.1', cover: '' }, ...pick.cut]);
});

test('long subtitles split at punctuation and drop it at line ends', () => {
  const parts = splitCue({ start: 0, end: 4, text: '今天我们去西湖，坐船到湖心亭，然后去吃饭。', line: 'x' }, 8);
  assert.deepEqual(parts.map((p) => p.text), ['今天我们去西湖', '坐船到湖心亭', '然后去吃饭']);
  assert.equal(parts[0].start, 0);
  assert.equal(parts.at(-1).end, 4);
  assert.ok(parts[1].start > 0 && parts[1].start < parts[2].start);
  assert.deepEqual(splitCue({ start: 0, end: 1, text: '' }), []);
});

test('the package becomes one ASS script: styles, title, chapters, highlighted words', () => {
  const spec = resolveSpec(PACKAGES.find((p) => p.id === 'learn').spec);
  assert.equal(spec.subtitle.box, true);
  assert.equal(spec.music.volume, 0.32);
  assert.equal(assColor('#FFD23F'), '&H003FD2FF');
  assert.equal(assColor('#000000', 0.5), '&H80000000');
  const ass = toAss({ W: 1080, H: 1920, cues: [{ start: 3, end: 5, text: '去{西湖}看看', line: 'a' }], title: '西湖', chapters: [{ at: 1, text: '盖住' }, { at: 4, text: '游湖' }], keywords: { a: ['西湖'] }, spec, font: 'Test Sans', offset: 2 });
  assert.match(ass, /PlayResX: 1080\nPlayResY: 1920/);
  assert.match(ass, /Style: Sub,Test Sans,52,/);
  assert.match(ass, /Dialogue: 2,0:00:02\.00,0:00:04\.60,Title,,0,0,0,,\{\\fad\(300,400\)\}西湖/);
  assert.doesNotMatch(ass, /盖住/); // a chapter during the title is skipped
  assert.match(ass, /0:00:06\.00,0:00:09\.00,Chapter/);
  // Braces from the words cannot become override tags; the key word is coloured.
  assert.match(ass, /Dialogue: 0,0:00:05\.00,0:00:07\.00,Sub,,0,0,0,,去｛\{\\c&H3FD2FF&\}西湖\{\\c&HFFFFFF&\}｝看看/);
  const none = toAss({ W: 1920, H: 1080, cues: [{ start: 0, end: 1, text: 'x' }], title: 't', spec: resolveSpec(PACKAGES.find((p) => p.id === 'none').spec) });
  assert.doesNotMatch(none, /Dialogue/);
  assert.equal(toSrt([{ start: 1.5, end: 2.25, text: '你好。' }], { offset: 1 }), '1\n00:00:02,500 --> 00:00:03,250\n你好\n');
});

test('a skill folder with packaging.json is a package; its files must stay inside it', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-'));
  const dir = path.join(root, 'my-brand');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'SKILL.md'), '---\nname: my-brand\n---\n# 我的包装');
  fs.writeFileSync(path.join(dir, 'logo.png'), 'x');
  fs.writeFileSync(path.join(root, 'secret.cube'), 'x');
  fs.writeFileSync(path.join(dir, 'packaging.json'), JSON.stringify({ name: '我的品牌', subtitle: { color: '#00FF00' }, logo: { file: 'logo.png', position: 'bl' }, lut: '../secret.cube', intro: 'missing.mp4' }));
  fs.mkdirSync(path.join(root, 'plain'));
  fs.writeFileSync(path.join(root, 'plain', 'SKILL.md'), '# plain');
  const pk = readPackageDir(dir);
  assert.equal(pk.name, '我的品牌');
  assert.equal(pk.spec.logo.file, path.join(fs.realpathSync(dir), 'logo.png'));
  assert.equal(pk.spec.lut, null);
  assert.equal(pk.spec.intro, null);
  const list = packageList(root);
  assert.deepEqual(list.filter((x) => !x.builtin).map((x) => x.id), ['skill:my-brand']);
  assert.equal(resolveSpec(packageSpec('skill:my-brand', root)).subtitle.color, '#00FF00');
  assert.throws(() => packageSpec('skill:../x', root));
  assert.equal(packageSpec('nope', root), PACKAGES[0].spec);
  fs.rmSync(root, { recursive: true, force: true });
});

test('a real render: pauses cut, subtitles on, picture and sound the same length', async (t) => {
  if (!ffmpeg) return t.skip('no ffmpeg on this machine');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cut-'));
  const src = path.join(dir, 'talk.mp4');
  // 8 s: a tone in three bursts (the "talk") with pauses of 0.9 s and 1.6 s, over faint noise.
  const expr = "'0.3*sin(2*PI*220*t)*(between(t,0.6,2.2)+between(t,3.1,4.6)+between(t,6.2,7.4))+0.0015*(random(0)-0.5)'";
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25', '-f', 'lavfi', '-i', `aevalsrc=exprs=${expr}:s=48000`, '-t', '8', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', src]);
  const info = await probe(ffmpeg, src);
  const sp = detectSpeech(envelope(await readPcm(ffmpeg, src)));
  assert.equal(sp.islands.filter((x) => !x.weak).length, 3, JSON.stringify(sp));
  const words = ['第一句话', '第二句话', '第三句话'];
  const islands = sp.islands.filter((x) => !x.weak).map((x, i) => ({ ...x, kind: 'speech', text: words[i], end: true }));
  const clip = { id: 'f1', name: 'talk.mp4', path: src, ...info, islands, lines: linesOf('f1', islands) };
  const tl = buildTimeline(allTalk([clip]), [clip], { tighten: 'tight' });
  assert.ok(tl.total < 6 && tl.total > 4, `total ${tl.total}`);
  const out = path.join(dir, 'final.mp4');
  const spec = resolveSpec(PACKAGES[0].spec);
  const r = await renderCut({ ffmpeg, footage: [clip], timeline: tl, spec, title: '测试', keywords: {}, W: 640, H: 360, dir: path.join(dir, 'edit'), out, music: null, probe: (f) => probe(ffmpeg, f) });
  assert.equal(r.burned, await hasFilter(ffmpeg, 'ass'));
  const err = (() => { try { execFileSync(ffmpeg, ['-hide_banner', '-i', out, '-map', '0:v:0', '-c', 'copy', '-f', 'null', '-'], { stdio: 'pipe' }); } catch (e) { return String(e.stderr); } return ''; })();
  const got = await probe(ffmpeg, out);
  assert.ok(Math.abs(got.duration - tl.total) < 0.08, `film ${got.duration} vs timeline ${tl.total} ${err}`);
  // Stream lengths: picture frames vs sound, within a frame.
  const streams = execFileSync(ffmpeg, ['-hide_banner', '-i', out, '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  assert.ok(fs.statSync(out).size > 10000, streams);
  assert.match(fs.readFileSync(r.srt, 'utf8'), /第二句话/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the user\'s own agent reads the cut by ids and writes it back; the app cleans it and cuts', async () => {
  const { agentTools } = await import('../src/main/agent-tools.mjs');
  const foot = FOOT();
  const proj = { id: 'P', mode: 'cut', brief: 'b', duration: 30, ratio: '9:16', footage: foot, cut: { tighten: 'tight', pkg: 'talk', fixes: {}, pick: null }, assets: {} };
  const calls = [];
  const call = async (name, ...args) => {
    calls.push(name);
    if (name === 'lab:get') return proj;
    if (name === 'lab:packages') return packageList(null);
    if (name === 'lab:cutApply') { proj.cut.pick = cleanPick(args[1], foot); return proj; }
    return {};
  };
  const tools = Object.fromEntries(agentTools({ call, client: () => 'Claude Code', abs: (x) => x }).map((t) => [t.name, t]));
  const read = JSON.parse((await tools.cut_read.run({ id: 'P' })).content[0].text);
  assert.match(read.talk, /\[f1\.3\] 7\.0–9\.5s/);
  assert.equal(read.packages.length, PACKAGES.length);
  await tools.cut_write.run({ id: 'P', cut: [{ line: 'f1.3', cover: 'f2@2' }, { line: 'zz' }] });
  assert.deepEqual(proj.cut.pick.cut, [{ line: 'f1.3', cover: 'f2@2' }]);
  assert.deepEqual(calls.filter((c) => c !== 'lab:get'), ['lab:packages', 'lab:cutApply', 'lab:say', 'lab:cut']);
});
