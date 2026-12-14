import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { authorTurn, motionWorkspace } from './motion-codex.mjs';
import { motionProvider } from './motion-provider.mjs';

const exec = promisify(execFile);
const image = 'skillsstudio-motion:1';
const sizes = { '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [720, 720] };
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

async function renderContainer(id, width, height, frames, input, signal) {
  signal?.throwIfAborted();
  const name = `ss-motion-${randomUUID()}`;
  const args = ['run', '--rm', '--pull=never', '--name', name, '--init', '-i', '--user', 'node', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--pids-limit=256', '--memory=3g', '--cpus=2', '--network=none', '--shm-size=512m', image, 'node', '/opt/motion/render.cjs', id, String(width), String(height), String(frames)];
  const proc = exec('docker', args, { encoding: 'buffer', maxBuffer: 64 << 20, timeout: 300000, signal, windowsHide: true });
  proc.child.stdin.on('error', () => {});
  proc.child.stdin.end(input);
  try { return (await proc).stdout; }
  catch (err) {
    if (signal?.aborted || err.killed || err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') await exec('docker', ['rm', '-f', name], { timeout: 10000 }).catch(() => {});
    signal?.throwIfAborted();
    const detail = String(err.stderr || err.code).trim();
    throw Error(`Remotion runtime: ${detail.slice(-1000) || 'container failed'} (see runtime/remotion/README.md)`);
  }
}

export async function verifyMotionClip(ffmpeg, file, width, height, frames, signal) {
  // -fps_mode is ffmpeg 5.1+; an older system ffmpeg (which the app uses) knows -vsync.
  const run = (mode) => exec(ffmpeg, ['-v', 'error', '-xerror', '-i', file, '-map', '0:v:0', mode, 'passthrough', '-f', 'framemd5', '-'], { signal, timeout: 60000 });
  const { stdout: raw } = await run('-fps_mode').catch((e) => (/Unrecognized option 'fps_mode'/.test(String(e.stderr)) ? run('-vsync') : Promise.reject(e)));
  const stdout = raw.replaceAll(String.fromCharCode(13), '');
  if (!stdout.includes(`#dimensions 0: ${width}x${height}\n`) || !stdout.includes('#tb 0: 1/24\n') || stdout.split('\n').filter(l => /^0,/.test(l)).length !== frames) throw Error('动画成品的尺寸、帧率或帧数不符。');
}

export async function motionSnapshot(cwd, id, signal) {
  if (!uuid.test(id) || !(await fs.lstat(path.join(cwd, 'shots'))).isDirectory()) throw Error('无效的动画源码目录。');
  const shot = `shots/${id}`;
  let count = 0;
  let bytes = 0;
  async function check(file) {
    const stat = await fs.lstat(file);
    if (++count > 512 || (bytes += stat.size) > 16 << 20) throw Error('动画源码快照超过限制。');
    if (stat.isDirectory()) {
      for (const name of await fs.readdir(file)) await check(path.join(file, name));
    } else if (!stat.isFile() || stat.nlink !== 1) throw Error('动画源码仅支持普通文件。');
  }
  await check(path.join(cwd, shot));
  await check(path.join(cwd, 'shared'));
  if (!(await fs.stat(path.join(cwd, shot, 'Scene.tsx'))).isFile()) throw Error('缺少 Scene.tsx。');
  const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
  const { stdout } = await exec(tar, ['-cf', '-', '-C', cwd, shot, 'shared'], { encoding: 'buffer', timeout: 30000, maxBuffer: 20 << 20, signal, windowsHide: true });
  return stdout;
}

export async function renderRemotionShot(ctx, shot) {
  const { store, project, signal } = ctx;
  if (!uuid.test(shot.motionId)) throw Error('分镜缺少有效的动画 ID，请重新规划分镜。');
  const [width, height] = sizes[project.ratio] || sizes['16:9'];
  const frames = Math.round(24 * shot.seconds);
  if (!Number.isInteger(frames) || frames < 1 || frames > 360) throw Error('动画分镜时长须在 15 秒以内。');
  const provider = await motionProvider(ctx.settings);
  const workspace = await motionWorkspace(store.dir(project.id), shot.motionId);
  const entry = `shots/${shot.motionId}/Scene.tsx`;
  const spec = { entry, width, height, fps: 24, frames, brief: project.brief, director: project.plan.director, storyboard: project.plan.shots.map(s => ({ n: s.n, what: s.what })), currentShot: shot };
  const prompt = `Create or revise this silent Remotion shot. Write a default-export React component to ${entry}. Use frame-driven animation. Share reusable components in shared/. Edit only the current shot and shared/. React and Remotion are installed in the offline renderer. Do not install packages, run generated code or register the composition. Job:\n${JSON.stringify(spec)}`;
  let repair;
  for (let attempt = 0; attempt < 2; attempt++) {
    await authorTurn(workspace, provider, ctx.motionSkills?.(), repair || prompt, signal);
    const rel = store.rel(project.id, 'clips', `motion-${randomUUID()}`);
    const dst = store.abs(rel);
    await fs.mkdir(dst, { recursive: true });
    try {
      const sources = await motionSnapshot(workspace.cwd, shot.motionId, signal);
      await fs.writeFile(path.join(dst, 'source.tar'), sources);
      const video = await renderContainer(shot.motionId, width, height, frames, sources, signal);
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
