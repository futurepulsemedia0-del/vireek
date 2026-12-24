// @vitest-environment node
import { describe, expect, it } from 'vitest'
import worker from './index'
import { ACCOUNTS_HOST, APP_HOST } from '../src/lib/hosts'

const assets = { fetch: async () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }) }
const call = (url: string, hosts = 'app,accounts', init: RequestInit = {}, status?: string) =>
  worker.fetch(new Request(url, init), { ASSETS: assets, ENABLED_HOSTS: hosts, ACCOUNTS_REDIRECT_STATUS: status })
const base = `https://${ACCOUNTS_HOST}`
const to = `https://${APP_HOST}/dashboard/account`

describe('accounts.vireek.com alias', () => {
  it.each([
    ['/', ''],
    ['/account', ''],
    ['/dashboard/account/', ''],
    ['/?tab=a%20b&tab=2', '?tab=a%20b&tab=2'],
    ['/?next=https://evil.example', '?next=https://evil.example'],
  ])('redirects %s', async (from, query) => {
    const res = await call(`${base}${from}`)
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(`${to}${query}`)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('strict-transport-security')).toContain('includeSubDomains')
  })

  it.each(['/nope', '/login', '/dashboard/account/x', '//evil.example', '/partners', '/.well-known/assetlinks.json'])(
    'answers 404 for %s',
    async (path) => {
      const res = await call(`${base}${path}`, 'app,accounts,partners')
      expect(res.status).toBe(404)
      expect(res.headers.get('location')).toBeNull()
    },
  )

  it('refuses writes and uses 301 only when asked', async () => {
    expect((await call(`${base}/`, undefined, { method: 'POST' })).status).toBe(404)
    expect((await call(`${base}/`, undefined, {}, '301')).status).toBe(301)
  })

  it('stays off by default and never points at an inactive app host', async () => {
    expect((await call(`${base}/`, '')).status).toBe(200)
    expect((await call(`${base}/`, 'accounts')).status).toBe(404)
  })

  it('does not loop', async () => {
    const res = await call(to)
    expect(res.headers.get('location')).toBeNull()
    expect(res.status).toBe(200)
  })
})
