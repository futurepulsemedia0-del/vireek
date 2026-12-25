import vercel from '../vercel.json'
import { parseEnabledHosts } from '../src/lib/hosts'
import { MCP_HOSTNAME, MCP_MAX_BODY_BYTES, decideMcp } from '../src/lib/mcpRoutes'
import { MCP_VIA_HEADER, MCP_VIA_VALUE } from '../supabase/functions/_shared/mcp-oauth/core.ts'

type Next = (request: Request) => Promise<Response>

// Same Supabase project as the apex rewrites; vercel.json stays the single source of truth.
const tokenRewrite = (vercel as { rewrites: { source: string; destination: string }[] }).rewrites.find((r) => r.source === '/oauth/token')!
const FUNCTIONS_BASE = tokenRewrite.destination.replace(/\/mcp-oauth\/token$/, '')

/** An allow-list: cookies and anything else a client sends never reach the functions. */
const FORWARDED = [
  'authorization', 'content-type', 'accept', 'mcp-protocol-version', 'mcp-session-id', 'origin', 'user-agent',
  'access-control-request-method', 'access-control-request-headers',
]

function secured(res: Response): Response {
  const out = new Response(res.body, res)
  out.headers.delete('set-cookie')
  out.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload')
  out.headers.set('X-Content-Type-Options', 'nosniff')
  out.headers.set('Referrer-Policy', 'no-referrer')
  out.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
  out.headers.set('X-Robots-Tag', 'noindex, nofollow')
  if (!out.headers.has('Cache-Control')) out.headers.set('Cache-Control', 'no-store')
  return out
}

const reply = (status: number, body: string, headers: Record<string, string> = {}) =>
  secured(new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...headers } }))

/** Returns null when the request is not for mcp.vireek.com. */
export async function handleMcp(request: Request, rawHosts: string | undefined, next: Next): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.hostname !== MCP_HOSTNAME) return null
  if (!parseEnabledHosts(rawHosts).has('mcp')) return reply(404, 'Not found')

  const decision = decideMcp(url.pathname, request.method)
  if (decision.action === 'not-found') return reply(404, 'Not found')
  if (decision.action === 'method-not-allowed') return reply(405, 'Method not allowed', { Allow: decision.allow })
  if (decision.action === 'robots') return reply(200, request.method === 'HEAD' ? '' : decision.body)
  if (decision.action === 'file') return secured(await next(request))

  if (Number(request.headers.get('content-length') ?? '0') > MCP_MAX_BODY_BYTES) return reply(413, 'Request too large')
  const headers = new Headers()
  for (const name of FORWARDED) {
    const value = request.headers.get(name)
    if (value !== null) headers.set(name, value)
  }
  headers.set(MCP_VIA_HEADER, MCP_VIA_VALUE)
  const body = request.method === 'POST' ? await request.arrayBuffer() : undefined
  if (body && body.byteLength > MCP_MAX_BODY_BYTES) return reply(413, 'Request too large')

  // The query string is dropped: nothing here reads it, and a token must never travel in a URL.
  try {
    return secured(await fetch(`${FUNCTIONS_BASE}${decision.functionPath}`, { method: request.method, headers, body, redirect: 'manual' }))
  } catch {
    return reply(502, 'Upstream unavailable')
  }
}
