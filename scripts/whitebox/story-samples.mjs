// One invocation is one prompt group. Only compare verified, distinct moves.
export function buildDataset(rows,base,policy){
  const selected=rows.filter(r=>Number.isFinite(r.reward)&&['pass','fail'].includes(r.verdict)&&
    r.sceneHash===rows[0].sceneHash&&r.taskHash===rows[0].taskHash)
  const extract=r=>r.plan.steps.filter(s=>s.shotId!==null).map(s=>s.move)
  const unique=[...new Map(selected.map(r=>[JSON.stringify(extract(r)),r])).values()]
  const positive=unique.filter(r=>r.verdict==='pass')
  const negative=unique.filter(r=>r.verdict==='fail')
  const input={sceneHash:rows[0].sceneHash,taskHash:rows[0].taskHash,base,policy,scope:'local-camera-moves'}
  const sft=positive.map(r=>({input,completion:extract(r),from:r.name}))
  const dpo=positive.flatMap(a=>negative.filter(b=>a.reward>b.reward).map(b=>({
    input,chosen:extract(a),rejected:extract(b),from:[a.name,b.name]
  })))
  const group=rows.filter(r=>r.sampled)
  const grpo=group.length>=2&&group.every(r=>selected.includes(r))&&new Set(group.map(r=>r.reward)).size>1?
    [{input,samples:group.map(r=>({completion:extract(r),reward:r.reward,from:r.name}))}]:[]
  return {sft,dpo,grpo}
}
