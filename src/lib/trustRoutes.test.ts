import { describe, expect, it } from 'vitest';
import { decideHost, parseEnabledHosts } from './hosts';
import { trustMode } from './trustHost';
import { TRUST_PATH_MAP, rewriteTrustUrls, stripMovedFromSitemap } from './trustRoutes';

const on = parseEnabledHosts('app,trust');
const decide = (url: string, method = 'GET', enabled = on) => decideHost(new URL(url), method, enabled);
const moved = Object.entries(TRUST_PATH_MAP);

describe('switch off', () => {
  it('changes nothing for any host x path x method', () => {
    for (const h of ['vireek.com', 'www.vireek.com', 'trust.vireek.com', 'localhost'])
      for (const p of ['/', '/trust', '/security', '/sitemap.xml', '/robots.txt'])
        for (const m of ['GET', 'HEAD', 'POST'])
          expect(decide(`https://${h}${p}`, m, parseEnabledHosts('app'))).toEqual({ action: 'default' });
  });
});

describe('apex and www', () => {
  it.each(moved)('redirects %s to %s and keeps the query', (from, to) => {
    for (const h of ['vireek.com', 'www.vireek.com']) {
      expect(decide(`https://${h}${from}?verify=a%20b`)).toMatchObject({
        action: 'redirect',
        location: `https://trust.vireek.com${to}?verify=a%20b`,
      });
    }
  });

  it('never redirects writes, well-known files, embeds, previews or look-alikes', () => {
    for (const m of ['POST', 'PUT', 'DELETE', 'OPTIONS']) expect(decide('https://vireek.com/security', m)).toEqual({ action: 'default' });
    for (const p of ['/.well-known/security.txt', '/embed/badge.v1.js', '/badge', '/subprocessors', '/security.txt', '/trustworthy', '/constructor'])
      expect(decide(`https://vireek.com${p}`)).toEqual({ action: 'default' });
    for (const h of ['localhost', 'x.vercel.app', 'vireek.com.evil.io']) expect(decide(`https://${h}/trust`)).toEqual({ action: 'default' });
  });
});

describe('trust host', () => {
  it.each(moved)('serves %s content at %s as indexable', (internal, clean) => {
    expect(decide(`https://trust.vireek.com${clean}`)).toEqual({ action: 'serve', noindex: false, assetPath: internal });
  });

  it('cannot loop: every redirect chain ends in a served page', () => {
    for (const h of ['vireek.com', 'trust.vireek.com'])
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

  it('sends other pages to the apex, refuses writes and keeps well-known on vireek.com', () => {
    expect(decide('https://trust.vireek.com/pricing?x=1')).toMatchObject({ action: 'redirect', location: 'https://vireek.com/pricing?x=1' });
    expect(decide('https://trust.vireek.com/security', 'POST')).toEqual({ action: 'not-found' });
    expect(decide('https://trust.vireek.com/.well-known/security.txt')).toEqual({ action: 'not-found' });
    expect(decide('https://trust.vireek.com/sitemap-careers.xml')).toEqual({ action: 'not-found' });
    expect(decide('https://trust.vireek.com/assets/a.js')).toEqual({ action: 'serve', noindex: false });
  });

  it('has its own robots and sitemap', () => {
    expect(decide('https://trust.vireek.com/robots.txt')).toMatchObject({ action: 'robots' });
    const map = decide('https://trust.vireek.com/sitemap.xml');
    expect(map.action === 'sitemap' && map.body.match(/<loc>/g)?.length).toBe(moved.length);
  });
});

describe('text rewrites', () => {
  it('rewrites moved URLs only', () => {
    expect(rewriteTrustUrls('"https://vireek.com/trust" https://vireek.com/trust/security?a')).toBe(
      '"https://trust.vireek.com" https://trust.vireek.com/portal?a',
    );
    for (const same of ['https://vireek.com/.well-known/security.txt', 'https://vireek.com/security.txt', 'https://vireek.com/trustworthy'])
      expect(rewriteTrustUrls(same)).toBe(same);
  });

  it('removes only moved entries from the apex sitemap', () => {
    const xml = '<urlset><url><loc>https://vireek.com/trust</loc></url><url><loc>https://vireek.com/pricing</loc></url></urlset>';
    expect(stripMovedFromSitemap(xml)).toBe('<urlset><url><loc>https://vireek.com/pricing</loc></url></urlset>');
  });
});

describe('client switch', () => {
  it('acts only on real Vireek hosts', () => {
    expect(trustMode('trust.vireek.com', on)).toBe('on-trust');
    expect(trustMode('vireek.com', on)).toBe('redirect');
    expect(trustMode('localhost', on)).toBe('off');
    expect(trustMode('trust.vireek.com', parseEnabledHosts(''))).toBe('off');
  });
});
