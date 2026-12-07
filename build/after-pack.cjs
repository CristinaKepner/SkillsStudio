// Trim parts of the Electron runtime this app never uses, before signing and packaging:
// SwiftShader (software Vulkan/WebGL fallback; the app draws no WebGL) and, on Windows,
// d3dcompiler_47.dll, which Windows 10 and 11 already ship in System32, and the DirectX shader
// compiler (dxcompiler/dxil), which only WebGPU uses.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

exports.default = async function afterPack(ctx) {
  const rm = (p) => { if (fs.existsSync(p)) { fs.rmSync(p, { recursive: true, force: true }); console.log(`  • trimmed ${path.basename(p)}`); } };
  if (ctx.electronPlatformName === 'win32' || ctx.electronPlatformName === 'linux') {
    for (const f of ['vk_swiftshader.dll', 'vk_swiftshader_icd.json', 'libvk_swiftshader.so', 'd3dcompiler_47.dll', 'dxcompiler.dll', 'dxil.dll']) rm(path.join(ctx.appOutDir, f));
  }
  if (ctx.electronPlatformName === 'darwin') {
    const lib = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`, 'Contents', 'Frameworks', 'Electron Framework.framework', 'Versions', 'A', 'Libraries');
    for (const f of ['libvk_swiftshader.dylib', 'vk_swiftshader_icd.json']) rm(path.join(lib, f));
    // Local symbols are not needed at run time (exported ones stay); signing happens after this.
    const bin = path.join(lib, '..', 'Electron Framework');
    try {
      const before = fs.statSync(bin).size;
      execFileSync('strip', ['-x', bin]);
      console.log(`  • stripped Electron Framework ${(before / 1048576).toFixed(1)} → ${(fs.statSync(bin).size / 1048576).toFixed(1)} MB`);
    } catch (e) { console.log(`  • strip skipped: ${e.message.split('\n')[0]}`); }
  }
};
