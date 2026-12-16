import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import builder from 'electron-builder';
import { stageCodex } from '../build/codex.cjs';
import { codexPath, codexRuntimeRoot } from '../src/main/codex-cli.mjs';

function fixtureInstall(root, platform, arch) {
  const bin = codexPath(root, platform, arch);
  fs.mkdirSync(path.dirname(bin), { recursive: true });
  fs.writeFileSync(bin, arch, { mode: 0o755 });
  fs.writeFileSync(path.resolve(bin, '../../codex-package.json'), '{}');
}

for (const platform of ['win32', 'linux', 'darwin']) {
  for (const arch of ['arm64', 'x64', ...(platform === 'darwin' ? ['universal'] : [])]) {
    test(`desktop build stages the shared CLI and helpers for ${platform}-${arch}`, async t => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), '打包 test '));
      t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
      const resources = path.join(dir, 'Resources');
      const ctx = { arch: builder.Arch[arch], electronPlatformName: platform, appOutDir: dir, packager: { getResourcesDir: () => resources } };
      await stageCodex(ctx, fixtureInstall);
      const root = codexRuntimeRoot(resources, false);
      const targets = arch === 'universal' ? ['x64', 'arm64'] : [arch];
      assert.deepEqual(fs.readdirSync(path.join(resources, 'runtime')), ['codex']);
      assert.equal(fs.readdirSync(path.join(root, 'node_modules/@openai')).length, targets.length);
      for (const cpu of targets) {
        const bin = codexPath(root, platform, cpu);
        assert.equal(fs.readFileSync(bin, 'utf8'), cpu);
        assert.ok(fs.existsSync(path.resolve(bin, '../../codex-package.json')));
      }
    });
  }
}
