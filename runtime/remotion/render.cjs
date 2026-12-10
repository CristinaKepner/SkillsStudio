const fs = require('node:fs/promises');
const { spawnSync } = require('node:child_process');
const { bundle } = require('@remotion/bundler');
const { renderMedia, selectComposition } = require('@remotion/renderer');

async function main() {
  const [shot, w, h, frames, mode, first = '0', last = frames] = process.argv.slice(2);
  const overlay = mode === 'overlay';
  const start = Number(first);
  const end = Number(last);
  if (overlay && (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > Number(frames))) throw Error('Invalid overlay frame window');
  if (!/^[\da-f-]{36}$/.test(shot)) throw Error('Invalid shot id');
  const dir = await fs.mkdtemp('/tmp/scene-');
  const unpack = spawnSync('tar', ['-xf', '-', '-C', dir], { stdio: ['inherit', 'ignore', 'inherit'] });
  if (unpack.status !== 0) throw Error('Cannot unpack source snapshot');
  const scene = overlay ? `()=> <Sequence from={${start}} durationInFrames={${end - start}}><Scene/></Sequence>` : 'Scene';
  await fs.writeFile(`${dir}/index.jsx`, `import React from 'react'; import {Composition,Sequence,registerRoot} from 'remotion'; import Scene from './shots/${shot}/Scene'; registerRoot(()=> <Composition id="Shot" component={${scene}} fps={24} width={${Number(w)}} height={${Number(h)}} durationInFrames={${Number(frames)}}/>);`);
  const serveUrl = await bundle({ entryPoint: `${dir}/index.jsx`, rootDir: dir });
  const options = { serveUrl, browserExecutable: '/usr/bin/chromium', logLevel: 'error' };
  const composition = await selectComposition({ ...options, id: 'Shot' });
  const outputLocation = `${dir}/clip.${overlay ? 'mov' : 'mp4'}`;
  await renderMedia({ ...options, composition, outputLocation, concurrency: 2,
    ...(overlay ? { codec: 'prores', proResProfile: '4444', pixelFormat: 'yuva444p10le', imageFormat: 'png' } : { codec: 'h264' }) });
  process.stdout.write(await fs.readFile(outputLocation));
}
// Stdout is a binary transport, not a log stream.
console.log = console.error;
main().catch(e => { console.error(e.message); process.exitCode = 1; });
