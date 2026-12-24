import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makePlan, compilePlan } from '../mobile/story.mjs'
import { validateProgram } from '../src/main/reconstruction/validate.mjs'
import { createPolicy, bestPlan, samplePlan, train } from '../scripts/whitebox/move-policy.mjs'

const program = JSON.parse(readFileSync(new URL('../mobile/example.json',import.meta.url)))
const base = makePlan(program,{goal:'记录生活',note:'先推近'})
const fresh = createPolicy()
const row = (plan,reward,verdict,sampled=true) => ({plan,reward,verdict,sampled})
// Controlled draws and synthetic labels probe the gradients, not video quality.
const orbit = samplePlan(fresh,base,() => .999)
const hold = samplePlan(fresh,base,() => 0)
const winner = row(orbit,.9,'pass')
const loser = row(hold,.1,'fail')
const serialize = p => JSON.parse(JSON.stringify(p))

// Deterministic quantile grid, checking the public sampler rather than logits.
function frequencies(policy,plan=base) {
  const counts = {}
  for (let i=0;i<200;i++) {
    const {move} = samplePlan(policy,plan,() => (i+.5)/200).steps[0]
    counts[move] = (counts[move] ?? 0)+1
  }
  return counts
}

test('JSON policy starts with the base move preferred and samples only real shots', () => {
  const policy = serialize(fresh)
  const p = structuredClone(base)
  p.steps[1].shotId = null
  p.steps[1].tip = '补拍一件小事。'
  p.steps[0].tip = '原'.repeat(2000)
  p.checked = [false,true,false]
  p.source = 'gpt-6.3-astra'
  const before = structuredClone(p)
  assert.deepEqual(bestPlan(policy,p),p)
  const draws = [.999,.999]
  const result = samplePlan(policy,p,() => draws.shift())
  assert.equal(draws.length,0)
  assert.deepEqual(result.steps.map(s => s.shotId),p.steps.map(s => s.shotId))
  assert.deepEqual(result.steps.map(s => s.strength),p.steps.map(s => s.strength))
  assert.deepEqual(result.steps[1],p.steps[1])
  assert.equal(result.steps[0].move,'orbit')
  assert.match(result.steps[0].tip,/运镜已改为「环绕」/)
  assert.ok(validateProgram(compilePlan(program,result)).ok)
  result.checked[1] = false
  result.steps[1].title = 'edited'
  assert.deepEqual(p,before)
  assert.deepEqual(policy,fresh)
  const counts = frequencies(policy)
  assert.equal(Object.keys(counts).length,6)
  assert.ok(counts.push > counts.orbit)
})

test('SFT imitates passes only and feeds a trained greedy plan back into the v1 compiler', () => {
  const rows = [loser,{...winner,sampled:false},row(hold,.9,'unknown'),row(hold,null,'pass')]
  const before = structuredClone(rows)
  const step = train(fresh,base,rows,'sft')
  assert.equal(step.updates,1)
  assert.deepEqual(step,train(fresh,base,[winner],'sft'))
  assert.ok(frequencies(step.policy).orbit > frequencies(fresh).orbit)
  assert.deepEqual(rows,before)
  assert.deepEqual(fresh,createPolicy())
  let policy = step.policy
  for (let i=0;i<4;i++) policy = train(policy,base,[winner],'sft').policy
  const plan = bestPlan(serialize(policy),base)
  assert.deepEqual(plan.steps.map(s => s.move),['orbit','orbit','orbit'])
  assert.ok(validateProgram(compilePlan(program,plan)).ok)
  const other = {...base,goal:'保存记忆'}
  assert.deepEqual(bestPlan(policy,other),other)
})

test('DPO uses strict pass-over-fail pairs, leaves shared decisions untouched and discounts learned preferences', () => {
  const same = structuredClone(loser)
  same.plan.steps[1] = structuredClone(orbit.steps[1])
  const first = train(fresh,base,[winner,same],'dpo')
  assert.equal(first.updates,1)
  const before = frequencies(fresh), after = frequencies(first.policy)
  assert.ok(after.orbit > before.orbit && after.hold < before.hold)
  const second = train(first.policy,base,[winner,same],'dpo')
  const changed = Object.keys(fresh.logits).filter(k => JSON.stringify(fresh.logits[k]) !== JSON.stringify(first.policy.logits[k]))
  assert.equal(changed.length,2)
  const key = changed[0], j = fresh.actions.indexOf('orbit')
  const x = fresh.logits[key][j], y = first.policy.logits[key][j], z = second.policy.logits[key][j]
  assert.ok(z > y && z-y < y-x)
  for (const bad of [winner,{...loser,reward:.9},{...loser,reward:1},{...loser,plan:orbit},
    {...loser,verdict:'unknown'}, {...loser,reward:null}]) {
    assert.deepEqual(train(fresh,base,[winner,bad],'dpo'),{policy:fresh,updates:0})
  }
})

test('GRPO takes a single normalized group step, ignores unsampled rows and skips incomplete groups', () => {
  const group = [{...winner,verdict:'fail'},loser]
  const step = train(fresh,base,[...group,row(hold,null,'unknown',false),row(hold,1,'pass',false)],'grpo')
  assert.equal(step.updates,1)
  const before = frequencies(fresh), after = frequencies(step.policy)
  assert.ok(after.orbit > before.orbit && after.hold < before.hold)
  assert.deepEqual(step,train(fresh,base,[{...winner,reward:.75},{...loser,reward:.5}],'grpo'))
  // A third, above-average sample must also contribute, regardless of verdict.
  const third = samplePlan(fresh,base,() => .8)
  const three = train(fresh,base,[...group,row(third,.8,'fail')],'grpo')
  assert.equal(three.updates,1)
  assert.ok(frequencies(three.policy)[third.steps[0].move] > after[third.steps[0].move])
  for (const rows of [[],[winner],[winner,{...loser,sampled:false}],[winner,{...loser,reward:.9}],
    [...group,row(orbit,null,'unknown')],[...group,row(orbit,.5,'unknown')],[...group,row(hold,null,'pass')],
    [winner,{...loser,plan:orbit}]]) {
    assert.deepEqual(train(fresh,base,rows,'grpo'),{policy:fresh,updates:0})
  }
})

test('invalid comparisons, missing shots and changes unrelated to camera actions cannot train', () => {
  const bad = [null,{},...[-.1,1.1,NaN,Infinity,'1'].map(reward => ({...winner,reward}))]
  for (const patch of [{shotId:'missing'},{strength:.97},{move:'constructor'}]) {
    const r = structuredClone(winner)
    Object.assign(r.plan.steps[0],patch)
    bad.push(r)
  }
  bad.push({...winner,plan:{...orbit,note:'其他输入'}},{...winner,plan:{...orbit,steps:[...orbit.steps].reverse()}})
  for (const mode of ['sft','dpo','grpo']) {
    assert.deepEqual(train(fresh,base,[...bad,loser],mode),{policy:fresh,updates:0})
    const empty = makePlan(null)
    assert.deepEqual(samplePlan(fresh,empty,() => assert.fail('unexpected draw')),empty)
    assert.deepEqual(train(fresh,empty,[row(empty,1,'pass')],mode),{policy:fresh,updates:0})
  }
  assert.throws(() => train(fresh,base,[],'other'),/模式/)
  assert.throws(() => samplePlan(fresh,base,() => NaN),/随机数/)
  assert.throws(() => bestPlan({...fresh,logits:{}},base),/权重/)
})
