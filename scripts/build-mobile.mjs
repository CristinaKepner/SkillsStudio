// Build only the browser client. Never copy the repository, imported video or app settings.
import { build } from 'esbuild'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateProgram } from '../src/main/reconstruction/validate.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const src = name => join(root, 'mobile', name)
const out = resolve(process.argv[2] || join(root, 'dist/mobile'))
const example = JSON.parse(await readFile(src('example.json'), 'utf8'))
if (!validateProgram(example).ok) throw new Error('Invalid mobile example')
const bundle = await build({
  entryPoints:[src('app.mjs')], bundle:true, format:'esm', platform:'browser',
  target:['safari16','chrome107'], minify:true, legalComments:'inline', write:false,
})
await mkdir(out, { recursive:true })
for (const name of ['index.html','style.css','manifest.webmanifest','icon.svg','example.json']) {
  await copyFile(src(name), join(out, name))
}
await copyFile(join(root, 'node_modules/three/LICENSE'), join(out,'three-license.txt'))
await writeFile(join(out, 'app.mjs'), bundle.outputFiles[0].contents)
console.log('Mobile app written to', out)
