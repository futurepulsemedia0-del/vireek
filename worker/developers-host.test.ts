// @vitest-environment node
import { describe, expect, it } from 'vitest'
import worker from './index'
import { DEVELOPERS_HOST, decideHost, parseEnabledHosts } from '../src/lib/hosts'
import { PLATFORM_HOST } from '../src/lib/platformHost'

const assets = { fetch: async () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }) }
const call = (url: string, hosts = 'platform,developers', init: RequestInit = {}, status?: string) =>
  worker.fetch(new Request(url, init), { ASSETS: assets, ENABLED_HOSTS: hosts, DEVELOPERS_REDIRECT_STATUS: status })
const base = `https://${DEVELOPERS_HOST}`
const to = `https://${PLATFORM_HOST}`

describe('developers.vireek.com alias', () => {
  it.each([
    ['/', '/'],
    ['/developers', '/'],
    ['/developers/', '/'],
    ['/developers/api-reference', '/developers/api-reference'],
    ['/docs/a/b/c', '/docs/a/b/c'],
    ['/docs/?q=a%20b&q=2', '/docs?q=a%20b&q=2'],
    ['/nope?x=1', '/nope?x=1'],
    ['/partners', '/partners'],
    ['/sandbox', '/sandbox'],
  ])('redirects %s', async (from, path) => {
    const res = await call(`${base}${from}`, 'platform,developers,partners,sandbox')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(`${to}${path}`)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('strict-transport-security')).toContain('includeSubDomains')
  })

  it('cannot be pointed at another origin', async () => {
    for (const p of ['//evil.example', '/\\evil.example', '/%2F%2Fevil.example', '/?next=https://evil.example', '/@evil.example']) {
      const location = (await call(`${base}${p}`)).headers.get('location')!
      expect(new URL(location).origin).toBe(to)
    }
  })

  it('uses 301 only when asked, with a bounded cache', async () => {
    const res = await call(`${base}/fonts/x.woff2`, undefined, {}, '301')
    expect(res.status).toBe(301)
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600')
  })

  it('keeps HEAD, refuses writes and foreign .well-known files', async () => {
    expect((await call(`${base}/docs`, undefined, { method: 'HEAD' })).status).toBe(302)
    expect((await call(`${base}/docs`, undefined, { method: 'POST' })).status).toBe(404)
    expect((await call(`${base}/.well-known/assetlinks.json`)).status).toBe(404)
    expect((await call(`${base}/.well-known/security.txt`)).status).toBe(302)
  })

  it('stays off by default and never redirects to an inactive destination', async () => {
    expect((await call(`${base}/docs`, '')).status).toBe(200)
    expect((await call(`${base}/docs`, 'platform')).status).toBe(200)
    const res = await call(`${base}/docs`, 'developers')
    expect(res.status).toBe(404)
    expect(res.headers.get('location')).toBeNull()
  })

  it('leaves other hosts alone and does not loop', async () => {
    const on = parseEnabledHosts('platform,developers')
    for (const origin of ['https://vireek.com', to]) {
      expect(decideHost(new URL(`${origin}/docs`), 'GET', on).action).not.toBe('alias')
    }
    for (const start of ['/', '/developers/cli', '/nope']) {
      let url = `${base}${start}`
      let res = await call(url)
      for (let hops = 0; res.headers.has('location'); hops++) {
        expect(hops).toBeLessThan(3)
        url = new URL(res.headers.get('location')!, url).href
        expect(new URL(url).hostname).not.toBe(DEVELOPERS_HOST)
        res = await call(url)
      }
    }
  })
})
