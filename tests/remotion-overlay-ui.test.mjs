import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { findTools } from '../src/main/media/tools.mjs';

test('real Lab UI manages a Remotion layer on an ordinary shot', { skip: !findTools({ refresh: true }).ffmpeg || (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) }, async () => {
  const { default: electron } = await import('electron');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'overlay-app-'));
  try {
    await fs.writeFile(path.join(dir, 'settings.json'), JSON.stringify({ onboarded: true, autoCheckUpdates: false }));
    const env = { ...process.env, SKILLSLAB_USER_DATA: dir, SKILLSLAB_WORKSPACE: path.join(dir, 'workspace'), SKILLSLAB_SELFTEST: fileURLToPath(new URL('./remotion-overlay-selftest.mjs', import.meta.url)) };
    delete env.ELECTRON_RUN_AS_NODE;
    const { stdout } = await promisify(execFile)(electron, ['.'], { cwd: fileURLToPath(new URL('..', import.meta.url)), env, timeout: 60000 });
    assert.match(stdout, /Real Lab UI attaches, validates, saves, estimates, compares and removes/);
  } catch (err) { assert.fail([err.stdout, err.stderr || err.message].filter(Boolean).join('\n')); }
  finally { await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }); }
});
