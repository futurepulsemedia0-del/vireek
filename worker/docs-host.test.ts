// @vitest-environment node
import { describe, expect, it } from 'vitest';
import worker from './index';
import { decideHost, parseEnabledHosts } from '../src/lib/hosts';
import { PLATFORM_PAGES } from '../src/lib/platformHost';

const assets = { fetch: async () => new Response('nf', { status: 404 }) };
const ON = 'docs,platform';
const call = (url: string, method = 'GET', hosts = ON) =>
  worker.fetch(new Request(url, { method }), { ASSETS: assets, ENABLED_HOSTS: hosts });
const DOCS = 'https://docs.vireek.com';
const DEST = 'https://platform.vireek.com';

describe('docs.vireek.com alias', () => {
  it.each([
    ['/', '/docs'],
    ['/docs', '/docs'],
    ['/docs/', '/docs'],
    ['/docs/a/b', '/docs/a/b'],
    ['/a/b/c', '/docs/a/b/c'],
    ['/unknown', '/docs/unknown'],
    ['/sdks', '/sdks'],
    ['/developers/webhooks/', '/developers/webhooks'],
    ['/?q=a%2Bb&x=1&x=2', '/docs?q=a%2Bb&x=1&x=2'],
    ['/robots.txt', '/robots.txt'],
    ['/.well-known/security.txt', '/.well-known/security.txt'],
  ])('%s -> %s', async (from, to) => {
    for (const method of ['GET', 'HEAD']) {
      const res = await call(`${DOCS}${from}`, method);
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe(`${DEST}${to}`);
      // vercel.json sets its own cache rule for security.txt, on every host.
      const cache = from.endsWith('security.txt') ? 'public, max-age=3600, s-maxage=86400' : 'no-store';
      expect(res.headers.get('cache-control')).toBe(cache);
      expect(res.headers.get('strict-transport-security')).toContain('includeSubDomains');
      expect(res.headers.get('x-robots-tag')).toBeNull();
      expect(res.headers.get('set-cookie')).toBeNull();
    }
  });

  it('keeps every platform page at its own address', async () => {
    for (const page of PLATFORM_PAGES.filter((p) => p !== '/')) {
      expect((await call(`${DOCS}${page}`)).headers.get('location')).toBe(`${DEST}${page}`);
    }
  });

  it('cannot be turned into an open redirect', async () => {
    for (const path of ['//evil.com', '///evil.com/x', '/\\evil.com', '/%2F%2Fevil.com', '/..//evil.com', '/?next=https://evil.com', '/@evil.com']) {
      const location = (await call(`${DOCS}${path}`)).headers.get('location')!;
      expect(new URL(location).origin, path).toBe(DEST);
    }
  });

  it('cannot loop', async () => {
    const first = (await call(`${DOCS}/`)).headers.get('location')!;
    expect((await call(first)).headers.get('location')).toBeNull();
  });

  it('refuses writes', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
      const res = await call(`${DOCS}/`, method);
      expect(res.status).toBe(404);
      expect(res.headers.get('location')).toBeNull();
    }
  });

  it('stays off without both switches, and ignores look-alikes', () => {
    for (const hosts of ['', 'docs', 'platform']) {
      expect(decideHost(new URL(`${DOCS}/`), 'GET', parseEnabledHosts(hosts))).toEqual({ action: 'default' });
    }
    for (const h of ['vireek.com', 'localhost', 'docs.vireek.com.evil.io', 'xdocs.vireek.com']) {
      expect(decideHost(new URL(`https://${h}/`), 'GET', parseEnabledHosts(ON))).toEqual({ action: 'default' });
    }
  });
});
