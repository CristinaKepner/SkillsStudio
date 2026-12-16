import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { inspectMedia, projectMedia } from '../src/main/lab/project-media.mjs';
import { LabStore } from '../src/main/lab/store.mjs';
import { findTools } from '../src/main/media/tools.mjs';

const { ffmpeg } = findTools({ refresh: true });
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'media query '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = new LabStore(dir);
  const project = store.create();
  project.assets.final = { file: store.rel(project.id, 'local-only.mp4') };
  return { store, project, ffmpeg };
}

test('media queries page by ID without exposing source paths or entire cue arrays', async t => {
  const ctx = fixture(t);
  ctx.project.footage = Array.from({ length: 40 }, (_, i) => ({ id: `f${i}`, path: `/private/${i}.mp4`, name: 'Footage' }));
  ctx.references = [{ file: '/private/ref.mov', title: 'Reference' }];
  const index = projectMedia(ctx);
  const first = await inspectMedia(index, { action: 'list' });
  assert.deepEqual(first.items.slice(0, 3).map(x => x.id), ['film', 'ref:1', 'footage:f0']);
  assert.equal(first.next, 12);
  assert.doesNotMatch(JSON.stringify(first), /private|local-only/);
  assert.equal((await inspectMedia(index, { action: 'list', offset: first.next })).items[0].id, 'footage:f10');
  await assert.rejects(inspectMedia(index, { action: 'cuts', seconds: 31 }), /30 seconds/);
  await assert.rejects(inspectMedia(index, { action: 'audio', media: '/private/0.mp4' }), /Unknown media/);
  index.cues = path.join(ctx.store.dir(ctx.project.id), 'cues.json');
  const frames = Array.from({ length: 300 }, (_, frame) => ({ frame, ms: frame * 40, flow: 1 }));
  fs.writeFileSync(index.cues, JSON.stringify({ frames, cuts_ms: [240, 1200, 2120], ocr_changes: [{ ms: 1240, text: 'x'.repeat(4096) }] }));
  const result = await inspectMedia(index, { action: 'cues', start: 1, seconds: 1 });
  assert.deepEqual(result.cuts_ms, [1200]);
  assert.equal(result.total, 25);
  assert.equal(result.items[0].frame, 25);
  assert.equal(result.items.length, 12);
  assert.ok(JSON.stringify(result).length < 1024);
});

test('local media CLI returns windowed levels, absolute cuts and a local sheet path only', { skip: !ffmpeg }, t => {
  const ctx = fixture(t);
  const index = projectMedia(ctx);
  const input = index.items[0].file;
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=160x90:r=24:d=1',
    '-f', 'lavfi', '-i', 'color=white:s=160x90:r=24:d=1', '-f', 'lavfi', '-i', 'sine=f=440:d=2',
    '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-map', '2:a', '-c:v', 'libx264', '-c:a', 'aac', input]);
  const manifest = path.join(ctx.store.dir(ctx.project.id), 'index.json');
  fs.writeFileSync(manifest, JSON.stringify(index));
  function query(...args) {
    const data = execFileSync(process.execPath, ['src/main/lab/media-cli.mjs', ...args], {
      env: { ...process.env, SKILLSLAB_MEDIA_INDEX: manifest }, encoding: 'utf8', maxBuffer: 4096,
    });
    assert.doesNotMatch(data, /base64|local-only\.mp4/);
    return JSON.parse(data);
  }
  assert.deepEqual(query('cuts', 'film', '0.5', '1').items, [1000]);
  assert.deepEqual(query('cuts', 'film', '0', '0.5').items, []);
  const audio = query('audio', 'film', '0.5', '1');
  assert.ok(audio.mean_db < -15 && audio.mean_db > -28);
  const sheet = query('sheet', 'film', '0', '2');
  assert.equal(fs.readFileSync(sheet.localFile).readUInt16BE(0), 0xffd8);
  assert.equal(sheet.localFile, query('sheet', 'film', '0', '2').localFile);
});
