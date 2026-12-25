// worker/portal.ts
// portal.vireek.com, plus the move of customer token links off the older hosts. Rules: src/lib/portalRoutes.ts
import { parseEnabledHosts } from '../src/lib/hosts.ts'
import { PORTAL_ORIGIN, decidePortal } from '../src/lib/portalRoutes.ts'

type Next = (request: Request) => Promise<Response>
type Decorate = (res: Response, pathname: string) => Response
interface PortalEnv {
  ENABLED_HOSTS?: string
  /** "301" makes legacy -> portal permanent. Anything else keeps the reversible 302. */
  PORTAL_REDIRECT_STATUS?: string
  ASSETS: { fetch(request: Request): Promise<Response> }
}

const TITLE = 'Customer portal'
const DESCRIPTION = 'Secure pages shared with you by your service provider.'
const ROBOTS = 'noindex, nofollow, noarchive'

/** The built shell describes the marketing site. A customer's link preview must not carry that brand. */
export function neutralShell(html: string, isRoot: boolean): string {
  const root = isRoot
    ? `<link rel="canonical" href="${PORTAL_ORIGIN}/"><meta property="og:url" content="${PORTAL_ORIGIN}/">`
    : '' // a token address is never repeated into the page
  const head =
    `<title>${TITLE}</title><meta name="description" content="${DESCRIPTION}">` +
    `<meta name="robots" content="${ROBOTS}"><meta name="referrer" content="no-referrer">` +
    `<meta property="og:type" content="website"><meta property="og:title" content="${TITLE}">` +
    `<meta property="og:description" content="${DESCRIPTION}"><meta name="twitter:card" content="summary">${root}`
  return html
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\b[^>]*\bname="(?:description|author|keywords|robots|referrer|application-name|apple-mobile-web-app-title|twitter:[^"]*)"[^>]*>/gi, '')
    .replace(/<meta\b[^>]*\bproperty="og:[^"]*"[^>]*>/gi, '')
    .replace(/<link\b[^>]*\brel="(?:canonical|alternate|manifest)"[^>]*>/gi, '')
    .replace(/<script\b[^>]*\btype="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<\/head>/i, () => `${head}</head>`)
}

export async function handlePortal(request: Request, env: PortalEnv, next: Next, decorate: Decorate): Promise<Response | null> {
  if (!parseEnabledHosts(env.ENABLED_HOSTS).has('portal')) return null
  const url = new URL(request.url)
  const { pathname } = url
  const decision = decidePortal(url, request.method)
  const head = request.method === 'HEAD'

  const finish = (res: Response, extra: Record<string, string>) => {
    const out = decorate(res, pathname)
    // Set last: path rules in vercel.json must not override these.
    for (const [k, v] of Object.entries(extra)) out.headers.set(k, v)
    return out
  }
  const privacy = { 'X-Robots-Tag': ROBOTS, 'Referrer-Policy': 'no-referrer' }

  switch (decision.action) {
    case 'pass':
      return null
    case 'redirect': {
      const permanent = decision.movable && env.PORTAL_REDIRECT_STATUS === '301'
      const res = new Response(null, { status: permanent ? 301 : 302, headers: { Location: decision.location } })
      return finish(res, { 'Referrer-Policy': 'no-referrer', 'Cache-Control': permanent ? 'public, max-age=3600' : 'no-store' })
    }
    case 'robots':
      // Crawling stays allowed so that the noindex header can be read.
      return finish(new Response(head ? null : 'User-agent: *\nAllow: /\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }), privacy)
    case 'not-found':
      return finish(new Response(head ? null : 'Not found', { status: 404 }), privacy)
    case 'file': {
      const res = await next(request)
      return finish(new Response(res.body, res), { 'X-Robots-Tag': ROBOTS })
    }
    case 'shell': {
      // No client headers: a conditional request could return an empty 304 body.
      const shell = await env.ASSETS.fetch(new Request(`${url.origin}/_spa.html`))
      if (!shell.ok) return finish(new Response(head ? null : 'Unavailable', { status: 503 }), privacy)
      const headers = new Headers(shell.headers)
      for (const name of ['content-length', 'etag', 'last-modified']) headers.delete(name)
      headers.set('Content-Type', 'text/html; charset=utf-8')
      const body = head ? null : neutralShell(await shell.text(), decision.isRoot)
      return finish(new Response(body, { status: 200, headers }), { ...privacy, 'Cache-Control': 'no-store' })
    }
  }
}
