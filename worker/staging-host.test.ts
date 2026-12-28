// @vitest-environment node
// staging.vireek.com: Host x Path x Method for both Workers.
import { describe, expect, it } from 'vitest'
import { OPTIONAL_HOSTS, STAGING_SUBDOMAIN_HOST, decideHost, parseEnabledHosts } from '../src/lib/hosts'
import production from './index'
import { createStagingWorker, type StagingEnv } from './staging'

const SB = 'abcdefghijklmnopqrst.supabase.co'
const ASSETS: StagingEnv['ASSETS'] = {
  async fetch() {
    return new Response('<html><head><title>Vireek</title></head></html>', { headers: { 'content-type': 'text/html' } })
  },
}
const env: StagingEnv = {
  ASSETS,
  DEPLOY_ENV: 'staging',
  STAGING_HOSTNAME: STAGING_SUBDOMAIN_HOST,
  STAGING_SUPABASE_HOST: SB,
  ENABLED_HOSTS: 'staging',
}
const request = (path: string, method = 'GET') => new Request(`https://${STAGING_SUBDOMAIN_HOST}${path}`, { method })
const paths = ['/', '/dashboard', '/robots.txt', '/sitemap.xml', '/badge-api/x', '/lp/x', '/favicon.svg', '/hooks/x']
const methods = ['GET', 'HEAD', 'POST', 'OPTIONS']
const matrix = paths.flatMap((path) => methods.map((method) => [method, path] as const))

describe('staging.vireek.com', () => {
  it('has exactly one registry entry, and it is noindex', () => {
    expect(OPTIONAL_HOSTS.filter((h) => h.hostname === STAGING_SUBDOMAIN_HOST)).toEqual([
      { id: 'staging', hostname: 'staging.vireek.com', noindex: true },
    ])
    const url = new URL(`https://${STAGING_SUBDOMAIN_HOST}/`)
    expect(decideHost(url, 'GET', parseEnabledHosts('staging'))).toEqual({ action: 'not-found' })
  })

  it.each(matrix)('production Worker refuses %s %s, even with the flag on', async (method, path) => {
    for (const ENABLED_HOSTS of [undefined, 'staging,app,sites,files,cdn,mcp,hooks']) {
      const res = await production.fetch(request(path, method), { ASSETS, ENABLED_HOSTS })
      expect(res.status).toBe(404)
      expect(res.headers.get('x-robots-tag')).toContain('noindex')
      expect(await res.text()).not.toContain('<title>')
    }
  })

  it.each(matrix)('staging Worker answers %s %s with 403 without Access', async (method, path) => {
    const res = await createStagingWorker().fetch(request(path, method), env)
    expect(res.status).toBe(403)
  })

  it('stays off until ENABLED_HOSTS lists "staging"', async () => {
    const worker = createStagingWorker(async () => true)
    for (const ENABLED_HOSTS of [undefined, '', 'app']) {
      expect((await worker.fetch(request('/'), { ...env, ENABLED_HOSTS })).status).toBe(503)
    }
  })

  it('serves the app after Access and the flag', async () => {
    const res = await createStagingWorker(async () => true).fetch(request('/'), env)
    expect(res.status).toBe(200)
    expect(res.headers.get('x-robots-tag')).toContain('noindex')
    expect(await res.text()).toContain('<title>[Staging] ')
  })
})
