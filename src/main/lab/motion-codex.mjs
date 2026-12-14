import fs from 'node:fs/promises';
import path from 'node:path';
import { runtimeRoot } from './motion-runtime.mjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { withMotionProvider } from './motion-proxy.mjs';

const exec = promisify(execFile);
const authorTimeoutMs = 15 * 60 * 1000;
const install = path.join(runtimeRoot, 'author/node_modules/@openai');
const windows = process.platform === 'win32';
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

export async function codexBinary() {
  let bin = process.env.SKILLSSTUDIO_CODEX_BIN;
  if (!bin) {
    const vendor = path.join(install, `codex-${process.platform}-${process.arch}`, 'vendor');
    const [target] = await fs.readdir(vendor).catch(() => []);
    if (target) bin = path.join(vendor, target, 'bin', windows ? 'codex.exe' : 'codex');
  }
  if (!bin || !path.isAbsolute(bin) || !(await fs.stat(bin).catch(() => null))?.isFile()) throw Error('缺少独立 Codex CLI。请运行 npm ci --prefix runtime/remotion/author 或设置 SKILLSSTUDIO_CODEX_BIN。');
  return bin;
}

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

function environment({ home, tmp }, token, bin) {
  const env = { CODEX_HOME: home, HOME: home, USERPROFILE: home, TMP: tmp, TEMP: tmp, TMPDIR: tmp, SKILLSLAB_TURN_TOKEN: token };
  for (const k of ['SystemRoot', 'SystemDrive', 'WINDIR', 'ComSpec', 'PATHEXT', 'ProgramFiles', 'ProgramFiles(x86)', 'LANG', 'LC_ALL']) {
    if (process.env[k]) env[k] = process.env[k];
  }
  const paths = windows ? [path.join(env.SystemRoot, 'System32'), path.join(env.SystemRoot, 'System32/WindowsPowerShell/v1.0'), env.SystemRoot] : ['/usr/bin', '/bin', '/usr/local/bin'];
  env.PATH = [path.resolve(path.dirname(bin), '../codex-path'), ...paths].join(path.delimiter);
  return env;
}

export async function authorTurn(workspace, provider, bundle, prompt, signal) {
  signal?.throwIfAborted();
  const bin = await codexBinary();
  const { cwd, home, session } = workspace;
  const previous = await fs.readFile(session, 'utf8').catch(e => { if (e.code !== 'ENOENT') throw e; });
  if (previous && !uuid.test(previous)) throw Error('无效的 Codex 动画会话 ID。');
  await installSkills(home, bundle);
  const selected = bundle?.names.map(name => `$${name}`).join(', ');
  return withMotionProvider(provider, async ({ token, url }) => {
    const args = ['exec', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '--sandbox', 'workspace-write', '--json', '-m', provider.model,
      '-c', 'approval_policy="never"', '-c', 'web_search="disabled"', '-c', 'shell_environment_policy.inherit="all"', '-c', 'shell_environment_policy.exclude=["SKILLSLAB_TURN_TOKEN"]',
      '-c', 'sandbox_workspace_write.exclude_slash_tmp=true', '-c', 'sandbox_workspace_write.exclude_tmpdir_env_var=true',
      '--disable', 'hooks', '--disable', 'apps', '--disable', 'multi_agent', '--disable', 'skill_mcp_dependency_install',
      ...(windows ? ['-c', 'windows.sandbox="unelevated"'] : []),
      '-c', 'model_provider="skillslab"',
      '-c', `model_providers.skillslab={name="SkillsLab",base_url="${url}",wire_api="responses",env_key="SKILLSLAB_TURN_TOKEN",stream_max_retries=0,request_max_retries=0}`,
      ...(previous ? ['resume', previous] : []), '-'];
    const proc = exec(bin, args, { cwd, env: environment(workspace, token, bin), signal, windowsHide: true, timeout: authorTimeoutMs, maxBuffer: 16 << 20 });
    proc.child.stdin.on('error', () => {});
    proc.child.stdin.end(`${selected ? `Use these selected project skills: ${selected}.\n` : ''}${prompt}`);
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
