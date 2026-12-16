import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { code2AnythingWorkspace } from '../src/main/lab/code2anything.mjs';
import { motionSnapshot } from '../src/main/lab/remotion.mjs';

async function project(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'motion work '));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

test('Code2Anything resumes the existing Remotion thread for both scenes and scores', async t => {
  const root = await project(t);
  const thread = path.join(root, 'remotion', 'thread');
  const id = randomUUID();
  await fs.mkdir(path.dirname(thread));
  await fs.writeFile(thread, id);
  const scene = await code2AnythingWorkspace(root, randomUUID());
  const score = await code2AnythingWorkspace(root);
  assert.equal(scene.session, thread);
  assert.equal(score.session, thread);
  assert.equal(await fs.readFile(score.session, 'utf8'), id);
});

test('the renderer gets the selected shot and shared source only, never CLI state or other shots', async t => {
  const root = await project(t);
  const id = randomUUID();
  const other = randomUUID();
  const { cwd, home } = await code2AnythingWorkspace(root, id);
  await code2AnythingWorkspace(root, other);
  await fs.writeFile(path.join(home, 'private'), 'not-for-renderer');
  await fs.writeFile(path.join(cwd, 'shared', 'Palette.ts'), 'export const blue = 1;');
  await fs.writeFile(path.join(cwd, 'shots', id, 'Scene.tsx'), 'export default function Scene() {return null}');
  await fs.writeFile(path.join(cwd, 'shots', other, 'Scene.tsx'), 'other scene');
  const archive = await motionSnapshot(cwd, id, await project(t));
  const list = execFileSync('tar', ['-tf', '-'], { input: archive, encoding: 'utf8' });
  assert.deepEqual(list.trim().split(/\r?\n/).filter(file => !file.endsWith('/')).sort(), ['shared/Palette.ts', `shots/${id}/Scene.tsx`]);
  assert.doesNotMatch(archive.toString(), /not-for-renderer|other scene/);
  await fs.link(path.join(home, 'private'), path.join(cwd, 'shared', 'secret'));
  await assert.rejects(motionSnapshot(cwd, id, await project(t)), /普通文件/);
});

test('Codex workspace cannot redirect shot writes through a directory link', async t => {
  const root = await project(t);
  const id = randomUUID();
  const { cwd, home } = await code2AnythingWorkspace(root);
  await fs.symlink(home, path.join(cwd, 'shots', id), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(code2AnythingWorkspace(root, id), /普通目录/);
  await assert.rejects(motionSnapshot(cwd, id, await project(t)), /普通文件/);
});
