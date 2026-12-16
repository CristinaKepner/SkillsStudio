import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);

export function codexRuntimeRoot(resources = process.resourcesPath, development = process.defaultApp) {
  if (resources && !development) return path.join(resources, 'runtime', 'codex');
  return fileURLToPath(new URL('../../runtime/codex/', import.meta.url));
}

// Use the host's path syntax even when staging a different target OS.
export function codexPath(root, platform = process.platform, arch = process.arch) {
  const cpu = { x64: 'x86_64', arm64: 'aarch64' }[arch];
  const os = { win32: 'pc-windows-msvc', darwin: 'apple-darwin', linux: 'unknown-linux-musl' }[platform];
  if (!cpu || !os) throw Error(`不支持的 Codex 平台：${platform}-${arch}`);
  return path.join(root, 'node_modules', '@openai', `codex-${platform}-${arch}`,
    'vendor', `${cpu}-${os}`, 'bin', platform === 'win32' ? 'codex.exe' : 'codex');
}

export async function codexBinary() {
  const file = codexPath(codexRuntimeRoot());
  try {
    if ((await fs.lstat(file)).isFile()) {
      await fs.access(file, fs.constants.X_OK);
      return file;
    }
  } catch (err) {
    if (err.code === 'EACCES') throw Error('Codex CLI 缺少执行权限。');
    if (!['ENOENT', 'ENOTDIR'].includes(err.code)) throw err;
  }
  const fix = process.resourcesPath && !process.defaultApp ? '请重新安装应用。' : '请运行 npm run codex:install。';
  throw Error(`缺少 ${process.platform}-${process.arch} Codex CLI。${fix}`);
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

export function codexArgs({ model, url, previous, outputSchema, effort, mcpPort }, platform = process.platform) {
  // Chat resumes a project thread. Structured planning stays ephemeral.
  const director = outputSchema || mcpPort;
  const bridge = mcpPort ? ['-c', `mcp_servers.skillslab={url="http://127.0.0.1:${mcpPort}/mcp",bearer_token_env_var="SKILLSLAB_TURN_TOKEN",required=true,default_tools_approval_mode="approve"}`] : [];
  const decision = outputSchema ? ['--ephemeral', '--output-schema', outputSchema] : [];
  const restrictions = director ? ['--disable', 'shell_tool',
    '-c', `model_reasoning_effort="${effort || 'medium'}"`] : [];
  return ['exec', ...decision, ...restrictions, ...bridge, '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '--sandbox', director ? 'read-only' : 'workspace-write', '--json', '-m', model,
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
  if (options.mediaIndex) {
    env.ELECTRON_RUN_AS_NODE = '1';
    env.SKILLSLAB_NODE = process.execPath;
    env.SKILLSLAB_MEDIA_CLI = fileURLToPath(new URL('./lab/media-cli.mjs', import.meta.url));
    env.SKILLSLAB_MEDIA_INDEX = options.mediaIndex;
  }
  const proc = exec(bin, args, { cwd: workspace.cwd, env, signal, windowsHide: true, timeout, maxBuffer: 16 << 20 });
  proc.child.stdin?.on('error', () => {});
  proc.child.stdin?.end(prompt);
  return proc;
}
