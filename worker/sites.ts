// The separate domain for customer pages. Rules: src/lib/sitesRoutes.ts
import vercel from '../vercel.json'
import { parseEnabledHosts } from '../src/lib/hosts.ts'
import {
  decideSites,
  parseSitesHost,
  sitesConfig,
  SITES_PLANNED_HOSTNAME,
  type SitesPage,
} from '../src/lib/sitesRoutes.ts'
import { plainPage, rewriteShell, type PageHead } from './sites-head.ts'

export interface SitesEnv {
  ENABLED_HOSTS?: string
  /** Domain for customer pages, e.g. "vireek.app". Unset = the feature is off. */
  SITES_HOST?: string
  /** "1" moves /book links as well as /lp. */
  SITES_MOVE_BOOKING?: string
  /** "301" makes the old /lp and /book addresses permanent. Anything else keeps the reversible 302. */
  SITES_REDIRECT_STATUS?: string
  /** Public anon key (same value as VITE_SUPABASE_ANON_KEY). Optional: enables per-page titles and real 404s. */
  SITES_SUPABASE_ANON_KEY?: string
  ASSETS: { fetch(request: Request): Promise<Response> }
}

type Decorate = (res: Response, pathname: string) => Response

interface VercelConfig {
  rewrites: { destination: string }[]
  headers: { headers: { key: string; value: string }[] }[]
}
const config = vercel as VercelConfig

/** Same backend as the existing vercel.json rewrites, so the project ref lives in one place. */
const BACKEND = config.rewrites
  .map((r) => /^https:\/\/[a-z0-9]+\.supabase\.co(?=\/)/.exec(r.destination)?.[0])
  .find(Boolean) as string

// The hashes of the inline boot scripts in index.html are maintained in vercel.json only.
const scriptHashes = config.headers
  .flatMap((rule) => rule.headers)
  .filter((h) => h.key === 'Content-Security-Policy')
  .flatMap((h) => h.value.match(/'sha256-[^']+'/g) ?? [])

/** Much narrower than the product policy: no eval, no third-party scripts, no frames. */
export const SITES_CSP = [
  "default-src 'self'",
  `script-src 'self' ${[...new Set(scriptHashes)].join(' ')}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: https:",
  `connect-src 'self' ${BACKEND} ${BACKEND.replace('https:', 'wss:')} https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.ingest.de.sentry.io https://app.glitchtip.com`,
  "frame-src 'none'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ')

type Lookup = { status: 'found'; title: string; description: string; siteName: string; noindex: boolean } | { status: 'missing' | 'unknown' }

const cache = new Map<string, { at: number; value: Lookup }>()
const CACHE_MS = 60_000
const CACHE_MAX = 500

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** Reads what the page itself reads, as an anonymous visitor. Any failure is "unknown", never "missing". */
async function lookupPage(page: SitesPage, anonKey: string | undefined): Promise<Lookup> {
  if (!anonKey) return { status: 'unknown' }
  const key = `${page.kind}:${page.slug}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value

  const [fn, args] =
    page.kind === 'lp'
      ? ['get_published_landing_page', { p_slug: page.slug, p_host: null }]
      : ['get_business_for_booking', { p_slug: page.slug }]
  try {
    const headers: Record<string, string> = { apikey: anonKey, 'Content-Type': 'application/json' }
    // Legacy anon keys are JWTs; publishable keys are sent as apikey only.
    if (anonKey.startsWith('eyJ')) headers.Authorization = `Bearer ${anonKey}`
    const res = await fetch(`${BACKEND}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(1500),
    })
    if (!res.ok) return { status: 'unknown' }
    const rows = (await res.json()) as Record<string, unknown>[]
    if (!Array.isArray(rows)) return { status: 'unknown' }

    const row = rows[0]
    let value: Lookup = { status: 'missing' }
    if (row && page.kind === 'lp') {
      const business = text(row.business_name)
      value = {
        status: 'found',
        title: text(row.seo_title) || text(row.headline) || business || 'Business page',
        description: text(row.seo_description) || text(row.subheadline) || text(row.headline),
        siteName: business || 'Business page',
        noindex: false,
      }
    } else if (row) {
      const business = text(row.business_name)
      const title = business ? `Book an appointment with ${business}` : 'Book an appointment'
      value = { status: 'found', title, description: title, siteName: business || 'Booking', noindex: row.booking_enabled !== true }
    }
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string)
    cache.set(key, { at: Date.now(), value })
    return value
  } catch {
    return { status: 'unknown' }
  }
}

