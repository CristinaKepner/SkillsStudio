import test from 'node:test'
import assert from 'node:assert/strict'
import { seconds, shareMovie, editPrompt, readEdit } from '../mobile/movie-actions.mjs'
import { makeEdit, directEdit } from '../mobile/motion.mjs'

const original=makeEdit([{duration:10,url:'blob:test',name:'vacation.mov'}])
const prompt=editPrompt(original,'第二镜先放')
const answer=JSON.parse(prompt.split('\n').at(-2))

test('text-only request never includes original file references',()=>{
  assert.doesNotMatch(prompt,/vacation|blob:|\.mov|clip-1/)
  assert.deepEqual(answer.clips.map(c=>c.take),[1,2,3])
  const p=readEdit(JSON.stringify({...answer,clips:[{take:2,length:1,source:100,start:-1,caption:'潮水'}]}),original)
  assert.equal(p.clips[0].source,0)
  assert.equal(p.clips[0].start,original.clips[1].start)
  assert.equal(seconds(p),1)
  assert.equal(seconds(original),9)
})
test('reject unknown cuts, duplicates, expanded ranges and invalid presets',()=>{
  const first=answer.clips[0]
  for(const x of [{style:'url'},{clips:[]},{clips:[first,first]},{clips:[{...first,take:4}]},
    {clips:[{...first,length:100}]},{clips:[{...first,length:0}]},{ratio:'3:2'},{title:{}}]){
    assert.throws(()=>readEdit(JSON.stringify({...answer,...x}),original))
  }
})
test('moving the title leaves its copy and all shots intact',()=>{
  const edit=directEdit(original,'片名《窗边》，片名移到上方')
  assert.equal(edit.titleY,.23)
  assert.equal(edit.title,'窗边')
  assert.deepEqual(edit.clips,original.clips)
})
test('native export preserves bytes in bounded chunks and cancels on refusal',async()=>{
  const ctrl=new AbortController(),bytes=Buffer.alloc(602003,43)
  const blob=new Blob([bytes],{type:'video/mp4'})
  const sent=[]
  const port={async postMessage(m){sent.push(m);return {ok:true}}}
  await shareMovie(port,blob,ctrl.signal)
  assert.deepEqual(sent[0],{action:'begin',type:'video/mp4',size:blob.size})
  assert.equal(sent.at(-1).action,'share')
  const chunks=sent.slice(1,-1).map(m=>Buffer.from(m.data,'base64'))
  assert(chunks.length>1 && chunks.every(b=>b.length<=256*1024))
  assert.deepEqual(Buffer.concat(chunks),bytes)
  const actions=[]
  await assert.rejects(shareMovie({async postMessage(m){
    actions.push(m.action);return {ok:m.action!=='append'}
  }},blob,ctrl.signal))
  assert.deepEqual(actions,['begin','append','cancel'])
})
