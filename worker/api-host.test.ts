// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OPTIONAL_HOSTS } from '../src/lib/hosts'
import { allowedOrigin, decideApi, publicApiBase } from '../src/lib/apiRoutes'
import { callerIpFrom } from '../supabase/functions/api-v1/proxy'
import { handleApi, type ApiEnv } from './api'

const SECRET = 's'.repeat(40)
const on: ApiEnv = { ENABLED_HOSTS: 'api', API_PROXY_SECRET: SECRET }
const next = vi.fn(async () => new Response(JSON.stringify({ openapi: '3.1.0', servers: [] })))
const call = async (path: string, init: RequestInit = {}, env: ApiEnv = on) =>
  (await handleApi(new Request(`https://api.vireek.com${path}`, init), env, next))!

const upstream = (status = 200) => {
  const spy = vi.fn(async (_url: string, _init: RequestInit) =>
    new Response('{}', { status, headers: { 'Access-Control-Allow-Origin': '*', 'X-Request-Id': 'r1', 'Set-Cookie': 'a=1' } }))
  vi.stubGlobal('fetch', spy)
  return spy
}
afterEach(() => vi.unstubAllGlobals())

describe('api.vireek.com registry', () => {
  it('has exactly one entry and is off by default', async () => {
    expect(OPTIONAL_HOSTS.filter((h) => h.hostname === 'api.vireek.com')).toHaveLength(1)
    expect(publicApiBase(undefined)).toBeNull()
    expect(publicApiBase('app,api')).toBe('https://api.vireek.com/v1')
    expect((await call('/v1/calls', {}, {})).status).toBe(404)
  })
  it('ignores other hosts, preview and localhost', async () => {
    for (const u of ['https://vireek.com/v1/calls', 'http://localhost:8787/v1/calls', 'https://vireek.x.workers.dev/v1/calls']) {
      expect(await handleApi(new Request(u), on, next)).toBeNull()
    }
  })
})

describe('host x path x method', () => {
  const rows: [string, string, string][] = [
    ['/v1/calls', 'GET', 'proxy'], ['/v1/calls/abc', 'GET', 'proxy'], ['/v1/calls/', 'GET', 'proxy'],
    ['/v1/calls', 'OPTIONS', 'preflight'], ['/v1/calls', 'POST', 'method-not-allowed'],
    ['/v1/calls', 'HEAD', 'method-not-allowed'], ['/v1/calls', 'DELETE', 'method-not-allowed'],
    ['/', 'GET', 'index'], ['/', 'POST', 'method-not-allowed'], ['/openapi.json', 'GET', 'spec'],
    ['/robots.txt', 'GET', 'robots'], ['/favicon.ico', 'GET', 'file'], ['/sitemap.xml', 'GET', 'not-found'],
    ['/dashboard', 'GET', 'not-found'], ['/v2/calls', 'GET', 'not-found'], ['/v1/%2e%2fadmin', 'GET', 'not-found'],
  ]
  it.each(rows)('%s %s -> %s', (path, method, action) => {
    expect(decideApi(path, method).action).toBe(action)
  })
  it('never redirects, whatever the method', async () => {
    upstream()
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      for (const path of ['/', '/v1/calls', '/v1/calls/', '/login']) {
        const res = await call(path, { method })
        expect(res.status < 300 || res.status >= 400).toBe(true)
      }
    }
  })
})

describe('forwarding', () => {
  it('forwards the key and caller address, never cookies or spoofed proxy headers', async () => {
    const spy = upstream()
    await call('/v1/calls?limit=2', { headers: {
      authorization: 'Bearer vrk_live_x', cookie: 'sb=1', 'cf-connecting-ip': '203.0.113.7', 'x-vireek-client-ip': '1.1.1.1',
    } })
    const [url, init] = spy.mock.calls[0]
    const sent = init.headers as Headers
    expect(url).toMatch(/\/functions\/v1\/api-v1\/calls\?limit=2$/)
    expect(sent.get('authorization')).toBe('Bearer vrk_live_x')
    expect(sent.get('cookie')).toBeNull()
    expect(sent.get('x-vireek-client-ip')).toBe('203.0.113.7')
    expect(sent.get('x-vireek-proxy-secret')).toBe(SECRET)
  })
  it('passes 401 and 429 through with security headers', async () => {
    for (const status of [401, 429]) {
      upstream(status)
      const res = await call('/v1/calls')
      expect(res.status).toBe(status)
      expect(res.headers.get('x-request-id')).toBe('r1')
      expect(res.headers.get('set-cookie')).toBeNull()
      expect(res.headers.get('access-control-allow-origin')).toBeNull()
      expect(res.headers.get('x-robots-tag')).toContain('noindex')
    }
  })
  it('grants CORS to exact origins only', async () => {
    upstream()
    const ok = await call('/v1/calls', { headers: { origin: 'https://app.vireek.com' } })
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://app.vireek.com')
    const bad = await call('/v1/calls', { method: 'OPTIONS', headers: { origin: 'https://evil.vireek.com.example' } })
    expect(bad.headers.get('access-control-allow-origin')).toBeNull()
    expect(allowedOrigin('http://localhost:5173', 'http://localhost:5173')).toBe('http://localhost:5173')
    expect(allowedOrigin('http://evil.test', 'http://evil.test')).toBeNull()
    expect(allowedOrigin('https://a.test', '*')).toBeNull()
  })
  it('fails closed without the secret and limits floods', async () => {
    const spy = upstream()
    expect((await call('/v1/calls', {}, { ENABLED_HOSTS: 'api' })).status).toBe(503)
    const res = await call('/v1/calls', {}, { ...on, API_RATE_LIMITER: { limit: async () => ({ success: false }) } })
    expect(res.status).toBe(429)
    expect(res.headers.get('retry-after')).toBe('60')
    expect(spy).not.toHaveBeenCalled()
  })
  it('serves the spec with the branded server URL', async () => {
    const spec = (await (await call('/openapi.json')).json()) as { servers: unknown }
    expect(spec.servers).toEqual([{ url: 'https://api.vireek.com/v1' }])
  })
})

describe('callerIpFrom', () => {
  const h = (o: Record<string, string>) => new Headers(o)
  const proxied = { 'x-vireek-proxy-secret': SECRET, 'x-vireek-client-ip': '203.0.113.7', 'cf-connecting-ip': '2a06:98c0:3600::103' }
  it('trusts the forwarded address only with the right secret', () => {
    expect(callerIpFrom(h(proxied), SECRET)).toBe('203.0.113.7')
    expect(callerIpFrom(h(proxied), 'x'.repeat(40))).toBeNull()
    expect(callerIpFrom(h(proxied), undefined)).toBeNull()
  })
  it('keeps direct calls unchanged and ignores a lone forged address', () => {
    expect(callerIpFrom(h({ 'cf-connecting-ip': '198.51.100.1', 'x-vireek-client-ip': '203.0.113.7' }), SECRET)).toBe('198.51.100.1')
  })
})
