// Cloudflare Worker that replaces what Vercel did for Vireek:
//   1. redirects www -> apex and strips trailing slashes (301)
//   2. proxies the rewrites in vercel.json that point at Supabase (feeds, sitemap, badge-api, agent-card)
//   3. serves the built site from ./dist (prerendered pages + hashed assets)
//   4. falls back to /_spa.html for app routes (200) and unknown URLs (real 404)
//   5. applies every header rule from vercel.json (CSP, HSTS, ...) — vercel.json stays the single source of truth
import vercel from '../vercel.json'
import { ACCOUNTS_HOST, APP_HOST, CONSOLE_HOST, DEVELOPERS_HOST, DOCS_HOST, PUBLIC_HOST, STAGING_SUBDOMAIN_HOST, SUPPORT_HOST, activeHost, apexRedirect, decideHost, parseEnabledHosts, parseRedirectStatus } from '../src/lib/hosts'
import { rewriteAppShell } from './app-head'
import { isConsoleBundlePath, serveConsole } from './one'
import { handleSandbox, withSandboxSitemap } from './sandbox'
import { iconAssets } from './product-icons'
import { handleHooks, type HooksEnv } from './hooks'
import { LEGAL_HOST } from '../src/lib/legalRoutes.ts'
import { rewriteTrustUrls, stripMovedFromSitemap } from '../src/lib/trustRoutes.ts'
import { buildPayCsp, renderPayHead, type PayPage } from '../src/lib/payRoutes.ts'
import { CAREERS_HOSTNAME, rewriteCareersUrls, stripCareersFromSitemap } from '../src/lib/careersRoutes.ts'
import { INTEGRATIONS_HOSTNAME, rewriteIntegrationUrls, stripIntegrationsFromSitemap } from '../src/lib/integrationRoutes.ts'
import { SECURITY_HOSTNAME } from '../src/lib/securityRoutes.ts'
import { MARKETPLACE_HOSTNAME, rewriteMarketplaceUrls, stripMarketplaceFromSitemap } from '../src/lib/marketplaceRoutes.ts'
import { ACADEMY_HOSTNAME, renderAcademyHead, stripAcademyFromSitemap } from '../src/lib/academyRoutes.ts'
import { BILLING_HOSTNAME } from '../src/lib/billingRoutes.ts'
import { AUTH_HOSTNAME } from '../src/lib/authHost.ts'
import { COMMUNITY_HOSTNAME, COMMUNITY_ORIGIN, renderCommunityHead } from '../src/lib/communityRoutes.ts'
import { handleCdn } from './cdn'
import { handleMcp } from './mcp'
import { handleApi, type ApiEnv } from './api'
import { handlePartners, withoutPartnersInSitemap } from './partners'
import { handlePlatform } from './platform'
import { handleFiles } from './files'
import { handleShop } from './shop'
import { handleInvestors, withoutInvestorsInSitemap, type InvestorsEnv } from './investors'
import { handleGo, type GoEnv } from './go'
import { handleSites, type SitesEnv } from './sites'
import { handlePortal } from './portal'
import { handleSearchCovers, type SearchCoversEnv } from './search-covers'
import { compileAppRoutes, parseAppRoutes, trailingSlashRedirect, wwwRedirect } from './seo-routing'

