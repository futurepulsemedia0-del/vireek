// worker/investors.ts
// investors.vireek.com and the move of vireek.com/investors. Does nothing unless "investors" is enabled.
import { PUBLIC_HOST, activeHost, parseEnabledHosts } from '../src/lib/hosts.ts'
import {
  INVESTORS_APPROVAL, decideInvestors, investorsCsp, investorsPage, investorsRedirect, isInvestorsReady,
  renderInvestorsPage, stripInvestorsFromSitemap, type InvestorsApproval,
} from '../src/lib/investorsRoutes.ts'

export interface InvestorsEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
  ENABLED_HOSTS?: string
  /** "301" makes the apex move permanent. Anything else keeps the reversible 302. */
  INVESTORS_REDIRECT_STATUS?: string
}

type Decorate = (res: Response, pathname: string) => Response

export async function handleInvestors(
  request: Request,
  env: InvestorsEnv,
  decorate: Decorate,
  approval: InvestorsApproval = INVESTORS_APPROVAL,
): Promise<Response | null> {
  const url = new URL(request.url)
  const enabled = parseEnabledHosts(env.ENABLED_HOSTS)
  if (!enabled.has('investors')) return null
  const ready = isInvestorsReady(approval)

  if (activeHost(url.hostname, enabled)?.id !== 'investors') {
    const location = investorsRedirect(url, request.method, ready)
    if (!location) return null
    const permanent = env.INVESTORS_REDIRECT_STATUS === '301'
    const res = decorate(new Response(null, { status: permanent ? 301 : 302, headers: { Location: location } }), url.pathname)
    // One hour keeps even a 301 reversible.
    res.headers.set('Cache-Control', permanent ? 'public, max-age=3600' : 'no-store')
    return res
  }

  const decision = decideInvestors(url.pathname, request.method, ready)
  const nonce = crypto.randomUUID()
  const text = (body: string, type: string, status = 200) =>
    new Response(body, { status, headers: { 'Content-Type': `${type}; charset=utf-8` } })

  let res: Response
  if (decision.action === 'home') res = text(renderInvestorsPage(investorsPage()!, approval, nonce), 'text/html')
  else if (decision.action === 'robots') res = text(decision.body, 'text/plain')
  else if (decision.action === 'sitemap') res = text(decision.body, 'application/xml')
  else if (decision.action === 'file') res = await env.ASSETS.fetch(new Request(`${url.origin}${decision.path}`, { method: request.method }))
  else res = text('Not found', 'text/plain', 404)

  const decorated = decorate(res, url.pathname)
  const out = new Response(request.method === 'HEAD' ? null : decorated.body, decorated)
  out.headers.set('Content-Security-Policy', investorsCsp(nonce))
  out.headers.set('X-Frame-Options', 'DENY')
  if (decision.action === 'home') out.headers.set('Cache-Control', 'no-store')
  if (!ready || out.status === 404) {
    out.headers.set('X-Robots-Tag', 'noindex, nofollow')
    out.headers.set('Cache-Control', 'no-store')
  }
  return out
}

/** The apex sitemap must not list a URL that redirects. */
export async function withoutInvestorsInSitemap(
  request: Request,
  env: InvestorsEnv,
  next: (request: Request) => Promise<Response>,
  approval: InvestorsApproval = INVESTORS_APPROVAL,
): Promise<Response> {
  const url = new URL(request.url)
  const applies =
    parseEnabledHosts(env.ENABLED_HOSTS).has('investors') && isInvestorsReady(approval) &&
    url.hostname === PUBLIC_HOST && url.pathname === '/sitemap.xml'
  if (!applies) return next(request)
  // Without validators: a 304 has no body to rewrite.
  const headers = new Headers(request.headers)
  headers.delete('if-none-match')
  headers.delete('if-modified-since')
  const res = await next(new Request(request.url, { method: request.method, headers }))
  if (!res.ok || !res.body) return res
  const out = new Headers(res.headers)
  for (const h of ['content-length', 'etag', 'last-modified']) out.delete(h)
  return new Response(stripInvestorsFromSitemap(await res.text()), { status: res.status, headers: out })
}
