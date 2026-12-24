import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { mkdtemp, rm, readdir } from 'node:fs/promises'

test('the private mobile service embeds the enabled browser build and isolates the model route', async t => {
  const dir=await mkdtemp(join(tmpdir(),'scene-service-test-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const entry=join(dir,'index.mjs')
  execFileSync(process.execPath,['scripts/build-mobile-service.mjs',entry])
  assert.deepEqual(await readdir(dir),['index.mjs'])
  const { default: worker }=await import(pathToFileURL(entry))
  const origin='https://app.invalid'
  const request=(path,init)=>worker.fetch(new Request(origin+path,init),{})
  const page=await request('/')
  assert.equal(page.status,200)
  assert.match(page.headers.get('content-security-policy'),/connect-src 'self'/)
  assert.match(await page.text(),/name="scene-vision" content="enabled"/)
  const app=await request('/app.mjs')
  assert.match(app.headers.get('content-type'),/javascript/)
  const code=await app.text()
  assert.ok(code.includes('/api/vision'))
  assert.ok(!/SCENE_VISION_(KEY|URL)|node:child_process|\/chat\/completions/.test(code))
  for(const path of ['/server/mobile-vision.mjs','/index.mjs','/replay.mp4','/replay.json','/toString']) {
    assert.equal((await request(path)).status,404)
  }
  assert.equal((await request('/api/vision')).status,405)
  assert.equal((await request('/api/vision',{method:'POST'})).status,403)
  const unconfigured=await request('/api/vision',{method:'POST',headers:{
    Origin:origin,'Content-Type':'application/json','X-Scene-Action':'reconstruct'},
    body:JSON.stringify({content:[]})})
  assert.equal(unconfigured.status,503)
  assert.deepEqual(await unconfigured.json(),{error:'config'})
})
