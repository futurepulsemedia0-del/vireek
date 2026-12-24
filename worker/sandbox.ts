// sandbox.vireek.com, plus the move of /sandbox off vireek.com. Rules: src/lib/sandboxRoutes.ts
import { isAppHostPath, parseEnabledHosts, PUBLIC_HOST } from '../src/lib/hosts.ts'
import {
  decideSandbox,
  rewriteSandboxUrls,
  sandboxRobots,
  sandboxSitemap,
  SANDBOX_PAGE_PATH,
  stripSandboxFromSitemap,
} from '../src/lib/sandboxRoutes.ts'
import { productIconPath } from './product-icons.ts'

type Next = (request: Request) => Promise<Response>
type Decorate = (res: Response, pathname: string) => Response
interface SandboxEnv {
  ENABLED_HOSTS?: string
  ASSETS: { fetch(request: Request): Promise<Response> }
}

const isFile = (path: string) =>
  /^\/(assets|fonts|icons|brand|images|audio|copy)\//.test(path) || (path.includes('.') && isAppHostPath(path))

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

export async function handleSandbox(
  request: Request,
  env: SandboxEnv,
  next: Next,
  decorate: Decorate,
): Promise<Response | null> {
  const url = new URL(request.url)
  const { pathname } = url
  const decision = decideSandbox(url, request.method, parseEnabledHosts(env.ENABLED_HOSTS), isFile)
  const made = (body: string | null, init: ResponseInit) => decorate(new Response(body, init), pathname)

  switch (decision.action) {
    case 'pass':
      return null
    case 'redirect':
      // 302 + no-store keeps a rollback immediate. Change to 301 only once the host has proved stable.
      return made(null, { status: 302, headers: { Location: decision.location, 'Cache-Control': 'no-store' } })
    case 'robots':
      return made(sandboxRobots(), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    case 'sitemap':
      return made(sandboxSitemap(), { headers: { 'Content-Type': 'application/xml; charset=utf-8' } })
    case 'not-found':
      return made('Not found', { status: 404, headers: { 'X-Robots-Tag': 'noindex, nofollow' } })
    case 'page':
      return rewrite(await next(bodyRequest(request, SANDBOX_PAGE_PATH)), request.method, rewriteSandboxUrls)
    case 'file': {
      // Product icon when the build ships one; otherwise the default Vireek icon.
      const icon = productIconPath(url.hostname, pathname)
      if (icon !== pathname) {
        const res = await next(bodyRequest(request, icon))
        if (res.ok) return res
      }
      return next(request)
    }
  }
}

/** While the host is live, drops /sandbox from the apex sitemap at the asset layer, so other rewrites still apply. */
export function withSandboxSitemap<E extends SandboxEnv>(request: Request, env: E): E {
  const url = new URL(request.url)
  const applies =
    parseEnabledHosts(env.ENABLED_HOSTS).has('sandbox') && url.hostname === PUBLIC_HOST && url.pathname === '/sitemap.xml'
  if (!applies) return env
  return {
    ...env,
    ASSETS: {
      async fetch(assetRequest: Request) {
        const path = new URL(assetRequest.url).pathname
        if (path !== '/sitemap.xml') return env.ASSETS.fetch(assetRequest)
        const res = await env.ASSETS.fetch(bodyRequest(assetRequest, path))
        return res.ok ? rewrite(res, assetRequest.method, stripSandboxFromSitemap) : res
      },
    },
  }
}
