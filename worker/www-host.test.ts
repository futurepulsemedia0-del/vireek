// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './index';
import { activeHost, decideHost, parseEnabledHosts } from '../src/lib/hosts';

const assets = { fetch: async () => new Response('nf', { status: 404 }) };

type Extra = { ENABLED_HOSTS?: string; WWW_REDIRECT_STATUS?: string };
const call = (url: string, extra: Extra = { ENABLED_HOSTS: 'www' }, method = 'GET') =>
  worker.fetch(new Request(url, { method }), { ASSETS: assets, ...extra });

const CASES: [string, string][] = [
  ['/', 'https://vireek.com/'],
  ['/pricing', 'https://vireek.com/pricing'],
  ['/blog/a/b/c?utm_source=x&q=%D8%B3&q=2', 'https://vireek.com/blog/a/b/c?utm_source=x&q=%D8%B3&q=2'],
  ['/pricing/?x=1', 'https://vireek.com/pricing?x=1'],
  ['/no-such-page', 'https://vireek.com/no-such-page'],
  ['/dashboard/jobs/7', 'https://vireek.com/dashboard/jobs/7'],
  ['/robots.txt', 'https://vireek.com/robots.txt'],
  ['/sitemap.xml', 'https://vireek.com/sitemap.xml'],
];

afterEach(() => vi.unstubAllGlobals());

describe('www switched off (default)', () => {
  it('keeps the previous permanent redirect', async () => {
    for (const [path, location] of CASES) {
      const res = await call(`https://www.vireek.com${path}`, {});
      expect(res.status, path).toBe(301);
      expect(res.headers.get('location'), path).toBe(location);
    }
  });

  it('ignores WWW_REDIRECT_STATUS and leaves the registry decision untouched', async () => {
    expect((await call('https://www.vireek.com/pricing', { WWW_REDIRECT_STATUS: '302' })).status).toBe(301);
    expect(decideHost(new URL('https://www.vireek.com/pricing'), 'GET', parseEnabledHosts(''))).toEqual({ action: 'default' });
    expect(activeHost('www.vireek.com', parseEnabledHosts(''))).toBeNull();
  });
});

describe('www switched on', () => {
  it.each(['GET', 'HEAD'])('%s gets a reversible 302 with path, query and security headers', async (method) => {
    for (const [path, location] of CASES) {
      const res = await call(`https://www.vireek.com${path}`, undefined, method);
      expect(res.status, path).toBe(302);
      expect(res.headers.get('location'), path).toBe(location);
      expect(res.headers.get('cache-control'), path).toBe('no-store');
      expect(res.headers.get('strict-transport-security'), path).toContain('includeSubDomains');
      expect(res.headers.get('x-robots-tag'), path).toBeNull();
    }
  });

  it('becomes a 301 with a bounded cache only for the exact value "301"', async () => {
    const res = await call('https://www.vireek.com/pricing', { ENABLED_HOSTS: 'www', WWW_REDIRECT_STATUS: '301' });
    expect(res.status).toBe(301);
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600');
    for (const value of ['308', 'true', '302', '']) {
      const other = await call('https://www.vireek.com/', { ENABLED_HOSTS: 'www', WWW_REDIRECT_STATUS: value });
      expect(other.status, value).toBe(302);
    }
  });

  it('is not overridden by a long-lived path rule in vercel.json', async () => {
    const res = await call('https://www.vireek.com/fonts/a.woff2');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('never lets the request choose the target host', async () => {
    const hostile = [
      '//evil.com', '//evil.com/x', '/\\evil.com', '/%2F%2Fevil.com', '/@evil.com', '/https://evil.com',
      '/?next=https://evil.com', '/.evil.com', ':443@evil.com',
    ];
    for (const path of hostile) {
      const res = await call(`https://www.vireek.com${path.startsWith(':') ? `/${path}` : path}`);
      expect(new URL(res.headers.get('location') as string).origin, path).toBe('https://vireek.com');
    }
  });

  it('moves plain http and an explicit port to the https apex', async () => {
    const res = await call('http://www.vireek.com:8080/pricing?a=1');
    expect(res.headers.get('location')).toBe('https://vireek.com/pricing?a=1');
  });

  it('does not loop: the target is not redirected again, and other hosts are untouched', async () => {
    for (const [, location] of CASES) {
      expect(decideHost(new URL(location), 'GET', parseEnabledHosts('www'))).toEqual({ action: 'default' });
    }
    for (const host of ['vireek.com', 'preview.workers.dev', 'www.vireek.com.evil.io']) {
      const res = await call(`https://${host}/pricing`);
      expect(res.status === 301 || res.status === 302, host).toBe(false);
    }
  });

  it('leaves writes exactly as before', async () => {
    expect((await call('https://www.vireek.com/pricing', undefined, 'POST')).status).toBe(405);
    const upstream = vi.fn(async () => new Response('ok'));
    vi.stubGlobal('fetch', upstream);
    const res = await call('https://www.vireek.com/oauth/token', undefined, 'POST');
    expect(res.status).toBe(200);
    expect(upstream).toHaveBeenCalledOnce();
  });

  it('still reaches moved pages in one hop, exactly as without the flag', async () => {
    const others = 'status,platform,trust,legal,partners,sandbox,careers';
    const paths = ['/status', '/developers', '/terms', '/privacy', '/security', '/trust', '/careers', '/partners', '/affiliate', '/sandbox', '/pricing'];
    let movedElsewhere = 0;
    for (const path of paths) {
      const before = await call(`https://www.vireek.com${path}?x=1`, { ENABLED_HOSTS: others });
      const after = await call(`https://www.vireek.com${path}?x=1`, { ENABLED_HOSTS: `${others},www` });
      expect(after.headers.get('location'), path).toBe(before.headers.get('location'));
      if (!after.headers.get('location')?.startsWith('https://vireek.com/')) movedElsewhere += 1;
    }
    expect(movedElsewhere).toBeGreaterThan(3);
  });
});
