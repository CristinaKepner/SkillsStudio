// Trim parts of the Electron runtime this app never uses, before signing and packaging:
// SwiftShader (software Vulkan/WebGL fallback; the app draws no WebGL) and, on Windows,
// d3dcompiler_47.dll, which Windows 10 and 11 already ship in System32, and the DirectX shader
// compiler (dxcompiler/dxil), which only WebGPU uses.
const fs = require('node:fs');
const path = require('node:path');

exports.default = async function afterPack(ctx) {
  const rm = (p) => { if (fs.existsSync(p)) { fs.rmSync(p, { recursive: true, force: true }); console.log(`  • trimmed ${path.basename(p)}`); } };
  if (ctx.electronPlatformName === 'win32' || ctx.electronPlatformName === 'linux') {
    for (const f of ['vk_swiftshader.dll', 'vk_swiftshader_icd.json', 'libvk_swiftshader.so', 'd3dcompiler_47.dll', 'dxcompiler.dll', 'dxil.dll']) rm(path.join(ctx.appOutDir, f));
  }
  if (ctx.electronPlatformName === 'darwin') {
    const lib = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`, 'Contents', 'Frameworks', 'Electron Framework.framework', 'Versions', 'A', 'Libraries');
    for (const f of ['libvk_swiftshader.dylib', 'vk_swiftshader_icd.json']) rm(path.join(lib, f));
  }
};
