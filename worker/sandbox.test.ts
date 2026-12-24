// @vitest-environment node
import { describe, expect, it } from 'vitest'
import worker from './index'

const env = (hosts?: string) => ({
  ENABLED_HOSTS: hosts,
  ASSETS: {
    async fetch(req: Request) {
      const path = new URL(req.url).pathname
      if (path === '/sandbox/index.html') {
        return new Response('<link rel="canonical" href="https://vireek.com/sandbox">', { headers: { 'Content-Type': 'text/html' } })
      }
      if (path === '/sitemap.xml') return new Response('<urlset><url><loc>https://vireek.com/sandbox</loc></url></urlset>')
      if (path === '/favicon.svg') return new Response('default-icon')
      return new Response('nf', { status: 404 })
    },
  },
})
const call = (url: string, hosts?: string) => worker.fetch(new Request(url), env(hosts))

describe('worker: sandbox host', () => {
  it('redirects the old path with 302 and no-store', async () => {
    const res = await call('https://vireek.com/sandbox', 'sandbox')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('https://sandbox.vireek.com')
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
  it('serves the page at the root with CSP, indexable, new canonical', async () => {
    const res = await call('https://sandbox.vireek.com/', 'sandbox')
    expect(await res.text()).toContain('href="https://sandbox.vireek.com"')
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'")
    expect(res.headers.get('x-robots-tag')).toBeNull()
  })
  it('falls back to the default icon when no product icon is built', async () => {
    expect(await (await call('https://sandbox.vireek.com/favicon.svg', 'sandbox')).text()).toBe('default-icon')
  })
  it('cleans the apex sitemap, also with other hosts on', async () => {
    for (const hosts of ['sandbox', 'sandbox,partners,trust']) {
      expect(await (await call('https://vireek.com/sitemap.xml', hosts)).text()).not.toContain('sandbox')
    }
    expect(await (await call('https://vireek.com/sitemap.xml')).text()).toContain('sandbox')
  })
})
