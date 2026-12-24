// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './index';

const SHELL = '<html><head><link rel="canonical" href="https://vireek.com/"></head><body>shell</body></html>';
const PAGE = '<html><head><link rel="canonical" href="https://vireek.com/careers"></head><body>careers</body></html>';
const files: Record<string, string> = {
  '/_spa.html': SHELL,
  '/careers/index.html': PAGE,
  '/sitemap.xml': '<urlset><url><loc>https://vireek.com/careers</loc></url><url><loc>https://vireek.com/trust</loc></url></urlset>',
};
const assets = {
  async fetch(req: Request) {
    const body = files[new URL(req.url).pathname];
    return body === undefined
      ? new Response('nf', { status: 404 })
      : new Response(body, { headers: { 'Content-Type': 'text/html' } });
  },
};
const call = (url: string, method = 'GET', hosts = 'careers') =>
  worker.fetch(new Request(url, { method }), { ASSETS: assets, ENABLED_HOSTS: hosts });

afterEach(() => vi.unstubAllGlobals());

describe('worker with careers.vireek.com enabled', () => {
  it('serves the prerendered list at the root with its own canonical and security headers', async () => {
    const res = await call('https://careers.vireek.com/');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('href="https://careers.vireek.com"');
    expect(res.headers.get('content-security-policy')).toBeTruthy();
    expect(res.headers.get('x-robots-tag')).toBeNull();
  });

  it('answers a posting URL with the app shell and 200', async () => {
    const res = await call('https://careers.vireek.com/jobs/field-ops');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('shell');
  });

  it('redirects the old path with 302 and no-store', async () => {
    const res = await call('https://vireek.com/careers/field-ops?a=1');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://careers.vireek.com/jobs/field-ops?a=1');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-robots-tag')).toBeNull();
  });

  it('serves the careers sitemap with rewritten URLs', async () => {
    vi.stubGlobal('fetch', async () =>
      new Response('<urlset><url><loc>https://vireek.com/careers/a</loc></url></urlset>', {
        headers: { 'Content-Type': 'application/xml' },
      }),
    );
    const res = await call('https://careers.vireek.com/sitemap.xml');
    expect(await res.text()).toContain('<loc>https://careers.vireek.com/jobs/a</loc>');
  });

  it('passes an upstream sitemap failure through', async () => {
    vi.stubGlobal('fetch', async () => new Response('down', { status: 503 }));
    expect((await call('https://careers.vireek.com/sitemap.xml')).status).toBe(503);
  });

  it('strips only the enabled moves from the apex sitemap', async () => {
    const xml = await (await call('https://vireek.com/sitemap.xml')).text();
    expect(xml).not.toContain('/careers');
    expect(xml).toContain('/trust');
  });

  it('refuses writes on the careers host', async () => {
    expect((await call('https://careers.vireek.com/', 'POST')).status).toBe(404);
  });

  it('changes nothing while the switch is off', async () => {
    const res = await call('https://vireek.com/careers', 'GET', '');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('href="https://vireek.com/careers"');
  });
});
