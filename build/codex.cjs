// Install from the shared lockfile in a clean staging directory. A cross-build
// must never reuse the development machine's native npm optional dependency.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Arch } = require('electron-builder');

const source = path.resolve(__dirname, '../runtime/codex');

function install(root, platform, arch) {
  for (const name of ['package.json', 'package-lock.json']) {
    fs.copyFileSync(path.join(source, name), path.join(root, name));
  }
  const args = ['ci', '--ignore-scripts', '--include=optional', '--no-audit', '--no-fund', `--os=${platform}`, `--cpu=${arch}`];
  const opts = { cwd: root, stdio: 'inherit' };
  if (process.env.npm_execpath) execFileSync(process.execPath, [process.env.npm_execpath, ...args], opts);
  else if (process.platform === 'win32') execFileSync('cmd.exe', ['/d', '/c', 'npm', ...args], opts);
  else execFileSync('npm', args, opts);
}

exports.stageCodex = async function stageCodex(ctx, installPackages = install) {
  const platform = ctx.electronPlatformName;
  const arch = Arch[ctx.arch];
  // electron-builder invokes afterPack for each temporary slice and again for
  // the combined macOS app. Add the two native packages only after the merge.
  if (platform === 'darwin' && ctx.appOutDir.endsWith(`-${arch}-temp`)) return;
  const { codexPath } = await import('../src/main/codex-cli.mjs');
  const dest = path.join(ctx.packager.getResourcesDir(ctx.appOutDir), 'runtime', 'codex');
  const targets = platform === 'darwin' && arch === 'universal' ? ['x64', 'arm64'] : [arch];
  for (const cpu of targets) {
    const bin = codexPath(dest, platform, cpu);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skillslab-codex-'));
    try {
      installPackages(tmp, platform, cpu);
      const vendor = path.dirname(path.dirname(codexPath(tmp, platform, cpu)));
      // Preserve the CLI's sibling executables, resources and sandbox helpers.
      fs.cpSync(vendor, path.dirname(path.dirname(bin)), { recursive: true });
      fs.accessSync(bin, platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK);
      console.log(`  • packaged Codex CLI for ${platform}-${cpu}`);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
    }
  }
  fs.copyFileSync(path.join(source, 'LICENSE'), path.join(dest, 'LICENSE'));
};
