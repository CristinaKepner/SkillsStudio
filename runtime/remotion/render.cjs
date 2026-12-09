const fs = require('node:fs/promises');
const { spawnSync } = require('node:child_process');
const { bundle } = require('@remotion/bundler');
const { renderMedia, selectComposition } = require('@remotion/renderer');

async function main() {
  const [shot, w, h, frames] = process.argv.slice(2);
  if (!/^[\da-f-]{36}$/.test(shot)) throw Error('Invalid shot id');
  const dir = await fs.mkdtemp('/tmp/scene-');
  const unpack = spawnSync('tar', ['-xf', '-', '-C', dir], { stdio: ['inherit', 'ignore', 'inherit'] });
  if (unpack.status !== 0) throw Error('Cannot unpack source snapshot');
  await fs.writeFile(`${dir}/index.jsx`, `import React from 'react'; import {Composition,registerRoot} from 'remotion'; import Scene from './shots/${shot}/Scene'; registerRoot(()=> <Composition id="Shot" component={Scene} fps={24} width={${Number(w)}} height={${Number(h)}} durationInFrames={${Number(frames)}}/>);`);
  const serveUrl = await bundle({ entryPoint: `${dir}/index.jsx`, rootDir: dir });
  const options = { serveUrl, browserExecutable: '/usr/bin/chromium', logLevel: 'error' };
  const composition = await selectComposition({ ...options, id: 'Shot' });
  await renderMedia({ ...options, composition, codec: 'h264', outputLocation: `${dir}/clip.mp4`, concurrency: 2 });
  process.stdout.write(await fs.readFile(`${dir}/clip.mp4`));
}
// Stdout is a binary transport, not a log stream.
console.log = console.error;
main().catch(e => { console.error(e.message); process.exitCode = 1; });
