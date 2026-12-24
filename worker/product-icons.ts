// app.vireek.com/favicon.svg -> /brand/products/app/favicon.svg. vireek.com and unknown hosts are unchanged.
const PRODUCTS = new Set(['platform', 'sandbox', 'mcp', 'one'])
const ICONS = new Set(['/favicon.svg', '/favicon.ico', '/favicon-96x96.png', '/apple-touch-icon.png'])

export function productIconPath(hostname: string, pathname: string): string {
  const match = /^([a-z]+)\.vireek\.com$/.exec(hostname)
  if (!match || !PRODUCTS.has(match[1]) || !ICONS.has(pathname)) return pathname
  return `/brand/products/${match[1]}${pathname}`
}