interface Env extends HooksEnv, SitesEnv, ApiEnv, InvestorsEnv, GoEnv, SearchCoversEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
  /** Comma-separated optional host ids from src/lib/hosts.ts. Unset = every optional host is off. */
  ENABLED_HOSTS?: string
  /** "302" or "301" moves signed-in routes from vireek.com to app.vireek.com. Unset = no redirect. */
  APP_REDIRECT?: string
  /** "301" makes apex -> legal redirects permanent. Anything else keeps the reversible 302. */
  LEGAL_REDIRECT_STATUS?: string
  /** "301" makes www -> apex permanent once ENABLED_HOSTS lists "www". Anything else keeps the reversible 302. */
  WWW_REDIRECT_STATUS?: string
  /** "301" makes console -> platform permanent. Anything else keeps the reversible 302. */
  CONSOLE_REDIRECT_STATUS?: string
  /** "301" makes developers -> platform permanent. Anything else keeps the reversible 302. */
  DEVELOPERS_REDIRECT_STATUS?: string
  /** Same, for accounts -> app account page. */
  ACCOUNTS_REDIRECT_STATUS?: string
  DOCS_REDIRECT_STATUS?: string
  PORTAL_REDIRECT_STATUS?: string
  /** "301" makes security.vireek.com redirects permanent. Anything else keeps the reversible 302. */
  SECURITY_REDIRECT_STATUS?: string
  /** "301" makes billing.vireek.com redirects permanent. Anything else keeps the reversible 302. */
  BILLING_REDIRECT_STATUS?: string
  /** "301" makes auth.vireek.com redirects permanent. Anything else keeps the reversible 302. */
  AUTH_REDIRECT_STATUS?: string
  /** "301" makes /community -> community.vireek.com permanent. Anything else keeps the reversible 302. */
  COMMUNITY_REDIRECT_STATUS?: string
  /** Required when ENABLED_HOSTS contains "one": the staff console fails closed without them. */
  ONE_ACCESS_TEAM_DOMAIN?: string
  ONE_ACCESS_AUD?: string
  /** Set in code by worker/staging.ts after its Access check. A boolean, so a text variable cannot fake it. */
  STAGING_GATE_PASSED?: boolean
}
interface Rewrite {
  source: string
  destination: string
}
interface HeaderRule {
  source: string
  headers: { key: string; value: string }[]
}

const rewrites = (vercel as { rewrites: Rewrite[] }).rewrites
const headerRules = (vercel as { headers: HeaderRule[] }).headers

