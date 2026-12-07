// Also invoked by electron-builder on CI, where npm lifecycle hooks are skipped.
const { existsSync } = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function buildDirectorX() {
  const root = path.join(__dirname, '..', 'vendor', 'directorx');
  if (!existsSync(path.join(root, 'node_modules', 'vite', 'package.json'))) {
    const options = { cwd: root, stdio: 'inherit', env: { ...process.env, ELECTRON_SKIP_BINARY_DOWNLOAD: '1', ONNXRUNTIME_NODE_INSTALL_CUDA: 'skip' } };
    if (process.env.npm_execpath) execFileSync(process.execPath, [process.env.npm_execpath, 'ci'], options);
    else if (process.platform === 'win32') execFileSync('cmd.exe', ['/d', '/c', 'npm ci'], options);
    else execFileSync('npm', ['ci'], options);
  }
  execFileSync(process.execPath, [path.join(root, 'apps/desktop/scripts/build.mjs')], { cwd: root, stdio: 'inherit' });
}
let built = false;
exports.default = async () => {
  if (built) return;
  buildDirectorX();
  built = true;
};
if (require.main === module) buildDirectorX();
