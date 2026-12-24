import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compilePlan } from '../mobile/story.mjs'
import { brief,readPlan,planPrompt,model } from '../mobile/story-model.mjs'
import { askGPT } from '../mobile/companion.mjs'
import { validateProgram } from '../src/main/reconstruction/validate.mjs'
import { parseJudge,rewardFor } from '../scripts/whitebox/story-judge.mjs'
import { buildDataset } from '../scripts/whitebox/story-samples.mjs'

const scene=JSON.parse(readFileSync(new URL('../mobile/example.json',import.meta.url)))
const draft={goal:'保存记忆',note:'搬家前的客厅'}
const reply={title:'搬家前',summary:'从全景到告别',steps:['push','hold','pull'].map((move,i)=>({
  shot:i+1,title:'镜头 '+i,tip:'慢一点',move,strength:0.5
}))}
const raw=JSON.stringify(reply)
const plan=readPlan(raw,scene,draft)

test('the model sees ordinal camera summaries and explicit instructions only',()=>{
  const p=structuredClone(scene)
  p.title=p.scenes[0].name=p.scenes[0].shots[0].id=p.scenes[0].objects[0].name='private-filename'
  p.provenance.secret='private-field'
  p.scenes[0].shots=Array(15).fill(p.scenes[0].shots[0])
  const context=brief(p,draft)
  assert.equal(context.shots.length,12)
  assert.doesNotMatch(planPrompt(context),/private-/)
  assert.deepEqual(brief(null,draft).shots,[])
  assert.equal(brief(null,{note:'x'.repeat(610)}).note.length,500)
})

test('Astra ordinals produce real editable tracks and preserve shot boundaries',()=>{
  const result=compilePlan(scene,plan)
  assert.equal(plan.source,model)
  assert.equal(plan.steps[2].shotId,'cam-3')
  assert.ok(validateProgram(result).ok)
  assert.notDeepEqual(result.scenes[0].shots[0].camera,scene.scenes[0].shots[0].camera)
  assert.deepEqual(result.scenes[0].shots.map(s=>s.end),[4,8,12])
  assert.deepEqual(readPlan('```json\n'+raw+'\n```',scene,draft),plan)
  const before=readPlan(JSON.stringify({...reply,steps:reply.steps.map(s=>({...s,shot:null}))}),null,draft)
  assert.ok(before.steps.every(s=>s.shotId===null))
})

test('malformed responses do not replace the plan or inject commands',()=>{
  for(const patch of [{shot:2},{shot:20},{shot:'cam-1'},{move:'constructor'},{strength:100},{tip:{}}]){
    const r=structuredClone(reply)
    Object.assign(r.steps[0],patch)
    assert.throws(()=>readPlan(JSON.stringify(r),scene,draft))
  }
  assert.throws(()=>readPlan('bad',scene,draft))
  assert.throws(()=>readPlan(raw,null,draft))
  assert.equal(readPlan(JSON.stringify({...reply,extra:'untrusted'}),scene,draft).extra,undefined)
})

test('native planning needs per-request consent and supports cancellation',async t=>{
  const events=[]
  let accept=false, pending=false,finish
  globalThis.webkit={messageHandlers:{studioGPT:{postMessage:async m=>{
    events.push(m.action)
    if(m.action==='plan') {
      if(pending)await new Promise(resolve=>{finish=resolve})
      return {ok:true,text:raw}
    }
    if(m.action==='cancel')finish()
    return {ok:true,accounts:[{id:'a1',label:'My account',active:'1'}]}
  }}}}
  globalThis.confirm=()=>accept
  t.after(()=>{delete globalThis.webkit;delete globalThis.confirm})
  await assert.rejects(askGPT(scene,draft),{name:'AbortError'})
  assert.deepEqual(events,['accounts'])
  accept=true
  assert.deepEqual(await askGPT(scene,draft),plan)
  const controller=new AbortController()
  pending=true
  const task=askGPT(scene,draft,{signal:controller.signal})
  await new Promise(resolve=>setImmediate(resolve))
  controller.abort()
  await assert.rejects(task,{name:'AbortError'})
  assert.deepEqual(events.slice(-2),['plan','cancel'])
})

test('unverified or weakly evidenced rewards are excluded from all learning',()=>{
  const geometry={ok:true,score:1}
  for(const payload of ['{}','bad',JSON.stringify({verdict:'pass',confidence:.69,evidence:['x']}),
    JSON.stringify({verdict:'pass',confidence:1,evidence:[]})]) {
    assert.equal(rewardFor(geometry,parseJudge(payload,1)).reward,null)
  }
  const good=parseJudge(JSON.stringify({verdict:'pass',confidence:.8,evidence:['镜头推进']}),1)
  assert.equal(rewardFor(geometry,good).reward,1)
  assert.equal(rewardFor({ok:false,score:.95},good).reward,0)
  const row={sampled:true,plan,sceneHash:'set',taskHash:'task',verdict:'pass',reward:1}
  const fail=structuredClone(row)
  fail.plan.steps[0].move='right'
  fail.verdict='fail';fail.reward=.5
  const unknown={...fail,verdict:'unknown',reward:null}
  const data=buildDataset([row,fail],plan,{})
  assert.deepEqual(Object.values(data).map(r=>r.length),[1,1,1])
  assert.equal(buildDataset([row,fail,unknown],plan,{}).grpo.length,0)
  assert.equal(buildDataset([row,{...fail,sceneHash:'other'}],plan,{}).dpo.length,0)
  assert.equal(buildDataset([row,{...fail,plan}],plan,{}).dpo.length,0)
})
