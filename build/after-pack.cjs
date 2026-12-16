// Keep the WebGL software fallback for DirectorX. Strip only local macOS symbols.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { stageCodex } = require('./codex.cjs');

exports.default = async function afterPack(ctx) {
  await stageCodex(ctx);
  if (ctx.electronPlatformName === 'darwin') {
    const lib = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`, 'Contents', 'Frameworks', 'Electron Framework.framework', 'Versions', 'A', 'Libraries');
    // Local symbols are not needed at run time (exported ones stay); signing happens after this.
    const bin = path.join(lib, '..', 'Electron Framework');
    try {
      const before = fs.statSync(bin).size;
      execFileSync('strip', ['-x', bin]);
      console.log(`  • stripped Electron Framework ${(before / 1048576).toFixed(1)} → ${(fs.statSync(bin).size / 1048576).toFixed(1)} MB`);
    } catch (e) { console.log(`  • strip skipped: ${e.message.split('\n')[0]}`); }
  }
};
