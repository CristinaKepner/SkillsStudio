import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import ffmpeg from 'ffmpeg-static';
import { verifyMotionClip } from '../src/main/lab/remotion.mjs';

test('accepts a decodable shot only at the contracted size, frame count and rate', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-contract-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'clip.mp4');
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=320x180:r=24', '-frames:v', '24', file]);
  await verifyMotionClip(ffmpeg, file, 320, 180, 24);
  await assert.rejects(verifyMotionClip(ffmpeg, file, 320, 180, 23));
  await assert.rejects(verifyMotionClip(ffmpeg, file, 180, 320, 24));
});
