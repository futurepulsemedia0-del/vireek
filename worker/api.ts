// api.vireek.com: forwards GET /v1/* to the api-v1 edge function. Rules: src/lib/apiRoutes.ts
// Authentication stays in the function (API key in the Authorization header). Cookies are never forwarded.
import vercel from '../vercel.json'
import { parseEnabledHosts } from '../src/lib/hosts.ts'
import { API_HOSTNAME, API_PUBLIC_BASE, allowedOrigin, decideApi } from '../src/lib/apiRoutes.ts'
import { errorBody, type ErrorCode } from '../supabase/functions/api-v1/contract.ts'
import {
  PROXY_IP_HEADER, PROXY_SECRET_HEADER, PROXY_SECRET_MIN_LENGTH,
} from '../supabase/functions/api-v1/proxy.ts'

export interface ApiEnv {
  ENABLED_HOSTS?: string
  /** Same value as the API_PROXY_SECRET secret of the api-v1 function (32+ characters). */
  API_PROXY_SECRET?: string
  /** Extra exact browser origins, comma separated (preview or localhost). */
  API_ALLOWED_ORIGINS?: string
  /** Per-address flood limit (wrangler.jsonc "ratelimits"). Per-key limits are enforced by the function. */
  API_RATE_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> }
}

type Next = (request: Request) => Promise<Response>

// Same Supabase project as the apex rewrites; vercel.json stays the single source of truth.
const BACKEND = (vercel as { rewrites: { destination: string }[] }).rewrites
  .map((r) => /^(https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1)\//.exec(r.destination)?.[1])
  .find(Boolean)

const FORWARDED = ['authorization', 'accept', 'user-agent']
const EXPOSE =
  'X-Request-Id, X-RateLimit-Limit, X-Quota-Limit, X-Quota-Remaining, Retry-After, X-Vireek-Mode, X-Vireek-Api-Version, Deprecation, Sunset, Link'

function finish(res: Response, request: Request, env: ApiEnv, cache = 'no-store'): Response {
  const headers = new Headers(res.headers)
  // The function answers "*"; this host grants exact origins only.
  for (const name of [...headers.keys()]) {
    if (name === 'set-cookie' || name.startsWith('access-control-')) headers.delete(name)
  }
  headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload')
  headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'")
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Referrer-Policy', 'no-referrer')
  headers.set('X-Robots-Tag', 'noindex, nofollow')
  headers.set('Cache-Control', cache)
  headers.append('Vary', 'Origin')
  const origin = allowedOrigin(request.headers.get('origin'), env.API_ALLOWED_ORIGINS)
  if (origin) {
    headers.set('Access-Control-Allow-Origin', origin)
    headers.set('Access-Control-Expose-Headers', EXPOSE)
    if (request.method === 'OPTIONS') {
      headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS')
      headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type')
      headers.set('Access-Control-Max-Age', '600')
    }
  }
  return new Response(request.method === 'HEAD' ? null : res.body, { status: res.status, headers })
}

const json = (data: unknown, status: number, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra } })

/** Same error shape as the function: { error, code, doc_url, request_id }. */
function fail(status: number, code: ErrorCode, message: string, extra: Record<string, string> = {}): Response {
  const id = crypto.randomUUID()
  return json(errorBody(code, message, id), status, { 'X-Request-Id': id, ...extra })
}

/** A broken or absent binding must not take the API down; the per-key limit still applies. */
async function flooded(env: ApiEnv, key: string): Promise<boolean> {
  if (!env.API_RATE_LIMITER) return false
  try {
    return !(await env.API_RATE_LIMITER.limit({ key })).success
  } catch {
    return false
  }
}

async function proxy(request: Request, env: ApiEnv, functionPath: string, search: string): Promise<Response> {
  const ip = request.headers.get('cf-connecting-ip')
  if (await flooded(env, ip ?? 'unknown')) {
    return fail(429, 'rate_limited', 'Too many requests from this address. Retry shortly.', { 'Retry-After': '60' })
  }
  const secret = env.API_PROXY_SECRET
  // Fail closed: without the secret, IP allowlists could not be enforced correctly.
  if (!BACKEND || !secret || secret.length < PROXY_SECRET_MIN_LENGTH) {
    return fail(503, 'server_not_configured', 'Server not configured', { 'Retry-After': '300' })
  }
  const headers = new Headers()
  for (const name of FORWARDED) {
    const value = request.headers.get(name)
    if (value !== null) headers.set(name, value)
  }
  headers.set(PROXY_SECRET_HEADER, secret)
  if (ip) headers.set(PROXY_IP_HEADER, ip)
  try {
    return await fetch(`${BACKEND}${functionPath}${search}`, {
      method: 'GET', headers, redirect: 'manual', signal: AbortSignal.timeout(30_000),
    })
  } catch {
    return fail(502, 'internal_error', 'Upstream unavailable', { 'Retry-After': '30' })
  }
}

/** Returns null when the request is not for api.vireek.com. */
export async function handleApi(request: Request, env: ApiEnv, next: Next): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.hostname !== API_HOSTNAME) return null
  const done = (res: Response, cache?: string) => finish(res, request, env, cache)
  const notFound = () => done(fail(404, 'route_not_found', 'Not found'))
  if (!parseEnabledHosts(env.ENABLED_HOSTS).has('api')) return notFound()

  const decision = decideApi(url.pathname, request.method)
  switch (decision.action) {
    case 'proxy':
      return done(await proxy(request, env, decision.functionPath, url.search))
    case 'preflight':
      return done(new Response(null, { status: 204 }))
    case 'method-not-allowed':
      return done(fail(405, 'method_not_allowed', 'Method not allowed', { Allow: decision.allow }))
    case 'robots':
      return done(new Response(decision.body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))
    case 'index':
      return done(json({ name: 'Vireek API', base_url: API_PUBLIC_BASE, openapi: '/openapi.json', documentation: 'https://vireek.com/developers/api-reference' }, 200))
    case 'file':
      return done(await next(request), 'public, max-age=3600')
    case 'spec': {
      // A fresh GET: conditional headers could give an empty 304, and the body is rewritten.
      const res = await next(new Request(`${url.origin}/openapi.json`))
      if (!res.ok) return notFound()
      const spec = (await res.json()) as Record<string, unknown>
      return done(json({ ...spec, servers: [{ url: API_PUBLIC_BASE }] }, 200), 'public, max-age=300')
    }
    default:
      return notFound()
  }
}
