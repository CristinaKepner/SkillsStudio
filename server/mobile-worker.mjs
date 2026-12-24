import { createVisionHandler } from './mobile-vision.mjs'

// Served inside a private, sign-in-protected origin. Do not expose this
// handler on an anonymous host. See docs/RECONSTRUCTION.md.
export function createMobileWorker(assets, send) {
  const vision = createVisionHandler(send)
  return {
    async fetch(request, env) {
      const url = new URL(request.url)
      if (url.pathname === '/api/vision') return vision(request, env)
      if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405})
      const path=url.pathname==='/'?'/index.html':url.pathname
      if (!Object.hasOwn(assets,path)) return new Response(null,{status:404})
      const { mime, content, binary }=assets[path]
      const headers={
        'Content-Type':mime,
        'Cache-Control':'private, no-cache',
        'X-Content-Type-Options':'nosniff',
        'Referrer-Policy':'no-referrer',
        'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
        'Content-Security-Policy':"default-src 'self'; script-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
      }
      if (request.method==='HEAD') return new Response(null,{headers})
      return new Response(binary ? Uint8Array.from(atob(content),ch=>ch.charCodeAt(0)) : content,{headers})
    },
  }
}
