import { parseEnabledHosts } from '../src/lib/hosts'
import { PLATFORM_HOST, PLATFORM_PAGES, isPlatformAsset, platformCanonical, platformTarget } from '../src/lib/platformHost'

type Next = (request: Request) => Promise<Response>
type Decorate = (res: Response, pathname: string) => Response

const text = (body: string, type: string) => new Response(body, { headers: { 'Content-Type': `${type}; charset=utf-8` } })

/** Returns null when the request is not the platform host's business. */
export async function handlePlatform(request: Request, rawHosts: string | undefined, next: Next, decorate: Decorate): Promise<Response | null> {
  const enabled = parseEnabledHosts(rawHosts)
  if (!enabled.has('platform')) return null

  const url = new URL(request.url)
  const { pathname } = url
  const onPlatform = url.hostname === PLATFORM_HOST
  const isRead = request.method === 'GET' || request.method === 'HEAD'
  const plain = (res: Response) => decorate(res, pathname)

  // Writes are never redirected. On the new host there is nothing to write to.
  if (!isRead) return onPlatform ? plain(new Response('Not found', { status: 404 })) : null

  if (onPlatform && pathname === '/robots.txt') {
    return plain(text(`User-agent: *\nAllow: /\nSitemap: https://${PLATFORM_HOST}/sitemap.xml\n`, 'text/plain'))
  }
  if (onPlatform && pathname === '/sitemap.xml') {
    const urls = PLATFORM_PAGES.map((p) => `<url><loc>https://${PLATFORM_HOST}${p}</loc></url>`).join('')
    return plain(text(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`, 'application/xml'))
  }
  if (onPlatform && isPlatformAsset(pathname)) return next(request)

  const target = platformTarget(url, enabled)
  if (target) return plain(new Response(null, { status: 302, headers: { Location: target, 'Cache-Control': 'no-store' } }))
  if (!onPlatform) return null

  // The root shows the developer home, which is prerendered at /developers.
  const source = new URL(url)
  if (source.pathname === '/') source.pathname = '/developers'
  const res = await next(new Request(source, request))
  if (!res.headers.get('content-type')?.includes('text/html')) return res

  // Prerendered pages name the old host as canonical.
  const html = (await res.text()).replace(
    /(<(?:link rel="canonical" href|meta property="og:url" content)=")([^"]+)"/g,
    (_m, start: string, value: string) => `${start}${platformCanonical(value, enabled)}"`,
  )
  const headers = new Headers(res.headers)
  headers.delete('content-length')
  headers.delete('etag')
  return new Response(request.method === 'HEAD' ? null : html, { status: res.status, headers })
}
