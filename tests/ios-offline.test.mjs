import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { connectProjects } from '../mobile/ios-projects.mjs'
import { system } from '../src/main/reconstruction/vision-observations.mjs'
import { validateProgram } from '../src/main/reconstruction/validate.mjs'

test('iOS has a complete local editor with matching CSP and no private service adapter', async t => {
  const dir = await mkdtemp(join(tmpdir(),'iphone-editor-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  execFileSync(process.execPath,['scripts/build-ios.mjs',dir])
  const html = await readFile(join(dir,'index.html'),'utf8')
  const source = html.match(/<script>([\s\S]+?)<\/script>/)[1]
  const hash = createHash('sha256').update(source).digest('base64')
  assert.ok(html.includes("script-src 'sha256-"+hash+"'"))
  assert.match(html,/connect-src 'none'/)
  assert.doesNotMatch(html, /SCENE_VISION_|\/api\/vision|<script [^>]*src=|<link [^>]*href=/)
  assert.match(source,/studioOpenProject/)
  assert.match(source,/studioVision/)
  assert.ok(source.includes('data:image/webp;base64,'))
  assert.match(html,/id="posters"/)
  assert.match(html,/id="inspire"/)
  const native = await readFile(new URL('../ios/SceneStudio/VisionBudget.swift',import.meta.url),'utf8')
  const digest = createHash('sha256').update(system).digest('hex')
  assert.ok(native.includes('"'+digest+'"'), 'update VisionBudget.instructions after reviewing a prompt change')
  assert.ok(html.includes('#goals button[aria-pressed=true]'))
  assert.match(html, /id="model" aria-label="规划方式"/)
  assert.match(html, /id="connect"[^>]*aria-label="连接 ChatGPT"/)
  assert.ok(source.includes('CristinaKepner/SkillsStudio'))
  const sample = JSON.parse(html.match(/id="starter" type="application\/json">(.+?)<\/script>/)[1])
  assert.ok(validateProgram(sample).ok)
  assert.equal(sample.scenes[0].shots.length,3)
  assert.match(await readFile(join(dir,'three-license.txt'),'utf8'),/MIT License/i)
})

test('iPhone project messages preserve edits made while a save is pending',()=>{
  let saved=0, active={title:'客厅',revision:1}, allow=false
  const messages=[], notes=[]
  assert.equal(connectProjects({},{}),null)
  const host={webkit:{messageHandlers:{studio:{postMessage:value=>messages.push(value)}}}}
  const project=connectProjects(host,{
    current:()=>active, replaceOK:()=>allow, saved:()=>saved++,
    open:p=>{ if(!p?.title) throw Error('bad program'); active=p },
    toast:value=>notes.push(value)
  })
  project.save()
  project.save()
  assert.deepEqual(messages,[{action:'save',json:JSON.stringify(active)}])
  active.revision++
  host.studioDidSave(true)
  assert.equal(saved,0)
  project.save()
  host.studioDidSave(false)
  assert.equal(saved,0)
  project.save()
  host.studioDidSave(true)
  assert.equal(saved,1)
  project.library()
  assert.deepEqual(messages.at(-1),{action:'library'})
  assert.equal(host.studioOpenProject(messages[0].json),false)
  assert.equal(active.revision,2)
  allow=true
  assert.equal(host.studioOpenProject('{'),false)
  assert.equal(host.studioOpenProject('{}'),false)
  assert.equal(active.revision,2)
  assert.equal(host.studioOpenProject(messages[0].json),true)
  assert.equal(active.revision,1)
  host.studioDidSave(true)
  assert.equal(saved,1)
})
