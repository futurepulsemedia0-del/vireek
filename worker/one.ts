// worker/one.ts
// Serves one.vireek.com (VIREEK ONE, the private staff console). Reached only when decideHost()
// returned 'console', i.e. ENABLED_HOSTS contains "one" and the request is a GET/HEAD on that host.
import { APP_HOST, PUBLIC_HOST, customerOrigin, isCustomerPath, type OptionalHostId } from '../src/lib/hosts'
import { verifyAccess } from './access'
import { productIconPath } from './product-icons'

export interface ConsoleEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
  ONE_ACCESS_TEAM_DOMAIN?: string
  ONE_ACCESS_AUD?: string
}

/** Console build output (vite.one.config.ts). Never reachable on any other production host. */
export const CONSOLE_BASE = '/_one/'
const STATIC_DIRS = [`${CONSOLE_BASE}assets/`, '/brand/', '/fonts/', '/icons/', '/images/', '/copy/']

/** True for anything that resolves inside the console build, including encoded and double-slash spellings. */
export function isConsoleBundlePath(pathname: string): boolean {
  let p = pathname
  try {
    p = decodeURIComponent(pathname)
  } catch {
    return true // malformed encoding: refuse
  }
  p = p.replace(/\\/g, '/').replace(/\/{2,}/g, '/').toLowerCase()
  return p === '/_one' || p.startsWith('/_one/')
}

/** Tightens the site-wide CSP: the console needs no payment, tag-manager or widget origins. */
export function consoleCsp(siteCsp: string): string {
  const directives = new Map<string, string[]>()
  for (const chunk of siteCsp.split(';')) {
    const [name, ...values] = chunk.trim().split(/\s+/)
    if (name) directives.set(name, values)
  }
  const keep = (name: string, test: (v: string) => boolean) =>
    directives.set(name, (directives.get(name) ?? ["'self'"]).filter(test))
  keep('script-src', (v) => v === "'self'" || v.startsWith("'sha256-"))
  keep('style-src', (v) => v === "'self'" || v === "'unsafe-inline'")
  keep('connect-src', (v) => v === "'self'" || /supabase\.co$|sentry\.io$|glitchtip\.com$/.test(v))
  directives.set('frame-src', ["'none'"])
  return [...directives].map(([n, v]) => [n, ...v].join(' ')).join('; ')
}

function harden(res: Response, shell: boolean): Response {
  const out = new Response(res.body, res)
  out.headers.set('X-Robots-Tag', 'noindex, nofollow')
  out.headers.set('Referrer-Policy', 'no-referrer')
  out.headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  if (shell) {
    out.headers.set('Cache-Control', 'no-store')
    const csp = out.headers.get('Content-Security-Policy')
    if (csp) out.headers.set('Content-Security-Policy', consoleCsp(csp))
  }
  return out
}

const plain = (message: string, status: number) =>
  new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })

async function asset(env: ConsoleEnv, origin: string, path: string): Promise<Response> {
  // No client headers: a conditional request could turn the shell into an empty 304.
  return env.ASSETS.fetch(new Request(`${origin}${path}`))
}

async function knownRoutes(env: ConsoleEnv, origin: string): Promise<ReadonlySet<string> | null> {
  try {
    const res = await asset(env, origin, `${CONSOLE_BASE}routes.json`)
    if (!res.ok) return null
    const body = (await res.json()) as { paths?: unknown }
    return Array.isArray(body.paths) ? new Set(body.paths.filter((p): p is string => typeof p === 'string')) : null
  } catch {
    return null
  }
}

export async function serveConsole(
  request: Request,
  env: ConsoleEnv,
  enabled: ReadonlySet<OptionalHostId>,
  decorate: (res: Response, pathname: string) => Response,
): Promise<Response> {
  const url = new URL(request.url)
  const { pathname, search, origin } = url
  const finish = (res: Response, shell = false) => harden(decorate(res, pathname), shell)

  const access = await verifyAccess(request, env)
  if (access === 'not-configured') return finish(plain('VIREEK ONE is not available: access control is not configured.', 503))
  if (access === 'denied') return finish(plain('Access denied.', 403))

  if (isCustomerPath(pathname)) {
    const location = `${customerOrigin(enabled, PUBLIC_HOST, APP_HOST)}${pathname}${search}`
    return finish(new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store' } }))
  }

  const icon = productIconPath(url.hostname, pathname)
  if (icon !== pathname) return finish(await asset(env, origin, icon))

  if (STATIC_DIRS.some((d) => pathname.startsWith(d)) || pathname === '/.well-known/security.txt') {
    const res = await env.ASSETS.fetch(new Request(url.toString(), request))
    const out = finish(res)
    if (res.status === 200 && pathname.startsWith(`${CONSOLE_BASE}assets/`)) {
      out.headers.set('Cache-Control', 'private, max-age=31536000, immutable')
    }
    return out
  }

  // No service worker, manifest, raw HTML or app-association files on this host.
  if (pathname.startsWith('/.well-known/') || (pathname.split('/').pop() ?? '').includes('.')) {
    return finish(plain('Not found', 404))
  }

  const shell = await asset(env, origin, `${CONSOLE_BASE}one.html`)
  if (!shell.ok) return finish(plain('VIREEK ONE is not available: the console build is missing.', 503))
  const routes = await knownRoutes(env, origin)
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const status = routes && !routes.has(normalized) ? 404 : 200
  const headers = new Headers(shell.headers)
  headers.delete('content-length')
  headers.delete('etag')
  headers.set('Content-Type', 'text/html; charset=utf-8')
  return finish(new Response(shell.body, { status, headers }), true)
}
