import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { create } from 'tar';
import { codexPath } from '../src/main/codex-cli.mjs';
import { codexPackage, createCodexRuntime } from '../src/main/codex-runtime.mjs';

const lock = JSON.parse(await fs.readFile(new URL('../runtime/codex/package-lock.json', import.meta.url)));
for (const platform of ['win32', 'linux', 'darwin']) {
  for (const arch of ['arm64', 'x64']) {
    test(`runtime lock pins a verified download for ${platform}-${arch}`, () => {
      const info = codexPackage(lock, platform, arch);
      assert.ok(info.url.endsWith(`/codex-${info.version}-${platform}-${arch}.tgz`));
      assert.match(info.integrity, /^sha512-/);
    });
  }
}

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), '运行 环境 '));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const { name } = codexPackage(lock);
  const native = path.relative(path.join('node_modules', '@openai', name), codexPath(''));
  const file = path.join(dir, 'package', native);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, 'fixture', { mode: 0o755 });
  await fs.writeFile(path.resolve(file, '../../codex-package.json'), '{}');
  await create({ cwd: dir, gzip: true, file: path.join(dir, 'fixture.tgz') }, ['package']);
  const data = await fs.readFile(path.join(dir, 'fixture.tgz'));
  const manifest = structuredClone(lock);
  manifest.packages['node_modules/@openai/' + name].integrity = 'sha512-' + createHash('sha512').update(data).digest('base64');
  const events = [];
  const options = {
    root: path.join(dir, 'private'), lock: manifest, progress: e => events.push(e.status),
    verifyBinary: async bin => assert.equal(await fs.readFile(bin, 'utf8'), 'fixture'),
  };
  return { data, options, events };
}

test('startup and both agents share one install, tolerate cancellation and reuse it offline', async t => {
  const { options, data, events } = await fixture(t);
  let downloads = 0;
  const manager = createCodexRuntime({ ...options, fetchImpl: async () => {
    downloads++;
    return new Response(data);
  } });
  assert.equal(await manager.installed(), false);
  assert.equal(downloads, 0);
  const startup = manager.ensure();
  const abort = new AbortController();
  const director = manager.ensure(abort.signal);
  const animation = manager.ensure();
  abort.abort();
  await assert.rejects(director, { name: 'AbortError' });
  const bin = await startup;
  assert.equal(await animation, bin);
  assert.equal(downloads, 1);
  assert.equal(await fs.readFile(path.resolve(bin, '../../codex-package.json'), 'utf8'), '{}');
  assert.equal(events.at(-1), 'ready');
  const offline = createCodexRuntime({ ...options, fetchImpl: () => assert.fail('Unexpected download') });
  assert.equal(await offline.ensure(), bin);
  await fs.truncate(bin);
  assert.equal(await manager.installed(), false);
  assert.equal(await manager.ensure(), bin);
  assert.equal(downloads, 2);
});

test('reject a corrupt archive before execution, clean staging and retry on demand', async t => {
  const { options, data, events } = await fixture(t);
  let attempt = 0, probes = 0;
  const manager = createCodexRuntime({ ...options, fetchImpl: async () => new Response(++attempt === 1 ? 'bad' : data),
    verifyBinary: async () => { probes++; } });
  await assert.rejects(manager.ensure(), /校验失败/);
  assert.equal(events.at(-1), 'failed');
  assert.equal(probes, 0);
  assert.deepEqual(await fs.readdir(options.root), []);
  await manager.ensure();
  assert.equal(probes, 1);
  assert.equal(await manager.installed(), true);
});

test('offline startup and a failed version probe never publish an incomplete runtime', async t => {
  const { options, data } = await fixture(t);
  let online = false;
  const manager = createCodexRuntime({ ...options, fetchImpl: async () => online ? new Response(data) : new Response(null, { status: 503 }),
    verifyBinary: async () => { throw Error('wrong version'); } });
  await assert.rejects(manager.ensure(), /503/);
  online = true;
  await assert.rejects(manager.ensure(), /wrong version/);
  assert.equal(await manager.installed(), false);
  assert.deepEqual(await fs.readdir(options.root), []);
});

test('a retry cleans abandoned downloads while leaving recent work and installed versions alone', async t => {
  const { options, data } = await fixture(t);
  const stale = path.join(options.root, '.install-Abc123');
  const recent = path.join(options.root, '.install-Now456');
  const version = path.join(options.root, 'previous-version');
  for (const dir of [stale, recent, version]) await fs.mkdir(dir, { recursive: true });
  for (const dir of [stale, version]) await fs.utimes(dir, 1, 1);
  await createCodexRuntime({ ...options, fetchImpl: async () => new Response(data) }).ensure();
  await assert.rejects(fs.stat(stale), { code: 'ENOENT' });
  await fs.access(recent);
  await fs.access(version);
});
