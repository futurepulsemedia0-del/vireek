// @vitest-environment node
import { describe, expect, it } from 'vitest';
import worker from './index';

const assets = {
  async fetch(req: Request) {
    const { pathname } = new URL(req.url);
    return pathname === '/favicon.ico' ? new Response('icon') : new Response('nf', { status: 404 });
  },
};
const call = (path: string, method = 'GET') =>
  worker.fetch(new Request(`https://mail.vireek.com${path}`, { method }), { ASSETS: assets, ENABLED_HOSTS: 'mail' });

describe('worker on mail.vireek.com', () => {
  it.each([
    ['/', 'GET', 302],
    ['/robots.txt', 'GET', 200],
    ['/favicon.ico', 'GET', 200],
    ['/pricing', 'GET', 404],
    ['/sitemap.xml', 'GET', 404],
    ['/', 'POST', 404],
  ])('%s %s -> %i with security headers and noindex', async (path, method, status) => {
    const res = await call(path, method);
    expect(res.status).toBe(status);
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(res.headers.get('strict-transport-security')).toContain('max-age=');
    expect(res.headers.get('content-security-policy')).toBeTruthy();
    expect(res.headers.get('set-cookie')).toBeNull();
  });
});
