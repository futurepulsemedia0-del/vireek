import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import worker from './index';
import { communityClientTarget } from '../src/lib/communityRoutes';

const shell = readFileSync('index.html', 'utf8');
const assets = {
  async fetch(input: Request | string | URL): Promise<Response> {
    const path = new URL(input instanceof Request ? input.url : input).pathname;
    if (path === '/_spa.html') return new Response(shell, { headers: { 'Content-Type': 'text/html' } });
    if (path === '/assets/app.js') return new Response('1', { headers: { 'Content-Type': 'text/javascript' } });
    return new Response('nf', { status: 404 });
  },
};
const call = (url: string, init: RequestInit = {}, hosts = 'community', extra = {}) =>
  worker.fetch(new Request(url, init), { ASSETS: assets, ENABLED_HOSTS: hosts, ...extra } as never);
const H = 'https://community.vireek.com';
const ID = '0b6f2a3e-1111-4222-8333-944445555666';

describe('community host: Host x Path x Method', () => {
  it.each([
    ['GET', '/', 200, null],
    ['HEAD', '/', 200, null],
    ['GET', '/forum', 200, 'noindex'],
    ['GET', `/forum/${ID}`, 200, 'noindex'],
    ['GET', '/login', 200, 'noindex'],
    ['GET', '/assets/app.js', 200, null],
    ['POST', '/', 404, 'noindex'],
    ['POST', '/forum', 404, 'noindex'],
    ['GET', '/.well-known/assetlinks.json', 404, 'noindex'],
    ['GET', '/sitemap-blog.xml', 404, 'noindex'],
  ])('%s %s -> %i', async (method, path, status, robots) => {
    const res = await call(`${H}${path}`, { method });
    expect(res.status).toBe(status);
    if (robots) expect(res.headers.get('X-Robots-Tag')).toContain(robots);
    else expect(res.headers.get('X-Robots-Tag')).toBeNull();
  });

  it.each([
    [`https://vireek.com/community?utm_source=x`, `${H}/?utm_source=x`],
    [`${H}/community`, `${H}/`],
    [`${H}/dashboard/community/${ID}`, `${H}/forum/${ID}`],
    [`${H}/forum/`, `${H}/forum`],
    [`${H}/pricing?a=1`, 'https://vireek.com/pricing?a=1'],
  ])('302 %s', async (from, to) => {
    const res = await call(from);
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe(to);
  });

  it('becomes 301 only when asked', async () => {
    const res = await call('https://vireek.com/community', {}, 'community', { COMMUNITY_REDIRECT_STATUS: '301' });
    expect(res.status).toBe(301);
  });

  it('does nothing while the switch is off', async () => {
    expect((await call('https://vireek.com/community', {}, '')).status).toBe(200);
  });

  it('serves its own head, CSP, robots and sitemap', async () => {
    const page = await call(`${H}/`);
    expect(page.headers.get('Content-Security-Policy')).toBeTruthy();
    const html = await page.text();
    expect(html).toContain(`<link rel="canonical" href="${H}/">`);
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(await (await call(`${H}/robots.txt`)).text()).toContain(`${H}/sitemap.xml`);
    expect(await (await call(`${H}/sitemap.xml`)).text()).toContain(`<loc>${H}/</loc>`);
  });
});

describe('community client rules', () => {
  const on = new Set(['community', 'app'] as const);
  const go = (host: string, path: string, suffix = '') => communityClientTarget(host, path, suffix, on);

  it('keeps the OAuth result when /dashboard becomes the forum', () => {
    expect(go('community.vireek.com', '/dashboard', '#x=1')).toEqual({ kind: 'navigate', to: '/forum#x=1' });
  });
  it('sends product screens to the app host and never moves preview or localhost', () => {
    expect(go('community.vireek.com', '/dashboard/jobs')).toEqual({ kind: 'leave', to: 'https://app.vireek.com/dashboard/jobs' });
    expect(go('localhost', '/community')).toEqual({ kind: 'pass' });
    expect(go('vireek.com', '/community')).toEqual({ kind: 'leave', to: `${H}/` });
  });
});