// Rewrites whose destination is another site (Supabase). The catch-all "/(.*)" -> /_spa.html is handled below.
const proxies = rewrites.filter((r) => /^https?:\/\//.test(r.destination))

// Vercel "source" patterns are regular expressions (e.g. "/((?!badge|embed/).*)"), so we can compile them directly.
const compiledHeaderRules = headerRules.map((rule) => ({
  re: new RegExp(`^${rule.source}$`),
  headers: rule.headers,
}))

function matchProxy(pathname: string, search: string): string | null {
  for (const r of proxies) {
    const dest = new URL(r.destination)
    if (r.source.endsWith('/:path*')) {
      const prefix = r.source.slice(0, -'/:path*'.length)
      if (pathname === prefix || pathname.startsWith(prefix + '/')) {
        const rest = pathname.slice(prefix.length) // "" or "/something"
        dest.pathname = dest.pathname.replace(/\/:path\*$/, '') + rest
        dest.pathname = dest.pathname.replace('/:path*', rest)
        mergeQuery(dest, search)
        return dest.toString()
      }
    } else if (pathname === r.source) {
      mergeQuery(dest, search)
      return dest.toString()
    }
  }
  return null
}

function mergeQuery(dest: URL, search: string) {
  if (!search) return
  new URLSearchParams(search).forEach((v, k) => dest.searchParams.append(k, v))
}

function withVercelHeaders(res: Response, pathname: string): Response {
  const out = new Response(res.body, res)
  for (const rule of compiledHeaderRules) {
    if (!rule.re.test(pathname)) continue
    for (const h of rule.headers) out.headers.set(h.key, h.value)
  }
  // Vite fingerprints everything in /assets/, so it is safe to cache forever.
  if (pathname.startsWith('/assets/') && res.status === 200) {
    out.headers.set('Cache-Control', 'public, max-age=31536000, immutable')
  }
  return out
}

/** Route manifest written by the build; null on any problem so we fall back to a plain 200 shell. */
async function loadManifest(env: Env, origin: string) {
  try {
    const res = await env.ASSETS.fetch(new Request(`${origin}/app-routes.json`))
    if (!res.ok) return null
    const manifest = parseAppRoutes(await res.json())
    if (!manifest) return null
    // Without a complete prerender, a missing file does not mean a missing slug.
    const report = await env.ASSETS.fetch(new Request(`${origin}/_prerender-report.json`))
    const complete = report.ok && !((await report.json()) as { failures?: unknown[] }).failures?.length
    return complete ? manifest : { ...manifest, prerenderedPatterns: [] }
  } catch {
    return null
  }
}

/** SPA shell without the homepage canonical; real 404 for unknown URLs, noindex for private areas. */
async function serveShell(env: Env, origin: string, pathname: string): Promise<Response> {
  // No client headers here: a conditional request could return an empty 304 body.
  const shell = await env.ASSETS.fetch(new Request(`${origin}/_spa.html`))
  if (!shell.ok) return shell

  const html = (await shell.text())
    .replace(/<link\b[^>]*\brel="canonical"[^>]*>/i, '')
    .replace(/<meta\b[^>]*\bproperty="og:url"[^>]*>/i, '')

  const manifest = await loadManifest(env, origin)
  const status = manifest && !compileAppRoutes(manifest)(pathname) ? 404 : 200
  const isPrivate = manifest?.passthroughPrefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`))

  const headers = new Headers(shell.headers)
  headers.delete('content-length')
  headers.delete('etag')
  if (status === 404 || isPrivate) headers.set('X-Robots-Tag', 'noindex')
  return new Response(html, { status, headers })
}

async function serveStatic(request: Request, env: Env, pathname: string): Promise<Response> {
  const url = new URL(request.url)
  const tryPaths: string[] = []
  if (pathname === '/') tryPaths.push('/index.html')
  else if (pathname.endsWith('/')) tryPaths.push(pathname + 'index.html')
  else tryPaths.push(pathname, pathname + '/index.html')

  for (const p of tryPaths) {
    url.pathname = p
    const res = await env.ASSETS.fetch(new Request(url.toString(), request))
    if (res.status !== 404) return res
  }

  // Missing file with an extension (e.g. a stale /assets/old-chunk.js) -> real 404, never the HTML shell.
  const last = pathname.split('/').pop() ?? ''
  if (last.includes('.')) return new Response('Not found', { status: 404 })

  return serveShell(env, url.origin, pathname)
}

/** Help page on the support host: the prerendered file of the apex path `source`. */
async function servePage(env: Env, url: URL, method: string, source: string): Promise<Response> {
  const res = await env.ASSETS.fetch(new Request(`${url.origin}${source}/index.html`, { method }))
  if (res.status !== 404) return res
  // No file. A real site page belongs on the apex (never /help/*, so this cannot loop); anything else is a help 404.
  if (source !== '/help') {
    const manifest = await loadManifest(env, url.origin)
    if (manifest && compileAppRoutes(manifest)(url.pathname)) {
      const location = `https://${PUBLIC_HOST}${url.pathname}${url.search}`
      return new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store' } })
    }
  }
  return serveShell(env, url.origin, source)
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  const { pathname } = url
  const isRead = request.method === 'GET' || request.method === 'HEAD'

  // Redirect reads only: a 301 would turn a POST (e.g. /oauth/token) into a GET.
  if (isRead) {
    const apex = wwwRedirect(url)
    const moved = trailingSlashRedirect(new URL(apex ?? url)) ?? apex
    if (moved) return withVercelHeaders(Response.redirect(moved, 301), pathname)
  }

  const target = matchProxy(pathname, url.search)
  if (target) {
    const upstream = await fetch(new Request(target, request))
    return withVercelHeaders(upstream, pathname)
  }

  if (!isRead) return new Response('Method not allowed', { status: 405 })

  const res = await serveStatic(request, env, pathname)
  return withVercelHeaders(res, pathname)
}

