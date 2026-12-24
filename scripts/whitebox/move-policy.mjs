import { goals, moves } from '../../mobile/story.mjs'

// Independent categorical decisions, conditioned on the *original* suggestion.
// Keep the three possible interior slots distinct, even for repeated base moves.
const actions = Object.keys(moves)
const slots = ['open','middle','middle2','middle3','close']
const rate = .6
const prior = (base,action) => base === action ? 1.5 : 0

export function createPolicy() {
  const logits = {}
  for (const goal of goals) for (const slot of slots) for (const move of actions) {
    logits[[goal,slot,move].join('/')] = actions.map(a => prior(move,a))
  }
  return {version:1,actions:[...actions],logits}
}

function validPlan(plan) {
  const text = s => typeof s === 'string' && s.length <= 2000
  if (!goals.includes(plan?.goal) || ![plan.note,plan.title,plan.summary].every(text) ||
      !Array.isArray(plan.steps) || plan.steps.length < 3 || plan.steps.length > 5 ||
      (plan.source !== undefined && !['local','gpt-6.3-astra','imported','policy'].includes(plan.source)) ||
      (plan.checked !== undefined && (!Array.isArray(plan.checked) || plan.checked.length > plan.steps.length ||
        !plan.checked.every(v => typeof v === 'boolean')))) return false
  const seen = new Set()
  for (const step of plan.steps) {
    if (!step || !text(step.tip) || !text(step.title) || !actions.includes(step.move) ||
        !Number.isFinite(step.strength) || step.strength < .1 || step.strength > 1) return false
    if (step.shotId === null) continue
    if (typeof step.shotId !== 'string' || !step.shotId || seen.has(step.shotId)) return false
    seen.add(step.shotId)
  }
  return true
}

function contexts(policy,base) {
  if (!validPlan(base)) throw new Error('需要有效的基础拍摄计划。')
  if (policy?.version !== 1 || !Array.isArray(policy.actions) || policy.actions.length !== actions.length ||
      !actions.every((a,i) => policy.actions[i] === a)) throw new Error('运镜策略版本或动作列表无效。')
  const result = []
  for (const [i,step] of base.steps.entries()) {
    if (step.shotId === null) continue
    const slot = i === base.steps.length-1 ? 'close' : slots[i]
    const logits = policy.logits?.[[base.goal,slot,step.move].join('/')]
    if (!Array.isArray(logits) || logits.length !== actions.length ||
        !actions.every((_,j) => Number.isFinite(logits[j]) && Math.abs(logits[j]) <= 30)) {
      throw new Error('运镜策略权重缺失或无效。')
    }
    result.push({i,logits,move:step.move})
  }
  return result
}

function softmax(logits) {
  const max = Math.max(...logits)
  const weights = logits.map(x => Math.exp(x-max))
  const sum = weights.reduce((a,b) => a+b,0)
  return weights.map(w => w/sum)
}

function choose(policy,base,select) {
  const result = structuredClone(base)
  for (const {i,logits,move} of contexts(policy,base)) {
    const next = actions[select(logits)]
    if (next === move) continue
    const step = result.steps[i]
    step.move = next
    step.tip = ('运镜已改为「'+moves[next]+'」，原提示只参考内容和构图。'+step.tip).slice(0,2000)
  }
  return result
}

export function samplePlan(policy,basePlan,random=Math.random) {
  return choose(policy,basePlan,logits => {
    let u = random()
    if (!Number.isFinite(u) || u < 0 || u >= 1) throw new Error('随机数必须在 [0, 1) 内。')
    const p = softmax(logits)
    for (let j=0;j<p.length-1;j++) if ((u -= p[j]) < 0) return j
    return p.length-1
  })
}

export function bestPlan(policy,basePlan) {
  return choose(policy,basePlan,logits => logits.indexOf(Math.max(...logits)))
}

function eligible(row,base) {
  const p = row?.plan
  return validPlan(p) && p.goal === base.goal && p.note === base.note &&
    p.steps.length === base.steps.length && p.steps.every((s,i) => {
      const original = base.steps[i]
      return s.shotId === original.shotId && s.strength === original.strength &&
        (s.shotId !== null || s.move === original.move)
    }) && ['pass','fail'].includes(row.verdict) && typeof row.sampled === 'boolean' &&
    Number.isFinite(row.reward) && row.reward >= 0 && row.reward <= 1
}

// Count one nonzero optimizer step per demonstration, preference pair or group.
function update(contexts,gradient) {
  let changed = false
  for (const c of contexts) {
    const g = gradient(c)
    for (const [j,d] of g.entries()) {
      if (Math.abs(d) < 1e-12) continue
      const next = Math.max(-30,Math.min(30,c.logits[j]+rate*d))
      if (next !== c.logits[j]) changed = true
      c.logits[j] = next
    }
  }
  return Number(changed)
}

const selected = (row,i,a) => Number(row.plan.steps[i].move === a)

function preference(contexts,winner,loser) {
  // DPO with beta=1, using the initial policy as frozen reference. The
  // softmax normalizers cancel because both plans have the same contexts.
  let margin = 0
  for (const {i,logits,move} of contexts) {
    const a = winner.plan.steps[i].move, b = loser.plan.steps[i].move
    if (a !== b) margin += logits[actions.indexOf(a)] - logits[actions.indexOf(b)] - prior(move,a) + prior(move,b)
  }
  const scale = 1/(1+Math.exp(margin))
  return update(contexts,({i}) => actions.map(a => scale*(selected(winner,i,a)-selected(loser,i,a))))
}

function groupStep(contexts,group) {
  const offsets = group.map(r => r.reward-group[0].reward)
  const mean = offsets.reduce((a,b) => a+b,0)/group.length
  const std = Math.sqrt(offsets.reduce((s,x) => s+(x-mean)**2,0)/group.length)
  if (!std) return 0
  const advantages = offsets.map(x => (x-mean)/std)
  // One on-policy GRPO step. At theta=old=reference the likelihood ratio
  // is 1 (inside the clipping interval) and the KL gradient vanishes. Take
  // the mean A * grad(log pi) once; never replay this group against new logits.
  return update(contexts,({i,logits}) => softmax(logits).map((p,j) =>
    group.reduce((s,r,k) => s+advantages[k]*(selected(r,i,actions[j])-p),0)/group.length))
}

export function train(policy,basePlan,rows,mode) {
  if (!Array.isArray(rows) || !['sft','dpo','grpo'].includes(mode)) throw new Error('训练模式或候选列表无效。')
  const result = {policy:structuredClone(policy),updates:0}
  const ctx = contexts(result.policy,basePlan)
  if (!ctx.length) return result
  if (mode === 'grpo') {
    const group = rows.filter(r => r?.sampled === true)
    if (group.length >= 2 && group.every(r => eligible(r,basePlan))) result.updates = groupStep(ctx,group)
    return result
  }
  const valid = rows.filter(r => eligible(r,basePlan))
  const losers = valid.filter(r => r.verdict === 'fail')
  for (const winner of valid) {
    if (winner.verdict !== 'pass') continue
    if (mode === 'sft') {
      result.updates += update(ctx,({i,logits}) => softmax(logits).map((p,j) => selected(winner,i,actions[j])-p))
    } else {
      for (const loser of losers) {
        if (winner.reward > loser.reward) result.updates += preference(ctx,winner,loser)
      }
    }
  }
  return result
}
