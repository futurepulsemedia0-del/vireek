// worker/academy-host.test.ts
import { describe, expect, it } from 'vitest';
import { decideHost, parseEnabledHosts } from '../src/lib/hosts';
import { renderAcademyHead, stripAcademyFromSitemap } from '../src/lib/academyRoutes';

const on = parseEnabledHosts('academy');
const off = parseEnabledHosts('');
const A = 'https://academy.vireek.com';
const V = 'https://vireek.com';
const go = (url: string, method = 'GET', enabled = on) => decideHost(new URL(url), method, enabled);
const to = (location: string) => ({ action: 'redirect', location, index: true });

describe('academy host: Host x Path x Method', () => {
  it.each([
    [`${A}/`, { action: 'serve', noindex: false, assetPath: '/academy' }],
    [`${A}/?lesson=welcome`, { action: 'serve', noindex: false, assetPath: '/academy' }],
    [`${A}/?track=1`, to(`${V}/academy?track=1`)],
    [`${A}/academy?lesson=welcome`, to(`${A}/?lesson=welcome`)],
    [`${A}/academy/certificate`, to(`${V}/academy/certificate`)],
    [`${A}/certificate`, to(`${V}/academy/certificate`)],
    [`${A}/login`, to(`${V}/login`)],
    [`${A}/assets/x.js`, { action: 'serve', noindex: false }],
    [`${A}/.well-known/assetlinks.json`, { action: 'not-found' }],
  ])('GET and HEAD %s', (url, expected) => {
    expect(go(url)).toEqual(expected);
    expect(go(url, 'HEAD')).toEqual(expected);
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('refuses %s', (method) => {
    for (const path of ['/', '/academy', '/certificate']) expect(go(`${A}${path}`, method)).toEqual({ action: 'not-found' });
  });

  it('answers robots and its own sitemap', () => {
    expect(go(`${A}/robots.txt`)).toMatchObject({ action: 'robots', body: expect.stringContaining(`${A}/sitemap.xml`) });
    expect(go(`${A}/sitemap.xml`)).toMatchObject({ action: 'sitemap', body: expect.stringContaining(`${A}/`) });
  });

  it('moves only the public hub from the apex', () => {
    expect(go(`${V}/academy?lesson=welcome`)).toEqual(to(`${A}/?lesson=welcome`));
    expect(go(`${V}/academy?track=1`)).toEqual({ action: 'default' });
    expect(go(`${V}/academy/certificate`)).toEqual({ action: 'default' });
    expect(go(`${V}/academy`, 'POST')).toEqual({ action: 'default' });
  });

  it('changes nothing while off, on preview or on localhost', () => {
    for (const url of [`${V}/academy`, `${A}/`]) expect(go(url, 'GET', off)).toEqual({ action: 'default' });
    for (const url of ['http://localhost:5173/academy', 'https://x.workers.dev/academy']) {
      expect(go(url)).toEqual({ action: 'default' });
    }
  });

  it('gives the shell its own head and strips only the hub URL', () => {
    const page = renderAcademyHead('<head><title>Home</title><meta property="og:url" content="x"></head>');
    expect(page).not.toContain('<title>Home');
    expect(page).toContain(`<link rel="canonical" href="${A}/">`);
    expect(page).not.toContain('content="x"');
    const xml = `<urlset><url><loc>${V}/academy</loc></url><url><loc>${V}/pricing</loc></url></urlset>`;
    expect(stripAcademyFromSitemap(xml)).toBe(`<urlset><url><loc>${V}/pricing</loc></url></urlset>`);
  });
});
