// Whitelist fields on both sides of the private gateway and before native
// delivery. Never pass through a filename, caption or arbitrary model prompt.
import { system, types } from '../src/main/reconstruction/vision-observations.mjs'

export const MODEL = 'gemini-3.8-flash'
const validId = id => Number.isInteger(id) && id > 0 && id <= 9999
const frameId = f => validId(f) && f <= 36
const object = value => value && typeof value === 'object' && !Array.isArray(value)
function check(ok) {
  if (!ok) throw new Error('Invalid scene batch')
}

// Validate marker lengths and dimensions before using any JPEG data URL.
function jpeg(block) {
  const data = block?.source?.data
  check(block?.type==='image' && block.source?.media_type==='image/jpeg' &&
    block.source.type==='base64' && typeof data==='string' && data.length<=550000 &&
    data.startsWith('/9j/') && !/[^a-zA-Z0-9+/=]/.test(data))
  const bytes = atob(data)
  const u = i => bytes.charCodeAt(i)
  const word = i => u(i)*256+u(i+1)
  check(word(bytes.length-2)===0xffd9)
  for (let i=2;i+10<bytes.length;) {
    check(u(i++)===255)
    while (u(i)===255) i++
    const marker=u(i++), n=word(i)
    check(n>=2 && i+n<=bytes.length && marker!==0xe1 && marker!==0xfe)
    if ([0xc0,0xc1,0xc2].includes(marker)) {
      check(n>=11 && word(i+3)>0 && word(i+5)>0 && Math.max(word(i+3),word(i+5))<=768)
      return {type:'image_url',image_url:{url:'data:image/jpeg;base64,'+data}}
    }
    i+=n
  }
  check(false)
}

function cleanItems(items) {
  check(Array.isArray(items) && items.length<=24)
  return items.map(({id,type,box_2d,confidence,layer,on})=>{
    check(validId(id) && typeof type==='string' && Object.hasOwn(types,type))
    check(Array.isArray(box_2d) && box_2d.length===4 && box_2d.every(k=>Number.isInteger(k)&&k>=0&&k<=1000))
    check(Number.isFinite(confidence) && confidence>=0 && confidence<=1)
    check(layer===undefined || ['near','mid','far','back'].includes(layer))
    check(on===undefined || validId(on))
    return {id,type,box_2d,confidence,layer,on}
  })
}

const codes = new Set(['missing-frame-or-excess-items','invalid-or-duplicate-id',
  'invalid-type-or-confidence','identity-type-conflict','invalid-box','check-id-or-box',
  'projection-error','expected-complete-frames-json'])
function context({known,correction}) {
  check(object(known) && Object.keys(known).length <= 864)
  for (const [id,kind] of Object.entries(known)) {
    check(/^[1-9]\d{0,3}$/.test(id) && typeof kind==='string' && Object.hasOwn(types,kind))
  }
  if (!correction) return {known}
  check(Array.isArray(correction.issues) && correction.issues.length<=24)
  const issues = correction.issues.map(({code,f,id,metresPerSecond,fractionOfHeight})=>{
    check(codes.has(code) && (f===undefined||frameId(f)) && (id===undefined||validId(id)))
    return {code,f,id,metresPerSecond:Number.isFinite(metresPerSecond)?metresPerSecond:undefined,
      fractionOfHeight:Number.isFinite(fractionOfHeight)?fractionOfHeight:undefined}
  })
  const rows = correction.prior ?? []
  check(Array.isArray(rows) && rows.length<=12)
  const prior = rows.map(({f,location,items})=>{
    check(frameId(f)&&(!location||validId(location)))
    return {f,location:location||undefined,items:cleanItems(items)}
  })
  return {known,correction:{issues,prior}}
}

function readMeta(block) {
  check(block?.type==='text' && typeof block.text==='string' && block.text.length<=102400)
  const value=JSON.parse(block.text)
  check(object(value))
  return value
}
export function visionBatch(content) {
  check(Array.isArray(content) && content.length>=3 && content.length<=29 && content.length%2===1)
  const text = meta=>({type:'text',text:JSON.stringify(meta)})
  const blocks = [text(context(readMeta(content[0])))]
  const shots=new Map(), seen=new Set()
  let references=0
  for (let i=1;i<content.length;i+=2) {
    const {reference,location,items,target,shot,seconds,mode}=readMeta(content[i])
    const f=reference??target
    check(frameId(f)&&!seen.has(f))
    seen.add(f)
    if (reference!==undefined) {
      check(!shots.size && ++references<=2 && (!location||validId(location)))
      blocks.push(text({reference,location:location||undefined,items:cleanItems(items)}))
    } else {
      check(validId(shot) && shot<=12 && Number.isFinite(seconds) && seconds>=0 && seconds<=120)
      check(mode==='MAIN' || mode==='TRACK')
      const record=shots.get(shot) ?? {count:0,mains:0}
      check(++record.count<=3)
      if (mode==='MAIN') record.mains++
      shots.set(shot,record)
      blocks.push(text({target,shot,mode,seconds}))
    }
    blocks.push(jpeg(content[i+1]))
  }
  check(shots.size>=1 && shots.size<=4 && [...shots.values()].every(r=>r.mains===1))
  return {model:MODEL,max_tokens:16384,messages:[{role:'system',content:system},{role:'user',content:blocks}]}
}
