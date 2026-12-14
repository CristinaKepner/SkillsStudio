import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { findTools } from '../../src/main/media/tools.mjs';
import { renderLocalShot, verifyMotionClip } from '../../src/main/lab/remotion.mjs';
import { motionWorkspace } from '../../src/main/lab/motion-codex.mjs';

const { ffmpeg } = findTools({ refresh: true });
if (!ffmpeg) throw Error('Install FFmpeg before running the renderer check.');
const id = '00000000-0000-4000-8000-000000000001';
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-smoke-'));
try {
  const { cwd } = await motionWorkspace(dir, id);
  const scene = path.join(cwd, 'shots', id, 'Scene.tsx');
  await fs.writeFile(path.join(cwd, 'shared', 'palette.ts'), `export const colors = ['red', 'blue'];`);
  await fs.writeFile(scene, `import React from 'react'; import {AbsoluteFill,useCurrentFrame} from 'remotion'; import {colors} from '../../shared/palette'; export default function Scene(){return <AbsoluteFill style={{background:colors[useCurrentFrame()<12?0:1]}}/>}`);
  await renderLocalShot(cwd, id, 320, 180, 24, dir);
  const file = path.join(dir, 'clip.mp4');
  await verifyMotionClip(ffmpeg, file, 320, 180, 24);
  const px = execFileSync(ffmpeg, ['-v', 'error', '-i', file, '-vf', 'scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
  assert.ok(px[0] > 220 && px[2] < 30 && px.at(-1) > 220 && px.at(-3) < 30, 'expected red first frame, blue last frame');
  await fs.writeFile(scene, `import '../../../outside.jsx'; export default function Scene(){return null}`);
  await assert.rejects(renderLocalShot(cwd, id, 320, 180, 24, dir), /Unsupported shot import/);
  console.log('Rendered and decoded 24 frames locally and rejected an import outside the snapshot.');
} finally { await fs.rm(dir, { recursive: true, force: true }); }
