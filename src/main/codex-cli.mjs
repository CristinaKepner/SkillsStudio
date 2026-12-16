import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);

// Match the native packages in the pinned @openai/codex launcher. Never execute
// an npm shell shim or an arbitrary first entry under vendor.
export function codexCandidates(authorRoot, platform = process.platform, arch = process.arch) {
  const cpu = { x64: 'x86_64', arm64: 'aarch64' }[arch];
  const os = { win32: 'pc-windows-msvc', darwin: 'apple-darwin', linux: 'unknown-linux-musl' }[platform];
  if (!cpu || !os) throw Error(`不支持的 Codex 平台：${platform}-${arch}`);
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const modules = paths.join(authorRoot, 'node_modules', '@openai');
  return [`codex-${platform}-${arch}`, 'codex'].map(pkg =>
    paths.join(modules, pkg, 'vendor', `${cpu}-${os}`, 'bin', platform === 'win32' ? 'codex.exe' : 'codex'));
}

export async function resolveCodex(authorRoot, override = process.env.SKILLSSTUDIO_CODEX_BIN) {
  const candidates = override ? [override] : codexCandidates(authorRoot);
  for (const file of candidates) {
    if (!path.isAbsolute(file)) throw Error('Codex CLI 和运行时目录必须使用绝对路径。');
    if (process.platform === 'win32' && !/\.exe$/i.test(file)) throw Error('请指定 Codex 原生 .exe 文件。');
    try {
      if (!(await fs.stat(file)).isFile()) continue;
      await fs.access(file, fs.constants.X_OK);
      return file;
    } catch (err) {
      if (err.code === 'EACCES') throw Error('Codex CLI 缺少执行权限。');
      if (!['ENOENT', 'ENOTDIR'].includes(err.code)) throw err;
    }
  }
  if (override) throw Error('SKILLSSTUDIO_CODEX_BIN 未指向有效的 Codex CLI 文件。');
  throw Error(`缺少 ${process.platform}-${process.arch} Codex CLI。请运行 npm ci --prefix runtime/remotion/author --include=optional --ignore-scripts 或设置 SKILLSSTUDIO_CODEX_BIN。`);
}

export function codexEnvironment({ home, tmp }, token, bin, parent = process.env, platform = process.platform) {
  const env = { CODEX_HOME: home, HOME: home, USERPROFILE: home, TMP: tmp, TEMP: tmp, TMPDIR: tmp, SKILLSLAB_TURN_TOKEN: token };
  for (const key of ['LANG', 'LC_ALL']) if (parent[key]) env[key] = parent[key];
  const windows = platform === 'win32';
  const paths = windows ? path.win32 : path.posix;
  let dirs;
  if (windows) {
    for (const key of ['SystemRoot', 'SystemDrive', 'WINDIR', 'ComSpec', 'PATHEXT', 'ProgramFiles', 'ProgramFiles(x86)']) {
      if (parent[key]) env[key] = parent[key];
    }
    env.SystemRoot ||= env.WINDIR;
    if (!env.SystemRoot) throw Error('无法确定 Windows 系统目录。');
    const system = paths.join(env.SystemRoot, 'System32');
    dirs = [system, paths.join(system, 'WindowsPowerShell', 'v1.0'), env.SystemRoot];
  } else {
    dirs = ['/usr/bin', '/bin', '/usr/local/bin'];
    if (platform === 'darwin') dirs.push('/opt/homebrew/bin', '/usr/sbin', '/sbin');
  }
  env.PATH = [paths.resolve(paths.dirname(bin), '../codex-path'), ...dirs].join(paths.delimiter);
  return env;
}

export function codexArgs({ model, url, previous, outputSchema, effort }, platform = process.platform) {
  // A structured Director decision has no durable thread or shell access.
  const decision = outputSchema ? ['--ephemeral', '--output-schema', outputSchema, '--disable', 'shell_tool',
    '-c', `model_reasoning_effort="${effort || 'medium'}"`] : [];
  return ['exec', ...decision, '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '--sandbox', outputSchema ? 'read-only' : 'workspace-write', '--json', '-m', model,
    '-c', 'approval_policy="never"', '-c', 'web_search="disabled"', '-c', 'shell_environment_policy.inherit="all"', '-c', 'shell_environment_policy.exclude=["SKILLSLAB_TURN_TOKEN"]',
    '-c', 'sandbox_workspace_write.exclude_slash_tmp=true', '-c', 'sandbox_workspace_write.exclude_tmpdir_env_var=true',
    '--disable', 'hooks', '--disable', 'apps', '--disable', 'multi_agent', '--disable', 'skill_mcp_dependency_install',
    ...(platform === 'win32' ? ['-c', 'windows.sandbox="unelevated"'] : []),
    '-c', 'model_provider="skillslab"',
    '-c', `model_providers.skillslab={name="SkillsLab",base_url="${url}",wire_api="responses",env_key="SKILLSLAB_TURN_TOKEN",stream_max_retries=0,request_max_retries=0}`,
    ...(previous && !outputSchema ? ['resume', previous] : []), '-'];
}

export function runCodex(bin, options) {
  const { workspace, token, prompt, signal, timeout } = options;
  const args = codexArgs(options);
  signal?.throwIfAborted();
  const env = codexEnvironment(workspace, token, bin);
  const proc = exec(bin, args, { cwd: workspace.cwd, env, signal, windowsHide: true, timeout, maxBuffer: 16 << 20 });
  proc.child.stdin?.on('error', () => {});
  proc.child.stdin?.end(prompt);
  return proc;
}
