import test from 'node:test'
import assert from 'node:assert/strict'
import { validateProgram } from '../src/main/reconstruction/validate.mjs'
import { atelierProgram, setAtelierNight } from '../mobile/atelier.mjs'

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

test('moonlight, stars, windows and diffuser switch in place and survive a saved night', () => {
  const p = atelierProgram(), [scene] = p.scenes
  const day = structuredClone(p)
  const parts = scene.objects.slice()
  const sun = parts.find(o => o.name === '落日')
  const lights = parts.filter(o => ['星光','山城窗灯'].includes(o.name))
  assert.ok(lights.some(o => o.name === '星光') && lights.some(o => o.name === '山城窗灯'))
  assert.ok(lights.every(o => o.visible === false))
  setAtelierNight(scene,true)
  assert.equal(scene.night,true)
  assert.equal(sun.name,'月亮')
  assert.ok(lights.every(o => o.unlit && o.visible))
  assert.ok(parts.find(o => o.name === '落地灯 · 柔光片').unlit)
  assert.equal(parts.length,scene.objects.length)
  parts.forEach((o,i) => {
    assert.equal(scene.objects[i],o)
    const original = day.scenes[0].objects[i]
    for (const key of ['id','position','rotation','size','keys']) assert.deepEqual(o[key],original[key])
    if (original.name.startsWith('海面 ') || original.name.startsWith('晚霞 ') ||
        ['落日','碎金波光'].includes(original.name)) assert.notEqual(o.color,original.color)
  })
  const night = structuredClone(p)
  const saved = JSON.parse(JSON.stringify(p))
  assert.deepEqual(validateProgram(saved),{ok:true,issues:[]})
  setAtelierNight(scene,true)
  assert.deepEqual(p,night)
  setAtelierNight(scene,false)
  assert.deepEqual(p,day)
  setAtelierNight(saved.scenes[0],false)
  assert.deepEqual(saved,JSON.parse(JSON.stringify(day)))
})

test('switching preserves edits on both sides of dusk and ignores unrelated ids', () => {
  const [scene] = atelierProgram().scenes
  const user = {...scene.objects.find(o => o.name === '落日'),id:'custom'}
  scene.objects.unshift(user)
  const other = {...scene,id:'other'}
  const before = structuredClone(other)
  setAtelierNight(other,true)
  assert.deepEqual(other,before)
  const sail = scene.objects.find(o => o.keys && o.name.endsWith('风帆'))
  const camera = scene.shots[1].camera[3]
  sail.keys[2].position[0] = .42
  sail.color = '#aceace'
  camera.fov = 44
  const expected = structuredClone(scene)
  setAtelierNight(scene,true)
  assert.deepEqual(user,before.objects[0])
  assert.equal(sail.keys[2].position[0],.42)
  assert.equal(camera.fov,44)
  sail.size[1] = .51
  camera.position[1] = 2
  expected.objects.find(o => o.id === sail.id).size[1] = .51
  expected.shots[1].camera[3].position[1] = 2
  setAtelierNight(scene,false)
  assert.deepEqual(scene,expected)
})
