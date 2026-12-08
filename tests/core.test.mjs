import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { checkUrl, riskOfElement, riskOfTyping, sanitizeUrlForModel } from '../src/main/scout/policy.mjs';
import { keyEvents, parseChord, modifierMask } from '../src/main/scout/keys.mjs';
import { parseProbe, parseSceneTimes, shotsFromCuts, pickFrames, aspectLabel } from '../src/main/media/analyze.mjs';
import { pickHlsVariant, canonicalXUrl, isXPost } from '../src/main/media/fetch.mjs';
import { slugify, renderSkillDraft, cardPrompt } from '../src/main/reverse/reverse.mjs';
import { safeRelPath, zipDir, writeSkillFolder } from '../src/main/distill/distill.mjs';
import { CARD_SCHEMA, SKILL_SCHEMA } from '../src/main/reverse/schema.mjs';
import { pageCall } from '../src/main/scout/pagescript.mjs';

test('url policy', () => {
  assert.equal(checkUrl('x.com/search?q=seedance').url, 'https://x.com/search?q=seedance');
  assert.equal(checkUrl('https://pbs.twimg.com/media/a.jpg').ok, true);
  assert.equal(checkUrl('back').history, 'back');
  assert.equal(checkUrl('javascript:alert(1)').ok, false);
  assert.equal(checkUrl('file:///etc/passwd').ok, false);
  assert.equal(checkUrl('https://evil.com/x').ok, false);
  assert.equal(checkUrl('https://x.com.evil.com/').ok, false);
  assert.equal(checkUrl('http://127.0.0.1:8080/').ok, false);
  assert.equal(checkUrl('https://user:pw@x.com/').ok, false);
  assert.equal(checkUrl('https://youtube.com/watch?v=1', ['x.com', 'youtube.com']).ok, true);
  assert.equal(sanitizeUrlForModel('https://x.com/a/status/1?s=20&t=abc'), 'https://x.com/a/status/1');
  assert.equal(sanitizeUrlForModel('https://x.com/search?q=ai%20video&f=top'), 'https://x.com/search?q=ai%20video&f=top');
});

test('risk gate', () => {
  assert.ok(riskOfElement({ role: 'button', name: 'Like', testid: 'like' }));
  assert.ok(riskOfElement({ role: 'button', name: '5 Reposts. Repost', testid: 'retweet' }));
  assert.ok(riskOfElement({ role: 'button', name: 'Follow @someone', testid: '12345-follow' }));
  assert.ok(riskOfElement({ role: 'button', name: '关注', testid: '' }));
  assert.equal(riskOfElement({ role: 'link', name: 'Posts', href: '/a', testid: '' }), null);
  assert.equal(riskOfElement({ role: 'button', name: 'Show more', testid: '' }), null);
  assert.equal(riskOfElement({ role: 'link', name: '3h', href: '/a/status/1', testid: '' }), null);
  assert.ok(riskOfTyping({ testid: 'tweetTextarea_0', editable: true }));
  assert.equal(riskOfTyping({ testid: 'SearchBox_Search_Input', editable: false, name: 'Search query' }), null);
});

test('keys', () => {
  const ev = keyEvents('Enter');
  assert.deepEqual(ev.map((e) => e.type), ['keyDown', 'keyUp']);
  assert.equal(ev[0].text, '\r');
  const c = keyEvents('ctrl+a');
  assert.deepEqual(c.map((e) => [e.type, e.key]), [['rawKeyDown', 'Control'], ['rawKeyDown', 'a'], ['keyUp', 'a'], ['keyUp', 'Control']]);
  assert.equal(c[1].modifiers, 2);
  assert.equal(keyEvents('Backspace Backspace').length, 4);
  assert.equal(keyEvents('Tab', 3).length, 6);
  assert.equal(parseChord('cmd+shift+t').modifiers, 4 | 8);
  assert.throws(() => keyEvents('hyper+q'));
  assert.equal(modifierMask('ctrl+shift'), 10);
});

