// Private Sites worker. A request describes one numbered batch from the
// reconstruction pipeline. It cannot change the model, URL or instructions.
import { system, types } from '../src/main/reconstruction/vision-observations.mjs'

export const MODEL = 'gemini-3.8-flash'
const MAX_BODY = 7 * 1024 * 1024
const headers = { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff', 'Cross-Origin-Resource-Policy':'same-origin' }
const fail = (status, error) => new Response(JSON.stringify({ error }), { status, headers })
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
function batch(content) {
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

// Apply the limit even when a sender does not specify Content-Length.
async function readJSON(message, max) {
  check(!(Number(message.headers.get('content-length'))>max))
  const reader=message.body.getReader(), decoder=new TextDecoder()
  let n=0, data=''
  try {
    for (;;) {
      const {done,value}=await reader.read()
      if (done) break
      n+=value.byteLength
      if (n>max) { await reader.cancel(); check(false) }
      data+=decoder.decode(value,{stream:true})
    }
    return JSON.parse(data+decoder.decode())
  } finally { reader.releaseLock() }
}

export function createVisionHandler(send=fetch) {
  let active=0
  return async function handle(request,env) {
    // The deployment must remain owner-private. Sites checks sign-in or
    // server-to-server authorization upstream of this worker.
    const h=request.headers
    if (request.method!=='POST') return fail(405,'method')
    if (h.get('origin')!==new URL(request.url).origin || h.get('x-scene-action')!=='reconstruct' ||
        (h.has('sec-fetch-site')&&h.get('sec-fetch-site')!=='same-origin')) return fail(403,'auth')
    if (h.get('content-type')?.split(';')[0].trim()!=='application/json') return fail(415,'format')
    let endpoint
    try { endpoint=new URL(env.SCENE_VISION_URL) } catch { return fail(503,'config') }
    if (!env?.SCENE_VISION_KEY || endpoint?.protocol!=='https:' || endpoint.username || endpoint.password ||
        endpoint.search || endpoint.hash || !endpoint.pathname.endsWith('/chat/completions')) return fail(503,'config')
    if (active>=2) return fail(429,'busy')
    active++
    let body
    try {
      const payload=await readJSON(request,MAX_BODY)
      check(object(payload) && Object.keys(payload).length===1)
      body=JSON.stringify(batch(payload.content))
    } catch {
      active--
      return fail(400,'input')
    }
    const task=new AbortController()
    const stop=()=>task.abort()
    request.signal?.addEventListener('abort',stop,{once:true})
    // Start the response immediately. Whitespace heartbeats are valid JSON
    // before the final result and carry no frames, credentials or model text.
    const output=new ReadableStream({
      async start(stream) {
        const encoder=new TextEncoder()
        const pulse=()=>{ if(!task.signal.aborted) stream.enqueue(encoder.encode(' \n')) }
        pulse()
        const keep=setInterval(pulse,10000)
        const timer=setTimeout(stop,300000)
        let result={error:'failed'}
        try {
          if (request.signal?.aborted) stop()
          const response=await send(endpoint.href,{
            method:'POST',body,signal:task.signal,redirect:'error',
            headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.SCENE_VISION_KEY},
          })
          if (!response.ok) {
            const status=response.status
            if (status===429) result={error:'rate'}
            if (status===401||status===403) result={error:'config'}
            if (status===504||status===408) result={error:'timeout'}
            await response.body?.cancel()
          } else {
            const json=await readJSON(response,1024*1024)
            const text=json?.choices?.[0]?.message?.content
            if (typeof text==='string' && text.trim() && text.length<=160000 && !text.includes(env.SCENE_VISION_KEY)) result={text}
          }
        } catch {
          if (task.signal.aborted) result={error:'timeout'}
        } finally {
          active--
          clearInterval(keep)
          clearTimeout(timer)
          request.signal?.removeEventListener('abort',stop)
          try {
            stream.enqueue(encoder.encode(JSON.stringify(result)))
            stream.close()
          } catch { /* disconnected */ }
        }
      },
      cancel:stop,
    })
    return new Response(output,{headers})
  }
}
