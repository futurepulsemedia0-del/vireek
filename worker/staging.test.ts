// @vitest-environment node
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import vercel from '../vercel.json'
import { createStagingWorker, rewriteStagingHtml, stagingProxyTarget, type StagingEnv } from './staging'
import { verifyAccess } from './staging-access'

const HOST = 'staging.example.test'
const SB = 'abcdefghijklmnopqrst.supabase.co'
const INDEX = readFileSync('index.html', 'utf8')

const assets: StagingEnv['ASSETS'] = {
  async fetch(request) {
    const { pathname } = new URL(request.url)
    if (pathname === '/index.html' || pathname === '/_spa.html') {
      return new Response(INDEX, { headers: { 'content-type': 'text/html' } })
    }
    if (pathname === '/site.webmanifest') return new Response('{"name":"Vireek"}')
    if (pathname === '/assets/app.js') return new Response('1', { headers: { 'content-type': 'text/javascript' } })
    return new Response('missing', { status: 404 })
  },
}
const env: StagingEnv = { ASSETS: assets, DEPLOY_ENV: 'staging', STAGING_HOSTNAME: HOST, STAGING_SUPABASE_HOST: SB }
const worker = createStagingWorker(async () => true)
const get = (path: string, method = 'GET', e: StagingEnv = env, host = HOST) =>
  worker.fetch(new Request(`https://${host}${path}`, { method }), e)

afterEach(() => vi.unstubAllGlobals())

describe('staging worker: host x path x method', () => {
  it.each([
    ['/', 'GET', 200],
    ['/', 'HEAD', 200],
    ['/', 'POST', 405],
    ['/dashboard', 'GET', 200],
    ['/dashboard', 'DELETE', 405],
    ['/assets/app.js', 'GET', 200],
    ['/assets/old.js', 'GET', 404],
    ['/robots.txt', 'GET', 200],
    ['/sitemap.xml', 'GET', 404],
    ['/.well-known/apple-app-site-association', 'GET', 404],
    ['/.well-known/assetlinks.json', 'GET', 404],
  ])('%s %s -> %i, always noindex', async (path, method, status) => {
    const res = await get(path, method)
    expect(res.status).toBe(status)
    expect(res.headers.get('x-robots-tag')).toContain('noindex')
  })

  it.each(['vireek.com', 'app.vireek.com', 'vireek-staging.acme.workers.dev', 'localhost'])('refuses host %s', async (host) => {
    expect((await get('/', 'GET', env, host)).status).toBe(404)
  })

  it('fails closed without configuration, on the production project, or without Access', async () => {
    expect((await get('/', 'GET', { ...env, DEPLOY_ENV: undefined })).status).toBe(503)
    expect((await get('/', 'GET', { ...env, STAGING_SUPABASE_HOST: 'tagpfcwwxnmsmjneciqh.supabase.co' })).status).toBe(503)
    const locked = createStagingWorker()
    expect((await locked.fetch(new Request(`https://${HOST}/`), env)).status).toBe(403)
  })

  it('sends every vercel.json rewrite to the staging project', async () => {
    const seen: Request[] = []
    vi.stubGlobal('fetch', async (r: Request) => (seen.push(r), new Response('{}')))
    const sources = vercel.rewrites
      .filter((r) => r.destination.startsWith('http') && !r.source.startsWith('/sitemap'))
      .map((r) => r.source.replace(':path*', 'v1/x'))
    for (const source of sources) {
      await worker.fetch(
        new Request(`https://${HOST}${source}`, {
          headers: { 'cf-access-jwt-assertion': 't', cookie: 'CF_Authorization=t; a=1' },
        }),
        env,
      )
    }
    expect(seen).toHaveLength(sources.length)
    for (const r of seen) {
      expect(new URL(r.url).hostname).toBe(SB)
      expect(r.headers.get('cf-access-jwt-assertion')).toBeNull()
      expect(r.headers.get('cookie')).not.toContain('CF_')
    }
    expect(stagingProxyTarget(new URL(`https://${HOST}/badge-api/a/b?q=1`), SB)).toBe(`https://${SB}/functions/v1/trust-badge/a/b?q=1`)
  })

  it('rewrites CSP and HSTS and leaves no production endpoint behind', async () => {
    const res = await get('/')
    const csp = res.headers.get('content-security-policy') ?? ''
    expect(csp).toContain(`https://${SB}`)
    expect(csp).toContain(`wss://${SB}`)
    expect(csp).not.toMatch(/tagpfcww|vireek\.com|\s\*(\s|;|$)/)
    expect(res.headers.get('strict-transport-security')).toBe('max-age=31536000')
  })

  it('sets staging metadata without touching inline scripts', () => {
    const out = rewriteStagingHtml(INDEX, `https://${HOST}`, '/')
    expect(out).toContain('<title>[Staging] ')
    expect(out).toContain(`<link rel="canonical" href="https://${HOST}/">`)
    expect(out).toContain('content="noindex, nofollow"')
    expect(out).not.toContain('content="index, follow"')
    expect(out).not.toContain('https://vireek.com')
    const inline = (html: string) => html.match(/<script\b(?![^>]*ld\+json)[^>]*>[\s\S]*?<\/script>/gi)
    expect(inline(out)).toEqual(inline(INDEX))
  })

  it('renames the installed app', async () => {
    expect(await (await get('/site.webmanifest')).json()).toMatchObject({ name: 'Vireek (Staging)' })
  })
})

describe('Cloudflare Access token', () => {
  const config = { teamDomain: 'team.cloudflareaccess.com', audience: 'aud-1' }
  const encode = (value: string | ArrayBuffer) => Buffer.from(value as ArrayBuffer).toString('base64url')

  async function signed(claims: object) {
    const pair = await crypto.subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      true,
      ['sign', 'verify'],
    )
    const head = encode(Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'k1' })))
    const body = encode(Buffer.from(JSON.stringify(claims)))
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${head}.${body}`))
    const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' }
    const request = new Request('https://x', { headers: { 'cf-access-jwt-assertion': `${head}.${body}.${encode(sig)}` } })
    return { request, keys: async () => [jwk] }
  }
  const good = { iss: 'https://team.cloudflareaccess.com', aud: ['aud-1'], exp: Date.now() / 1000 + 300 }

  it('accepts a valid token and rejects wrong audience, issuer, expiry and signature', async () => {
    const valid = await signed(good)
    expect(await verifyAccess(valid.request, config, valid.keys)).toBe(true)
    for (const bad of [{ aud: ['other'] }, { iss: 'https://evil.cloudflareaccess.com' }, { exp: 1 }]) {
      const t = await signed({ ...good, ...bad })
      expect(await verifyAccess(t.request, config, t.keys)).toBe(false)
    }
    const other = await signed(good)
    expect(await verifyAccess(valid.request, config, other.keys)).toBe(false)
    expect(await verifyAccess(new Request('https://x'), config, valid.keys)).toBe(false)
  })
})
