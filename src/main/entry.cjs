// SkillsStudio hosts its editor view in the Lab window. The explicit CLI switch
// remains available for older launchers that request standalone DirectorX.
const path = require('node:path');
const { app } = require('electron');
if (process.argv.includes('--skillslab-stage')) {
  const root = app.isPackaged ? path.join(process.resourcesPath, 'directorx') : path.join(__dirname, '../../vendor/directorx/apps/desktop/out');
  require(path.join(root, 'main.cjs'));
} else {
  import('./main.mjs');
}
