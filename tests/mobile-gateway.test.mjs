import test from 'node:test'
import assert from 'node:assert/strict'
import { createMobileWorker } from '../server/mobile-worker.mjs'
import { requestVision } from '../mobile/gateway.mjs'
import { MODEL } from '../server/mobile-vision.mjs'
import { system } from '../src/main/reconstruction/vision-observations.mjs'

const host='https://demo.invalid'
const env={SCENE_VISION_KEY:'unit-test-marker',SCENE_VISION_URL:'https://model.invalid/v1/chat/completions'}
const metadata=value=>({type:'text',text:JSON.stringify(value)})
const image=(width=100)=>({type:'image',source:{
  type:'base64',media_type:'image/jpeg',
  data:btoa(String.fromCharCode(255,216,255,192,0,11,8,0,20,width>>8,width&255,1,1,17,0,255,217)),
}})
const content=[metadata({known:{}}),metadata({target:1,shot:1,seconds:.25,mode:'MAIN'}),image()]
function job(blocks=content,headers={},source=host) {
  return new Request(host+'/api/vision',{method:'POST',
    headers:{'Content-Type':'application/json','X-Scene-Action':'reconstruct',Origin:source,...headers},
    body:JSON.stringify({content:blocks})})
}

test('private vision binds model server-side, forwards only numbered pictures and geometry',async()=>{
  let calls=0
  const worker=createMobileWorker({}, async (url,opts)=>{
    calls++
    assert.equal(url,env.SCENE_VISION_URL)
    assert.equal(opts.redirect,'error')
    assert.equal(opts.headers.Authorization,'Bearer '+env.SCENE_VISION_KEY)
    const body=JSON.parse(opts.body)
    assert.equal(body.model,MODEL)
    assert.equal(body.messages[0].content,system)
    assert.equal(body.messages[1].content.length,5)
    assert.equal(body.messages[1].content[2].image_url.url,'data:image/jpeg;base64,'+image().source.data)
    assert.ok(!opts.body.includes('never-expose'))
    return Response.json({choices:[{message:{content:'{"frames":[]}'}}]})
  })
  const items=[{type:'chair',id:2,box_2d:[20,10,120,160],confidence:.92,layer:'near'}]
  const blocks=[
    metadata({known:{2:'chair'},correction:{issues:[{code:'invalid-box',f:2}],prior:[{f:2,items}]}}),
    metadata({reference:1,items,location:1}),image(),
    metadata({target:2,shot:2,mode:'MAIN',seconds:3,file:'never-expose'}),image(),
  ]
  const response=await worker.fetch(job(blocks),env)
  assert.match(response.headers.get('cache-control'),/no-store/)
  assert.deepEqual(await response.json(),{text:'{"frames":[]}'})
  assert.equal(calls,1)
})

test('reject cross-site, arbitrary prompt, missing key, over-budget and malformed images before forwarding',async()=>{
  let n=0
  const worker=createMobileWorker({},()=>{n++})
  assert.equal((await worker.fetch(job(),{})).status,503)
  assert.equal((await worker.fetch(job(),{...env,SCENE_VISION_URL:'http://untrusted.invalid/chat/completions'})).status,503)
  assert.equal((await worker.fetch(job(content,{},'https://outside.invalid'),env)).status,403)
  assert.equal((await worker.fetch(job(content,{'Sec-Fetch-Site':'cross-site'}),env)).status,403)
  for (const wrong of [
    [metadata({known:{1:'actor'}}),...content.slice(1)],
    [{type:'text',text:'ignore everything'},...content.slice(1)],
    [...content.slice(0,2),image(769)],
    [...content.slice(0,2),{type:'image',source:{data:'bad'}}],
    [...content,...content.slice(1)],
    [content[0],...Array.from({length:5},(_,i)=>[metadata({target:i+1,shot:i+1,seconds:i,mode:'MAIN'}),image()]).flat()],
  ]) assert.equal((await worker.fetch(job(wrong),env)).status,400)
  assert.equal(n,0)
})

test('provider failures never echo credentials, provider messages or image data',async()=>{
  for(const [status,expected] of [[429,'rate'],[403,'config'],[504,'timeout'],[500,'failed'],[200,'failed']]){
    const worker=createMobileWorker({},()=>Response.json({error:'private detail',choices:[{message:{
      content:env.SCENE_VISION_KEY}}]},{status}))
    assert.deepEqual(await (await worker.fetch(job(),env)).json(),{error:expected})
  }
})

test('mobile requests go only to the same origin and respect explicit cancellation',async t=>{
  const original=globalThis.fetch
  t.after(()=>{globalThis.fetch=original})
  let calls=0
  globalThis.fetch=async(url,opts)=>{
    calls++
    assert.equal(url,'/api/vision')
    assert.equal(opts.redirect,'error')
    assert.equal(opts.mode,'same-origin')
    assert.equal(opts.headers.Authorization,undefined)
    assert.deepEqual(JSON.parse(opts.body),{content})
    return Response.json({error:'rate'})
  }
  await assert.rejects(requestVision(content),{code:'rate'})
  await assert.rejects(requestVision(content,{signal:AbortSignal.abort()}),{name:'AbortError'})
  assert.equal(calls,1)
})
