// @vitest-environment node
import { describe, expect, it } from 'vitest';
import worker from './index';

const assets = {
  async fetch(req: Request) {
    return new URL(req.url).pathname === '/.well-known/security.txt'
      ? new Response('Contact: mailto:security@vireek.com', { headers: { 'content-type': 'text/plain' } })
      : new Response('nf', { status: 404 });
  },
};
// Every other optional host is on too, to prove that no earlier handler captures auth.vireek.com.
const ALL = 'app,auth,status,platform,mail,trust,legal,partners,sandbox,careers,files,cdn,hooks';
const call = (path: string, init?: RequestInit, extra: Record<string, string> = {}) =>
  worker.fetch(new Request(`https://auth.vireek.com${path}`, init), { ASSETS: assets, ENABLED_HOSTS: ALL, ...extra });

describe('auth host in the Worker', () => {
  it('answers with an uncached 302 that carries HSTS, noindex and no cookie', async () => {
    const res = await call('/?utm_source=mail');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://app.vireek.com/login?utm_source=mail');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('strict-transport-security')).toContain('includeSubDomains');
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('becomes 301 only through its own switch', async () => {
    expect((await call('/', undefined, { LEGAL_REDIRECT_STATUS: '301' })).status).toBe(302);
    expect((await call('/', undefined, { AUTH_REDIRECT_STATUS: '301' })).status).toBe(301);
  });

  it('refuses writes, allows crawling and serves security.txt itself', async () => {
    expect((await call('/login', { method: 'POST', body: 'x' })).status).toBe(404);
    expect(await (await call('/robots.txt')).text()).toBe('User-agent: *\nAllow: /\n');
    expect((await call('/.well-known/security.txt')).status).toBe(200);
  });
});
