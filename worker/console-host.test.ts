// @vitest-environment node
import { describe, expect, it } from 'vitest';
import worker from './index';

const assets = {
  async fetch(req: Request) {
    const { pathname } = new URL(req.url);
    return pathname === '/.well-known/security.txt' ? new Response('Contact: x') : new Response('nf', { status: 404 });
  },
};
type Extra = { ENABLED_HOSTS?: string; CONSOLE_REDIRECT_STATUS?: string; WWW_REDIRECT_STATUS?: string };
const ON: Extra = { ENABLED_HOSTS: 'platform,console' };
const call = (url: string, extra: Extra = ON, method = 'GET') =>
  worker.fetch(new Request(url, { method }), { ASSETS: assets, ...extra });

const CASES: [string, string][] = [
  ['/', 'https://platform.vireek.com/'],
  ['/developers/api-reference', 'https://platform.vireek.com/developers/api-reference'],
  ['/docs/a/b/c?v=2&q=%D8%B3&q=3', 'https://platform.vireek.com/docs/a/b/c?v=2&q=%D8%B3&q=3'],
  ['/sdks/?x=1', 'https://platform.vireek.com/sdks?x=1'],
  ['/no-such-page', 'https://platform.vireek.com/no-such-page'],
  ['/robots.txt', 'https://platform.vireek.com/robots.txt'],
];

describe('console host', () => {
  it.each([undefined, 'console', 'platform'])('does not redirect with ENABLED_HOSTS=%s', async (ENABLED_HOSTS) => {
    const res = await call('https://console.vireek.com/docs', { ENABLED_HOSTS });
    expect(res.headers.get('location')).toBeNull();
  });

  it.each(['GET', 'HEAD'])('%s gets a 302 with path, query and HSTS', async (method) => {
    for (const [path, location] of CASES) {
      const res = await call(`https://console.vireek.com${path}`, ON, method);
      expect(res.status, path).toBe(302);
      expect(res.headers.get('location'), path).toBe(location);
      expect(res.headers.get('cache-control'), path).toBe('no-store');
      expect(res.headers.get('strict-transport-security'), path).toContain('includeSubDomains');
    }
  });

  it('has its own status setting, independent of www', async () => {
    const permanent = await call('https://console.vireek.com/docs', { ...ON, CONSOLE_REDIRECT_STATUS: '301' });
    expect(permanent.status).toBe(301);
    expect(permanent.headers.get('cache-control')).toBe('public, max-age=3600');
    expect((await call('https://console.vireek.com/docs', { ...ON, WWW_REDIRECT_STATUS: '301' })).status).toBe(302);
  });

  it('never lets the request choose the target host', async () => {
    for (const path of ['//evil.com', '/\\evil.com', '/@evil.com', '/https://evil.com', '/?next=https://evil.com']) {
      const res = await call(`https://console.vireek.com${path}`);
      expect(new URL(res.headers.get('location') as string).origin, path).toBe('https://platform.vireek.com');
    }
  });

  it('refuses writes and never redirects .well-known', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
      const res = await call('https://console.vireek.com/oauth/token', ON, method);
      expect(res.status, method).toBe(404);
      expect(res.headers.get('location'), method).toBeNull();
    }
    expect((await call('https://console.vireek.com/.well-known/security.txt')).status).toBe(200);
    expect((await call('https://console.vireek.com/.well-known/assetlinks.json')).status).toBe(404);
  });

  it('ends without a loop on every path', async () => {
    for (const [path] of CASES) {
      let url = `https://console.vireek.com${path}`;
      const seen = new Set<string>();
      for (let hop = 0; hop < 5; hop += 1) {
        const location = (await call(url)).headers.get('location');
        if (!location) break;
        expect(seen.has(location), path).toBe(false);
        expect(new URL(location).hostname, path).not.toBe('console.vireek.com');
        seen.add(location);
        url = location;
      }
      expect(seen.size, path).toBeLessThan(4);
    }
  });
});
