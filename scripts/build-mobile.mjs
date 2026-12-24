// Build only the browser client. Never copy the repository, imported video or app settings.
import { build } from 'esbuild'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateProgram } from '../src/main/reconstruction/validate.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const src = name => join(root, 'mobile', name)
const out = resolve(process.argv[2] || join(root, 'dist/mobile'))
// An explicit directory may provide a pair of rights-cleared preview files.
// No files are discovered automatically outside the source tree.
const replay = process.argv[3] === '--replay' ? process.argv[4] : null
if (process.argv[3] && !replay) throw new Error('Expected --replay <sample directory>')
if (replay && !validateProgram(JSON.parse(await readFile(join(replay, 'replay.json'), 'utf8'))).ok) {
  throw new Error('Invalid replay program')
}
const example = JSON.parse(await readFile(src('example.json'), 'utf8'))
if (!validateProgram(example).ok) throw new Error('Invalid mobile example')
const bundle = await build({
  loader:{'.webp':'dataurl'},
  entryPoints:[src('app.mjs')], bundle:true, format:'esm', platform:'browser',
  define: { __ROOM_REPLAY__: JSON.stringify(Boolean(replay)) },
  target:['safari16','chrome107'], minify:true, legalComments:'inline', write:false,
})
await mkdir(out, { recursive:true })
for (const name of ['index.html','manifest.webmanifest','icon.svg','example.json']) {
  await copyFile(src(name), join(out, name))
}
const styles = await Promise.all(['style.css','planner.css'].map(name => readFile(src(name),'utf8')))
await writeFile(join(out,'style.css'), styles.join('\n'))
await copyFile(join(root, 'node_modules/three/LICENSE'), join(out,'three-license.txt'))
if (replay) {
  for (const name of ['replay.json','replay.mp4']) await copyFile(join(replay,name), join(out,name))
}
await writeFile(join(out, 'app.mjs'), bundle.outputFiles[0].contents)
console.log('Mobile app written to', out)
