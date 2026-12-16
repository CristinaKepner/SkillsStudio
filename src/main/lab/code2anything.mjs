import fs from 'node:fs/promises';
import path from 'node:path';
import { ensureCodex } from '../codex-runtime.mjs';
import { runCodex } from '../codex-cli.mjs';
import { withCodexProvider } from '../codex-proxy.mjs';
import { randomUUID } from 'node:crypto';

const authorTimeoutMs = 15 * 60 * 1000;
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

async function directory(parent, name) {
  const dir = path.join(parent, name);
  await fs.mkdir(dir, { mode: 0o700 }).catch(e => { if (e.code !== 'EEXIST') throw e; });
  if (!(await fs.lstat(dir)).isDirectory()) throw Error('Code2Anything 工作区必须是普通目录。');
  return dir;
}

export async function code2AnythingWorkspace(projectDir, shotId) {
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
    if (name.split('/').some(part => !part || part.startsWith('.') || /[\\:]/.test(part))) throw Error('无效的 Code2Anything 技能路径。');
    const file = path.join(root, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, body, { flag: 'wx' });
  }
}

const mediaCommand = process.platform === 'win32' ? '& $env:SKILLSLAB_NODE $env:SKILLSLAB_MEDIA_CLI' : '"$SKILLSLAB_NODE" "$SKILLSLAB_MEDIA_CLI"';
const mediaGuide = `Optional trusted local inspection command (not generated code): ${mediaCommand} ACTION [ID] [START_SEC] [SECONDS] [OFFSET]
Choose the minimum evidence needed. Use list for IDs, info for metadata, cuts for change times, audio for levels/silence, frame or sheet for a local JPEG path. If film cues are available use cues film 1.2 0.4 to inspect 400 ms. Windows are at most 30 s; pages contain 12 items. Pass next as OFFSET, e.g. list film 0 10 12. Never print the index, file bytes, base64 or full logs. Local paths are not visual evidence.`;

export async function runCode2Anything(workspace, provider, bundle, prompt, signal) {
  signal?.throwIfAborted();
  const bin = await ensureCodex(signal);
  const { home, session } = workspace;
  const previous = await fs.readFile(session, 'utf8').catch(e => { if (e.code !== 'ENOENT') throw e; });
  if (previous && !uuid.test(previous)) throw Error('无效的 Code2Anything 会话 ID。');
  await installSkills(home, bundle);
  const selected = bundle?.names.map(name => `$${name}`).join(', ');
  return withCodexProvider(provider, async ({ token, url }) => {
    const mediaIndex = workspace.media?.items.length ? path.join(workspace.tmp, `media-${randomUUID()}.json`) : null;
    if (mediaIndex) {
      await fs.writeFile(mediaIndex, JSON.stringify(workspace.media), { flag: 'wx', mode: 0o600 });
      prompt = `${mediaGuide}
${prompt}`;
    }
    let stdout;
    try {
      const result = await runCodex(bin, {
        model: provider.model, url, previous, mediaIndex,
        workspace, token, signal, timeout: authorTimeoutMs,
        prompt: `${selected ? `Use these selected project skills: ${selected}.
` : ''}${prompt}`,
      });
      stdout = result.stdout;
    } catch (e) {
      signal?.throwIfAborted();
      if (e.killed) throw Error(`Code2Anything 任务超过 ${authorTimeoutMs / 60000} 分钟，请缩小任务范围后重试。`);
      const detail = e.stdout?.trim().split('\n').map(line => { try { return JSON.parse(line); } catch { return null; } }).findLast(x => x?.type === 'turn.failed')?.error?.message;
      throw Error(`Code2Anything 执行失败：${String(detail || e.stderr || e.code).replaceAll(token, '[redacted]').slice(-600)}`);
    } finally {
      if (mediaIndex) await fs.rm(mediaIndex, { force: true });
    }
    const events = stdout.trim().split('\n').map(line => JSON.parse(line));
    const id = events.find(x => x.type === 'thread.started')?.thread_id;
    if (!uuid.test(id) || (previous && id !== previous) || !events.some(x => x.type === 'turn.completed')) throw Error('Code2Anything 未完成当前任务。');
    if (!previous) await fs.writeFile(session, id, { flag: 'wx', mode: 0o600 });
    return id;
  }, signal);
}
