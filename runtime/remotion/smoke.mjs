// Run from the repository root after building skillsstudio-motion:1. No model calls.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ffmpeg from 'ffmpeg-static';
import { verifyMotionClip } from '../../src/main/lab/remotion.mjs';

const id = '00000000-0000-4000-8000-000000000001';
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-smoke-'));
try {
  const shot = path.join(dir, 'shots', id);
  await fs.mkdir(shot, { recursive: true });
  await fs.writeFile(path.join(shot, 'Scene.tsx'), `import React from 'react'; import {AbsoluteFill,useCurrentFrame} from 'remotion'; export default function Scene(){return <AbsoluteFill style={{background:useCurrentFrame()<12?'red':'blue'}}/>}`);
  const archive = execFileSync('tar', ['-cf', '-', '-C', dir, 'shots']);
  const video = execFileSync('docker', ['run', '--rm', '--pull=never', '-i', '--network=none', '--user', 'node', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--shm-size=512m', 'skillsstudio-motion:1', 'node', '/opt/motion/render.cjs', id, '320', '180', '24'], { input: archive, timeout: 180000 });
  const file = path.join(dir, 'clip.mp4');
  await fs.writeFile(file, video);
  await verifyMotionClip(ffmpeg, file, 320, 180, 24);
  const px = execFileSync(ffmpeg, ['-v', 'error', '-i', file, '-vf', 'scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
  assert.ok(px[0] > 220 && px[2] < 30 && px.at(-1) > 220 && px.at(-3) < 30, 'expected red first frame, blue last frame');
  console.log('Rendered and decoded a 24-frame Remotion shot offline.');
  await fs.writeFile(path.join(shot, 'Scene.tsx'), `import React from 'react'; export default function Scene(){return <div style={{position:'absolute',left:0,top:0,width:80,height:80,background:'red'}}/>}`);
  const overlayArchive = execFileSync('tar', ['-cf', '-', '-C', dir, 'shots']);
  const overlay = execFileSync('docker', ['run', '--rm', '--pull=never', '-i', '--network=none', '--user', 'node', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--shm-size=512m', 'skillsstudio-motion:1', 'node', '/opt/motion/render.cjs', id, '320', '180', '24', 'overlay', '6', '18'], { input: overlayArchive, timeout: 180000, maxBuffer: 64 << 20 });
  const layerFile = path.join(dir, 'overlay.mov');
  await fs.writeFile(layerFile, overlay);
  await verifyMotionClip(ffmpeg, layerFile, 320, 180, 24);
  const alphaAt = (x, y, time) => execFileSync(ffmpeg, ['-v', 'error', '-i', layerFile, '-ss', String(time), '-vf', `alphaextract,crop=1:1:${x}:${y},format=gray`, '-frames:v', '1', '-f', 'rawvideo', '-'])[0];
  assert.equal(alphaAt(20, 20, 0), 0, 'foreground is absent before the time window');
  assert.equal(alphaAt(20, 20, 0.5), 255, 'foreground is opaque during the time window');
  assert.equal(alphaAt(200, 100, 0.5), 0, 'background is transparent');
  assert.equal(alphaAt(20, 20, 23 / 24), 0, 'foreground is absent after the time window');
  console.log('Rendered ProRes 4444 with transparent background and enforced start/end frames offline.');
} finally { await fs.rm(dir, { recursive: true, force: true }); }
