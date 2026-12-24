import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, rm, readdir, readFile } from 'node:fs/promises'

test('browser-only bundle builds with local reconstruction, no replay data or desktop runtime', async t => {
  const dir = await mkdtemp(join(tmpdir(),'scene-mobile-'))
  t.after(() => rm(dir,{recursive:true,force:true}))
  execFileSync(process.execPath,['scripts/build-mobile.mjs', dir])
  assert.deepEqual((await readdir(dir)).sort(), [
    'app.mjs','example.json','icon.svg','index.html','manifest.webmanifest','style.css','three-license.txt',
  ])
  const bundle = await readFile(join(dir,'app.mjs'),'utf8')
  assert.ok(bundle.includes('edge-layout'))
  assert.ok(bundle.includes('data:image/webp;base64,'))
  const css = await readFile(join(dir,'style.css'),'utf8')
  assert.ok(css.includes('#goals button[aria-pressed=true]'))
  assert.ok(css.includes('#editor'))
  assert.doesNotMatch(bundle, /node:child_process|SKILLSLAB_VISION_KEY/)
  const html = await readFile(join(dir,'index.html'),'utf8')
  assert.match(html, /manifest\.webmanifest/)
  assert.doesNotMatch(html, /name="scene-vision" content="enabled"/)
})