/** Alias host -> its fixed target. Cache-Control is set last so that no path rule from vercel.json can make the move stick. */
function aliasRedirect(location: string, pathname: string, status: string | undefined): Response {
  const permanent = status === '301'
  const res = withVercelHeaders(new Response(null, { status: permanent ? 301 : 302, headers: { Location: location } }), pathname)
  // A permanent redirect is still cached for one hour only, which bounds the time a rollback needs.
  res.headers.set('Cache-Control', permanent ? 'public, max-age=3600' : 'no-store')
  return res
}

/** Same request with another path and no validators: a 304 has no body to rewrite. */
function bodyRequest(request: Request, pathname: string): Request {
  const url = new URL(request.url)
  url.pathname = pathname
  const headers = new Headers(request.headers)
  headers.delete('if-none-match')
  headers.delete('if-modified-since')
  return new Request(url.toString(), { method: request.method, headers })
}

async function rewriteBody(res: Response, edit: (text: string) => string): Promise<Response> {
  const headers = new Headers(res.headers)
  headers.delete('content-length')
  headers.delete('etag')
  headers.delete('last-modified')
  const body = res.body ? edit(await res.text()) : null
  return new Response(body, { status: res.status, headers })
}

/** Serve a legal page or asset from the same build, with canonical/og:url pointing at the legal host. */
async function serveLegal(request: Request, env: Env, assetPath: string, canonical: string | null): Promise<Response> {
  const requestedPath = new URL(request.url).pathname
  // Assets keep their validators; pages drop them because their body is rewritten.
  const res = await serveStatic(canonical ? bodyRequest(request, assetPath) : request, env, assetPath)
  const isHtml = (res.headers.get('content-type') ?? '').includes('text/html')
  if (!canonical || !isHtml || res.status !== 200) return withVercelHeaders(res, requestedPath)

  const page = await rewriteBody(res, (html) =>
    html
      .replace(/<link\b[^>]*\brel="canonical"[^>]*>/gi, '')
      .replace(/<meta\b[^>]*\bproperty="og:url"[^>]*>/gi, '')
      .replace(/<\/head>/i, `<link rel="canonical" href="${canonical}"><meta property="og:url" content="${canonical}"></head>`),
  )
  return withVercelHeaders(page, requestedPath)
}

/** developers.vireek.com. Returns null for every other host and while the alias is switched off. */
function handleDevelopersAlias(request: Request, env: Env): Response | null {
  const url = new URL(request.url)
  if (url.hostname !== DEVELOPERS_HOST && url.hostname !== ACCOUNTS_HOST && url.hostname !== DOCS_HOST) return null
  const decision = decideHost(url, request.method, parseEnabledHosts(env.ENABLED_HOSTS))
  if (decision.action !== 'alias') return null

  const status = url.hostname === ACCOUNTS_HOST ? env.ACCOUNTS_REDIRECT_STATUS
    : url.hostname === DOCS_HOST ? env.DOCS_REDIRECT_STATUS : env.DEVELOPERS_REDIRECT_STATUS
  const permanent = status === '301'
  const res = decision.location
    ? new Response(null, { status: permanent ? 301 : 302, headers: { Location: decision.location } })
    : new Response('Not found', { status: 404, headers: { 'X-Robots-Tag': 'noindex' } })
  const out = withVercelHeaders(res, url.pathname)
  // Set after the shared rules, which give some paths a year-long cache. One hour keeps a 301 reversible.
  out.headers.set('Cache-Control', decision.location && permanent ? 'public, max-age=3600' : 'no-store')
  return out
}

/** one.vireek.com and its build folder. Returns null for every other request. */
async function handleOne(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url)
  const enabled = parseEnabledHosts(env.ENABLED_HOSTS)
  if (activeHost(url.hostname, enabled)?.id !== 'one') {
    // The staff build is never served under any other name (localhost excepted, for `wrangler dev`).
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    if (local || !isConsoleBundlePath(url.pathname)) return null
    return withVercelHeaders(new Response('Not found', { status: 404 }), url.pathname)
  }
  const decision = decideHost(url, request.method, enabled)
  if (decision.action === 'one') return serveConsole(request, env, enabled, withVercelHeaders)
  let res: Response
  if (decision.action === 'redirect') {
    res = new Response(null, { status: 302, headers: { Location: decision.location, 'Cache-Control': 'no-store' } })
  } else if (decision.action === 'robots') {
    res = new Response(decision.body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  } else {
    res = new Response('Not found', { status: 404 })
  }
  const out = withVercelHeaders(res, url.pathname)
  out.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return out
}

