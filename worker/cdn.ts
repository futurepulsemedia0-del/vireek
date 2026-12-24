import { parseEnabledHosts } from '../src/lib/hosts'
import { CDN_HOSTNAME, decideCdn } from '../src/lib/cdnRoutes'

type Next = (request: Request) => Promise<Response>
type Decorate = (res: Response, pathname: string) => Response

/** Returns null when the request is not for cdn.vireek.com. */
export async function handleCdn(request: Request, rawHosts: string | undefined, next: Next, decorate: Decorate): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.hostname !== CDN_HOSTNAME) return null

  // Switched off, or a path that belongs to the R2 bucket: behave as if this Worker were not here.
  if (!parseEnabledHosts(rawHosts).has('cdn')) return fetch(request)
  const decision = decideCdn(url.pathname, request.method)
  if (decision.action === 'origin') return fetch(request)

  if (decision.action === 'robots') {
    const headers = { 'Content-Type': 'text/plain; charset=utf-8' }
    return decorate(new Response(request.method === 'HEAD' ? null : decision.body, { headers }), url.pathname)
  }
  if (decision.action === 'method-not-allowed') {
    return decorate(new Response('Method not allowed', { status: 405, headers: { Allow: decision.allow } }), url.pathname)
  }

  if (decision.action === 'proxy') {
    // Cookies set for .vireek.com are of no use to a public endpoint, so they are not forwarded.
    const upstream = new Request(request)
    upstream.headers.delete('cookie')
    upstream.headers.delete('authorization')
    const res = await next(upstream)
    const out = new Response(res.body, res)
    out.headers.set('X-Robots-Tag', 'noindex')
    return out
  }

  const source = new URL(url)
  source.pathname = decision.assetPath
  const res = await next(new Request(source.toString(), request))
  const out = new Response(res.body, res)
  if (res.ok || res.status === 304) {
    if (decision.cache) out.headers.set('Cache-Control', decision.cache)
    out.headers.set('Cross-Origin-Resource-Policy', 'cross-origin')
  } else {
    out.headers.set('Cache-Control', 'no-store')
  }
  out.headers.set('X-Robots-Tag', 'noindex')
  return out
}
