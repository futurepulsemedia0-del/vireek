// worker/shop.ts
// shop.vireek.com. Returns null for every other host and while "shop" is not in ENABLED_HOSTS.
import { activeHost, parseEnabledHosts } from '../src/lib/hosts.ts'
import { SHOP_CATALOG, decideShop, isCatalogReady, renderShopPage, shopCsp, type ShopCatalog } from '../src/lib/shopRoutes.ts'

export interface ShopEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
  ENABLED_HOSTS?: string
}

type Decorate = (res: Response, pathname: string) => Response

export async function handleShop(
  request: Request,
  env: ShopEnv,
  decorate: Decorate,
  catalog: ShopCatalog = SHOP_CATALOG,
): Promise<Response | null> {
  const url = new URL(request.url)
  if (activeHost(url.hostname, parseEnabledHosts(env.ENABLED_HOSTS))?.id !== 'shop') return null

  const ready = isCatalogReady(catalog)
  const decision = decideShop(url.pathname, request.method, ready)
  const nonce = crypto.randomUUID()
  const text = (body: string, type: string, status = 200) =>
    new Response(body, { status, headers: { 'Content-Type': `${type}; charset=utf-8` } })

  let res: Response
  if (decision.action === 'home') res = text(renderShopPage(catalog, nonce), 'text/html')
  else if (decision.action === 'robots') res = text(decision.body, 'text/plain')
  else if (decision.action === 'sitemap') res = text(decision.body, 'application/xml')
  else if (decision.action === 'file') res = await env.ASSETS.fetch(new Request(`${url.origin}${decision.path}`, { method: request.method }))
  else res = text('Not found', 'text/plain', 404)

  // Shared headers first (HSTS, nosniff, ...), then the stricter ones of this host.
  const decorated = decorate(res, url.pathname)
  const out = new Response(request.method === 'HEAD' ? null : decorated.body, decorated)
  out.headers.set('Content-Security-Policy', shopCsp(nonce))
  out.headers.set('X-Frame-Options', 'DENY')
  if (decision.action === 'home') out.headers.set('Cache-Control', 'no-store')
  if (!ready || out.status === 404) {
    out.headers.set('X-Robots-Tag', 'noindex, nofollow')
    out.headers.set('Cache-Control', 'no-store')
  }
  return out
}
