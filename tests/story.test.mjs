import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { goals, moves, makePlan, compilePlan } from '../mobile/story.mjs'
import { validateProgram } from '../src/main/reconstruction/validate.mjs'
import { cameraAt, cutsOf } from '../src/renderer/reconstruction-model.mjs'

const example = JSON.parse(readFileSync(new URL('../mobile/example.json',import.meta.url)))
const first = program => program.scenes[0].shots[0]
const distance = (a,b) => Math.hypot(...a.map((n,i) => n-b[i]))

function clip(...durations) {
  let t = 0
  const shots = durations.map((d,i) => {
    const start = t
    t += d
    return {id:'s'+i,name:'镜头 '+i,start,end:t,
      camera:[{t:start,position:[0,1,4],target:[0,1,0],fov:40}]}
  })
  return {version:1,title:'短片',width:720,height:1280,duration:t,fps:30,
    scenes:[{id:'scene',name:'场景',shots,objects:[]}]}
}

test('five different offline briefs work before departure', () => {
  assert.deepEqual(goals,['记录生活','保存记忆','表达感受','分享经历','娱乐大众'])
  assert.deepEqual(moves,{hold:'固定',push:'推近',pull:'拉远',left:'左移',right:'右移',orbit:'环绕'})
  const openings = new Set()
  for (const goal of goals) {
    const plan = makePlan(null,{goal,note:'拍猫咪，先轻轻环绕，最后拉远'})
    assert.equal(plan.goal,goal)
    assert.equal(plan.source,'local')
    assert.match(plan.title,/猫咪/)
    assert.equal(plan.steps.length,3)
    assert.equal(plan.steps[0].move,'orbit')
    assert.equal(plan.steps[0].strength,.3)
    assert.equal(plan.steps.at(-1).move,'pull')
    assert.match(plan.steps[1].tip,/宠物视线/)
    openings.add(plan.steps[0].title)
    for (const s of plan.steps) {
      assert.equal(s.shotId,null)
      assert.ok(s.title && s.tip && moves[s.move] && s.strength >= .1 && s.strength <= 1)
    }
  }
  assert.equal(openings.size,5)
})

test('notes steer staging, timing and direction without claiming to have seen footage', () => {
  assert.match(makePlan(null,{note:'早餐'}).steps[1].tip,/桌面/)
  assert.match(makePlan(null,{note:'风筝'}).steps[1].tip,/风筝/)
  assert.deepEqual(makePlan(null,{note:'先右移再左移然后推近'}).steps.map(s => s.move),['right','left','push'])
  assert.equal(makePlan(null,{note:'先慢推'}).steps[0].move,'push')
  assert.ok(makePlan(example,{note:'全程固定'}).steps.every(s => s.move === 'hold'))
  assert.ok(makePlan(example,{note:'不要推近'}).steps.every(s => s.move !== 'push'))
  const one = makePlan(clip(3),{goal:'表达感受'})
  assert.deepEqual(one.steps.map(s => s.shotId),['s0',null,null])
  assert.ok(one.steps.slice(1).every(s => s.tip.includes('补拍')))
  assert.match(one.summary,/补拍 2 镜/)
  const short = makePlan(clip(2,.5,3))
  assert.equal(short.steps[1].shotId,null)
  assert.match(short.steps[1].tip,/短切/)
})

test('visibly supported props influence the chosen take, excluding people and assumed geometry', () => {
  const p = clip(2,4,3,2)
  const obj = {kind:'box',id:'item',name:'旧茶杯',position:[0,1,0],size:[1,1,1],source:'vision',
    keys:[{t:0,position:[0,1,0],visible:false},{t:6,position:[0,1,0],visible:true}]}
  p.scenes[0].objects.push({...obj,id:'person',name:'测试人名',kind:'person',keys:undefined},
    {...obj,id:'floor',name:'假定物件',source:'assumed',keys:undefined},obj)
  const plan = makePlan(p,{goal:'保存记忆'})
  assert.deepEqual(plan.steps.map(s => s.shotId),['s0','s2','s3'])
  assert.match(plan.steps[1].tip,/旧茶杯/)
  assert.doesNotMatch(JSON.stringify(plan),/测试人名|假定物件/)
  obj.sourceShots = ['s3']
  const missing = makePlan(p,{goal:'保存记忆'})
  assert.equal(missing.steps[1].shotId,'s1')
  assert.equal(missing.steps[2].shotId,null)
  assert.match(missing.steps[2].tip,/缺少明确的物件/)
})

test('multiple scenes keep chronological cuts, custom metadata and unselected cameras', () => {
  const p = clip(2,4,2,1,2)
  p.scenes.push({id:'other',name:'另一场',shots:p.scenes[0].shots.splice(2),objects:[],space:{mode:'authored'}})
  p.provenance = {mode:'example',trace:[{shotId:'s1'}]}
  const plan = makePlan(p)
  assert.deepEqual(plan.steps.map(s => s.shotId),['s0','s1','s2',null,'s4'])
  assert.match(plan.steps[2].tip,/切点/)
  const output = compilePlan(p,plan)
  assert.ok(validateProgram(output).ok)
  assert.deepEqual(cutsOf(output),cutsOf(p))
  assert.deepEqual(output.provenance,p.provenance)
  assert.deepEqual(output.scenes[1].space,p.scenes[1].space)
  assert.deepEqual(output.scenes[1].shots[1],p.scenes[1].shots[1])
  assert.equal(output.scenes[1].shots[0].camera[0].t,6)
})

