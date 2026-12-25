// @vitest-environment node
import { describe, expect, it } from 'vitest';
import worker from './index';

const manifest = {
  patterns: ['/', '/pricing', '/about', '/blog', '/faq', '/contact', '/demo', '/security', '/help', '/help/:slug', '/login'],
  passthroughPrefixes: ['/dashboard'],
  prerenderedPatterns: ['/help/:slug'],
};
const files: Record<string, string> = {
  '/help/index.html': 'help-home',
  '/help/known/index.html': 'article',
  '/sitemap-support.xml': '<urlset/>',
  '/_spa.html': '<head></head>shell',
  '/app-routes.json': JSON.stringify(manifest),
  '/_prerender-report.json': '{"failures":[]}',
};
const assets = {
  async fetch(req: Request) {
    const body = files[new URL(req.url).pathname];
    return body === undefined ? new Response('nf', { status: 404 }) : new Response(body);
  },
};
const call = (path: string, method = 'GET') =>
  worker.fetch(new Request(`https://support.vireek.com${path}`, { method }), { ASSETS: assets, ENABLED_HOSTS: 'support' });

describe('support.vireek.com', () => {
  it('serves help pages at clean paths, indexable and with the security headers', async () => {
    for (const [path, body] of [['/', 'help-home'], ['/known', 'article']]) {
      const res = await call(path);
      expect([res.status, await res.text()]).toEqual([200, body]);
      expect(res.headers.get('x-robots-tag')).toBeNull();
      expect(res.headers.get('content-security-policy')).toBeTruthy();
    }
  });
  it('404s unknown articles with noindex, and hands real site pages to the apex', async () => {
    const missing = await call('/nope');
    expect(missing.status).toBe(404);
    expect(missing.headers.get('x-robots-tag')).toBe('noindex');
    const site = await call('/pricing?x=1');
    expect([site.status, site.headers.get('location')]).toEqual([302, 'https://vireek.com/pricing?x=1']);
  });
  it('serves its own sitemap and refuses writes', async () => {
    expect(await (await call('/sitemap.xml')).text()).toBe('<urlset/>');
    expect((await call('/known', 'POST')).status).toBe(404);
  });
});
