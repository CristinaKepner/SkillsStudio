import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { codexArgs, codexBinary, codexEnvironment, codexPath, codexRuntimeRoot } from '../src/main/codex-cli.mjs';
import { motionRuntimeRoot } from '../src/main/lab/motion-runtime.mjs';

for (const [platform, suffix] of [['win32', 'pc-windows-msvc'], ['darwin', 'apple-darwin'], ['linux', 'unknown-linux-musl']]) {
  for (const [arch, cpu] of [['x64', 'x86_64'], ['arm64', 'aarch64']]) {
    test(`Codex native package and isolated environment on ${platform}-${arch}`, () => {
      const win = platform === 'win32';
      const p = win ? path.win32 : path.posix;
      const root = win ? 'D:\\工作 空间' : '/工作 空间';
      const expected = p.join(root, 'node_modules', '@openai', `codex-${platform}-${arch}`, 'vendor', `${cpu}-${suffix}`, 'bin', win ? 'codex.exe' : 'codex');
      const bin = p.join(root, codexPath('', platform, arch).split(path.sep).join(p.sep));
      assert.equal(bin, expected);
      const parent = { WINDIR: 'E:\\Windows', PATH: 'untrusted', OPENAI_API_KEY: 'private' };
      const env = codexEnvironment({ home: root, tmp: root }, 'token', bin, parent, platform);
      assert.equal(env.CODEX_HOME, root);
      assert.equal(env.OPENAI_API_KEY, undefined);
      assert.ok(!env.PATH.includes('untrusted'));
      const dirs = env.PATH.split(p.delimiter);
      assert.equal(dirs[0], p.join(p.dirname(bin), '..', 'codex-path'));
      assert.ok(dirs.includes(win ? 'E:\\Windows\\System32' : '/usr/bin'));
      const args = codexArgs({ previous: 'thread', model: 'model', url: 'http://localhost' }, platform);
      assert.equal(args.includes('windows.sandbox="unelevated"'), win);
      assert.ok(args.includes('workspace-write'));
      assert.deepEqual(args.slice(-3), ['resume', 'thread', '-']);
    });
  }
}

test('both agents use only the private CLI, independent of PATH, overrides and renderer location', async t => {
  const resources = await fs.mkdtemp(path.join(os.tmpdir(), '运行 时 '));
  t.after(() => fs.rm(resources, { recursive: true, force: true }));
  process.resourcesPath = resources;
  t.after(() => { delete process.resourcesPath; });
  const root = path.join(resources, 'runtime', 'codex');
  assert.equal(codexRuntimeRoot(), root);
  assert.equal(path.resolve(codexRuntimeRoot(resources, true)), path.resolve('runtime/codex'));
  const bin = codexPath(root);
  const other = path.join(resources, path.basename(bin));
  await fs.writeFile(other, '', { mode: 0o755 });
  for (const [key, value] of Object.entries({ PATH: resources, SKILLSSTUDIO_CODEX_BIN: other, SKILLSSTUDIO_MOTION_RUNTIME: resources })) {
    const old = process.env[key];
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
    process.env[key] = value;
  }
  await assert.rejects(codexBinary(), /重新安装/);
  await fs.mkdir(path.dirname(bin), { recursive: true });
  await fs.writeFile(bin, '', { mode: 0o755 });
  assert.equal(await codexBinary(), bin);
  if (process.platform !== 'win32') {
    await fs.chmod(bin, 0o644);
    await assert.rejects(codexBinary(), /执行权限/);
  }
  assert.throws(() => codexPath(root, 'linux', 'ia32'), /不支持/);
});

test('packaged runtime lives outside app.asar and an external runtime takes precedence', () => {
  const resources = path.resolve('App Resources');
  const external = path.resolve('外部 runtime');
  assert.equal(motionRuntimeRoot({}, resources, false), path.join(resources, 'runtime', 'remotion'));
  assert.equal(motionRuntimeRoot({ SKILLSSTUDIO_MOTION_RUNTIME: external }, resources, false), external);
  assert.equal(path.resolve(motionRuntimeRoot({}, resources, true)), path.resolve('runtime/remotion'));
});

test('Director App Server runs read-only with a private bridge on all platforms', () => {
  for (const platform of ['win32', 'darwin', 'linux']) {
    const args = codexArgs({ previous: 'project-thread', mcpPort: 42123 }, platform);
    assert.deepEqual(args.slice(0, 3), ['app-server', '--listen', 'stdio://']);
    assert.ok(args.includes('shell_tool') && args.includes('sandbox_mode="read-only"'));
    assert.ok(!args.includes('resume'));
    assert.ok(args.some(arg => arg.includes('127.0.0.1:42123/mcp')));
    assert.ok(!args.includes('--ephemeral'));
  }
});
