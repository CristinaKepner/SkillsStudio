import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { motionSkillInvocation } from './motion-skills.mjs';
import { motionAuthorConfig } from './motion-gateway.mjs';

const exec = promisify(execFile);
const image = 'skillsstudio-motion:1';
const sizes = { '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [720, 720] };
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

async function container(name, flags, command, input, signal, authorEnv) {
  signal?.throwIfAborted();
  const args = ['run', '--rm', '--pull=never', '--name', name, '--init', '-i', '--user', 'node', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--pids-limit=256', '--memory=3g', '--cpus=2', ...flags, image, ...command];
  const proc = exec('docker', args, { env: authorEnv ? { ...process.env, ...authorEnv } : process.env, encoding: 'buffer', maxBuffer: 64 << 20, timeout: 300000, signal, windowsHide: true });
  proc.child.stdin.on('error', () => {});
  proc.child.stdin.end(input);
  try { return (await proc).stdout; }
  catch (err) {
    if (signal?.aborted || err.killed || err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') await exec('docker', ['rm', '-f', name], { timeout: 10000 }).catch(() => {});
    signal?.throwIfAborted();
    let detail = String(err.stderr || err.code).trim();
    for (const [k, v] of Object.entries(authorEnv || {})) if (/TOKEN|API_KEY/.test(k) && v) detail = detail.replaceAll(v, '[redacted]');
    throw Error(`Remotion runtime: ${detail.slice(-1000) || 'container failed'} (see runtime/remotion/README.md)`);
  }
}

export async function verifyMotionClip(ffmpeg, file, width, height, frames, signal) {
  // -fps_mode is ffmpeg 5.1+; an older system ffmpeg (which the app uses when one is installed) knows -vsync.
  const run = (mode) => exec(ffmpeg, ['-v', 'error', '-xerror', '-i', file, '-map', '0:v:0', mode, 'passthrough', '-f', 'framemd5', '-'], { signal, timeout: 60000 });
  const { stdout: raw } = await run('-fps_mode').catch((e) => (/Unrecognized option 'fps_mode'/.test(String(e.stderr)) ? run('-vsync') : Promise.reject(e)));
  const stdout = raw.replaceAll(String.fromCharCode(13), '');
  if (!stdout.includes(`#dimensions 0: ${width}x${height}\n`) || !stdout.includes('#tb 0: 1/24\n') || stdout.split('\n').filter(l => /^0,/.test(l)).length !== frames) throw Error('动画成品的尺寸、帧率或帧数不符。');
}

export async function renderRemotionShot(ctx, shot) {
  const { store, project, signal } = ctx;
  if (!uuid.test(shot.motionId)) throw Error('分镜缺少有效的动画 ID，请重新规划分镜。');
  const [width, height] = sizes[project.ratio] || sizes['16:9'];
  const frames = Math.round(24 * shot.seconds);
  if (!Number.isInteger(frames) || frames < 1 || frames > 360) throw Error('动画分镜时长须在 15 秒以内。');
  const author = await motionAuthorConfig();
  const dir = store.dir(project.id);
  const prefix = 'ss-motion-' + createHash('sha256').update(path.resolve(dir)).digest('hex').slice(0, 24);
  const work = `${prefix}-src:/work`;
  const sessionFile = path.join(dir, 'motion-session.json');
  const session = await fs.readFile(sessionFile, 'utf8').then(JSON.parse).catch(e => { if (e.code !== 'ENOENT') throw e; return null; });
  if (session && !uuid.test(session.id)) throw Error('动画 session ID 无效。');
  const id = session?.id || randomUUID();
  const entry = `shots/${shot.motionId}/Scene.tsx`;
  const spec = { entry, width, height, fps: 24, frames, brief: project.brief, director: project.plan.director, storyboard: project.plan.shots.map(s => ({ n: s.n, what: s.what })), currentShot: shot };
  const prompt = `Create or revise this silent Remotion shot in /work. Write a default-export React component to ${entry}. Use installed React and Remotion; share reusable components in /work/shared. Use frame-driven animation. The host registers and renders the composition. Do not edit other shots. Job:\n${JSON.stringify(spec)}`;
  let repair;
  for (let attempt = 0; attempt < 2; attempt++) {
    const ticket = randomUUID();
    const invoke = (flags, cmd, data, env) => container(`${prefix}-${ticket}`, flags, cmd, data, signal, env);
    const job = motionSkillInvocation(ctx.motionSkills?.(), [...author.command, '-p', '--dangerously-skip-permissions', '--strict-mcp-config', '--setting-sources', '', '--output-format', 'json', session || attempt ? '--resume' : '--session-id', id], attempt ? repair : prompt);
    const response = await invoke(['-v', work, '-v', `${prefix}-history:/home/node/.claude`, ...author.flags], job.command, job.input, author.env);
    const result = JSON.parse(response);
    if (result.is_error || result.session_id !== id) throw Error('Claude 没有完成当前动画会话。');
    if (!session && !attempt) await fs.writeFile(sessionFile, JSON.stringify({ id }), { flag: 'wx' });
    const rel = store.rel(project.id, 'clips', `motion-${ticket}`);
    const dst = store.abs(rel);
    await fs.mkdir(dst, { recursive: true });
    try {
      const sources = await invoke(['--network=none', '-v', work + ':ro'], ['tar', '-cf', '-', `shots/${shot.motionId}`, 'shared']);
      await fs.writeFile(path.join(dst, 'source.tar'), sources);
      const video = await invoke(['--network=none', '--shm-size=512m'], ['node', '/opt/motion/render.cjs', shot.motionId, String(width), String(height), String(frames)], sources);
      const file = path.join(dst, 'clip.mp4');
      await fs.writeFile(file, video);
      await verifyMotionClip(ctx.ffmpeg, file, width, height, frames, signal);
      return { status: 'done', kind: 'remotion', file: rel + '/clip.mp4', source: rel + '/source.tar' };
    } catch (e) {
      await fs.rm(dst, { recursive: true, force: true });
      if (attempt || signal?.aborted) throw e;
      repair = `Fix ${entry} for the same shot. Rendering or verification failed: ${e.message.slice(-1600)}`;
    }
  }
}
