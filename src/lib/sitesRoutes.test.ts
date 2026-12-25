import { describe, expect, it } from 'vitest';
import {
  decideSites,
  matchSitesPage,
  movedPageUrl,
  parseSitesHost,
  publicPageOrigin,
  sitesConfig,
} from './sitesRoutes';

const on = sitesConfig(true, 'vireek.app', '')!;
const all = sitesConfig(true, 'vireek.app', '1')!;
const held = ['vireek.app'];
const act = (url: string, method = 'GET', cfg = on) => decideSites(new URL(url), method, cfg, held).action;

describe('configuration', () => {
  it('needs both the switch and an explicit host', () => {
    expect(sitesConfig(false, 'vireek.app', '1')).toBeNull();
    expect(sitesConfig(true, undefined, '1')).toBeNull();
    expect(sitesConfig(true, '', '1')).toBeNull();
  });
  it('refuses names that share cookies with the product or are not a public domain', () => {
    for (const bad of ['vireek.com', 'sites.vireek.com', 'x.vercel.app', 'a.workers.dev', 'localhost', 'https://vireek.app', 'vireek.app/x']) {
      expect(parseSitesHost(bad), bad).toBeNull();
    }
    expect(parseSitesHost(' Vireek.App. ')).toBe('vireek.app');
  });
});

describe('page matching', () => {
  it('accepts one safe segment only', () => {
    expect(matchSitesPage('/lp/spring/')?.path).toBe('/lp/spring');
    for (const p of ['/lp', '/lp/', '/lp/a/b', '/lp/%2e%2e', '/lp/..', '/book/<x>', '/Lp/a']) expect(matchSitesPage(p), p).toBeNull();
  });
});

describe('Host × Path × Method', () => {
  const paths = ['/lp/acme', '/book/acme', '/', '/login', '/dashboard', '/pricing'];
  const methods = ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS'];

  it.each(['vireek.com', 'www.vireek.com', 'app.vireek.com'])('%s only moves reads of /lp', (host) => {
    for (const path of paths) {
      for (const method of methods) {
        const moved = path === '/lp/acme' && (method === 'GET' || method === 'HEAD');
        expect(act(`https://${host}${path}`, method), `${method} ${path}`).toBe(moved ? 'redirect' : 'pass');
      }
    }
  });
  it.each(['localhost', 'vireek.pages.workers.dev', 'preview.vercel.app', 'customer-domain.com', 'trust.vireek.com'])(
    '%s is never touched',
    (host) => {
      for (const path of paths) for (const method of methods) expect(act(`https://${host}${path}`, method)).toBe('pass');
    },
  );
  it('refuses every write on the customer domain', () => {
    for (const path of paths) for (const method of methods.slice(2)) expect(act(`https://vireek.app${path}`, method)).toBe('not-found');
  });
  it.each([
    ['/lp/acme', 'page'],
    ['/book/acme', 'page'],
    ['/', 'home'],
    ['/robots.txt', 'robots'],
    ['/sitemap.xml', 'sitemap'],
    ['/assets/a.js', 'asset'],
    ['/favicon.svg', 'asset'],
    ['/.well-known/security.txt', 'asset'],
    ['/.well-known/assetlinks.json', 'not-found'],
    ['/.well-known/oauth-authorization-server', 'not-found'],
    ['/sw.js', 'not-found'],
    ['/site.webmanifest', 'not-found'],
    ['/feeds/indeed.xml', 'not-found'],
    ['/lp/a/b', 'not-found'],
    ['/login', 'redirect'],
    ['/dashboard', 'redirect'],
  ])('vireek.app%s -> %s', (path, action) => {
    expect(act(`https://vireek.app${path}`)).toBe(action);
  });
});

describe('redirects and links', () => {
  it('keeps the query and uses a constant destination', () => {
    expect(movedPageUrl('vireek.com', '/lp/acme/', '?utm_source=a&ref=1', on)).toBe('https://vireek.app/lp/acme?utm_source=a&ref=1');
  });
  it('moves booking only with its own switch', () => {
    expect(movedPageUrl('vireek.com', '/book/acme', '?rl=t', on)).toBeNull();
    expect(movedPageUrl('vireek.com', '/book/acme', '?rl=t', all)).toBe('https://vireek.app/book/acme?rl=t');
  });
  it('prints the new origin only on product hosts', () => {
    expect(publicPageOrigin('lp', 'vireek.com', 'https://vireek.com', on)).toBe('https://vireek.app');
    expect(publicPageOrigin('book', 'vireek.com', 'https://vireek.com', on)).toBe('https://vireek.com');
    expect(publicPageOrigin('lp', 'localhost', 'http://localhost:5173', all)).toBe('http://localhost:5173');
    expect(publicPageOrigin('lp', 'vireek.com', 'https://vireek.com', null)).toBe('https://vireek.com');
  });
  it('fails closed when the domain is routed before the switch is on', () => {
    for (const host of ['vireek.app', 'www.vireek.app']) {
      expect(decideSites(new URL(`https://${host}/login`), 'GET', null, held).action).toBe('not-found');
    }
    expect(decideSites(new URL('https://vireek.com/lp/a'), 'GET', null, held).action).toBe('pass');
  });
});
