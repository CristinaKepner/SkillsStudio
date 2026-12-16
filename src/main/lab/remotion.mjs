import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { localRenderer, runtimeRoot } from './motion-runtime.mjs';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { runCode2Anything, code2AnythingWorkspace } from './code2anything.mjs';
import { code2AnythingProvider } from '../codex-provider.mjs';
import { probe } from './footage.mjs';
import { projectMedia } from './project-media.mjs';

const exec = promisify(execFile);
const sizes = { '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [720, 720] };
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

export async function renderLocalShot(cwd, id, width, height, frames, dst, signal, layer = null) {
  signal?.throwIfAborted();
  const { script, browser } = localRenderer();
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'skillslab-render-'));
  try {
    const source = await motionSnapshot(cwd, id, root, signal);
    await fs.writeFile(path.join(dst, 'source.tar'), source);
    const env = { ELECTRON_RUN_AS_NODE: '1', HOME: root, USERPROFILE: root, TEMP: root, TMP: root, TMPDIR: root };
    for (const key of ['PATH', 'SystemRoot', 'SystemDrive', 'WINDIR', 'ComSpec', 'PATHEXT', 'LANG', 'LC_ALL', 'DISPLAY']) {
      if (process.env[key]) env[key] = process.env[key];
    }
    if (process.platform === 'win32') {
      // Chrome needs an existing Local AppData directory to recognize its temporary profile.
      env.LOCALAPPDATA = path.join(root, 'AppData/Local');
      env.APPDATA = path.join(root, 'AppData/Roaming');
      await fs.mkdir(env.LOCALAPPDATA, { recursive: true });
      await fs.mkdir(env.APPDATA, { recursive: true });
    }
    const args = [script, root, browser, id, String(width), String(height), String(frames), ...(layer ? ['overlay', String(Math.round(24 * layer.start)), String(Math.round(24 * layer.end))] : [])];
    await exec(process.execPath, args, { cwd: runtimeRoot, env, timeout: 300000, signal, windowsHide: true, maxBuffer: 2 << 20 }).catch(err => {
      signal?.throwIfAborted();
      throw Error(`Remotion runtime: ${String(err.stderr || err.code).trim().slice(-1400)}`);
    });
    const name = layer ? 'overlay.mov' : 'clip.mp4';
    await fs.copyFile(path.join(root, name), path.join(dst, name));
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5 });
  }
}

export async function verifyMotionClip(ffmpeg, file, width, height, frames, signal) {
  // -fps_mode is ffmpeg 5.1+; an older system ffmpeg (which the app uses) knows -vsync.
  const run = (mode) => exec(ffmpeg, ['-v', 'error', '-xerror', '-i', file, '-map', '0:v:0', mode, 'passthrough', '-f', 'framemd5', '-'], { signal, timeout: 60000 });
  const { stdout: raw } = await run('-fps_mode').catch((e) => (/Unrecognized option 'fps_mode'/.test(String(e.stderr)) ? run('-vsync') : Promise.reject(e)));
  const stdout = raw.replaceAll(String.fromCharCode(13), '');
  if (!stdout.includes(`#dimensions 0: ${width}x${height}\n`) || !stdout.includes('#tb 0: 1/24\n') || stdout.split('\n').filter(l => /^0,/.test(l)).length !== frames) throw Error('动画成品的尺寸、帧率或帧数不符。');
}

