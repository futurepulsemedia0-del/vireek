// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import worker from './index';

const assets = { fetch: vi.fn(async () => new Response('nf', { status: 404 })) };
const call = (
  url: string,
  { method = 'GET', hosts = 'security,trust', status }: { method?: string; hosts?: string; status?: string } = {},
) => worker.fetch(new Request(url, { method }), { ASSETS: assets, ENABLED_HOSTS: hosts, SECURITY_REDIRECT_STATUS: status });

const HOST = 'https://security.vireek.com';
const TARGET = 'https://trust.vireek.com/security';

describe('security.vireek.com', () => {
  it.each([
    ['/', TARGET],
    ['/security', TARGET],
    ['/security/', TARGET],
    ['/whitepaper', `${TARGET}/whitepaper`],
    ['/security/whitepaper', `${TARGET}/whitepaper`],
    ['/?utm_source=a&q=b%20c', `${TARGET}?utm_source=a&q=b%20c`],
    ['/whitepaper?v=2', `${TARGET}/whitepaper?v=2`],
    ['/?next=https://evil.example', `${TARGET}?next=https://evil.example`],
  ])('redirects %s with an uncached 302', async (path, location) => {
    for (const method of ['GET', 'HEAD']) {
      const res = await call(`${HOST}${path}`, { method });
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe(location);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('strict-transport-security')).toContain('includeSubDomains');
      expect(res.headers.get('x-robots-tag')).toBeNull();
    }
  });

  it('never leaves the trust origin or loops', async () => {
    for (const path of ['/', '//evil.example', '/%2F%2Fevil.example', '/\\evil.example', '/@evil.example']) {
      const location = (await call(`${HOST}${path}`)).headers.get('location');
      if (location) expect(new URL(location).origin).toBe('https://trust.vireek.com');
    }
    const next = await call((await call(`${HOST}/`)).headers.get('location') as string);
    expect(next.headers.get('location')).toBeNull();
  });

  it('answers 404 for unknown paths, .well-known files and writes', async () => {
    for (const path of ['/nope', '/portal', '/security/nope', '/__proto__', '/favicon.ico', '/.well-known/security.txt']) {
      expect((await call(`${HOST}${path}`)).status, path).toBe(404);
    }
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
      expect((await call(`${HOST}/`, { method })).status, method).toBe(404);
    }
  });

  it('is permanent only when SECURITY_REDIRECT_STATUS is 301', async () => {
    const res = await call(`${HOST}/`, { status: '301' });
    expect(res.status).toBe(301);
    expect(res.headers.get('cache-control')).toBeNull();
    expect((await call(`${HOST}/`, { status: 'yes' })).status).toBe(302);
  });

  it.each(['', 'security', 'trust'])('does not redirect when ENABLED_HOSTS is "%s"', async (hosts) => {
    const res = await call(`${HOST}/`, { hosts });
    expect(res.headers.get('location')).toBeNull();
  });

  it('does not touch the apex or lookalike hosts', async () => {
    for (const origin of ['https://vireek.com', 'https://security.vireek.com.evil.example']) {
      const res = await call(`${origin}/whitepaper`);
      expect(res.headers.get('location')).toBeNull();
    }
  });
});

describe('the destination', () => {
  it('is served indexable on the trust host with its own canonical', async () => {
    const pages = {
      async fetch(request: Request) {
        const path = new URL(request.url).pathname;
        return path === '/security/index.html' || path === '/security/whitepaper/index.html'
          ? new Response(`<link rel="canonical" href="https://vireek.com${path.replace('/index.html', '')}">`)
          : new Response('nf', { status: 404 });
      },
    };
    for (const path of ['/security', '/security/whitepaper']) {
      const res = await worker.fetch(new Request(`https://trust.vireek.com${path}`), {
        ASSETS: pages,
        ENABLED_HOSTS: 'security,trust',
      });
      expect(res.status).toBe(200);
      expect(res.headers.get('x-robots-tag')).toBeNull();
      expect(await res.text()).toContain(`href="https://trust.vireek.com${path}"`);
    }
  });
});
