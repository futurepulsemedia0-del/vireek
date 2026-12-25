// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import worker from './index'
import { rewriteShell } from './sites-head'

const shell = '<!doctype html><html><head><title>Product</title><meta name="description" content="p"><link rel="canonical" href="https://vireek.com/"><link rel="manifest" href="/site.webmanifest"><meta property="og:url" content="https://vireek.com/"><script type="application/ld+json">{"name":"Vireek"}</script></head><body></body></html>'
const env = (extra: Record<string, string> = {}) => ({
  ENABLED_HOSTS: 'sites',
  SITES_HOST: 'vireek.app',
  ASSETS: {
    fetch: async (r: Request) => {
      const path = new URL(r.url).pathname
      if (path === '/_spa.html') return new Response(shell, { headers: { 'Content-Type': 'text/html' } })
      if (path.startsWith('/assets/')) return new Response('js')
      return new Response('nf', { status: 404 })
    },
  },
  ...extra,
})
const get = (url: string, e = env(), method = 'GET') => worker.fetch(new Request(url, { method }), e)

afterEach(() => vi.unstubAllGlobals())

describe('customer-page domain in the Worker', () => {
  it('redirects the old address without caching, and permanently only on request', async () => {
    const res = await get('https://vireek.com/lp/acme?utm_source=x')
    expect(res.status).toBe(302)
    expect(res.headers.get('Location')).toBe('https://vireek.app/lp/acme?utm_source=x')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const permanent = await get('https://vireek.com/lp/acme', env({ SITES_REDIRECT_STATUS: '301' }))
    expect(permanent.status).toBe(301)
  })
  it('sends one hop from www', async () => {
    expect((await get('https://www.vireek.com/lp/acme')).headers.get('Location')).toBe('https://vireek.app/lp/acme')
  })
  it('serves a page with its own SEO and a strict policy, and no cookie', async () => {
    const res = await get('https://vireek.app/lp/acme')
    const html = await res.text()
    expect(res.status).toBe(200)
    expect(html).toContain('<link rel="canonical" href="https://vireek.app/lp/acme">')
    expect(html).toContain('<meta name="vireek-sites-host" content="vireek.app">')
    expect(html).not.toContain('vireek.com/')
    expect(html).not.toContain('site.webmanifest')
    const csp = res.headers.get('Content-Security-Policy')!
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).not.toContain('unsafe-eval')
    expect(csp).toContain('sha256-')
    expect(res.headers.get('Set-Cookie')).toBeNull()
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })
  it('escapes customer text and answers 404 for an unpublished page', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      const slug = JSON.parse(init.body as string).p_slug
      return Response.json(slug === 'evil' ? [{ headline: '"><script>x</script>$&', business_name: 'A & B' }] : [])
    }))
    const e = env({ SITES_SUPABASE_ANON_KEY: 'sb_publishable_test' })
    const html = await (await get('https://vireek.app/lp/evil', e)).text()
    expect(html).not.toContain('<script>x')
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;$&amp;')
    const missing = await get('https://vireek.app/lp/gone', e)
    expect(missing.status).toBe(404)
    expect(missing.headers.get('X-Robots-Tag')).toContain('noindex')
  })
  it('titles a booking page from the columns get_business_for_booking returns', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([{ business_name: 'Acme Air', booking_enabled: true }])))
    const html = await (await get('https://vireek.app/book/acme-air', env({ SITES_SUPABASE_ANON_KEY: 'k' }))).text()
    expect(html).toContain('<title>Book an appointment with Acme Air</title>')
    expect(html).toContain('content="index, follow"')
  })
  it('stays 200 when the backend is down', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down') }))
    expect((await get('https://vireek.app/book/down-test', env({ SITES_SUPABASE_ANON_KEY: 'k' }))).status).toBe(200)
  })
  it('has its own robots and sitemap, refuses writes, and answers HEAD without a body', async () => {
    expect(await (await get('https://vireek.app/robots.txt')).text()).toContain('https://vireek.app/sitemap.xml')
    expect(await (await get('https://vireek.app/sitemap.xml')).text()).toContain('<loc>https://vireek.app/</loc>')
    expect((await get('https://vireek.app/oauth/token', env(), 'POST')).status).toBe(404)
    const head = await get('https://vireek.app/lp/acme', env(), 'HEAD')
    expect(await head.text()).toBe('')
  })
  it('does not serve the product on the domain while switched off', async () => {
    expect((await get('https://vireek.app/login', env({ ENABLED_HOSTS: '' }))).status).toBe(404)
  })
  it('keeps "$&" literal in the head', () => {
    expect(rewriteShell('<head></head>', { title: '$& $1', description: '', canonical: 'https://a.co/', siteName: '', noindex: false }, 'a.co')).toContain('<title>$&amp; $1</title>')
  })
})
