import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { codexArgs, codexCandidates, codexEnvironment, resolveCodex } from '../src/main/codex-cli.mjs';
import { motionRuntimeRoot } from '../src/main/lab/motion-runtime.mjs';

for (const [platform, suffix] of [['win32', 'pc-windows-msvc'], ['darwin', 'apple-darwin'], ['linux', 'unknown-linux-musl']]) {
  for (const [arch, cpu] of [['x64', 'x86_64'], ['arm64', 'aarch64']]) {
    test(`Codex native package and isolated environment on ${platform}-${arch}`, () => {
      const win = platform === 'win32';
      const p = win ? path.win32 : path.posix;
      const root = win ? 'D:\\工作 空间' : '/工作 空间';
      const [bin] = codexCandidates(root, platform, arch);
      assert.equal(bin, p.join(root, 'node_modules', '@openai', `codex-${platform}-${arch}`, 'vendor', `${cpu}-${suffix}`, 'bin', win ? 'codex.exe' : 'codex'));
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

test('Codex ignores unrelated vendor entries and respects explicit overrides and permissions', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), '运行 时 '));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const [bin, fallback] = codexCandidates(root);
  await fs.mkdir(path.resolve(path.dirname(bin), '../../.metadata'), { recursive: true });
  for (const file of [fallback, bin]) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '', { mode: 0o755 });
    assert.equal(await resolveCodex(root, ''), file);
  }
  assert.equal(await resolveCodex(root, fallback), fallback);
  await assert.rejects(resolveCodex(root, 'codex'), /绝对路径/);
  await assert.rejects(resolveCodex(root, path.join(root, 'missing.exe')), /SKILLSSTUDIO_CODEX_BIN/);
  if (process.platform !== 'win32') {
    await fs.chmod(bin, 0o644);
    await assert.rejects(resolveCodex(root, ''), /执行权限/);
  } else {
    await assert.rejects(resolveCodex(root, path.join(root, 'codex.cmd')), /\.exe/);
  }
});

test('packaged runtime lives outside app.asar and an external runtime takes precedence', () => {
  const resources = path.resolve('App Resources');
  const external = path.resolve('外部 runtime');
  assert.equal(motionRuntimeRoot({}, resources, false), path.join(resources, 'runtime', 'remotion'));
  assert.equal(motionRuntimeRoot({ SKILLSSTUDIO_MOTION_RUNTIME: external }, resources, false), external);
  assert.equal(path.resolve(motionRuntimeRoot({}, resources, true)), path.resolve('runtime/remotion'));
});
