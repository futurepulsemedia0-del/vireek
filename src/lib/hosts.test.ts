import { describe, expect, it } from 'vitest';
import { APP_ROUTE_PREFIXES, activeHost, decideHost, isAppHostPath, parseEnabledHosts, publicOriginFor } from './hosts';

const on = parseEnabledHosts('app');
const off = parseEnabledHosts(undefined);
const decide = (url: string, method = 'GET', enabled = on) => decideHost(new URL(url), method, enabled);

describe('parseEnabledHosts', () => {
  it('is empty by default and ignores unknown ids', () => {
    expect(off.size).toBe(0);
    expect(parseEnabledHosts('APP , nope').has('app')).toBe(true);
    expect(parseEnabledHosts('status,*').size).toBe(0);
  });
});

describe('switched off', () => {
  const hosts = ['vireek.com', 'www.vireek.com', 'app.vireek.com', 'localhost', 'x.vercel.app'];
  const paths = ['/', '/pricing', '/dashboard', '/oauth/token', '/robots.txt', '/sitemap.xml'];
  it('never changes anything, for any host x path x method', () => {
    for (const h of hosts) for (const p of paths) for (const m of ['GET', 'HEAD', 'POST', 'OPTIONS']) {
      expect(decide(`https://${h}${p}`, m, off)).toEqual({ action: 'default' });
    }
  });
});

describe('app host switched on', () => {
  it('leaves every other host untouched', () => {
    for (const h of ['vireek.com', 'www.vireek.com', 'localhost', 'evil-app.vireek.com', 'app.vireek.com.evil.io']) {
      expect(decide(`https://${h}/pricing`)).toEqual({ action: 'default' });
    }
    expect(activeHost('APP.VIREEK.COM', on)?.id).toBe('app');
  });

  it('serves app routes as noindex, including sub-paths', () => {
    for (const p of APP_ROUTE_PREFIXES) {
      expect(decide(`https://app.vireek.com${p}`)).toEqual({ action: 'serve', noindex: true });
    }
    expect(decide('https://app.vireek.com/dashboard/jobs/1?x=1')).toEqual({ action: 'serve', noindex: true });
  });

  it('sends the root to the dashboard', () => {
    expect(decide('https://app.vireek.com/?a=1')).toEqual({ action: 'redirect', location: 'https://app.vireek.com/dashboard?a=1' });
  });

  it('sends public pages, links and feeds back to the apex', () => {
    for (const p of ['/pricing', '/book/acme', '/t/ABC', '/e/XY12', '/ack/tok', '/invoice/a.b', '/feeds/indeed.xml', '/.well-known/agent-card.json', '/index.html', '/dashboards']) {
      expect(decide(`https://app.vireek.com${p}?q=1`)).toEqual({ action: 'redirect', location: `https://vireek.com${p}?q=1` });
    }
  });

  it('refuses writes to public paths instead of redirecting them', () => {
    for (const m of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
      expect(decide('https://app.vireek.com/oauth/token', m)).toEqual({ action: 'not-found' });
    }
  });

  it('has its own robots.txt and no sitemap', () => {
    expect(decide('https://app.vireek.com/robots.txt')).toEqual({ action: 'robots', body: 'User-agent: *\nAllow: /\n' });
    for (const p of ['/sitemap.xml', '/sitemap-careers.xml', '/sitemap-locations.xml']) {
      expect(decide(`https://app.vireek.com${p}`)).toEqual({ action: 'not-found' });
    }
  });

  it('keeps assets, PWA files and app association files', () => {
    for (const p of ['/assets/a.js', '/sw.js', '/site.webmanifest', '/favicon.ico', '/.well-known/assetlinks.json']) {
      expect(isAppHostPath(p)).toBe(true);
    }
  });
});

describe('publicOriginFor', () => {
  const pub = 'https://vireek.com';
  it('replaces the origin only on an enabled private host', () => {
    expect(publicOriginFor('https://app.vireek.com', 'app.vireek.com', on, pub)).toBe(pub);
    expect(publicOriginFor('https://app.vireek.com', 'app.vireek.com', off, pub)).toBe('https://app.vireek.com');
    expect(publicOriginFor('http://localhost:5173', 'localhost', on, pub)).toBe('http://localhost:5173');
  });
});
