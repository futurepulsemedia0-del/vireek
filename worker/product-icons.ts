// app.vireek.com/favicon.svg -> /brand/products/app/favicon.svg. vireek.com and unknown hosts are unchanged.
// Same list as PRODUCTS in scripts/brand/product-identity.mjs (product-icons.test.ts keeps them equal).
export const PRODUCT_HOSTS = ['platform', 'mcp', 'api', 'hooks', 'one', 'sandbox', 'staging'] as const
const PRODUCTS = new Set<string>(PRODUCT_HOSTS)
const ICONS = new Set(['/favicon.svg', '/favicon.ico', '/favicon-96x96.png', '/apple-touch-icon.png'])

export function productIconPath(hostname: string, pathname: string): string {
  const match = /^([a-z]+)\.vireek\.com$/.exec(hostname)
  if (!match || !PRODUCTS.has(match[1]) || !ICONS.has(pathname)) return pathname
  return `/brand/products/${match[1]}${pathname}`
}

type Assets = { fetch(request: Request): Promise<Response> }

/**
 * Wraps the asset binding so that each host gets its own icon from the same public URL.
 * A missing coloured file falls back to the default icon, so a tab is never left without one.
 * `product` forces one set, for staging on a separate domain that the hostname rule cannot match.
 */
export function iconAssets(assets: Assets, product?: (typeof PRODUCT_HOSTS)[number]): Assets {
  return {
    async fetch(request) {
      const url = new URL(request.url)
      const hostname = product ? `${product}.vireek.com` : url.hostname
      const icon = productIconPath(hostname, url.pathname)
      if (icon === url.pathname) return assets.fetch(request)
      const target = new URL(url)
      target.pathname = icon
      const res = await assets.fetch(new Request(target.toString(), request))
      return res.ok || res.status === 304 ? res : assets.fetch(request)
    },
  }
}
