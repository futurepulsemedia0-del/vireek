import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import worker from './index';
import { handleGo } from './go';
import { GO_LINKS, goDestination, isAllowedDestination } from '../src/lib/goRoutes';
import { OPTIONAL_HOSTS } from '../src/lib/hosts';

const assets = { fetch: async () => new Response('file') };
const env = (hosts?: string) => ({ ASSETS: assets, ENABLED_HOSTS: hosts });
const same = (res: Response) => res;
const HOST = 'https://go.vireek.com';
// Test data only.
const LINKS = { demo: 'https://vireek.com/?utm_source=test' };
const call = (path: string, method = 'GET') => handleGo(new Request(`${HOST}${path}`, { method }), env('go'), same, LINKS);

describe('go.vireek.com', () => {
  it('is registered once and off by default', async () => {
    expect(OPTIONAL_HOSTS.filter((h) => h.id === 'go')).toHaveLength(1);
    expect(await handleGo(new Request(`${HOST}/demo`), env(), same, LINKS)).toBeNull();
    expect(await handleGo(new Request('https://vireek.com/demo'), env('go'), same, LINKS)).toBeNull();
  });

  it('ships only allowed destinations', () => {
    for (const to of Object.values(GO_LINKS)) expect(isAllowedDestination(to), to).toBe(true);
  });

  it('refuses destinations outside the list', () => {
    for (const bad of ['http://vireek.com/', 'https://evil.com/', 'https://vireek.com.evil.com/', 'https://evilvireek.com/',
      'https://a@vireek.com/', 'https://vireek.com:8443/', 'javascript:alert(1)', `${HOST}/demo`]) {
      expect(isAllowedDestination(bad), bad).toBe(false);
    }
    expect(goDestination('/x', { x: 'https://evil.com/' })).toBeNull();
    for (const path of ['/__proto__', '/constructor', '//evil.com', '/https://evil.com', '/demo/', '/DEMO']) {
      expect(goDestination(path, LINKS), path).toBeNull();
    }
  });

  it('path x method matrix', async () => {
    const ok: Record<string, number> = { '/demo': 302, '/robots.txt': 200, '/favicon.ico': 200, '/.well-known/security.txt': 200 };
    for (const path of [...Object.keys(ok), '/', '/unknown', '/sitemap.xml', '/dashboard', '/partners', '/.well-known/assetlinks.json']) {
      for (const method of ['GET', 'HEAD', 'POST', 'OPTIONS']) {
        const res = (await call(path, method))!;
        const read = method === 'GET' || method === 'HEAD';
        expect(res.status, `${method} ${path}`).toBe(read ? ok[path] ?? 404 : 404);
        expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
        expect(res.headers.get('Set-Cookie')).toBeNull();
        expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
      }
    }
  });

  it('never takes the destination from the query', async () => {
    const res = (await call('/demo?to=https://evil.com&url=https://evil.com'))!;
    expect(res.headers.get('Location')).toBe(LINKS.demo);
  });

  it('limits requests and survives a limiter outage', async () => {
    const run = (limit: () => Promise<{ success: boolean }>) =>
      handleGo(new Request(`${HOST}/demo`), { ...env('go'), GO_RATE_LIMIT: { limit } }, same, LINKS);
    expect((await run(async () => ({ success: false })))!.status).toBe(429);
    expect((await run(async () => { throw new Error('down'); }))!.status).toBe(302);
  });

  it('counts followed links only, by slug only', async () => {
    const points: unknown[] = [];
    const counted = { ...env('go'), GO_CLICKS: { writeDataPoint: (p: unknown) => void points.push(p) } };
    for (const [path, method] of [['/demo', 'GET'], ['/demo', 'HEAD'], ['/demo', 'POST'], ['/unknown', 'GET']]) {
      await handleGo(new Request(`${HOST}${path}`, { method, headers: { 'user-agent': 'x', 'cf-connecting-ip': '1.2.3.4' } }), counted, same, LINKS);
    }
    expect(points).toEqual([{ blobs: ['demo'], doubles: [1], indexes: ['demo'] }]);
  });

  it('lists only pages that are in the sitemap', () => {
    const sitemap = readFileSync('public/sitemap.xml', 'utf8');
    expect(Object.keys(GO_LINKS).length).toBeGreaterThan(0);
    for (const to of Object.values(GO_LINKS)) {
      const u = new URL(to);
      expect(sitemap, to).toContain(`<loc>${u.origin}${u.pathname}</loc>`);
    }
  });

  it('is wired into the Worker', async () => {
    for (const path of ['/', '/partners', '/sandbox', '/dashboard']) {
      const res = await worker.fetch(new Request(`${HOST}${path}`), env('go,partners,sandbox,app') as never);
      expect(res.status, path).toBe(404);
    }
  });
});
