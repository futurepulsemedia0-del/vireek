// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index';

const SHELL =
  '<html><head><title>Vireek</title><meta name="description" content="Vireek"><meta property="og:title" content="Vireek">' +
  '<link rel="canonical" href="https://vireek.com/"><link rel="manifest" href="/site.webmanifest">' +
  '<script type="application/ld+json">{"name":"Vireek"}</script><script>keep()</script></head><body></body></html>';
const assets = {
  async fetch(req: Request) {
    const { pathname } = new URL(req.url);
    if (pathname === '/_spa.html') return new Response(SHELL, { headers: { 'content-type': 'text/html' } });
    if (pathname === '/sw.js') return new Response('sw');
    return new Response('nf', { status: 404 });
  },
};
const call = (url: string, { method = 'GET', hosts = 'portal', status }: { method?: string; hosts?: string; status?: string } = {}) =>
  worker.fetch(new Request(url, { method }), { ASSETS: assets, ENABLED_HOSTS: hosts, PORTAL_REDIRECT_STATUS: status });

beforeEach(() => vi.stubGlobal('fetch', vi.fn(async () => new Response('upstream'))));
afterEach(() => vi.unstubAllGlobals());

describe('portal.vireek.com in the Worker', () => {
  it('does nothing while switched off', async () => {
    const res = await call('https://vireek.com/portal/t', { hosts: '' });
    expect(res.status).not.toBe(302);
    expect(res.headers.get('location')).toBeNull();
  });

  it('redirects with 302, then 301 only when asked, keeping the query', async () => {
    const soft = await call('https://vireek.com/invoice/t?lang=de');
    expect(soft.status).toBe(302);
    expect(soft.headers.get('location')).toBe('https://portal.vireek.com/invoice/t?lang=de');
    expect(soft.headers.get('cache-control')).toBe('no-store');
    expect((await call('https://vireek.com/invoice/t', { status: '301' })).status).toBe(301);
    expect((await call('https://portal.vireek.com/pricing', { status: '301' })).status).toBe(302);
  });

  it('serves a neutral, private shell on token pages', async () => {
    const res = await call('https://portal.vireek.com/portal/SECRET');
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).not.toMatch(/vireek|SECRET/i);
    expect(html).toContain('<title>Customer portal</title>');
    expect(html).toContain('keep()');
    expect(res.headers.get('x-robots-tag')).toContain('noindex');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('content-security-policy')).toContain('https://www.openstreetmap.org');
  });

  it('gives only the root a canonical', async () => {
    expect(await (await call('https://portal.vireek.com/')).text()).toContain('rel="canonical" href="https://portal.vireek.com/"');
  });

  it('serves /track/ without a trailing-slash redirect, and static files', async () => {
    expect((await call('https://portal.vireek.com/track/?source=pwa')).status).toBe(200);
    expect(await (await call('https://portal.vireek.com/sw.js')).text()).toBe('sw');
  });

  it('never proxies to Supabase from the portal host', async () => {
    expect((await call('https://portal.vireek.com/oauth/token', { method: 'POST' })).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('answers HEAD with no body', async () => {
    const res = await call('https://portal.vireek.com/quote/t', { method: 'HEAD' });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('');
  });
});
