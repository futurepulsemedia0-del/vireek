// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index';

const FILES = ['/chat-widget.js', '/website-widgets.js', '/dni.js', '/embed/badge.v1.js', '/embed/analytics.html', '/embed/analytics.js', '/embed/analytics.css'];
const assets = {
  async fetch(req: Request) {
    const { pathname } = new URL(req.url);
    if (!FILES.includes(pathname)) return new Response('nf', { status: 404 });
    const body = readFileSync(resolve(__dirname, `../public${pathname}`), 'utf8');
    if (req.headers.get('if-none-match') === '"v"') return new Response(null, { status: 304, headers: { ETag: '"v"' } });
    return new Response(body, { headers: { ETag: '"v"' } });
  },
};

const upstream = vi.fn(async (_req: Request) => new Response('upstream'));
beforeEach(() => { upstream.mockClear(); vi.stubGlobal('fetch', upstream); });
afterEach(() => vi.unstubAllGlobals());

const call = (url: string, init: RequestInit = {}, hosts = 'cdn') =>
  worker.fetch(new Request(url, init), { ASSETS: assets, ENABLED_HOSTS: hosts });
const cdn = (path: string, init?: RequestInit) => call(`https://cdn.vireek.com${path}`, init);

describe('worker on cdn.vireek.com', () => {
  it.each(FILES.flatMap((f) => (f.startsWith('/embed/') ? [f] : [f, `/v1${f}`])))('serves %s with safe headers', async (path) => {
    const res = await cdn(path);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(readFileSync(resolve(__dirname, `../public${path.replace('/v1', '')}`), 'utf8'));
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('strict-transport-security')).toContain('max-age=');
    expect(res.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(upstream).not.toHaveBeenCalled();
  });

  it('adds no new CORS wildcard: only the badge loader keeps its existing one', async () => {
    for (const path of ['/chat-widget.js', '/v1/website-widgets.js', '/dni.js', '/embed/analytics.js']) {
      expect((await cdn(path)).headers.get('access-control-allow-origin')).toBeNull();
    }
    const badge = await cdn('/embed/badge.v1.js');
    expect(badge.headers.get('access-control-allow-origin')).toBe('*');
    expect(badge.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  });

  it('revalidates with 304 and keeps the cache policy', async () => {
    const res = await cdn('/v1/chat-widget.js', { headers: { 'If-None-Match': '"v"' } });
    expect(res.status).toBe(304);
    expect(res.headers.get('cache-control')).toBe('public, max-age=300, stale-while-revalidate=86400');
  });

  it('keeps the embed page framable by customers', async () => {
    const res = await cdn('/embed/analytics.html');
    expect(res.headers.get('content-security-policy')).toContain('frame-ancestors *');
    expect(res.headers.get('x-frame-options')).toBeNull();
  });

  it('proxies the badge API without cookies or authorization', async () => {
    const res = await cdn('/badge-api/render?k=acme', { headers: { Cookie: 'a=1', Authorization: 'Bearer x', Origin: 'https://customer.test' } });
    expect(res.status).toBe(200);
    const sent = upstream.mock.calls[0][0];
    expect(sent.url).toBe('https://tagpfcwwxnmsmjneciqh.supabase.co/functions/v1/trust-badge/render?k=acme');
    expect(sent.headers.get('origin')).toBe('https://customer.test');
    expect(sent.headers.get('cookie')).toBeNull();
    expect(sent.headers.get('authorization')).toBeNull();
  });

  it('refuses writes to its own paths', async () => {
    for (const path of ['/dni.js', '/badge-api/render', '/robots.txt']) {
      const res = await cdn(path, { method: 'POST' });
      expect(res.status).toBe(405);
      expect(res.headers.get('allow')).toContain('GET');
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each(['/', '/images/team.webp', '/dashboard', '/sitemap.xml'])('hands %s to the R2 origin untouched', async (path) => {
    const res = await cdn(path);
    expect(await res.text()).toBe('upstream');
    expect(res.headers.get('x-robots-tag')).toBeNull();
    expect(upstream.mock.calls[0][0].url).toBe(`https://cdn.vireek.com${path}`);
  });

  it('does nothing at all while the host is switched off', async () => {
    for (const path of ['/chat-widget.js', '/robots.txt', '/badge-api/render']) {
      expect(await (await call(`https://cdn.vireek.com${path}`, {}, '')).text()).toBe('upstream');
    }
  });

  it.each(['vireek.com', 'localhost', 'vireek.example.workers.dev'])('leaves %s serving the old addresses without redirects', async (host) => {
    for (const path of ['/chat-widget.js', '/website-widgets.js', '/dni.js', '/embed/badge.v1.js']) {
      for (const hosts of ['', 'cdn']) {
        const res = await call(`https://${host}${path}`, {}, hosts);
        expect(res.status).toBe(200);
      }
    }
    expect((await call(`https://${host}/v1/dni.js`)).status).toBe(404);
  });
});
