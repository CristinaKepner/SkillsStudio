// Private Sites worker. A request describes one numbered batch from the
// reconstruction pipeline. It cannot change the model, URL or instructions.
import { visionBatch as batch } from '../mobile/vision-batch.mjs'
export { MODEL } from '../mobile/vision-batch.mjs'
const MAX_BODY = 7 * 1024 * 1024
const headers = { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff', 'Cross-Origin-Resource-Policy':'same-origin' }
const fail = (status, error) => new Response(JSON.stringify({ error }), { status, headers })
const object = value => value && typeof value === 'object' && !Array.isArray(value)
function check(ok) {
  if (!ok) throw new Error('Invalid scene batch')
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
