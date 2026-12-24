// worker/files.ts
// files.vireek.com: read-only pass-through to Supabase Storage. No cookies or Authorization header go upstream.
// Everything that is not a storage object (root, robots.txt, icons) falls through to src/lib/hosts.ts.
import vercel from '../vercel.json'
import { activeHost, parseEnabledHosts } from '../src/lib/hosts.ts'
import { FILES_APP_ORIGINS, filesObjectKind } from '../src/lib/filesHost.ts'

export interface FilesEnv {
  ENABLED_HOSTS?: string
  /** Optional Cloudflare rate limiting binding (wrangler.jsonc "ratelimits"). */
  FILES_RATE_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> }
}

// vercel.json is already the single source of truth for the Supabase project host.
const UPSTREAM = (() => {
  const rewrite = (vercel as { rewrites: { destination: string }[] }).rewrites.find((r) =>
    /^https:\/\/[a-z0-9]+\.supabase\.co\//.test(r.destination),
  )
  return rewrite ? new URL(rewrite.destination).origin : null
})()

const REQUEST_HEADERS = ['accept', 'range', 'if-range', 'if-none-match', 'if-modified-since']
// Allow-list: Set-Cookie and upstream infrastructure headers never leave this host.
const RESPONSE_HEADERS = ['content-type', 'content-range', 'accept-ranges', 'etag', 'last-modified', 'content-disposition']
const QUERY_PARAMS = ['token', 'download', 'cacheNonce']
const INLINE_TYPES = /^(image\/(jpeg|png|webp|gif|avif)|audio\/[\w.+-]+|video\/(mp4|webm|ogg|quicktime)|application\/pdf)$/

const BASE_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
}

function headersFor(origin: string | null): Headers {
  const headers = new Headers(BASE_HEADERS)
  headers.set('Vary', 'Origin')
  if (origin && FILES_APP_ORIGINS.includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin)
    headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Content-Disposition')
  }
  return headers
}

function plain(status: number, message: string | null, origin: string | null, extra: Record<string, string> = {}): Response {
  const headers = headersFor(origin)
  headers.set('Cache-Control', 'no-store')
  headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
  if (message) headers.set('Content-Type', 'text/plain; charset=utf-8')
  for (const [key, value] of Object.entries(extra)) headers.set(key, value)
  return new Response(message, { status, headers })
}

/** The built-in PDF viewer does not run inside a sandboxed document, so PDFs get a CSP without "sandbox". */
function contentSecurityPolicy(type: string): string {
  if (type === 'application/pdf') {
    return `default-src 'none'; object-src 'self'; style-src 'unsafe-inline'; frame-ancestors ${FILES_APP_ORIGINS.join(' ')}`
  }
  return "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox"
}

/** A storage response for files.vireek.com, or null to let the normal routing answer. */
export async function handleFiles(request: Request, env: FilesEnv): Promise<Response | null> {
  const url = new URL(request.url)
  if (activeHost(url.hostname, parseEnabledHosts(env.ENABLED_HOSTS))?.id !== 'files') return null
  if (!url.pathname.startsWith('/storage/')) return null

  const origin = request.headers.get('origin')
  const kind = filesObjectKind(url.pathname)
  if (!kind) return plain(404, 'Not found', origin)

  if (request.method === 'OPTIONS') {
    if (!origin || !FILES_APP_ORIGINS.includes(origin)) return plain(403, 'Forbidden', origin)
    return plain(204, null, origin, {
      'Access-Control-Allow-Methods': 'GET, HEAD',
      'Access-Control-Allow-Headers': 'Range',
      'Access-Control-Max-Age': '600',
    })
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return plain(405, 'Method not allowed', origin, { Allow: 'GET, HEAD, OPTIONS' })
  }
  if (kind === 'sign' && !url.searchParams.get('token')) return plain(404, 'Not found', origin)
  if (!UPSTREAM) return plain(502, 'Bad gateway', origin)

  if (env.FILES_RATE_LIMIT) {
    try {
      const { success } = await env.FILES_RATE_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' })
      if (!success) return plain(429, 'Too many requests', origin, { 'Retry-After': '60' })
    } catch {
      // A limiter outage must not take files down; Supabase still authorises every request.
      console.warn('files: rate limiter unavailable')
    }
  }

  const target = new URL(UPSTREAM)
  target.pathname = url.pathname
  for (const name of QUERY_PARAMS) {
    const value = url.searchParams.get(name)
    if (value !== null) target.searchParams.set(name, value)
  }
  const forwarded = new Headers()
  for (const name of REQUEST_HEADERS) {
    const value = request.headers.get(name)
    if (value) forwarded.set(name, value)
  }

  let upstream: Response
  try {
    upstream = await fetch(new Request(target.toString(), { method: request.method, headers: forwarded, redirect: 'manual' }))
  } catch {
    console.warn('files: upstream unreachable')
    return plain(502, 'Bad gateway', origin)
  }

  const { status } = upstream
  if (status !== 200 && status !== 206 && status !== 304) {
    if (status === 416) return plain(416, 'Range not satisfiable', origin)
    if (status === 429) return plain(429, 'Too many requests', origin, { 'Retry-After': '60' })
    // Expired, forged and missing all look the same; upstream error bodies are not forwarded.
    return status >= 400 && status < 500 ? plain(404, 'Not found', origin) : plain(502, 'Bad gateway', origin)
  }

  const headers = headersFor(origin)
  for (const name of RESPONSE_HEADERS) {
    const value = upstream.headers.get(name)
    if (value) headers.set(name, value)
  }
  const length = upstream.headers.get('content-length')
  if (length && !upstream.headers.get('content-encoding')) headers.set('Content-Length', length)

  const type = (upstream.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  // A 304 may omit Content-Type; keep the headers the browser already stored for this object.
  if (status !== 304) {
    headers.set('Content-Security-Policy', contentSecurityPolicy(type))
    const disposition = headers.get('content-disposition')
    if (!INLINE_TYPES.test(type) && !/^\s*attachment/i.test(disposition ?? '')) {
      headers.set('Content-Disposition', disposition ? disposition.replace(/^\s*inline/i, 'attachment') : 'attachment')
    }
  }
  headers.set(
    'Cache-Control',
    kind === 'sign' ? 'private, no-store' : (upstream.headers.get('cache-control') ?? 'public, max-age=3600'),
  )
  headers.set('Cross-Origin-Resource-Policy', kind === 'sign' ? 'same-site' : 'cross-origin')

  return new Response(status === 304 || request.method === 'HEAD' ? null : upstream.body, { status, headers })
}
