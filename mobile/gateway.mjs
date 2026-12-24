// The private host binds the model and its credentials. Never ask for a key
// in the browser, or put an input path, video or audio in the payload.
function failure(code) {
  return Object.assign(new Error('Vision request unavailable'), { code })
}

export async function requestVision(content, { signal } = {}) {
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.throwIfAborted()
  signal?.addEventListener('abort', abort, { once:true })
  const timer = setTimeout(abort, 315000)
  try {
    const response = await fetch('/api/vision', {
      method:'POST', mode:'same-origin', credentials:'same-origin',
      // Keep the Origin available for the worker's same-origin check.
      // Never send the editor's path, query parameters or fragment.
      referrerPolicy:'origin', cache:'no-store', redirect:'error',
      headers:{ 'Content-Type':'application/json', 'X-Scene-Action':'reconstruct' },
      body: JSON.stringify({ content }), signal:controller.signal,
    })
    const mime = response.headers.get('content-type') || ''
    if (!response.ok || !mime.includes('application/json')) {
      if (response.status === 401 || response.status === 403 || mime.includes('text/html')) throw failure('auth')
      if (response.status === 429) throw failure('rate')
      if (response.status === 503) throw failure('config')
      if (response.status === 504) throw failure('timeout')
      throw failure('failed')
    }
    const result = await response.json()
    if (result.error) {
      const allowed = ['auth','busy','config','failed','rate','timeout']
      throw failure(allowed.includes(result.error) ? result.error : 'failed')
    }
    if (typeof result.text !== 'string' || !result.text || result.text.length > 160000) throw failure('failed')
    return result.text
  } catch (error) {
    signal?.throwIfAborted()
    if (controller.signal.aborted) throw failure('timeout')
    if (error instanceof TypeError) throw failure('offline')
    throw error
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}
