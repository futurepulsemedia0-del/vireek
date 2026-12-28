// worker/marketplace-host.test.ts
import { describe, expect, it } from 'vitest';
import { decideHost, parseEnabledHosts, stripApexSitemap } from '../src/lib/hosts';
import { rewriteMarketplaceUrls } from '../src/lib/marketplaceRoutes';

const on = parseEnabledHosts('marketplace,integrations');
const off = parseEnabledHosts('integrations');
const M = 'https://marketplace.vireek.com';
const I = 'https://integrations.vireek.com';
const V = 'https://vireek.com';
const go = (url: string, method = 'GET', enabled = on) => decideHost(new URL(url), method, enabled);
const to = (location: string) => ({ action: 'redirect', location, index: true });

describe('marketplace host: Host x Path x Method', () => {
  it.each([
    [`${M}/`, { action: 'serve', noindex: false, assetPath: '/marketplace' }],
    [`${M}/marketplace?utm_source=a`, to(`${M}/?utm_source=a`)],
    [`${M}/integrations/stripe`, to(`${V}/integrations/stripe`)],
    [`${M}/login`, to(`${V}/login`)],
    [`${M}/assets/x.js`, { action: 'serve', noindex: false }],
    [`${M}/.well-known/assetlinks.json`, { action: 'not-found' }],
    [`${V}/marketplace`, to(`${M}/`)],
    [`https://www.vireek.com/marketplace/`, to(`${M}/`)],
    [`${I}/marketplace?a=1`, to(`${M}/?a=1`)],
  ])('GET and HEAD %s', (url, expected) => {
    expect(go(url)).toEqual(expected);
    expect(go(url, 'HEAD')).toEqual(expected);
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('refuses %s', (method) => {
    expect(go(`${M}/`, method)).toEqual({ action: 'not-found' });
    expect(go(`${V}/marketplace`, method)).toEqual({ action: 'default' });
  });

  it('answers robots and its own sitemap', () => {
    expect(go(`${M}/robots.txt`)).toMatchObject({ action: 'robots', body: expect.stringContaining(`${M}/sitemap.xml`) });
    expect(go(`${M}/sitemap.xml`)).toMatchObject({ action: 'sitemap', body: expect.stringContaining(`${M}/`) });
  });

  it('leaves integrations exactly as before while off', () => {
    expect(go(`${V}/marketplace`, 'GET', off)).toEqual(to(`${I}/marketplace`));
    expect(go(`${I}/marketplace`, 'GET', off)).toMatchObject({ action: 'serve', assetPath: '/marketplace' });
    expect(go(`${M}/`, 'GET', off)).toEqual({ action: 'default' });
  });

  it('keeps one canonical: no other sitemap lists the catalog', () => {
    expect(go(`${I}/sitemap.xml`)).toMatchObject({ body: expect.not.stringContaining('/marketplace<') });
    const xml = `<urlset><url><loc>${V}/marketplace</loc></url><url><loc>${V}/pricing</loc></url></urlset>`;
    expect(stripApexSitemap(xml, parseEnabledHosts('marketplace'))).toBe(`<urlset><url><loc>${V}/pricing</loc></url></urlset>`);
    expect(rewriteMarketplaceUrls(`${V}/marketplace ${I}/marketplace ${V}/marketplace-x`)).toBe(`${M}/ ${M}/ ${V}/marketplace-x`);
  });

  it('never moves preview or localhost', () => {
    for (const url of ['http://localhost:5173/marketplace', 'https://x.workers.dev/marketplace']) {
      expect(go(url)).toEqual({ action: 'default' });
    }
  });
});
