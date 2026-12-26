// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index';

const assets = {
  async fetch(req: Request) {
    const { pathname } = new URL(req.url);
    if (pathname === '/index.html') return new Response('home', { status: 200 });
    if (pathname === '/_spa.html') {
      return new Response(
        '<head><title>Marketing</title><meta name="description" content="m"><link rel="canonical" href="x"><script type="application/ld+json">{}</script></head>shell',
        { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
      );
    }
    return new Response('nf', { status: 404 });
  },
};

const call = (url: string, method = 'GET', ENABLED_HOSTS?: string, APP_REDIRECT?: string, cookie?: string) =>
  worker.fetch(new Request(url, { method, headers: cookie ? { cookie } : {} }), { ASSETS: assets, ENABLED_HOSTS, APP_REDIRECT });

const snapshot = async (r: Response) => ({ status: r.status, headers: [...r.headers].sort(), body: await r.text() });

beforeEach(() => vi.stubGlobal('fetch', vi.fn(async () => new Response('upstream'))));
afterEach(() => vi.unstubAllGlobals());

describe('default (no ENABLED_HOSTS)', () => {
  it('treats app.vireek.com exactly like the apex for every path and method', async () => {
    for (const path of ['/', '/pricing', '/dashboard', '/oauth/token', '/robots.txt']) {
      for (const method of ['GET', 'HEAD', 'POST']) {
        const apex = await snapshot(await call(`https://vireek.com${path}`, method));
        const app = await snapshot(await call(`https://app.vireek.com${path}`, method));
        expect(app).toEqual(apex);
        expect(apex.headers.some(([k]) => k === 'x-robots-tag' && path === '/')).toBe(false);
      }
    }
  });
});

describe('ENABLED_HOSTS=app', () => {
  const on = (url: string, method = 'GET') => call(url, method, 'app');

  it('serves the dashboard with security headers and noindex', async () => {
    const r = await on('https://app.vireek.com/dashboard');
    expect(r.status).toBe(200);
    expect(r.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(r.headers.get('strict-transport-security')).toContain('max-age=');
  });

  it('redirects public pages with an uncached 302', async () => {
    const r = await on('https://app.vireek.com/pricing?a=1');
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('https://vireek.com/pricing?a=1');
    expect(r.headers.get('cache-control')).toBe('no-store');
  });

  it('never proxies Supabase routes from the app host', async () => {
    expect((await on('https://app.vireek.com/oauth/token', 'POST')).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps the apex proxy and pages unchanged', async () => {
    expect((await on('https://vireek.com/oauth/token', 'POST')).status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await on('https://vireek.com/')).headers.get('x-robots-tag')).toBeNull();
  });

  it('answers robots.txt itself and has no sitemap', async () => {
    expect(await (await on('https://app.vireek.com/robots.txt')).text()).toContain('Allow: /');
    expect((await on('https://app.vireek.com/sitemap.xml')).status).toBe(404);
  });
});

describe('app host head tags', () => {
  it('describes the app on its own origin, without marketing data or query strings', async () => {
    for (const path of ['/dashboard', '/reset-password?token_hash=secret', '/index.html']) {
      const html = await (await call(`https://app.vireek.com${path}`, 'GET', 'app')).text();
      expect(html).toContain('<title>Vireek — Dashboard</title>');
      expect(html).toContain('content="noindex, nofollow"');
      expect(html).toContain('rel="canonical" href="https://app.vireek.com/');
      expect(html).not.toContain('ld+json');
      expect(html).not.toContain('secret');
    }
  });
  it('leaves apex HTML alone', async () => {
    expect(await (await call('https://vireek.com/dashboard', 'GET', 'app')).text()).toContain('<title>Marketing</title>');
  });
});

describe('APP_REDIRECT', () => {
  const go = (status: string, method = 'GET', cookie?: string) => call('https://vireek.com/dashboard/jobs?x=1', method, 'app', status, cookie);
  it('sends a 302 that is never cached, or a 301 cached for one hour', async () => {
    const r = await go('302');
    expect([r.status, r.headers.get('location'), r.headers.get('cache-control')]).toEqual([302, 'https://app.vireek.com/dashboard/jobs?x=1', 'no-store']);
    const p = await go('301');
    expect([p.status, p.headers.get('cache-control')]).toEqual([301, 'public, max-age=3600']);
    expect(p.headers.get('strict-transport-security')).toContain('max-age=');
  });
  it('ignores writes, held browsers, unknown values and a disabled host', async () => {
    expect((await go('302', 'POST')).status).toBe(405);
    expect((await go('302', 'GET', 'vk_apex_hold=1')).status).toBe(200);
    expect((await go('yes')).status).toBe(200);
    expect((await call('https://vireek.com/dashboard', 'GET', undefined, '302')).status).toBe(200);
  });
});
describe('ENABLED_HOSTS=trust', () => {
  const env = {
    ENABLED_HOSTS: 'trust',
    ASSETS: {
      fetch: async (r: Request) => {
        const p = new URL(r.url).pathname;
        if (p === '/trust/index.html') return new Response('<link rel="canonical" href="https://vireek.com/trust">');
        if (p === '/sitemap.xml') return new Response('<urlset><url><loc>https://vireek.com/trust</loc></url></urlset>');
        return new Response('nf', { status: 404 });
      },
    },
  };
  const get = (url: string) => worker.fetch(new Request(url), env);

  it('serves the trust page at the root with a rewritten canonical, headers and no noindex', async () => {
    const res = await get('https://trust.vireek.com/');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('href="https://trust.vireek.com"');
    expect(res.headers.get('X-Robots-Tag')).toBeNull();
    expect(res.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  });

  it('answers 302 no-store from the apex and cleans the apex sitemap', async () => {
    const moved = await get('https://vireek.com/trust/compliance?a=1');
    expect([moved.status, moved.headers.get('Location'), moved.headers.get('Cache-Control')]).toEqual([
      302,
      'https://trust.vireek.com/compliance?a=1',
      'no-store',
    ]);
    expect(await (await get('https://vireek.com/sitemap.xml')).text()).toBe('<urlset></urlset>');
  });
});
describe('ENABLED_HOSTS=integrations', () => {
  const env = {
    ENABLED_HOSTS: 'integrations',
    ASSETS: {
      fetch: async (r: Request) =>
        new URL(r.url).pathname === '/integrations/stripe/index.html'
          ? new Response('<link rel="canonical" href="https://vireek.com/integrations/stripe">')
          : new Response('nf', { status: 404 }),
    },
  };

  it('serves a detail page at its clean URL and redirects the old one', async () => {
    const page = await worker.fetch(new Request('https://integrations.vireek.com/stripe'), env);
    expect(await page.text()).toContain('href="https://integrations.vireek.com/stripe"');
    expect(page.headers.get('X-Robots-Tag')).toBeNull();
    const old = await worker.fetch(new Request('https://vireek.com/integrations/stripe'), env);
    expect([old.status, old.headers.get('Location')]).toEqual([302, 'https://integrations.vireek.com/stripe']);
  });
});
