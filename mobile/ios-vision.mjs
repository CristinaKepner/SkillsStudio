import { visionBatch } from './vision-batch.mjs'

const failures = new Set(['auth','busy','config','offline','timeout','rate','model'])
const unavailable = code => Object.assign(new Error('视觉服务暂不可用'), {
  code: failures.has(code) ? code : 'failed',
})
let next = 0

async function message(port, body) {
  let reply
  try { reply = await port.postMessage(body) } catch { throw unavailable('offline') }
  if (reply?.ok !== true) throw unavailable(reply?.error)
  return reply
}

export function configureVision(port) {
  return message(port, {action:'configure'})
}

// One short-lived capability per import. No configuration, login or local
// selection authorizes transmission. Only a fresh native confirmation does.
export function iphoneVision(port, { signal, cancel, login, onChoice }) {
  const id = Date.now() + '-' + (++next)
  let provider, closed = false, asked = false, requests = 0, images = 0
  function check() {
    signal.throwIfAborted()
    if (closed) throw unavailable('auth')
  }
  function close() {
    if (closed) return
    closed = true
    signal.removeEventListener('abort',close)
    message(port,{action:'end',id}).catch(()=>{})
  }
  signal.addEventListener('abort',close,{once:true})
  return {
    close,
    get provider() { return provider },
    async authorize({ shots, frames, duration }) {
      check()
      if (asked || !Number.isInteger(shots) || shots < 1 || shots > 12 ||
          !Number.isInteger(frames) || frames < shots || frames > 3 * shots ||
          !(duration > 0 && duration <= 120)) return false
      asked = true
      for (;;) {
        check()
        const {choice} = await message(port,{action:'begin',id,shots,frames,duration})
        check()
        if (choice === 'login') { await login(); continue }
        if (choice === 'configure') { await configureVision(port); continue }
        if (choice === 'cancel') { cancel(); return false }
        if (choice === 'local') return false
        if (choice !== 'gpt' && choice !== 'gemini') throw unavailable('config')
        provider = choice
        onChoice?.(provider)
        return true
      }
    },
    async request(content) {
      check()
      if (!provider) throw unavailable('auth')
      const batch = visionBatch(content)
      images += (content.length-1)/2
      const payload = JSON.stringify(batch)
      if (++requests > 6 || images > 80 || payload.length > 7*1024*1024) throw unavailable('failed')
      const {text} = await message(port,{action:'batch',id,payload})
      check()
      if (typeof text !== 'string' || !text.trim() || text.length > 160000) throw unavailable('failed')
      return text
    },
  }
}
