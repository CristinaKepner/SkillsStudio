import test from 'node:test'
import assert from 'node:assert/strict'
import { validateProgram } from '../src/main/reconstruction/validate.mjs'
import { atelierProgram } from '../mobile/atelier.mjs'

test('atelier is an editable portrait example with three continuous camera tracks', () => {
  const p = atelierProgram()
  assert.deepEqual(validateProgram(JSON.parse(JSON.stringify(p))), { ok:true, issues:[] })
  assert.deepEqual([p.version,p.width,p.height,p.fps,p.duration,p.provenance.mode],
    [1,720,1280,24,12,'example'])
  assert.equal(p.scenes.length,1)
  const [{ shots, objects }] = p.scenes
  assert.deepEqual(shots.map(s => [s.start,s.end]), [[0,4],[4,8],[8,12]])
  for (const s of shots) {
    assert.equal(s.camera[0].t,s.start)
    assert.equal(s.camera.at(-1).t,s.end)
    assert.notDeepEqual(s.camera[0].position,s.camera.at(-1).position)
  }
  const arc = shots[1].camera
  assert.ok(arc[Math.floor(arc.length/2)].position[2] > Math.max(arc[0].position[2],arc.at(-1).position[2]))
  assert.ok(objects.length <= 240)
  assert.ok(objects.every(o => o.shared || o.keys?.length))
  const floor = objects.find(o => o.name.includes('地板'))
  assert.equal(floor.position[1]+floor.size[1]/2,0)
})

test('editing camera, scenery and boat keys leaves other copies untouched', () => {
  const a = atelierProgram(), b = atelierProgram()
  const original = structuredClone(a)
  const [room] = a.scenes
  room.shots[0].camera[0].target[0] = 3
  room.objects[0].size[1] = 2
  room.objects.find(o => o.keys).keys[0].position[1] = 9
  assert.deepEqual(b,original)
  assert.deepEqual(atelierProgram(),original)
})

test('opening lens keeps the sunset centered, blue vase left and chair right', () => {
  const [{ shots,objects }] = atelierProgram().scenes
  const { position:[x,y,z],fov,target } = shots[0].camera[0]
  assert.deepEqual(target.slice(0,2),[x,y])
  const f = .5/Math.tan(fov*Math.PI/360)
  for (const [name,u,v] of [['落日',.5,.487],['花器 · 钴蓝釉',.245,.70],['躺椅 · 斜靠背',.79,.69]]) {
    const [a,b,c] = objects.find(o => o.name===name).position
    assert.ok(Math.abs(.5+f*(a-x)/(z-c)*16/9-u)<.03,name)
    assert.ok(Math.abs(.5-f*(b-y)/(z-c)-v)<.03,name)
  }
})
