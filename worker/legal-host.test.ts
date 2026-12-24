// @vitest-environment node
import { describe, expect, it } from 'vitest';
import worker from './index';

const assets = {
  async fetch(req: Request) {
    const { pathname } = new URL(req.url);
    if (pathname === '/terms' || pathname === '/legal') {
      return new Response('<html><head><link rel="canonical" href="https://vireek.com/x"></head>doc</html>', {
        headers: { 'content-type': 'text/html' },
      });
    }
    return new Response('nf', { status: 404 });
  },
};
const call = (url: string, extra: { LEGAL_REDIRECT_STATUS?: string } = {}) =>
  worker.fetch(new Request(url), { ASSETS: assets, ENABLED_HOSTS: 'legal', ...extra });

describe('legal host in the Worker', () => {
  it('serves documents indexable, with security headers and its own canonical', async () => {
    for (const [path, canonical] of [['/terms', 'https://legal.vireek.com/terms'], ['/', 'https://legal.vireek.com/']]) {
      const res = await call(`https://legal.vireek.com${path}`);
      expect(res.status).toBe(200);
      expect(res.headers.get('x-robots-tag')).toBeNull();
      expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
      const html = await res.text();
      expect(html).toContain(`<link rel="canonical" href="${canonical}">`);
      expect(html).not.toContain('https://vireek.com/x');
    }
  });

  it('uses an uncached 302 first and 301 only when asked', async () => {
    const temporary = await call('https://vireek.com/terms');
    expect(temporary.status).toBe(302);
    expect(temporary.headers.get('cache-control')).toBe('no-store');
    expect((await call('https://vireek.com/terms', { LEGAL_REDIRECT_STATUS: '301' })).status).toBe(301);
  });

  it('has its own robots.txt and sitemap', async () => {
    expect(await (await call('https://legal.vireek.com/robots.txt')).text()).toContain('https://legal.vireek.com/sitemap.xml');
    const xml = await (await call('https://legal.vireek.com/sitemap.xml')).text();
    expect(xml).toContain('<loc>https://legal.vireek.com/privacy</loc>');
    expect(xml).not.toContain('https://vireek.com');
  });
});
