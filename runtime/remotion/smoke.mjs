// Run from the repository root after building skillsstudio-motion:1. No model calls.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { findTools } from '../../src/main/media/tools.mjs';
import { motionSnapshot, verifyMotionClip } from '../../src/main/lab/remotion.mjs';
import { motionWorkspace } from '../../src/main/lab/motion-codex.mjs';

const { ffmpeg } = findTools({ refresh: true });
if (!ffmpeg) throw Error('Install FFmpeg before running the renderer check.');

const image = process.argv[2] || 'skillsstudio-motion:1';
const id = '00000000-0000-4000-8000-000000000001';
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-smoke-'));
try {
  const { cwd } = await motionWorkspace(dir, id);
  const shot = path.join(cwd, 'shots', id);
  await fs.writeFile(path.join(shot, 'Scene.tsx'), `import React from 'react'; import {AbsoluteFill,useCurrentFrame} from 'remotion'; export default function Scene(){return <AbsoluteFill style={{background:useCurrentFrame()<12?'red':'blue'}}/>}`);
  const archive = await motionSnapshot(cwd, id);
  const video = execFileSync('docker', ['run', '--rm', '--pull=never', '-i', '--network=none', '--user', 'node', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--shm-size=512m', image, 'node', '/opt/motion/render.cjs', id, '320', '180', '24'], { input: archive, timeout: 180000 });
  const file = path.join(dir, 'clip.mp4');
  await fs.writeFile(file, video);
  await verifyMotionClip(ffmpeg, file, 320, 180, 24);
  const px = execFileSync(ffmpeg, ['-v', 'error', '-i', file, '-vf', 'scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
  assert.ok(px[0] > 220 && px[2] < 30 && px.at(-1) > 220 && px.at(-3) < 30, 'expected red first frame, blue last frame');
  console.log('Rendered and decoded a 24-frame Remotion shot offline.');
} finally { await fs.rm(dir, { recursive: true, force: true }); }