export async function motionSnapshot(cwd, id, root, signal) {
  if (!uuid.test(id) || !(await fs.lstat(path.join(cwd, 'shots'))).isDirectory()) throw Error('无效的动画源码目录。');
  const shot = `shots/${id}`;
  let count = 0;
  let bytes = 0;
  async function stage(rel) {
    signal?.throwIfAborted();
    const src = path.join(cwd, rel);
    const dst = path.join(root, rel);
    const stat = await fs.lstat(src);
    if (++count > 512 || (bytes += stat.size) > 16 << 20) throw Error('动画源码快照超过限制。');
    if (stat.isDirectory()) {
      await fs.mkdir(dst, { recursive: true });
      for (const name of await fs.readdir(src)) {
        if (name.startsWith('.') || /^(node_modules|package.json|[jt]sconfig.json)$/i.test(name)) throw Error(`不支持的动画文件：${name}`);
        await stage(path.join(rel, name));
      }
    } else {
      if (!stat.isFile() || stat.nlink !== 1) throw Error('动画源码仅支持普通文件。');
      await fs.copyFile(src, dst, fs.constants.COPYFILE_EXCL);
    }
  }
  await stage(shot);
  await stage('shared');
  if (!(await fs.stat(path.join(root, shot, 'Scene.tsx'))).isFile()) throw Error('缺少 Scene.tsx。');
  const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
  const { stdout } = await exec(tar, ['-cf', '-', '-C', root, shot, 'shared'], { encoding: 'buffer', timeout: 30000, maxBuffer: 20 << 20, signal, windowsHide: true });
  return stdout;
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
  localRenderer();
  const provider = await code2AnythingProvider(ctx.settings);
  const workspace = await code2AnythingWorkspace(store.dir(project.id), motionId);
  workspace.media = projectMedia(ctx);
  const entry = `shots/${motionId}/Scene.tsx`;
  const { base_style, motion_style, style_anchor, ...direction } = project.plan.director;
  const spec = { entry, width, height, fps: 24, frames, brief: project.brief, director: { ...direction, motion_style: motion_style ?? style_anchor ?? '' }, storyboard: project.plan.shots.map(s => ({ n: s.n, what: s.what })), currentShot: shot };
  const task = layer ? `Create a silent transparent foreground overlay for currentShot.overlay. Show its exact text, graphics, placement, style and animation. Do not recreate the base video or draw a full-frame background. The host composites the layer and preserves the base audio. useCurrentFrame() starts at zero at overlay.start. You have ${Math.round(24 * shot.overlay.end) - Math.round(24 * shot.overlay.start)} frames; the host enforces this time window, do not offset it again.` : 'Create or revise this silent Remotion base shot. Exclude currentShot.overlay graphics, which are rendered separately.';
  const prompt = `${task} Write a default-export React component to ${entry}. Use frame-driven animation. Share reusable components in shared/. Edit only the current shot and shared/. The local renderer provides React and Remotion. Use only these libraries and relative imports from the shot or shared/ directories. Do not install packages, use network resources, run generated code or register the composition. Job:\n${JSON.stringify(spec)}`;
  const edits = `Build the scene in multiple separate tool calls. Send only one small edit per response, then wait for its tool result.
For a new shot, write a minimal Scene.tsx first. Add the layout, components and animation in subsequent edits. Keep each command or patch under 4000 characters. Never emit the whole implementation in one command or chat message.
For an existing shot or a repair, inspect the files and patch only what needs changing. Preserve completed edits. Check the assembled files before finishing.`;
  let repair;
  for (let attempt = 0; attempt < 2; attempt++) {
    await runCode2Anything(workspace, provider, ctx.code2AnythingSkills?.(), `${edits}\n${repair || prompt}`, signal);
    const rel = store.rel(project.id, 'clips', `motion-${randomUUID()}`);
    const dst = store.abs(rel);
    await fs.mkdir(dst, { recursive: true });
    try {
      await renderLocalShot(workspace.cwd, motionId, width, height, frames, dst, signal, layer ? shot.overlay : null);
      const name = layer ? 'overlay.mov' : 'clip.mp4';
      await verifyMotionClip(ctx.ffmpeg, path.join(dst, name), width, height, frames, signal);
      if (layer) await exec(ctx.ffmpeg, ['-v', 'error', '-i', path.join(dst, name), '-vf', 'alphaextract', '-frames:v', '1', '-f', 'null', '-'], { signal, timeout: 10000 });
      return { status: 'done', kind: layer ? 'remotion-overlay' : 'remotion', file: rel + '/' + name, source: rel + '/source.tar' };
    } catch (e) {
      await fs.rm(dst, { recursive: true, force: true });
      if (attempt || signal?.aborted) throw e;
      repair = `Fix ${entry} for the same shot. Rendering or verification failed: ${e.message.slice(-1600)}`;
    }
  }
}
