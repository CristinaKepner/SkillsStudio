const fs = require('node:fs/promises');
const path = require('node:path');
const { bundle } = require('@remotion/bundler');
const { renderMedia, selectComposition } = require('@remotion/renderer');

// Generated modules may import the animation libraries and their own snapshot, not
// host paths or arbitrary webpack loaders. The renderer never requires Scene.tsx.
function restrictImports(root) {
  const inside = file => file === root || file.startsWith(root + path.sep);
  return config => {
    config.resolve.modules = [path.join(__dirname, 'node_modules')];
    config.plugins.push({ apply(compiler) {
      compiler.hooks.normalModuleFactory.tap('ShotImports', factory => {
        factory.hooks.beforeResolve.tap('ShotImports', data => {
          if (!inside(data.context)) return;
          const spec = data.request;
          if (/^(react|react-dom|remotion)(\/jsx(-dev)?-runtime)?$/.test(spec)) return;
          if (!/^\.{1,2}\//.test(spec) || /[!?#:\\]/.test(spec) || !inside(path.resolve(data.context, spec))) {
            throw Error(`Unsupported shot import: ${spec}`);
          }
        });
      });
      compiler.hooks.contextModuleFactory.tap('ShotImports', factory => {
        factory.hooks.beforeResolve.tap('ShotImports', data => {
          if (inside(data.context)) throw Error('Use explicit imports in the animation.');
        });
      });
    } });
    return config;
  };
}

async function main() {
  const [tempDir, browserExecutable, shot, w, h, frames, mode, first = '0', last = frames] = process.argv.slice(2);
  // Webpack resolves symlinks, including macOS /var -> /private/var.
  // Compare import contexts against the same physical directory.
  const root = await fs.realpath(tempDir);
  if (!/^[\da-f-]{36}$/.test(shot)) throw Error('Invalid shot id');
  const overlay = mode === 'overlay';
  const start = Number(first), end = Number(last);
  if (overlay && (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > Number(frames))) throw Error('Invalid overlay frame window');
  const scene = overlay ? `()=> <Sequence from={${start}} durationInFrames={${end - start}}><Scene/></Sequence>` : 'Scene';
  const entryPoint = path.join(root, 'index.jsx');
  await fs.writeFile(entryPoint, `import React from 'react'; import {Composition,Sequence,registerRoot} from 'remotion'; import Scene from './shots/${shot}/Scene.tsx'; registerRoot(()=> <Composition id="Shot" component={${scene}} fps={24} width={${Number(w)}} height={${Number(h)}} durationInFrames={${Number(frames)}}/>);`, { flag: 'wx' });
  const serveUrl = await bundle({ entryPoint, rootDir: __dirname, outDir: path.join(root, 'bundle'), enableCaching: false, webpackOverride: restrictImports(root) });
  const index = path.join(serveUrl, 'index.html');
  const policy = "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
  const html = await fs.readFile(index, 'utf8');
  if (!html.includes('<head>')) throw Error('Unexpected renderer HTML');
  await fs.writeFile(index, html.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${policy}">`));
  const options = { serveUrl, browserExecutable, chromeMode: 'chrome-for-testing', logLevel: 'error' };
  const composition = await selectComposition({ ...options, id: 'Shot' });
  await renderMedia({ ...options, composition, outputLocation: path.join(root, overlay ? 'overlay.mov' : 'clip.mp4'), concurrency: 2, ...(overlay ? { codec: 'prores', proResProfile: '4444', pixelFormat: 'yuva444p10le', imageFormat: 'png' } : { codec: 'h264' }) });
}

main().catch(e => { console.error(e.message); process.exitCode = 1; });