test('page script builds code with JSON args only', () => {
  const code = pageCall('find', { query: '"); alert(1); ("' });
  assert.ok(code.includes(JSON.stringify('"); alert(1); ("')));
  assert.ok(code.startsWith('(function pageAgent'));
});

test('probe and shots', () => {
  const stderr = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'v.mp4':
  Duration: 00:00:12.48, start: 0.000000, bitrate: 2100 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive), 720x1280 [SAR 1:1 DAR 9:16], 1966 kb/s, 30 fps, 30 tbr, 15360 tbn (default)
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 44100 Hz, stereo, fltp, 128 kb/s (default)`;
  const p = parseProbe(stderr);
  assert.equal(p.duration, 12.48);
  assert.equal(p.width, 720);
  assert.equal(p.height, 1280);
  assert.equal(p.fps, 30);
  assert.equal(p.hasAudio, true);
  assert.equal(aspectLabel(720, 1280), '9:16');
  const cuts = parseSceneTimes('[Parsed_showinfo_2 @ 0x] n:0 pts:1 pts_time:2.5 x\n n:1 pts_time:2.7 \n pts_time:7.1');
  assert.deepEqual(cuts, [2.5, 2.7, 7.1]);
  const shots = shotsFromCuts(cuts, 12.48);
  assert.deepEqual(shots.map((s) => [s.start, s.end]), [[0, 2.7], [2.7, 7.1], [7.1, 12.48]]);
  const tinyFirst = shotsFromCuts([0.2, 3], 6);
  assert.deepEqual(tinyFirst.map((s) => [s.start, s.end]), [[0, 3], [3, 6]]);
  const frames = pickFrames(shots, 8);
  assert.ok(frames.length <= 8 && frames.length >= 3);
  assert.ok(frames.every((f, i) => i === 0 || f.t >= frames[i - 1].t));
  const many = shotsFromCuts(Array.from({ length: 60 }, (_, i) => i + 1), 61);
  assert.equal(pickFrames(many, 24).length, 24);
});

test('hls and x urls', () => {
  const master = `#EXTM3U
#EXT-X-MEDIA:NAME="Audio",TYPE=AUDIO,GROUP-ID="audio-128000",AUTOSELECT=YES,URI="/amplify_video/1/pl/mp4a/128000/a.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=832000,RESOLUTION=480x852,CODECS="mp4a.40.2,avc1.4d001f",AUDIO="audio-128000"
/amplify_video/1/pl/avc1/480x852/b.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2176000,RESOLUTION=720x1280,CODECS="mp4a.40.2,avc1.640020",AUDIO="audio-128000"
/amplify_video/1/pl/avc1/720x1280/c.m3u8`;
  const v = pickHlsVariant(master, 'https://video.twimg.com/amplify_video/1/pl/m.m3u8');
  assert.equal(v.video, 'https://video.twimg.com/amplify_video/1/pl/avc1/720x1280/c.m3u8');
  assert.equal(v.audio, 'https://video.twimg.com/amplify_video/1/pl/mp4a/128000/a.m3u8');
  assert.equal(canonicalXUrl('https://twitter.com/Foo/status/123?s=20'), 'https://x.com/Foo/status/123');
  assert.ok(isXPost('https://x.com/foo/status/99'));
  assert.ok(!isXPost('https://x.com/foo'));
});

const CARD = {
  title: '一镜到底穿越', one_line: 'A one-take push through three spaces.',
  format: { aspect: '9:16', duration_s: 12.5, shot_count: 2, pace: 'slow, 5 cuts/min' },
  hook: 'Camera dives into a cup.', structure: ['hook', 'travel', 'reveal'],
  shots: [
    { idx: 1, start_s: 0, end_s: 6, shot_size: 'CU', angle: 'high', camera_move: 'push in', subject_action: 'cup', lighting: 'warm', transition_in: 'open', purpose: 'hook', reconstruction_prompt: 'macro push into {object}' },
    { idx: 2, start_s: 6, end_s: 12.5, shot_size: 'WS', angle: 'eye', camera_move: 'FPV', subject_action: 'city | street', lighting: 'dusk', transition_in: 'match cut', purpose: 'reveal', reconstruction_prompt: 'fpv over {place}' },
  ],
  style: { palette: 'amber', lighting: 'soft', lens_and_texture: 'macro', graphics_and_text: 'none' },
  sound_guess: 'music (guess)',
  techniques: [{ name: 'Portal push', how: 'end shot 1 on a dark hole, start shot 2 from black', evidence_shots: [1, 2], transferable: true }],
  tool_guess: { models: ['Seedance 2.5'], pipeline: 'first/last frame i2v', confidence: 'medium' },
  reproduction_plan: ['make keyframes', 'generate'],
  skill_draft: {
    name: 'Portal Push!', description: 'Use when the user wants a seamless one-take transition through objects.',
    when_to_use: ['one-take transitions'], inputs: ['subject'], workflow: ['1. plan', 'keyframes'],
    prompt_templates: [{ name: 'push', template: 'macro push into {object}' }], qa_checklist: ['no visible cut'], pitfalls: ['morph artifacts'],
  },
  uncertainties: ['audio'],
};

test('skill draft rendering', () => {
  assert.equal(slugify('Portal Push!'), 'portal-push');
  assert.equal(slugify('一镜到底').startsWith('technique-'), true);
  const md = renderSkillDraft({ ...CARD, skill_draft: { ...CARD.skill_draft, name: 'portal-push' } }, { post_url: 'https://x.com/a/status/1', author_handle: 'a' });
  assert.ok(md.startsWith('---\nname: portal-push\ndescription: "Use when'));
  assert.ok(md.includes('| 2 | 6.0–12.5 | WS | FPV | match cut | reveal |'));
  assert.ok(md.includes('2. keyframes'));
  const prompt = cardPrompt({ candidate: { post_url: 'https://x.com/a/status/1', post_text: 'hi' }, analysis: { duration: 12.5, width: 720, height: 1280, aspect: '9:16', fps: 30, shot_count: 2, avg_shot_s: 6.2, cuts_per_min: 4.8, audio: null, frames: [1, 2], shots: [{ idx: 1, start: 0, end: 6, dur: 6 }] }, language: 'Chinese' });
  assert.ok(prompt.includes('shot 1: 0.00–6.00 s'));
});

test('schemas are strict', () => {
  const check = (s, where) => {
    if (s.type === 'object') {
      assert.equal(s.additionalProperties, false, where);
      assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort(), where);
      for (const [k, v] of Object.entries(s.properties)) check(v, `${where}.${k}`);
    } else if (s.type === 'array') check(s.items, `${where}[]`);
  };
  check(CARD_SCHEMA, 'card');
  check(SKILL_SCHEMA, 'skill');
});

test('skill folder, path safety and zip', () => {
  assert.equal(safeRelPath('../x.md'), null);
  assert.equal(safeRelPath('templates/a.json'), 'templates/a.json');
  assert.equal(safeRelPath('scripts/run.py'), null);
  assert.equal(safeRelPath('SKILL.md'), null);
  assert.equal(safeRelPath('/etc/passwd'), null);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sslab-'));
  const skill = { name: 'portal-push', description: 'd "quoted"', skill_md_body: '# Portal push\n\nBody', files: [{ path: 'templates/prompts.json', content: '{}' }, { path: '../evil.md', content: 'x' }, { path: 'run.sh', content: 'rm -rf /' }], changelog: 'first' };
  const cards = [{ card: CARD, source: { post_url: 'https://x.com/a/status/1', author_handle: 'a' }, review: { rating: 5 } }];
  const dir = writeSkillFolder({ root, skill, cards, model: 'm' });
  assert.ok(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8').startsWith('---\nname: portal-push\ndescription: "d \\"quoted\\""'));
  assert.ok(fs.existsSync(path.join(dir, 'templates/prompts.json')));
  assert.ok(!fs.existsSync(path.join(root, 'evil.md')));
  assert.ok(!fs.existsSync(path.join(dir, 'run.sh')));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'provenance.json'))).version, 1);
  writeSkillFolder({ root, skill, cards, model: 'm' });
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'provenance.json'))).version, 2);
  const zip = zipDir(dir, path.join(root, 'out.zip'));
  try {
    const listing = execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip());print("\\n".join(z.namelist()))', zip]).toString();
    assert.ok(listing.startsWith('None'));
    assert.ok(listing.includes('portal-push/SKILL.md'));
    assert.ok(listing.includes('portal-push/references/sources.md'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  fs.rmSync(root, { recursive: true, force: true });
});

test('remote catalog validation', async () => {
  const { normalizeCatalog } = await import('../src/main/registry.mjs');
  const c = normalizeCatalog(
    {
      title: 'Team skills',
      skills: [
        { name: 'portal-push', description: 'd', zip: 'packages/portal-push.zip', sha256: 'A'.repeat(64), files: 3, size: 900 },
        { name: 'evil', zip: 'http://insecure.example/x.zip' },
        { name: '../escape', zip: 'packages/x.zip' },
        { name: 'nozip' },
      ],
    },
    'https://cdn.example.com/lib/catalog.json',
  );
  assert.equal(c.skills.length, 3);
  assert.equal(c.skills[0].zip, 'https://cdn.example.com/lib/packages/portal-push.zip');
  assert.equal(c.skills[0].sha256, 'a'.repeat(64));
  assert.equal(c.skills[1].zip, null, 'http zip dropped');
  assert.equal(c.skills[2].name, 'nozip');
  assert.throws(() => normalizeCatalog({ skills: 'no' }, 'https://x/y.json'));
});

test('remote package install is sandboxed', async () => {
  const { installZipBuffer, zipMemberPath } = await import('../src/main/registry.mjs');
  const crypto = await import('node:crypto');
  assert.equal(zipMemberPath('portal-push/SKILL.md', 'portal-push'), 'SKILL.md');
  assert.equal(zipMemberPath('portal-push/templates/', 'portal-push'), null);
  assert.throws(() => zipMemberPath('../../etc/passwd', 'portal-push'));
  assert.throws(() => zipMemberPath('portal-push/run.sh', 'portal-push'));
  assert.throws(() => zipMemberPath('portal-push/a/b/c/d/e.md', 'portal-push'));

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sslab-reg-'));
  const src = path.join(root, 'src', 'portal-push');
  fs.mkdirSync(path.join(src, 'templates'), { recursive: true });
  fs.writeFileSync(path.join(src, 'SKILL.md'), '---\nname: portal-push\ndescription: "x"\n---\n\nbody\n');
  fs.writeFileSync(path.join(src, 'templates', 'p.json'), '{"a":1}');
  const zip = zipDir(src, path.join(root, 'p.zip'));
  const buf = fs.readFileSync(zip);
  const digest = crypto.createHash('sha256').update(buf).digest('hex');
  assert.throws(() => installZipBuffer({ buf, name: 'portal-push', destRoot: path.join(root, 'dest'), expectSha256: 'b'.repeat(64) }), /digest/);
  const r = installZipBuffer({ buf, name: 'portal-push', destRoot: path.join(root, 'dest'), expectSha256: digest });
  assert.deepEqual(r.files.sort(), ['SKILL.md', 'templates/p.json']);
  assert.ok(fs.existsSync(path.join(r.dir, 'templates', 'p.json')));
  assert.ok(!fs.existsSync(path.join(root, 'dest', 'portal-push.incoming-' + process.pid)));
  // reinstall keeps a backup of the previous copy
  installZipBuffer({ buf, name: 'portal-push', destRoot: path.join(root, 'dest') });
  assert.ok(fs.readdirSync(path.join(root, 'dest')).some((n) => n.startsWith('portal-push.bak-')));
  fs.rmSync(root, { recursive: true, force: true });
});

test('segment screening logic', async () => {
  const { slidingWindows, snapToCuts, nms, weighted, coarseKeep, parseModelJson, shotsInSegments, iou } = await import('../src/main/media/screen.mjs');
  assert.deepEqual(slidingWindows(10, 8, 4), [{ start: 0, end: 10 }], 'short video = one window');
  const w = slidingWindows(30.18, 8, 4);
  assert.equal(w[0].start, 0);
  assert.equal(w[w.length - 1].end, 30.18, 'last window reaches the end');
  assert.ok(w.every((x) => x.end - x.start >= 4.8 - 1e-9), 'no tiny tail window');
  assert.ok(w.every((x, i) => i === 0 || x.start > w[i - 1].start));
  assert.deepEqual(snapToCuts({ start: 4, end: 12 }, [2.92, 6.58, 11.42], 30), { start: 2.92, end: 11.42 });
  assert.deepEqual(snapToCuts({ start: 0, end: 8 }, [2.9], 30), { start: 0, end: 8 }, 'edges stay when no cut nearby');
  assert.equal(iou({ start: 0, end: 8 }, { start: 4, end: 12 }), 1 / 3);
  const kept = nms([{ start: 0, end: 8, s: 9 }, { start: 2, end: 10, s: 8 }, { start: 16, end: 24, s: 7 }], (x) => x.s, 0.5);
  assert.deepEqual(kept.map((x) => x.s), [9, 7]);
  assert.equal(weighted({ cinematic: 10, emotion_narrative: 10, completeness: 10, distinctiveness: 10, reproducibility: 10 }), 10);
  assert.equal(weighted({ cinematic: 8, emotion_narrative: 6, completeness: 4, distinctiveness: 6, reproducibility: 10 }), 6.6);
  const wins = [2, 9, 8, 3, 7, 1].map((score, i) => ({ start: i * 4, end: i * 4 + 8, idx: i, coarse: { score } }));
  const keep = coarseKeep(wins, { minScore: 6, keepFrac: 0.4, maxKeep: 8, minKeep: 2 });
  assert.deepEqual(keep.map((x) => x.coarse.score), [9, 8, 7], 'top 40% that score at least 6 pass');
  const dup = coarseKeep([{ start: 0, end: 8, coarse: { score: 9 } }, { start: 1, end: 9, coarse: { score: 8 } }, { start: 20, end: 28, coarse: { score: 7 } }, { start: 30, end: 38, coarse: { score: 2 } }, { start: 40, end: 48, coarse: { score: 1 } }]);
  assert.deepEqual(dup.map((x) => x.coarse.score), [9, 7], 'a near-duplicate window is dropped');
  assert.deepEqual(parseModelJson('```json\n{"score": 7}\n```'), { score: 7 });
  assert.deepEqual(parseModelJson('Here: {"a":1} done'), { a: 1 });
  assert.throws(() => parseModelJson('no json'));
  const shots = [{ idx: 1, start: 0, end: 3, dur: 3 }, { idx: 2, start: 3, end: 7, dur: 4 }, { idx: 3, start: 7, end: 12, dur: 5 }];
  assert.deepEqual(shotsInSegments(shots, [{ start: 2, end: 8 }]).map((s) => [s.idx, s.start, s.end]), [[1, 2, 3], [2, 3, 7], [3, 7, 8]]);
});

test('coarse score and segment merge', async () => {
  const { coarseScore, mergeSegments, shotsInSegments } = await import('../src/main/media/screen.mjs');
  assert.equal(coarseScore({ craft: 8, story: 6, distinct: 7 }), 7);
  assert.equal(coarseScore({ craft: 9, story: 4, distinct: 6 }), 6.3);
  assert.equal(coarseScore({ score: 5 }), 5);
  assert.equal(coarseScore({}), null);
  assert.deepEqual(mergeSegments([{ start: 26.5, end: 34.38 }, { start: 21.67, end: 27.1 }, { start: 40, end: 45 }]), [{ start: 21.67, end: 34.38 }, { start: 40, end: 45 }]);
  const shots = [{ idx: 1, start: 20, end: 26.5, dur: 6.5 }, { idx: 2, start: 26.5, end: 30, dur: 3.5 }];
  assert.equal(shotsInSegments(shots, [{ start: 21.67, end: 27.1 }, { start: 26.5, end: 34.38 }]).length, 2, 'overlapping picks do not duplicate shots');
});

test('first JSON object extraction', async () => {
  const { firstJsonObject, parseJsonReply } = await import('../src/main/llm.mjs');
  assert.equal(firstJsonObject('x {"a":"}{","b":[1,{"c":2}]} tail {"d":3}'), '{"a":"}{","b":[1,{"c":2}]}');
  assert.equal(firstJsonObject('no json here'), null);
  assert.deepEqual(parseJsonReply({ content: [{ type: 'text', text: '{"t":1}\n\nThat is the card. {not json}' }] }), { t: 1 });
});

test('ffmpeg download: unpacks, test-runs, and refuses a truncated or broken binary', { skip: process.platform === 'win32' }, async () => {
  const { downloadFfmpeg, ffmpegUrl } = await import('../src/main/media/tools.mjs');
  const zlib = await import('node:zlib');
  assert.match(ffmpegUrl('darwin', 'arm64'), /ffmpeg-static\/releases\/download\/b[\d.]+\/ffmpeg-darwin-arm64\.gz$/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-'));
  const serve = (buf) => async () => new Response(zlib.gzipSync(buf), { headers: { 'content-length': '0' } });
  const good = Buffer.concat([Buffer.from('#!/bin/sh\necho ffmpeg version test\nexit 0\n#'), Buffer.alloc(5_100_000, 120)]);
  const seen = [];
  const dest = await downloadFfmpeg({ fetchImpl: serve(good), dest: path.join(dir, 'ffmpeg'), onProgress: (p) => seen.push(p.got) });
  assert.ok(fs.existsSync(dest) && seen.length);
  await assert.rejects(downloadFfmpeg({ fetchImpl: serve(Buffer.from('tiny')), dest: path.join(dir, 'b') }), /truncated/);
  const broken = Buffer.concat([Buffer.from('#!/bin/sh\nexit 3\n#'), Buffer.alloc(5_100_000, 120)]);
  await assert.rejects(downloadFfmpeg({ fetchImpl: serve(broken), dest: path.join(dir, 'c') }), /does not run/);
  assert.ok(!fs.existsSync(path.join(dir, 'c')) && !fs.existsSync(path.join(dir, 'c.part')));
});

test('packaging slims bundled JSON: minified, and reference cards drop what their SKILL.md already holds', async () => {
  const os = await import('node:os');
  const { slimResources, CARD_DROP } = await import('../scripts/slim-resources.mjs');
  const d = fs.mkdtempSync(path.join(os.default.tmpdir(), 'slim-'));
  const ref = path.join(d, 'skills', 'references', 'x');
  const cand = path.join(d, 'cands', 'y');
  fs.mkdirSync(ref, { recursive: true });
  fs.mkdirSync(cand, { recursive: true });
  const card = { title: 't', shots: [{ idx: 1, reconstruction_prompt: 'keep' }], techniques: [], skill_draft: { name: 'x' }, reproduction_plan: ['a'], tool_guess: { models: [] }, uncertainties: ['u'] };
  fs.writeFileSync(path.join(ref, 'card.json'), JSON.stringify(card, null, 2));
  fs.writeFileSync(path.join(ref, 'SKILL.md'), '# x');
  fs.writeFileSync(path.join(cand, 'card.json'), JSON.stringify(card, null, 2)); // no SKILL.md beside it: kept whole
  fs.writeFileSync(path.join(d, 'catalog.json'), JSON.stringify({ a: [1, 2] }, null, 2));
  fs.writeFileSync(path.join(d, 'broken.json'), '{ not json');
  const r = slimResources(d);
  assert.equal(r.files, 3);
  const slim = JSON.parse(fs.readFileSync(path.join(ref, 'card.json'), 'utf8'));
  for (const k of CARD_DROP) assert.equal(slim[k], undefined);
  assert.equal(slim.shots[0].reconstruction_prompt, 'keep');
  assert.ok(JSON.parse(fs.readFileSync(path.join(cand, 'card.json'), 'utf8')).skill_draft);
  assert.equal(fs.readFileSync(path.join(d, 'catalog.json'), 'utf8'), '{"a":[1,2]}');
  assert.equal(fs.readFileSync(path.join(d, 'broken.json'), 'utf8'), '{ not json');
});
