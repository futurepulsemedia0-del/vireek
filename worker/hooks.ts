// hooks.vireek.com: a byte-transparent forwarder to the Supabase Edge Functions. Rules: src/lib/hooksRoutes.ts
// Authentication stays where it is today: each function verifies its own signature or token.
import vercel from '../vercel.json'
import { parseEnabledHosts } from '../src/lib/hosts.ts'
import { HOOKS_HOSTNAME, matchHookPath } from '../src/lib/hooksRoutes.ts'

export interface HooksEnv {
  ENABLED_HOSTS?: string
  /** Optional Cloudflare rate limiting binding (wrangler.jsonc "ratelimits"). */
  HOOKS_RATE_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> }
}

/** Same backend as the existing vercel.json rewrites, so the project ref lives in one place. */
const BACKEND_ORIGIN = (() => {
  const rewrite = (vercel as { rewrites: { destination: string }[] }).rewrites.find((r) =>
    /^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\//.test(r.destination),
  )
  return rewrite ? new URL(rewrite.destination).origin : null
})()

export const MAX_BODY_BYTES = 25 * 1024 * 1024

/** Never forwarded: browser credentials, hop-by-hop headers and anything describing this edge hop. */
const DROP_REQUEST = new Set([
  'cookie', 'host', 'connection', 'keep-alive', 'proxy-authorization', 'te', 'trailer',
  'transfer-encoding', 'upgrade', 'x-real-ip', 'true-client-ip', 'forwarded',
])

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  // Some webhook URLs carry a token; it must never travel in a Referer.
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'no-store',
}

function forwardHeaders(source: Headers): Headers {
  const out = new Headers()
  source.forEach((value, name) => {
    const key = name.toLowerCase()
    if (DROP_REQUEST.has(key) || key.startsWith('cf-') || key.startsWith('x-forwarded-')) return
    out.append(name, value)
  })
  return out
}

function secured(body: BodyInit | null, status: number, source?: Headers): Response {
  const headers = new Headers(source)
  // Webhooks are server to server: no CORS grant, no cookies.
  for (const name of [...headers.keys()]) {
    if (name === 'set-cookie' || name.startsWith('access-control-')) headers.delete(name)
  }
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value)
  return new Response(body, { status, headers })
}

const plain = (status: number, message: string, extra: Record<string, string> = {}) =>
  secured(message, status, new Headers({ 'Content-Type': 'text/plain; charset=utf-8', ...extra }))

/** A broken or absent limiter must never drop a payment webhook, so it fails open. */
async function limited(env: HooksEnv, key: string): Promise<boolean> {
  if (!env.HOOKS_RATE_LIMITER) return false
  try {
    return !(await env.HOOKS_RATE_LIMITER.limit({ key })).success
  } catch {
    return false
  }
}

/**
 * Returns null when the request is not a webhook on the enabled hooks host. Root, robots.txt, icons
 * and unknown paths then follow the "infrastructure host" rules in src/lib/hosts.ts.
 */
export async function handleHooks(request: Request, env: HooksEnv): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.hostname !== HOOKS_HOSTNAME || !parseEnabledHosts(env.ENABLED_HOSTS).has('hooks')) return null

  const match = matchHookPath(url.pathname)
  if (!match) return null

  const { route, upstreamPath } = match
  if (!(route.methods as readonly string[]).includes(request.method)) {
    return plain(405, 'Method not allowed', { Allow: route.methods.join(', ') })
  }
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return plain(413, 'Payload too large')
  const client = request.headers.get('cf-connecting-ip') ?? 'unknown'
  if (await limited(env, `${route.path}|${client}`)) return plain(429, 'Too many requests', { 'Retry-After': '60' })
  if (!BACKEND_ORIGIN) return plain(502, 'Backend not configured', { 'Retry-After': '300' })

  // The query string is copied verbatim: several providers are authenticated by it.
  const target = `${BACKEND_ORIGIN}${upstreamPath}${url.search}`
  const started = Date.now()
  let status = 502
  try {
    const upstream = await fetch(
      new Request(target, {
        method: request.method,
        headers: forwardHeaders(request.headers),
        // The stream is handed over unread, so HMAC signatures see the exact bytes.
        body: request.method === 'GET' ? null : request.body,
        redirect: 'manual',
        duplex: 'half',
      } as RequestInit),
    )
    status = upstream.status
    return secured(upstream.body, upstream.status, upstream.headers)
  } catch {
    // Providers retry on 5xx, so nothing is lost while the backend is unreachable.
    return plain(502, 'Backend unavailable', { 'Retry-After': '60' })
  } finally {
    // Route name only. Never the URL, headers or body.
    console.log(JSON.stringify({ event: 'hooks_forward', route: route.path, status, ms: Date.now() - started }))
  }
}
