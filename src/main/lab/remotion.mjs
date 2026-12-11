import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { motionSkillInvocation } from './motion-skills.mjs';
import { motionAuthorConfig } from './motion-gateway.mjs';
import { probe } from './footage.mjs';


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
  const { stdout: raw } = await exec(ffmpeg, ['-v', 'error', '-xerror', '-i', file, '-map', '0:v:0', '-fps_mode', 'passthrough', '-f', 'framemd5', '-'], { signal, timeout: 60000 });
  const stdout = raw.replaceAll(String.fromCharCode(13), '');
  if (!stdout.includes(`#dimensions 0: ${width}x${height}\n`) || !stdout.includes('#tb 0: 1/24\n') || stdout.split('\n').filter(l => /^0,/.test(l)).length !== frames) throw Error('动画成品的尺寸、帧率或帧数不符。');
}

export async function compositeMotionOverlay(ctx, shot, clip) {
  const { overlayError, ...base } = clip.base || clip;
  const { store, project, signal, ffmpeg } = ctx;
  const input = store.abs(base.file);
  const info = await probe(ffmpeg, input);
  const layer = await (ctx.renderMotion || renderRemotionShot)(ctx, shot, { width: info.w, height: info.h });
  const rel = store.rel(project.id, 'clips', `overlay-${randomUUID()}.mp4`);
  const output = store.abs(rel);
  await fs.mkdir(path.dirname(output), { recursive: true });
  try {
    await exec(ffmpeg, ['-v', 'error', '-n', '-i', input, '-i', store.abs(layer.file),
      '-filter_complex', '[0:v]setpts=PTS-STARTPTS[base];[1:v]setpts=PTS-STARTPTS[layer];[base][layer]overlay=0:0:eof_action=pass:repeatlast=0:format=auto,format=yuv420p[v]',
      '-map', '[v]', '-map', '0:a?', '-t', String(shot.seconds), '-r', '24',
      '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-c:a', 'copy', '-movflags', '+faststart', output],
    { signal, timeout: 120000, maxBuffer: 4 << 20, windowsHide: true });
    await verifyMotionClip(ffmpeg, output, info.w, info.h, Math.round(24 * shot.seconds), signal);
    return { ...base, file: rel, base, overlay: { spec: structuredClone(shot.overlay), ...layer }, stale: false };
  } catch (err) {
    await fs.rm(output, { force: true });
    throw err;
  }
}

export async function renderRemotionShot(ctx, shot, layer = null) {
  const { store, project, signal } = ctx;
  const motionId = layer ? shot.overlayId : shot.motionId;
  if (!uuid.test(motionId)) throw Error('分镜缺少有效的动画 ID，请重新规划分镜。');
  const [width, height] = layer ? [layer.width, layer.height] : sizes[project.ratio] || sizes['16:9'];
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
  const entry = `shots/${motionId}/Scene.tsx`;
  const { base_style, motion_style, style_anchor, ...direction } = project.plan.director;
  const spec = { entry, width, height, fps: 24, frames, brief: project.brief, director: { ...direction, motion_style: motion_style ?? style_anchor ?? '' }, storyboard: project.plan.shots.map(s => ({ n: s.n, what: s.what })), currentShot: shot };
  const task = layer ? `Create or revise a silent transparent foreground overlay. Implement currentShot.overlay, including its exact text, placement, style and animation. Your component's useCurrentFrame() starts at zero at overlay.start. You have ${Math.round(24 * shot.overlay.end) - Math.round(24 * shot.overlay.start)} frames for entrance, motion and exit. The host places your component in that time window; do not offset it again. Keep the canvas transparent outside the requested graphics. Do not draw a full-frame background or recreate the base shot. The host composites your alpha layer over the existing video with FFmpeg and preserves its audio. Times are relative to this shot.` : 'Create or revise this silent Remotion base shot. Do not include currentShot.overlay graphics; the host renders that foreground separately';
  const prompt = `${task} in /work. Write a default-export React component to ${entry}. Use installed React and Remotion; share reusable components in /work/shared. Use frame-driven animation. The host registers and renders the composition. Do not edit other shots. Job:\n${JSON.stringify(spec)}`;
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
      const sources = await invoke(['--network=none', '-v', work + ':ro'], ['tar', '-cf', '-', `shots/${motionId}`, 'shared']);
      await fs.writeFile(path.join(dst, 'source.tar'), sources);
      const video = await invoke(['--network=none', '--shm-size=512m'], ['node', '/opt/motion/render.cjs', motionId, String(width), String(height), String(frames), ...(layer ? ['overlay', String(Math.round(24 * shot.overlay.start)), String(Math.round(24 * shot.overlay.end))] : [])], sources);
      const name = layer ? 'overlay.mov' : 'clip.mp4';
      const file = path.join(dst, name);
      await fs.writeFile(file, video);
      await verifyMotionClip(ctx.ffmpeg, file, width, height, frames, signal);
      if (layer) {
        try { await exec(ctx.ffmpeg, ['-v', 'error', '-i', file, '-vf', 'alphaextract', '-frames:v', '1', '-f', 'null', '-'], { signal, timeout: 10000 }); }
        catch { throw Error('叠加动画缺少透明通道，请重建 Remotion runtime 镜像并检查动画背景。'); }
      }
      return { status: 'done', kind: layer ? 'remotion-overlay' : 'remotion', file: rel + '/' + name, source: rel + '/source.tar' };
    } catch (e) {
      await fs.rm(dst, { recursive: true, force: true });
      if (attempt || signal?.aborted) throw e;
      repair = `Fix ${entry} for the same shot. Rendering or verification failed: ${e.message.slice(-1600)}`;
    }
  }
}