/** The app shell with a payment page's own head, a Stripe-only CSP and no caching of token URLs. */
async function payPage(request: Request, env: Env, page: PayPage | 'not-found'): Promise<Response> {
  const shell = await route(bodyRequest(request, '/_spa.html'), env)
  if (!shell.ok) return shell
  const rewritten = await rewriteBody(shell, (html) => renderPayHead(html, page))
  const headers = new Headers(rewritten.headers)
  headers.set('Content-Security-Policy', buildPayCsp(headers.get('Content-Security-Policy') ?? ''))
  headers.set('Content-Type', 'text/html; charset=utf-8')
  headers.set('Referrer-Policy', 'no-referrer')
  headers.set('Cache-Control', 'no-store')
  if (page !== 'home') headers.set('X-Robots-Tag', 'noindex, nofollow')
  return new Response(rewritten.body, { status: page === 'not-found' ? 404 : 200, headers })
}

/** The app shell with the community host's own head; signed-in pages are never indexed or cached. */
async function communityPage(request: Request, env: Env, indexable: boolean): Promise<Response> {
  const shell = await route(bodyRequest(request, '/_spa.html'), env)
  if (!shell.ok) return shell
  const res = await rewriteBody(shell, (html) => renderCommunityHead(html, indexable))
  res.headers.set('Content-Type', 'text/html; charset=utf-8')
  if (!indexable) {
    res.headers.set('X-Robots-Tag', 'noindex, nofollow')
    res.headers.set('Cache-Control', 'no-store')
  }
  return res
}

