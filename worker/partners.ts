// partners.vireek.com, plus the move of /partners, /affiliate and /partner-portal/* off vireek.com.
import { isAppHostPath, parseEnabledHosts, PUBLIC_HOST } from '../src/lib/hosts.ts'
import {
  decidePartners,
  partnersRobots,
  partnersSitemap,
  rewritePartnersUrls,
  stripPartnersFromSitemap,
} from '../src/lib/partnersRoutes.ts'

type Next = (request: Request) => Promise<Response>
type Decorate = (res: Response, pathname: string) => Response

/** Build assets and root static files. App routes such as /login are decided before this is asked. */
const isFile = (path: string) => /^\/(assets|fonts|icons|brand|images|audio|copy)\//.test(path) || (path.includes('.') && isAppHostPath(path))

/** Same request for another path, without validators: a 304 has no body to rewrite. */
function bodyRequest(request: Request, pathname: string): Request {
  const url = new URL(request.url)
  url.pathname = pathname
  const headers = new Headers(request.headers)
  headers.delete('if-none-match')
  headers.delete('if-modified-since')
  return new Request(url.toString(), { method: request.method, headers })
}

async function rewrite(res: Response, method: string, edit: (text: string) => string): Promise<Response> {
  const headers = new Headers(res.headers)
  headers.delete('content-length')
  headers.delete('etag')
  headers.delete('last-modified')
  const body = method === 'HEAD' || !res.body ? null : edit(await res.text())
  return new Response(body, { status: res.status, headers })
}

export async function handlePartners(
  request: Request,
  rawHosts: string | undefined,
  next: Next,
  decorate: Decorate,
): Promise<Response | null> {
  const enabled = parseEnabledHosts(rawHosts)
  if (!enabled.has('partners')) return null

  const url = new URL(request.url)
  const { pathname } = url
  const decision = decidePartners(url, request.method, enabled, isFile)
  const made = (body: string | null, init: ResponseInit) => decorate(new Response(body, init), pathname)

  switch (decision.action) {
    case 'pass':
      return null
    case 'redirect':
      // 302 + no-store keeps a rollback immediate. Change to 301 only once the host has proved stable.
      return made(null, { status: 302, headers: { Location: decision.location, 'Cache-Control': 'no-store' } })
    case 'robots':
      return made(partnersRobots(), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    case 'sitemap':
      return made(partnersSitemap(), { headers: { 'Content-Type': 'application/xml; charset=utf-8' } })
    case 'not-found': {
      const res = made('Not found', { status: 404 })
      res.headers.set('X-Robots-Tag', 'noindex, nofollow')
      return res
    }
    case 'file':
      return next(request)
    case 'app': {
      const page = await next(request)
      const res = new Response(page.body, page)
      res.headers.set('X-Robots-Tag', 'noindex, nofollow')
      return res
    }
    case 'page':
      return rewrite(await next(bodyRequest(request, decision.assetPath)), request.method, rewritePartnersUrls)
  }
}

/** Removes the moved pages from the apex sitemap, whatever else has already edited it. */
export async function withoutPartnersInSitemap(
  request: Request,
  rawHosts: string | undefined,
  respond: Next,
): Promise<Response> {
  const url = new URL(request.url)
  const applies =
    parseEnabledHosts(rawHosts).has('partners') && url.hostname === PUBLIC_HOST && url.pathname === '/sitemap.xml'
  if (!applies) return respond(request)
  const res = await respond(bodyRequest(request, url.pathname))
  return res.ok ? rewrite(res, request.method, stripPartnersFromSitemap) : res
}
