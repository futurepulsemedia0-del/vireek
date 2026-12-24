// @vitest-environment node
import { describe, expect, it } from 'vitest'
import worker from './index'

const HTML = '<link rel="canonical" href="https://vireek.com/partners">'
const seen: string[] = []
const env = (hosts?: string) => ({
  ENABLED_HOSTS: hosts,
  ASSETS: {
    async fetch(req: Request) {
      const path = new URL(req.url).pathname
      seen.push(path)
      if (path === '/partners/index.html' || path === '/_spa.html') {
        return new Response(HTML, { headers: { 'Content-Type': 'text/html' } })
      }
      if (path === '/sitemap.xml') {
        return new Response('<urlset><url><loc>https://vireek.com/affiliate</loc></url></urlset>')
      }
      return new Response('nf', { status: 404 })
    },
  },
})
const call = (url: string, hosts?: string, method = 'GET') => worker.fetch(new Request(url, { method }), env(hosts))

describe('worker: partners host', () => {
  it('is inert while off', async () => {
    const res = await call('https://vireek.com/partners')
    expect(res.status).toBe(200)
    expect(res.headers.get('location')).toBeNull()
  })
  it('redirects with 302, no-store and security headers', async () => {
    const res = await call('https://vireek.com/partners?a=1', 'partners')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('https://partners.vireek.com/?a=1')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('strict-transport-security')).toBeTruthy()
  })
  it('serves the prerendered page at the root with its new canonical, indexable', async () => {
    const res = await call('https://partners.vireek.com/', 'partners')
    expect(await res.text()).toContain('href="https://partners.vireek.com"')
    expect(res.headers.get('x-robots-tag')).toBeNull()
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'")
  })
  it('marks the portal noindex', async () => {
    const res = await call('https://partners.vireek.com/partner-portal', 'partners')
    expect(res.status).toBe(200)
    expect(res.headers.get('x-robots-tag')).toContain('noindex')
  })
  it('refuses writes', async () => {
    expect((await call('https://partners.vireek.com/partner-portal', 'partners', 'POST')).status).toBe(404)
  })
  it('cleans the apex sitemap, also together with the trust host', async () => {
    for (const hosts of ['partners', 'partners,trust']) {
      expect(await (await call('https://vireek.com/sitemap.xml', hosts)).text()).not.toContain('affiliate')
    }
  })
})
