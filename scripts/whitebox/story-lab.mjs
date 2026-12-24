#!/usr/bin/env node
// Explicit, local-only research driver. The mobile app never auto-exports user material.
import { parseArgs, promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { reconstructVideo, validateProgram } from '../../src/main/reconstruction/agent.mjs'
import { makePlan, compilePlan, goals } from '../../mobile/story.mjs'
import { brief, planPrompt, readPlan } from '../../mobile/story-model.mjs'
import { astra, judgePrompt, parseJudge, rewardFor } from './story-judge.mjs'
import { createPolicy, bestPlan, samplePlan, train } from './move-policy.mjs'

const str={type:'string'},flag={type:'boolean'}
const {positionals,values:o}=parseArgs({allowPositionals:true,options:{
  out:str,goal:str,note:str,blender:str,ffmpeg:str,astra:flag,saved:flag,judge:flag,train:str,samples:str,policy:str,help:flag
}})
if(o.help||positionals.length!==1||!o.out) {
  console.log(`node scripts/whitebox/story-lab.mjs INPUT.mp4|SCENE.json --out NEW_DIR
  [--goal 保存记忆] [--note "第一镜慢推，最后拉远"] [--blender PATH] [--ffmpeg PATH]
  [--saved] render the exact saved timeline without recompiling its cameras
  [--astra] send brief to GPT-6.3 Astra via codex and judge rendered frames
  [--judge] send goal, note and Blender PNGs to Astra for visual review only
  [--policy FILE] reuse a learned move policy
  [--samples 2..8] [--train sft|dpo|grpo] local small action policy only
No network/model request unless --astra or --judge. No automatic training.`)
  process.exit(o.help?0:1)
}
const samples=Number(o.samples??(o.train?3:0))
if(!Number.isInteger(samples)||samples<0||samples===1||samples>8||
    (o.train&&(!['sft','dpo','grpo'].includes(o.train)||!(o.astra||o.judge)||!samples))||
    (o.saved&&(o.astra||o.policy||samples||o.note||o.goal)))throw Error('Incompatible options. See --help')
const source=resolve(positionals[0]),out=resolve(o.out)
const json=async path=>JSON.parse(await readFile(path,'utf8'))
const save=(name,value)=>writeFile(join(out,name),JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600})
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const renderer=fileURLToPath(new URL('story_render.py',import.meta.url))
const blender=o.blender||process.env.BLENDER||'blender'
const scene=/\.json$/i.test(source)?await json(source):await reconstructVideo(source,{ffmpeg:o.ffmpeg})
if(!validateProgram(scene).ok||scene.duration>120||scene.scenes.flatMap(s=>s.shots).length>12)throw Error('Use a valid scene, ≤120 s and ≤12 shots')
await mkdir(out,{mode:0o700})
await save('scene.json',scene)
const goal=o.goal??scene.story?.goal??goals[0],note=o.note??scene.story?.note??''
if(!goals.includes(goal)||typeof note!=='string'||note.length>500)throw Error('Invalid goal or note')
const context=brief(scene,{goal,note})
const prompt=planPrompt(context)
await save('brief.json',context)
const base=o.saved ? (scene.story??null) : o.astra ? readPlan(await astra(prompt),scene,context) : makePlan(scene,{goal,note})
const policy=o.policy?await json(o.policy):createPolicy()
const rows=[]
const sceneHash=hash(scene),taskHash=hash(context)
async function evaluate(name,plan,sampled=false,exact=false){
  const dir=join(out,name)
  await mkdir(dir)
  const program=exact?scene:compilePlan(scene,plan)
  if(!validateProgram(program).ok)throw Error('Invalid generated scene')
  await save(name+'/program.json',program)
  console.log(name,'→ Blender')
  const render=join(dir,'render')
  let report
  try {
    await promisify(execFile)(blender,['-b','--factory-startup','--disable-autoexec','-t','4','--python-exit-code','1',
      '-P',renderer,'--',join(dir,'program.json'),render],{timeout:420000,maxBuffer:4*1024*1024})
    report=await json(join(render,'report.json'))
  }catch{
    throw Error('Blender failed. Check executable, program size and input with story_render.py. No reward recorded.')
  }
  const {frames,geometry}=report
  let semantic={verdict:'unknown',reason:'offline'}
  const count=context.shots.length
  if(o.judge||o.astra) {
    if(frames.length!==count*3||!frames.every((f,i)=>f.file==='shot-'+String(1+Math.floor(i/3)).padStart(2,'0')+'-'+(i%3)+'.png'))throw Error('Invalid render manifest')
    try {semantic=parseJudge(await astra(judgePrompt(context,count),frames.map(f=>join(render,f.file))),count)}
    catch{semantic={verdict:'unknown',reason:'request-failed'}}
  }
  const row={name,plan,sampled,sceneHash,taskHash,programHash:hash(program),
    geometry:{ok:geometry.ok,score:geometry.score,framesChecked:geometry.framesChecked,issues:geometry.issues},
    semantic,...rewardFor(geometry,semantic)}
  await save(name+'/verdict.json',row)
  console.log(name,geometry.framesChecked,'frames',row.verdict,row.reward??'unscored')
  rows.push(row)
  return row
}

const initial=o.policy?{...bestPlan(policy,base),source:'policy'}:base
await evaluate(o.saved?'saved':'initial',initial,false,o.saved)
for(let i=0;i<samples;i++){
  const candidate={...samplePlan(policy,base),source:'policy'}
  await evaluate('sample-'+(i+1),candidate,true)
}

if(!o.saved){
  const {buildDataset}=await import('./story-samples.mjs')
  const dataset=buildDataset(rows,base,policy)
  for(const [name,records] of Object.entries(dataset)) {
    await writeFile(join(out,name+'.jsonl'),records.map(r=>JSON.stringify(r)+'\n').join(''),{flag:'wx',mode:0o600})
  }
}
let training=null
if(o.train){
  const result=train(policy,base,rows,o.train)
  training={mode:o.train,updates:result.updates,previous:hash(policy),next:hash(result.policy)}
  if(result.updates>0){
    await save('policy.json',result.policy)
    await evaluate('after-training',{...bestPlan(result.policy,base),source:'policy'})
  }else console.log('No eligible update. Inspect verdicts or collect more samples.')
}
await save('summary.json',{sceneHash,taskHash,context,training,rows})