test('compile one shot, retaining the entire editable plan and leaving both inputs independent', () => {
  const p = structuredClone(example)
  const plan = makePlan(p)
  plan.checked = [true,false,true]
  plan.source = 'gpt-6.3-astra'
  const before = structuredClone(plan)
  const result = compilePlan(p,plan,{shotId:first(p).id})
  assert.ok(validateProgram(result).ok)
  assert.deepEqual(result.story,before)
  assert.notDeepEqual(first(result).camera[0].position,first(p).camera[0].position)
  assert.deepEqual(result.scenes[0].shots.slice(1),p.scenes[0].shots.slice(1))
  assert.deepEqual(result.scenes[0].objects,p.scenes[0].objects)
  result.scenes[0].objects[0].position[0] = 99
  result.story.checked[0] = false
  result.story.steps[0].move = 'hold'
  assert.deepEqual(plan,before)
  assert.deepEqual(p,example)
})

test('every camera mode has the intended direction and eases in and out in the player', () => {
  for (const move of Object.keys(moves)) {
    const p = clip(4)
    const plan = makePlan(p,{note:move})
    const output = compilePlan(p,plan)
    assert.ok(validateProgram(output).ok)
    const shot = first(output)
    const [a,b,c,d,e] = [0,1,2,3,4].map(t => cameraAt(shot,t).position)
    if (move === 'hold') {
      assert.deepEqual(a,e)
      continue
    }
    assert.deepEqual(c,[0,1,4])
    assert.ok(distance(a,b) < distance(b,c) && distance(c,d) > distance(d,e))
    if (move === 'push') assert.ok(e[2] < a[2])
    if (move === 'pull') assert.ok(e[2] > a[2])
    if (move === 'left') assert.ok(e[0] < a[0])
    if (move === 'right') assert.ok(e[0] > a[0])
    if (move === 'orbit') {
      assert.notEqual(a[0],e[0])
      for (const k of shot.camera) assert.ok(Math.abs(distance(k.position,k.target)-4) < 1e-9)
    }
  }
})

test('overhead shifted orthographic cameras keep their up and shift; push changes projected scale', () => {
  const p = clip(2)
  const lens = {position:[0,5,0],target:[0,0,0],up:[0,0,-1],gateOffset:[.2,-.1],orthoHeight:3}
  Object.assign(first(p).camera[0],lens)
  for (const move of Object.keys(moves)) {
    const output = compilePlan(p,makePlan(p,{note:move}))
    assert.ok(validateProgram(output).ok)
    const keys = first(output).camera
    for (const k of keys) {
      assert.deepEqual(k.up,lens.up)
      assert.deepEqual(k.gateOffset,lens.gateOffset)
      assert.ok(k.orthoHeight > 0)
    }
    if (move === 'push') assert.ok(keys[0].orthoHeight > keys.at(-1).orthoHeight)
    if (move === 'pull') assert.ok(keys[0].orthoHeight < keys.at(-1).orthoHeight)
  }
})

test('a close foreground subject limits travel even with a distant virtual aim point', () => {
  const p=clip(4)
  const shot=first(p)
  shot.camera[0].target=[0,1,-30]
  const obj={id:'cup',name:'cup',kind:'box',position:[0,1,3.6],size:[.1,.1,.1]}
  p.scenes[0].objects.push(obj)
  for(const move of ['push','pull']) {
    const plan=makePlan(p,{note:move})
    plan.steps[0].strength=1
    const output=compilePlan(p,plan)
    assert.ok(first(output).camera.every(k=>k.position[2]>3.8))
    assert.ok(distance(first(output).camera[0].position,[0,1,4])>.1)
  }
  obj.visible=false
  assert.ok(first(compilePlan(p,makePlan(p,{note:'pull'}))).camera[0].position[2]<3)
})

test('adopting the same plan after save and reopen does not drift the cameras', () => {
  for (const move of Object.keys(moves)) {
    const plan=makePlan(example)
    plan.steps[0].move=move
    const once=compilePlan(example,plan)
    const reopened=JSON.parse(JSON.stringify(once))
    assert.deepEqual(compilePlan(reopened,reopened.story),reopened)
  }
})

test('reject stale or malformed plans, duplicate targets and invalid tracks before editing', () => {
  const plan = makePlan(example)
  assert.throws(() => compilePlan(example,plan,{shotId:'unknown'}),/镜头/)
  for (const patch of [{move:'constructor'},{move:'zoom'},{strength:NaN},{strength:1.1},
    {strength:0},{strength:'1'},{shotId:'wrong'},{shotId:'cam-2'}]) {
    const copy = structuredClone(plan)
    Object.assign(copy.steps[0],patch)
    assert.throws(() => compilePlan(example,copy),/镜头/)
  }
  for (const patch of [{title:{}},{summary:'x'.repeat(2001)},{source:'other'},{checked:['yes']},{steps:[]},{steps:plan.steps.concat(plan.steps)}]) {
    assert.throws(() => compilePlan(example,{...plan,...patch}),/计划/)
  }
  assert.throws(() => compilePlan(null,plan),/白模/)
  assert.throws(() => makePlan(null,{goal:'constructor'}),/目标/)
  for (const patch of [{target:[0,1,4]},{up:[0,0,1]},{gateOffset:[1]},{fov:180},{t:-1},{orthoHeight:Infinity}]) {
    const p = clip(2)
    Object.assign(first(p).camera[0],patch)
    assert.throws(() => makePlan(p),/白模/)
  }
})
