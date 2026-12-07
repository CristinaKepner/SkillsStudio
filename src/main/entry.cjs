// The native stage has its own Electron process and user-data directory. Both windows
// are launched by the installed SkillsLab binary, including in a packaged release.
const path = require('node:path');
const { app } = require('electron');
if (process.argv.includes('--skillslab-stage')) {
  const root = app.isPackaged ? path.join(process.resourcesPath, 'directorx') : path.join(__dirname, '../../vendor/directorx/apps/desktop/out');
  require(path.join(root, 'main.cjs'));
} else {
  import('./main.mjs');
}
