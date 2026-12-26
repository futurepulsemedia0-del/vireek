// @vitest-environment node
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index';
import { readAccessConfig, resetAccessCache, verifyAccess } from './access';
import { consoleCsp, isConsoleBundlePath } from './one';

const TEAM = 'vireek.cloudflareaccess.com';
const AUD = 'a'.repeat(64);
const VARS = { ONE_ACCESS_TEAM_DOMAIN: TEAM, ONE_ACCESS_AUD: AUD };
let pair: CryptoKeyPair;
let jwk: JsonWebKey & { kid: string };

const b64 = (v: ArrayBuffer | string) => Buffer.from(v as ArrayBuffer).toString('base64url');

async function sign(claims: Record<string, unknown> = {}, header: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: 'RS256', kid: 'k1', ...header }));
  const body = b64(JSON.stringify({ iss: `https://${TEAM}`, aud: [AUD], exp: now + 600, ...claims }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64(sig)}`;
}

beforeAll(async () => {
  pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
  jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' };
});

const files: Record<string, string> = {
  '/index.html': 'home',
  '/_spa.html': 'shell',
  '/_one/one.html': '<div id="root">console</div>',
  '/_one/routes.json': JSON.stringify({ paths: ['/', '/login', '/abuse', '/customers'] }),
  '/_one/assets/app.js': 'js',
  '/brand/products/one/favicon.svg': '<svg/>',
};
const assets = {
  async fetch(req: Request) {
    const { pathname } = new URL(req.url);
    return pathname in files ? new Response(files[pathname]) : new Response('nf', { status: 404 });
  },
};

beforeEach(() => {
  resetAccessCache();
  vi.stubGlobal('fetch', vi.fn(async (input: unknown) =>
    String(input).includes('/cdn-cgi/access/certs') ? Response.json({ keys: [jwk] }) : new Response('upstream')));
});
afterEach(() => vi.unstubAllGlobals());

async function call(url: string, { method = 'GET', hosts = 'one', token, vars = VARS }: { method?: string; hosts?: string; token?: string | null; vars?: Partial<typeof VARS> } = {}) {
  const jwt = token === undefined ? await sign() : token;
  return worker.fetch(new Request(url, { method, headers: jwt ? { 'Cf-Access-Jwt-Assertion': jwt } : {} }), {
    ASSETS: assets,
    ENABLED_HOSTS: hosts,
    ...vars,
  });
}
const ONE = 'https://one.vireek.com';

describe('Cloudflare Access verification', () => {
  const req = (t: string | null) => new Request(ONE, { headers: t ? { 'Cf-Access-Jwt-Assertion': t } : {} });
  const load = async () => ({ keys: [jwk] });

  it('accepts only a valid token', async () => {
    expect(await verifyAccess(req(await sign()), VARS, load)).toBe('ok');
  });

  it('rejects expired, foreign, unsigned and tampered tokens', async () => {
    const good = await sign();
    const [h, , s] = good.split('.');
    const forged = `${h}.${b64(JSON.stringify({ iss: `https://${TEAM}`, aud: AUD, exp: 9999999999 }))}.${s}`;
    for (const t of [
      null,
      'junk',
      forged,
      await sign({ exp: 1 }),
      await sign({ aud: ['other'] }),
      await sign({ iss: 'https://evil.cloudflareaccess.com' }),
      await sign({ nbf: 9999999999 }),
      await sign({}, { alg: 'none' }),
      await sign({}, { kid: 'unknown' }),
    ]) {
      resetAccessCache();
      expect(await verifyAccess(req(t), VARS, load)).toBe('denied');
    }
  });

  it('is not configured for a missing or non-Cloudflare team domain', async () => {
    expect(readAccessConfig({})).toBeNull();
    expect(readAccessConfig({ ONE_ACCESS_TEAM_DOMAIN: 'evil.example.com', ONE_ACCESS_AUD: AUD })).toBeNull();
    expect(await verifyAccess(req(await sign()), {}, load)).toBe('not-configured');
  });

  it('does not refetch certificates for every unknown key id', async () => {
    const counting = vi.fn(load);
    const t = await sign({}, { kid: 'nope' });
    await verifyAccess(req(t), VARS, counting);
    await verifyAccess(req(t), VARS, counting);
    expect(counting).toHaveBeenCalledTimes(1);
  });
});

describe('one.vireek.com matrix', () => {
  it('fails closed without Access configuration or token', async () => {
    expect((await call(`${ONE}/`, { vars: {} })).status).toBe(503);
    expect((await call(`${ONE}/`, { token: null })).status).toBe(403);
    expect((await call(`${ONE}/_one/assets/app.js`, { token: null })).status).toBe(403);
  });

  it('serves the shell for known routes with private headers, and a real 404 otherwise', async () => {
    const ok = await call(`${ONE}/abuse`);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain('console');
    expect(ok.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(ok.headers.get('cache-control')).toBe('no-store');
    expect(ok.headers.get('content-security-policy')).toContain("frame-src 'none'");
    expect(ok.headers.get('content-security-policy')).not.toContain('stripe');
    expect((await call(`${ONE}/nope`)).status).toBe(404);
    expect((await call(`${ONE}/customers/`)).status).toBe(200);
  });

  it('redirects legacy and customer paths with 302 and keeps the query', async () => {
    const cases: [string, string][] = [
      [`${ONE}/staff/abuse?x=1`, `${ONE}/abuse?x=1`],
      [`${ONE}/dashboard/hiring`, `${ONE}/hiring`],
      [`${ONE}/dashboard/leads?a=2`, 'https://vireek.com/dashboard/leads?a=2'],
      ['https://vireek.com/staff/customers?q=a%20b', `${ONE}/customers?q=a%20b`],
      ['https://www.vireek.com/staff', `${ONE}/`],
      ['https://app.vireek.com/staff/abuse', `${ONE}/abuse`],
      ['https://vireek.com/dashboard/hiring', `${ONE}/hiring`],
    ];
    for (const [from, to] of cases) {
      const r = await call(from);
      expect([r.status, r.headers.get('location')]).toEqual([302, to]);
    }
    expect((await call(`${ONE}/dashboard/leads`, { hosts: 'one,app' })).headers.get('location')).toBe('https://app.vireek.com/dashboard/leads');
  });

  it('never loops and never produces a protocol-relative location', async () => {
    for (const start of ['https://vireek.com/staff//evil.com', `${ONE}/staff/staff/x`, 'https://vireek.com/staff/%2F%2Fevil.com']) {
      let url = start;
      let hops = 0;
      for (; hops < 5; hops++) {
        const r = await call(url);
        if (r.status !== 302) break;
        url = r.headers.get('location')!;
        expect(new URL(url).hostname).toBe('one.vireek.com');
      }
      expect(hops).toBeLessThan(4);
    }
  });

  it('never redirects writes, well-known files or preview hosts', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
      expect((await call(`${ONE}/abuse`, { method })).status).toBe(404);
      expect((await call('https://vireek.com/staff/abuse', { method })).status).toBe(405);
    }
    expect((await call(`${ONE}/.well-known/assetlinks.json`)).status).toBe(404);
    expect((await call(`${ONE}/sitemap.xml`)).status).toBe(404);
    expect((await call(`${ONE}/sw.js`)).status).toBe(404);
    expect((await call('http://localhost:8787/staff/abuse')).status).not.toBe(302);
    expect((await call('https://x.workers.dev/staff/abuse')).status).not.toBe(302);
  });

  it('serves the product icon and immutable private assets', async () => {
    expect(await (await call(`${ONE}/favicon.svg`)).text()).toBe('<svg/>');
    // An ordinary route must still get the shell, not an asset of the same name.
    expect(await (await call(`${ONE}/abuse`)).text()).toContain('console');
    expect((await call(`${ONE}/_one/assets/app.js`)).headers.get('cache-control')).toContain('private');
  });

  it('never exposes the console bundle on other hosts, however the path is spelled', async () => {
    for (const host of ['vireek.com', 'app.vireek.com', 'x.workers.dev', 'one.vireek.com.evil.io']) {
      for (const p of ['/_one/one.html', '/_one/assets/app.js', '//_one/assets/app.js', '/%5Fone/assets/app.js', '/_ONE/one.html', '/a/../_one/one.html']) {
        for (const hosts of ['one', '']) {
          const r = await call(`https://${host}${p}`, { hosts });
          expect([host, p, r.status === 404 || r.status === 301 || r.status === 302]).toEqual([host, p, true]);
          expect(await r.text()).not.toContain('console');
        }
      }
    }
    expect(isConsoleBundlePath('/%E0%A4%A')).toBe(true);
    expect(isConsoleBundlePath('/_onetime')).toBe(false);
  });

  it('changes nothing while "one" is off', async () => {
    const r = await call('https://vireek.com/staff/abuse', { hosts: '' });
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('shell');
    expect((await call(`${ONE}/abuse`, { hosts: '', token: null, vars: {} })).status).toBe(200);
  });

  it('tightens but never widens the site CSP', () => {
    const csp = consoleCsp("default-src 'self'; script-src 'self' 'unsafe-eval' https://js.stripe.com 'sha256-abc='; connect-src 'self' https://x.supabase.co https://evil.com");
    expect(csp).toContain("script-src 'self' 'sha256-abc='");
    expect(csp).toContain("connect-src 'self' https://x.supabase.co;");
  });
});
