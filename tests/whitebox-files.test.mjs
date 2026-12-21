import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkProgram, libraryProgram, whiteboxFiles } from '../src/main/whitebox.mjs';
import { reconstructObservations } from '../src/main/reconstruction/agent.mjs';

const resources = fileURLToPath(new URL('../resources/', import.meta.url));
const camera = [{ t: 0, position: [0, 1, 4], target: [0, 1, 0], fov: 40 }];
const marks = { duration: 3, shots: [{ start: 0, end: 3, camera }] };
test('the observation importer, editor and validator agree on lens types', () => {
  const lens = { ...camera[0], gateOffset: [.1, -.2], orthoHeight: 4 };
  const p = checkProgram(reconstructObservations({ shots: [{ start: 0, end: 2, camera: [lens] }] }));
  const k = p.scenes[0].shots[0].camera[0];
  assert.deepEqual(k.gateOffset, lens.gateOffset);
  assert.equal(k.orthoHeight, 4);
  k.orthoHeight = 0;
  assert.throws(() => checkProgram(p), /orthographic/);
  k.orthoHeight = 4;
  k.gateOffset = [1, 2, 3];
  assert.throws(() => checkProgram(p), /shift/);
});
test('all library entries have playable local geometry for their full annotated interval', async () => {
  const cat = JSON.parse(await readFile(path.join(resources, 'catalog.json'), 'utf8'));
  const items = cat.skills.filter(item => item.pack === '3d-long-video');
  assert.equal(items.length, 20);
  for (const item of items) {
    const { program, videoUrl, videoOffset } = await libraryProgram(resources, item.name);
    assert.ok(videoUrl.startsWith('sslab://pv/longform/'));
    assert.equal(videoOffset > 0, item.longform.coverage !== 'full');
    assert.equal(Math.round(program.duration * program.fps), item.longform.stats.frames);
    const shots = program.scenes.flatMap(s => s.shots);
    assert.ok(shots.length >= item.longform.shotCount);
    assert.ok(program.scenes.some(s => s.objects.length > 0));
    assert.equal(shots[0].start, 0);
    assert.equal(shots.at(-1).end, program.duration);
  }
  await assert.rejects(libraryProgram(resources, '../wb-case-01'), /Unknown/);
});

async function setup(t, overrides = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'whitebox-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const video = path.join(root, 'a.webm');
  const json = path.join(root, 'a.json');
  await writeFile(video, 'abcdefghij');
  await writeFile(json, JSON.stringify(marks));
  const paths = [json, video];
  const files = whiteboxFiles({
    dialog: { showOpenDialog: () => ({ filePaths: paths }), showSaveDialog: () => ({ filePath: json }) },
    win: () => null, resources, needFfmpeg: () => 'ffmpeg', emit: () => {},
    reconstruct: (_, { observations }) => reconstructObservations(observations),
    fromMarks: reconstructObservations, ...overrides,
  });
  return { files, paths, json };
}

test('video + observations, seekable media capability, revoke, save and reopen', async t => {
  const { files, paths, json } = await setup(t);
  const { program, videoUrl } = await files.open();
  const key = new URL(videoUrl).pathname.slice(1);
  assert.deepEqual(program.scenes[0].shots[0].camera, camera);
  assert.equal(files.media('a.webm').status, 404);
  const part = files.media(key, { range: 'bytes=2-4' });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-type'), 'video/webm');
  assert.equal(await part.text(), 'cde');
  files.close();
  assert.equal(files.media(key).status, 404);
  paths.pop();
  assert.deepEqual((await files.open()).program.scenes[0].shots[0].camera, camera);
  program.scenes[0].shots[0].camera[0].fov = 52;
  assert.equal(await files.save('json', JSON.stringify(program)), true);
  assert.deepEqual((await files.open()).program, program);
  const bytes = await readFile(json);
  await assert.rejects(files.save('webm', bytes), /Invalid render/);
  await assert.rejects(files.save('json', '{"version":1}'), /Invalid/);
  assert.deepEqual(await readFile(json), bytes);
});

test('a cancelled reconstruction cannot expose a stale source or overlap another job', async t => {
  let started;
  const ready = new Promise(r => { started = r; });
  const { files } = await setup(t, { reconstruct: (_, { signal }) => new Promise((_, reject) => {
    started();
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }) });
  const pending = files.open();
  await ready;
  assert.ok(files.busy());
  await assert.rejects(files.open(), /Already/);
  files.close();
  assert.equal(await pending, null);
  assert.equal(files.busy(), false);
});

test('reject degenerate geometry and gaps in edited programs before rendering', () => {
  const p = reconstructObservations(marks);
  p.scenes[0].shots[0].camera[0].target = [0, 1, 4];
  assert.throws(() => checkProgram(p), /Invalid/);
  p.scenes[0].shots[0].camera[0].target = [0, 1, 0];
  p.scenes[0].shots[0].start = 1;
  assert.throws(() => checkProgram(p), /Invalid/);
});
