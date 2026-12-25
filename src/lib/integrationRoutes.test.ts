import { describe, expect, it } from 'vitest';
import { decideHost, parseEnabledHosts, rewriteHostUrls, stripApexSitemap } from './hosts';
import { integrationsMode } from './integrationHost';
import { INTEGRATIONS } from './integrations';
import { INTEGRATION_PATH_MAP, INTEGRATION_SLUGS } from './integrationRoutes';

const on = parseEnabledHosts('integrations,trust');
const decide = (url: string, method = 'GET', enabled = on) => decideHost(new URL(url), method, enabled);
const moved = Object.entries(INTEGRATION_PATH_MAP);

it('lists exactly the slugs of the real catalog', () => {
  expect([...INTEGRATION_SLUGS].sort()).toEqual(INTEGRATIONS.map((i) => i.slug).sort());
});

describe('switch off', () => {
  it('changes nothing for any host x path x method', () => {
    for (const h of ['vireek.com', 'www.vireek.com', 'integrations.vireek.com', 'localhost'])
      for (const p of ['/', '/integrations', '/integrations/stripe', '/marketplace', '/sitemap.xml'])
        for (const m of ['GET', 'HEAD', 'POST'])
          expect(decide(`https://${h}${p}`, m, parseEnabledHosts(''))).toEqual({ action: 'default' });
  });
});

describe('apex and www', () => {
  it.each(moved)('redirects %s to %s and keeps the query', (from, to) => {
    for (const h of ['vireek.com', 'www.vireek.com'])
      expect(decide(`https://${h}${from}?ref=a`)).toMatchObject({ location: `https://integrations.vireek.com${to}?ref=a` });
  });

  it('leaves writes, unknown slugs, the dashboard and previews alone', () => {
    expect(decide('https://vireek.com/integrations', 'POST')).toEqual({ action: 'default' });
    for (const p of ['/integrations/nope', '/dashboard/integrations', '/marketplace-x', '/.well-known/security.txt'])
      expect(decide(`https://vireek.com${p}`)).toEqual({ action: 'default' });
    expect(decide('http://localhost/integrations')).toEqual({ action: 'default' });
  });

  it('still redirects trust paths when both hosts are on', () => {
    expect(decide('https://vireek.com/trust')).toMatchObject({ location: 'https://trust.vireek.com' });
  });
});

describe('catalog host', () => {
  it.each(moved)('serves %s content at %s', (internal, clean) => {
    expect(decide(`https://integrations.vireek.com${clean}`)).toEqual({ action: 'serve', noindex: false, assetPath: internal });
  });

  it('cannot loop', () => {
    for (const h of ['vireek.com', 'integrations.vireek.com'])
      for (const [from] of moved) {
        let url = `https://${h}${from}/`;
        let hops = 0;
        for (let d = decide(url); d.action === 'redirect'; d = decide(url)) {
          url = d.location;
          expect(++hops).toBeLessThan(3);
        }
        expect(decide(url)).toMatchObject({ action: 'serve' });
      }
  });

  it('sends other pages to the apex, refuses writes and hides well-known', () => {
    expect(decide('https://integrations.vireek.com/pricing')).toMatchObject({ location: 'https://vireek.com/pricing' });
    expect(decide('https://integrations.vireek.com/stripe', 'POST')).toEqual({ action: 'not-found' });
    expect(decide('https://integrations.vireek.com/.well-known/security.txt')).toEqual({ action: 'not-found' });
    expect(decide('https://integrations.vireek.com/assets/a.js')).toEqual({ action: 'serve', noindex: false });
  });
});

describe('text rewrites', () => {
  it('rewrites by the host that is serving', () => {
    expect(rewriteHostUrls('integrations.vireek.com', 'https://vireek.com/integrations/stripe')).toBe(
      'https://integrations.vireek.com/stripe',
    );
    expect(rewriteHostUrls('trust.vireek.com', 'https://vireek.com/integrations')).toBe('https://vireek.com/integrations');
  });

  it('strips only entries of enabled hosts from the apex sitemap', () => {
    const xml = ['/trust', '/integrations/stripe', '/pricing'].map((p) => `<url><loc>https://vireek.com${p}</loc></url>`).join('');
    expect(stripApexSitemap(xml, parseEnabledHosts('integrations'))).not.toContain('/stripe');
    expect(stripApexSitemap(xml, parseEnabledHosts('integrations'))).toContain('/trust');
  });
});

it('client switch acts only on real Vireek hosts', () => {
  expect(integrationsMode('integrations.vireek.com', on)).toBe('on-host');
  expect(integrationsMode('app.vireek.com', on)).toBe('redirect');
  expect(integrationsMode('localhost', on)).toBe('off');
});
