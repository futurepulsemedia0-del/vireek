// worker/go.ts
// go.vireek.com. Returns null for every other host and while "go" is not in ENABLED_HOSTS.
// No page, cookie or visitor data. The only statistic is one count per followed link.
import { activeHost, parseEnabledHosts } from '../src/lib/hosts.ts'
import { GO_LINKS, goDestination } from '../src/lib/goRoutes.ts'

export interface GoEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
  ENABLED_HOSTS?: string
  /** Optional Cloudflare rate limiting binding (wrangler.jsonc "ratelimits"). */
  GO_RATE_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> }
  /** Optional Analytics Engine dataset for click counts. */
  GO_CLICKS?: { writeDataPoint(point: { blobs: string[]; doubles: number[]; indexes: string[] }): void }
}

type Decorate = (res: Response, pathname: string) => Response

const FILES: readonly string[] = ['/favicon.ico', '/favicon.svg', '/favicon-96x96.png', '/.well-known/security.txt']

export async function handleGo(
  request: Request,
  env: GoEnv,
  decorate: Decorate,
  links: Readonly<Record<string, string>> = GO_LINKS,
): Promise<Response | null> {
  const url = new URL(request.url)
  if (activeHost(url.hostname, parseEnabledHosts(env.ENABLED_HOSTS))?.id !== 'go') return null

  const finish = (res: Response, cache = 'no-store') => {
    const out = new Response(request.method === 'HEAD' ? null : res.body, decorate(res, url.pathname))
    out.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
    out.headers.set('X-Frame-Options', 'DENY')
    out.headers.set('Referrer-Policy', 'no-referrer')
    out.headers.set('X-Robots-Tag', 'noindex, nofollow')
    out.headers.set('Cache-Control', cache)
    return out
  }
  const text = (body: string, status: number, extra: Record<string, string> = {}) =>
    finish(new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...extra } }))

  if (env.GO_RATE_LIMIT) {
    try {
      const { success } = await env.GO_RATE_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' })
      if (!success) return text('Too many requests', 429, { 'Retry-After': '60' })
    } catch {
      // A limiter outage must not break links: the destinations are fixed anyway.
      console.warn('go: rate limiter unavailable')
    }
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') return text('Not found', 404)
  // Crawlers may fetch, so that they see the noindex header.
  if (url.pathname === '/robots.txt') return text('User-agent: *\nAllow: /\n', 200)
  if (FILES.includes(url.pathname)) {
    const res = await env.ASSETS.fetch(new Request(`${url.origin}${url.pathname}`, { method: request.method }))
    return finish(res, res.ok ? 'public, max-age=3600' : 'no-store')
  }
  const to = goDestination(url.pathname, links)
  if (to && request.method === 'GET') {
    // The slug only: no IP, user agent, referrer or identifier. HEAD is not a click.
    const slug = url.pathname.slice(1)
    try {
      env.GO_CLICKS?.writeDataPoint({ blobs: [slug], doubles: [1], indexes: [slug] })
    } catch {
      console.warn('go: click count failed')
    }
  }
  // 302 + no-store: a link can be changed or withdrawn at once.
  return to ? finish(new Response(null, { status: 302, headers: { Location: to } })) : text('Not found', 404)
}
