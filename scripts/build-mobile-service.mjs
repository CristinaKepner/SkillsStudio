// Build a standalone Worker for a private origin. No API key is needed or
// read at build time. Only an explicit --replay pair may contain video.
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { readFile, mkdtemp, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root=fileURLToPath(new URL('..',import.meta.url))
const target=resolve(process.argv[2] || join(root,'dist/service/index.js'))
const extra=process.argv.slice(3)
const temp=await mkdtemp(join(tmpdir(),'scene-service-'))
try {
  execFileSync(process.execPath,[join(root,'scripts/build-mobile.mjs'),temp,...extra])
  const files={
    'app.mjs':'text/javascript; charset=utf-8','style.css':'text/css; charset=utf-8',
    'manifest.webmanifest':'application/manifest+json','icon.svg':'image/svg+xml',
    'index.html':'text/html; charset=utf-8','example.json':'application/json',
    'three-license.txt':'text/plain; charset=utf-8',
    ...(extra.length ? {'replay.json':'application/json','replay.mp4':'video/mp4'} : {}),
  }
  const assets={}
  for (const [file,mime] of Object.entries(files)) {
    const binary=file==='replay.mp4'
    let content=await readFile(join(temp,file),binary?'base64':'utf8')
    if(file==='index.html') content=content.replace('</head>','  <meta name="scene-vision" content="enabled">\n</head>')
    assets['/'+file]={mime,content,binary}
  }
  await mkdir(dirname(target),{recursive:true})
  await build({platform:'browser',format:'esm',target:'es2022',bundle:true,outfile:target,
    stdin:{resolveDir:root,contents:"import {createMobileWorker} from './server/mobile-worker.mjs';\n"+
      'export default createMobileWorker('+JSON.stringify(assets)+')'},
  })
} finally {
  await rm(temp,{recursive:true,force:true})
}
