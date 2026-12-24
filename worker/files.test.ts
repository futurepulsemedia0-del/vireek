// worker/files.test.ts — Host x Path x Method matrix through the real Worker entry point.
// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker from './index'

const assets = { fetch: vi.fn(async () => new Response('asset', { status: 200 })) }
const on = { ASSETS: assets, ENABLED_HOSTS: 'files' }
const OBJ = 'https://files.vireek.com/storage/v1/object/sign/docs/u/a.pdf?token=t'
let upstream: ReturnType<typeof vi.fn>

const reply = (type: string, status = 200, extra: Record<string, string> = {}) =>
  new Response('body', { status, headers: { 'content-type': type, 'set-cookie': 'a=1', ...extra } })
const call = (url: string, init?: RequestInit, env: object = on) => worker.fetch(new Request(url, init), env as never)

beforeEach(() => {
  upstream = vi.fn(async () => reply('application/pdf'))
  vi.stubGlobal('fetch', upstream)
})
afterEach(() => vi.unstubAllGlobals())

describe('files.vireek.com objects', () => {
  it('proxies to Supabase without credentials and drops unknown query and Set-Cookie', async () => {
    const res = await call(`${OBJ}&evil=1`, { headers: { authorization: 'Bearer x', cookie: 'c=1', range: 'bytes=0-1' } })
    const sent = upstream.mock.calls[0][0] as Request
    expect(sent.url).toMatch(/^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/sign\/docs\/u\/a\.pdf\?token=t$/)
    expect(sent.headers.get('authorization')).toBeNull()
    expect(sent.headers.get('cookie')).toBeNull()
    expect(sent.headers.get('range')).toBe('bytes=0-1')
    expect(res.status).toBe(200)
    expect(res.headers.get('set-cookie')).toBeNull()
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    expect(res.headers.get('content-security-policy')).not.toContain('sandbox')
  })

  it.each(['text/html', 'image/svg+xml', 'application/xhtml+xml', 'text/javascript', ''])(
    'never renders active content inline: "%s"',
    async (type) => {
      upstream.mockResolvedValueOnce(reply(type))
      const res = await call(OBJ)
      expect(res.headers.get('content-disposition')).toBe('attachment')
      expect(res.headers.get('content-security-policy')).toContain('sandbox')
      expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    },
  )

  it('keeps the upstream download filename', async () => {
    upstream.mockResolvedValueOnce(reply('text/csv', 200, { 'content-disposition': 'attachment; filename="r.csv"' }))
    expect((await call(OBJ)).headers.get('content-disposition')).toBe('attachment; filename="r.csv"')
  })

  it('answers CORS only for exact app origins', async () => {
    const ok = await call(OBJ, { headers: { origin: 'https://app.vireek.com' } })
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://app.vireek.com')
    const bad = await call(OBJ, { headers: { origin: 'https://evil.vireek.com' } })
    expect(bad.headers.get('access-control-allow-origin')).toBeNull()
    expect((await call(OBJ, { method: 'OPTIONS', headers: { origin: 'https://vireek.com' } })).status).toBe(204)
    expect((await call(OBJ, { method: 'OPTIONS', headers: { origin: 'https://evil.test' } })).status).toBe(403)
  })

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('refuses %s without calling Supabase', async (method) => {
    expect((await call(OBJ, { method })).status).toBe(405)
    expect(upstream).not.toHaveBeenCalled()
  })

  it.each([
    '/storage/v1/object/sign/docs/a.pdf',
    '/storage/v1/object/list/docs',
    '/storage/v1/object/sign/docs/%2e%2e/%2e%2e/%2e%2e/bucket?token=t',
    '/storage/v1/object/sign/docs/a%2Fb?token=t',
  ])('404 without calling Supabase: %s', async (path) => {
    expect((await call(`https://files.vireek.com${path}`)).status).toBe(404)
    expect(upstream).not.toHaveBeenCalled()
  })

  it.each([[400, 404], [403, 404], [404, 404], [500, 502], [302, 502], [429, 429]])(
    'maps upstream %i to %i without its body',
    async (from, to) => {
      upstream.mockResolvedValueOnce(reply('application/json', from))
      const res = await call(OBJ)
      expect(res.status).toBe(to)
      expect(await res.text()).not.toBe('body')
    },
  )

  it('rate limits when the binding exists and stays up if the limiter fails', async () => {
    const limited = { ...on, FILES_RATE_LIMIT: { limit: async () => ({ success: false }) } }
    expect((await call(OBJ, undefined, limited)).status).toBe(429)
    const broken = { ...on, FILES_RATE_LIMIT: { limit: async () => { throw new Error('down') } } }
    expect((await call(OBJ, undefined, broken)).status).toBe(200)
  })

  it('returns no body for HEAD', async () => {
    expect(await (await call(OBJ, { method: 'HEAD' })).text()).toBe('')
  })
})

describe('files.vireek.com non-object paths and other hosts', () => {
  it('redirects the root to the public site without the query', async () => {
    const res = await call('https://files.vireek.com/?x=1')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('https://vireek.com/')
  })

  it.each([['/robots.txt', 200], ['/favicon.svg', 200], ['/sitemap.xml', 404], ['/dashboard', 404], ['/login', 404]])(
    'GET %s -> %i with noindex',
    async (path, status) => {
      const res = await call(`https://files.vireek.com${path}`)
      expect(res.status).toBe(status)
      expect(res.headers.get('x-robots-tag')).toContain('noindex')
    },
  )

  it.each([
    [OBJ, { ASSETS: assets }],
    [OBJ.replace('files.', ''), on],
    [OBJ.replace('files.vireek.com', 'localhost'), on],
    [OBJ.replace('files.vireek.com', 'preview.pages.dev'), on],
  ])('never proxies when switched off or on another host: %s', async (url, env) => {
    await call(url, undefined, env)
    expect(upstream).not.toHaveBeenCalled()
  })
})
