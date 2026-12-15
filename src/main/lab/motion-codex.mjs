import fs from 'node:fs/promises';
import path from 'node:path';
import { runtimeRoot } from './motion-runtime.mjs';
import { resolveCodex, runCodex } from '../codex-cli.mjs';
import { withMotionProvider } from './motion-proxy.mjs';

const authorTimeoutMs = 15 * 60 * 1000;
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

export const codexBinary = () => resolveCodex(path.join(runtimeRoot, 'author'));

async function directory(parent, name) {
  const dir = path.join(parent, name);
  await fs.mkdir(dir, { mode: 0o700 }).catch(e => { if (e.code !== 'EEXIST') throw e; });
  if (!(await fs.lstat(dir)).isDirectory()) throw Error('动画工作区必须是普通目录。');
  return dir;
}

export async function motionWorkspace(projectDir, shotId) {
  const root = await directory(projectDir, 'remotion');
  const home = await directory(root, 'codex-home');
  const cwd = await directory(root, 'work');
  const tmp = await directory(root, 'tmp');
  await directory(cwd, 'shared');
  const shots = await directory(cwd, 'shots');
  if (shotId) {
    if (!uuid.test(shotId)) throw Error('无效的动画镜头 ID。');
    await directory(shots, shotId);
  }
  return { home, cwd, tmp, session: path.join(root, 'thread') };
}

async function installSkills(home, bundle) {
  const root = path.join(home, 'skills');
  await fs.rm(root, { recursive: true, force: true });
  for (const [name, body] of Object.entries(bundle?.files || {})) {
    if (name.split('/').some(part => !part || part.startsWith('.') || /[\\:]/.test(part))) throw Error('无效的动画技能路径。');
    const file = path.join(root, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, body, { flag: 'wx' });
  }
}

export async function authorTurn(workspace, provider, bundle, prompt, signal) {
  signal?.throwIfAborted();
  const bin = await codexBinary();
  const { home, session } = workspace;
  const previous = await fs.readFile(session, 'utf8').catch(e => { if (e.code !== 'ENOENT') throw e; });
  if (previous && !uuid.test(previous)) throw Error('无效的 Codex 动画会话 ID。');
  await installSkills(home, bundle);
  const selected = bundle?.names.map(name => `$${name}`).join(', ');
  return withMotionProvider(provider, async ({ token, url }) => {
    const proc = runCodex(bin, {
      model: provider.model, url, previous,
      workspace, token, signal, timeout: authorTimeoutMs,
      prompt: `${selected ? `Use these selected project skills: ${selected}.\n` : ''}${prompt}`,
    });
    const { stdout } = await proc.catch(e => {
      signal?.throwIfAborted();
      if (e.killed) throw Error(`Codex 编写动画超过 ${authorTimeoutMs / 60000} 分钟，请精简镜头后重试。`);
      const detail = e.stdout?.trim().split('\n').map(line => { try { return JSON.parse(line); } catch { return null; } }).findLast(x => x?.type === 'turn.failed')?.error?.message;
      throw Error(`Codex 动画执行失败：${String(detail || e.stderr || e.code).replaceAll(token, '[redacted]').slice(-600)}`);
    });
    const events = stdout.trim().split('\n').map(line => JSON.parse(line));
    const id = events.find(x => x.type === 'thread.started')?.thread_id;
    if (!uuid.test(id) || (previous && id !== previous) || !events.some(x => x.type === 'turn.completed')) throw Error('Codex 没有完成当前动画会话。');
    if (!previous) await fs.writeFile(session, id, { flag: 'wx', mode: 0o600 });
    return id;
  }, signal);
}