export default {
  async fetch(request: Request, rawEnv: Env): Promise<Response> {
    // Every handler below reads files through this, so each subdomain gets its own tab icon.
    const baseEnv: Env = { ...rawEnv, ASSETS: iconAssets(rawEnv.ASSETS) }
    // Fail closed: a route or DNS mistake must never publish this build under the staging name.
    if (new URL(request.url).hostname === STAGING_SUBDOMAIN_HOST && baseEnv.STAGING_GATE_PASSED !== true) {
      return new Response('Not found', { status: 404, headers: { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' } })
    }
    // First: webhooks must not pass through redirects, rewrites or page headers.
    const hooks = await handleHooks(request, baseEnv)
    if (hooks) return hooks
    // Same reason: API calls must never be redirected or rewritten.
    const api = await handleApi(request, baseEnv, (r) => route(r, baseEnv))
    if (api) return api
    const covers = await handleSearchCovers(request, baseEnv)
    if (covers) return covers
    // Before every other handler, so that none of them can claim a console path such as /partners.
    const one = await handleOne(request, baseEnv)
    if (one) return one
      const portal = await handlePortal(request, baseEnv, (r) => route(r, baseEnv), withVercelHeaders)
    if (portal) return portal
    // These three own their whole host, so no later handler can claim /partners or /sandbox on it.
    // handleInvestors also moves vireek.com/investors once that host is enabled and approved.
    const shop = await handleShop(request, baseEnv, withVercelHeaders)
    if (shop) return shop
    const investors = await handleInvestors(request, baseEnv, withVercelHeaders)
    if (investors) return investors
    const go = await handleGo(request, baseEnv, withVercelHeaders)
    if (go) return go
    // Before the other handlers: the alias host must not let /partners or /sandbox be claimed by them.
    const alias = handleDevelopersAlias(request, baseEnv)
    if (alias) return alias
    // Owns its whole domain and the old /lp and /book addresses; a no-op for every other request.
    const sites = await handleSites(request, baseEnv, withVercelHeaders)
    if (sites) return sites
    const files = await handleFiles(request, baseEnv)
    if (files) return files
    const cdn = await handleCdn(request, baseEnv.ENABLED_HOSTS, (r) => route(r, baseEnv), withVercelHeaders)
    if (cdn) return cdn
    const mcp = await handleMcp(request, baseEnv.ENABLED_HOSTS, (r) => route(r, baseEnv))
    if (mcp) return mcp
    const sandbox = await handleSandbox(request, baseEnv, (r) => route(r, baseEnv), withVercelHeaders)
    if (sandbox) return sandbox
    const env = withSandboxSitemap(request, baseEnv)
    const partners = await handlePartners(request, env.ENABLED_HOSTS, (r) => route(r, env), withVercelHeaders)
    if (partners) return partners
    return withoutPartnersInSitemap(request, env.ENABLED_HOSTS, (r) => withoutInvestorsInSitemap(r, env, (q) => respond(q, env)))
  },
}

async function respond(request: Request, env: Env): Promise<Response> {
    const platform = await handlePlatform(request, env.ENABLED_HOSTS, (r) => route(r, env), withVercelHeaders)
    if (platform) return platform
    const url = new URL(request.url)
    const enabled = parseEnabledHosts(env.ENABLED_HOSTS)
    const decision = decideHost(url, request.method, enabled)
    if (decision.action === 'default') {
      const status = parseRedirectStatus(env.APP_REDIRECT)
      const moved = apexRedirect(url, request.method, enabled, status, request.headers.get('cookie'))
      if (!moved || !status) return route(request, env)
      // 302 is never cached; 301 for one hour only, so a rollback still reaches browsers quickly.
      const headers = { Location: moved, 'Cache-Control': status === 301 ? 'public, max-age=3600' : 'no-store', Vary: 'Cookie' }
      return withVercelHeaders(new Response(null, { status, headers }), url.pathname)
    }
    if (decision.action === 'pay-page') return payPage(request, env, decision.page)
    if (decision.action === 'community-page') return communityPage(request, env, decision.indexable)
    if (decision.action === 'alias-redirect') {
      const status = url.hostname === CONSOLE_HOST ? env.CONSOLE_REDIRECT_STATUS : env.WWW_REDIRECT_STATUS
      return aliasRedirect(decision.location, url.pathname, status)
    }
    if (decision.action === 'legal-serve') return serveLegal(request, env, decision.assetPath, decision.canonical)
    if (decision.action === 'redirect' && 'canBePermanent' in decision && decision.canBePermanent) {
      const status =
        url.hostname === SECURITY_HOSTNAME ? env.SECURITY_REDIRECT_STATUS
        : url.hostname === BILLING_HOSTNAME ? env.BILLING_REDIRECT_STATUS
        : url.hostname === AUTH_HOSTNAME ? env.AUTH_REDIRECT_STATUS
        : url.hostname === COMMUNITY_HOSTNAME || decision.location.startsWith(`${COMMUNITY_ORIGIN}/`) ? env.COMMUNITY_REDIRECT_STATUS
        : env.LEGAL_REDIRECT_STATUS
      const permanent = status === '301'
      const headers = new Headers({ Location: decision.location })
      if (url.hostname === BILLING_HOSTNAME || url.hostname === AUTH_HOSTNAME) headers.set('X-Robots-Tag', 'noindex, nofollow')
      if (!permanent) headers.set('Cache-Control', 'no-store')
      return withVercelHeaders(new Response(null, { status: permanent ? 301 : 302, headers }), url.pathname)
    }

    // Public trust and careers pages: serve the existing prerendered page under its clean URL.
    if (decision.action === 'serve' && !decision.noindex && url.hostname !== COMMUNITY_HOSTNAME) {
      const assetPath = 'assetPath' in decision ? decision.assetPath : undefined
      if (!assetPath) return route(request, env)
      const page = await route(bodyRequest(request, assetPath), env)
      const rewrite =
        url.hostname === CAREERS_HOSTNAME ? rewriteCareersUrls
        : url.hostname === MARKETPLACE_HOSTNAME ? rewriteMarketplaceUrls
        : url.hostname === ACADEMY_HOSTNAME ? renderAcademyHead
        : url.hostname === INTEGRATIONS_HOSTNAME ? rewriteIntegrationUrls
        : rewriteTrustUrls
      return rewriteBody(page, rewrite)
    }
    if (decision.action === 'apex-sitemap') {
      const map = await route(bodyRequest(request, url.pathname), env)
      if (!map.ok) return map
      return rewriteBody(map, (xml) => {
        const trustFiltered = enabled.has('trust') ? stripMovedFromSitemap(xml) : xml
        const trimmed = enabled.has('marketplace') ? stripMarketplaceFromSitemap(trustFiltered) : trustFiltered
        const withoutCareers = enabled.has('careers') ? stripCareersFromSitemap(trimmed) : trimmed
        const withoutAcademy = enabled.has('academy') ? stripAcademyFromSitemap(withoutCareers) : withoutCareers
        return enabled.has('integrations') ? stripIntegrationsFromSitemap(withoutAcademy) : withoutAcademy
      })
    }
    // Same source as /sitemap-careers.xml on the apex (the careers-sitemap function), with careers-host URLs.
    if (decision.action === 'careers-sitemap') {
      const source = new URL('/sitemap-careers.xml', url.origin)
      const map = await route(new Request(source.toString(), { method: request.method }), env)
      return map.ok ? rewriteBody(map, rewriteCareersUrls) : map
    }

    // robots, sitemap, static files and refusals of the community host: only refusals are marked noindex here.
    if (url.hostname === COMMUNITY_HOSTNAME && (decision.action === 'robots' || decision.action === 'sitemap' || (decision.action === 'serve' && !decision.noindex))) {
      if (decision.action === 'serve') return route(request, env)
      const type = decision.action === 'robots' ? 'text/plain' : 'application/xml'
      return withVercelHeaders(new Response(decision.body, { headers: { 'Content-Type': `${type}; charset=utf-8` } }), url.pathname)
    }

    let res: Response
    if (decision.action === 'redirect') {
      // 302 + no-store keeps a host rollback immediate: browsers must not cache the move.
      const permanent = 'permanent' in decision && decision.permanent === true
      // A bounded max-age keeps even a 301 recoverable.
      const headers = { Location: decision.location, 'Cache-Control': permanent ? 'max-age=3600' : 'no-store' }
      res = new Response(null, { status: permanent ? 301 : 302, headers })
    } else if (decision.action === 'robots') {
      res = new Response(decision.body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    } else if (decision.action === 'sitemap') {
      res = new Response(decision.body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } })
    } else if (decision.action === 'page') {
      res = await servePage(env, url, request.method, decision.source)
    } else if (decision.action === 'file') {
      res = await env.ASSETS.fetch(new Request(`${url.origin}${decision.path}`, request))
    } else if (decision.action === 'not-found') {
      res = new Response('Not found', { status: 404 })
    } else if (url.hostname === APP_HOST && url.pathname === '/index.html') {
      // The service worker precaches /index.html; on this host that must be the app shell.
      res = withVercelHeaders(await serveShell(env, url.origin, '/dashboard'), url.pathname)
    } else {
      res = await route(request, env)
    }
    if (decision.action === 'serve' && url.hostname === APP_HOST) res = await rewriteAppShell(res, url)

    const out = decision.action === 'serve' ? new Response(res.body, res) : withVercelHeaders(res, url.pathname)
        // A moved public page must stay crawlable so search engines can follow it to the new host.
    if (decision.action !== 'redirect' || !/^https:\/\/(status|support)\./.test(decision.location)) {
      // The legal host is public and stays indexable.
      if (!('index' in decision) && url.hostname !== LEGAL_HOST && url.hostname !== SUPPORT_HOST) out.headers.set('X-Robots-Tag', 'noindex, nofollow')
    }
    return out
}