async function servePage(url: URL, page: SitesPage, env: SitesEnv, host: string): Promise<Response> {
  // No client headers: a conditional request could return an empty 304 body.
  const shell = await env.ASSETS.fetch(new Request(`${url.origin}/_spa.html`))
  if (!shell.ok) return new Response('Temporarily unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } })

  const found = await lookupPage(page, env.SITES_SUPABASE_ANON_KEY)
  const fallback = page.kind === 'lp' ? 'Business page' : 'Book an appointment'
  const head: PageHead = {
    title: found.status === 'found' ? found.title : found.status === 'missing' ? 'Page not available' : fallback,
    description: found.status === 'found' ? found.description : fallback,
    siteName: found.status === 'found' ? found.siteName : fallback,
    canonical: `https://${host}${page.path}`,
    noindex: found.status === 'missing' || (found.status === 'found' && found.noindex) || url.searchParams.get('embed') === '1',
  }
  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'public, max-age=0, must-revalidate',
  })
  if (head.noindex) headers.set('X-Robots-Tag', 'noindex, nofollow')
  return new Response(rewriteShell(await shell.text(), head, host), {
    status: found.status === 'missing' ? 404 : 200,
    headers,
  })
}

/** Returns null when the request is not this domain's business. */
export async function handleSites(request: Request, env: SitesEnv, decorate: Decorate): Promise<Response | null> {
  const url = new URL(request.url)
  const sites = sitesConfig(parseEnabledHosts(env.ENABLED_HOSTS).has('sites'), env.SITES_HOST, env.SITES_MOVE_BOOKING)
  const held = [SITES_PLANNED_HOSTNAME, parseSitesHost(env.SITES_HOST)].filter((h): h is string => Boolean(h))
  const decision = decideSites(url, request.method, sites, held)
  if (decision.action === 'pass') return null

  const { pathname } = url
  const onSites = sites !== null && url.hostname === sites.host
  const reply = (res: Response) => {
    const out = decorate(res, pathname)
    if (!onSites) return out
    out.headers.set('Content-Security-Policy', SITES_CSP)
    out.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()')
    out.headers.set('X-Frame-Options', 'DENY')
    return out
  }
  const send = (body: string, type: string, status = 200, extra: Record<string, string> = {}) =>
    reply(new Response(request.method === 'HEAD' ? null : body, { status, headers: { 'Content-Type': `${type}; charset=utf-8`, ...extra } }))

  switch (decision.action) {
    case 'redirect': {
      const permanent = decision.permanentAllowed && env.SITES_REDIRECT_STATUS === '301'
      const out = reply(new Response(null, { status: permanent ? 301 : 302, headers: { Location: decision.location } }))
      // One hour keeps even a 301 reversible.
      out.headers.set('Cache-Control', permanent ? 'public, max-age=3600' : 'no-store')
      return out
    }
    case 'page': {
      const res = await servePage(url, decision.page, env, sites!.host)
      return reply(request.method === 'HEAD' ? new Response(null, res) : res)
    }
    case 'asset':
      return reply(await env.ASSETS.fetch(new Request(url.toString(), request)))
    case 'robots':
      return send(`User-agent: *\nAllow: /\nSitemap: https://${sites!.host}/sitemap.xml\n`, 'text/plain')
    case 'sitemap':
      // Customer pages are not listed: there is no public listing function, and listing would enumerate tenants.
      return send(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://${sites!.host}/</loc></url></urlset>\n`,
        'application/xml',
      )
    case 'home':
      return send(
        plainPage('Business pages', 'This address hosts pages published by businesses that use Vireek. Each business writes its own page.', false, `https://${sites!.host}/`),
        'text/html',
      )
    case 'not-found':
      return send(plainPage('Page not found', 'There is nothing at this address.', true), 'text/html', 404, {
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'no-store',
      })
  }
}
