import { describe, expect, it } from 'vitest';
import {
  APEX_HOLD_COOKIE, APP_MOVED_PREFIXES, APP_ROUTE_PREFIXES, activeHost, apexRedirect, clientHostDecision, decideHost, hasApexHold,
  isAppHostPath, isMovedPath, parseEnabledHosts, parseRedirectStatus, publicOriginFor,
} from './hosts';

const on = parseEnabledHosts('app');
const off = parseEnabledHosts(undefined);
const decide = (url: string, method = 'GET', enabled = on) => decideHost(new URL(url), method, enabled);

describe('parseEnabledHosts', () => {
  it('is empty by default and ignores unknown ids', () => {
    expect(off.size).toBe(0);
    expect(parseEnabledHosts('APP , nope').has('app')).toBe(true);
    expect(parseEnabledHosts('nope,*').size).toBe(0);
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
    for (const p of ['/pricing', '/book/acme', '/t/ABC', '/e/XY12', '/ack/tok', '/invoice/a.b', '/feeds/indeed.xml', '/dashboards', '/invoices']) {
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

const PUBLIC_PATHS = ['/', '/pricing', '/blog/x', '/book/acme', '/invoice/t', '/quote/t', '/track/t', '/portal/t', '/talent/me',
  '/roadmap', '/integrations', '/academy/certificate', '/r/CODE', '/app-move', '/dashboards', '/loginx', '/onboarding-guide'];
const NEVER = ['/oauth/token', '/oauth/register', '/oauth/revoke', '/.well-known/oauth-authorization-server',
  '/.well-known/agent-card.json', '/embed/badge.v1.js', '/badge-api/verify', '/feeds/indeed.xml', '/offline.html'];

describe('host x path x method matrix', () => {
  const hosts = ['vireek.com', 'www.vireek.com', 'app.vireek.com', 'localhost', 'x.vercel.app', 'shop.acme.com'];
  const paths = [...new Set([...APP_ROUTE_PREFIXES, ...PUBLIC_PATHS, ...NEVER, '/dashboard/jobs/1'])];
  const methods = ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS'];

  it('redirects only reads of moved routes on the apex hosts', () => {
    for (const h of hosts) for (const p of paths) for (const m of methods) {
      const out = apexRedirect(new URL(`https://${h}${p}?a=1&b=2`), m, on, 302, null);
      const should = (h === 'vireek.com' || h === 'www.vireek.com') && (m === 'GET' || m === 'HEAD') && isMovedPath(p);
      expect(out, `${m} ${h}${p}`).toBe(should ? `https://app.vireek.com${p}?a=1&b=2` : null);
    }
  });

  it('never loops: a redirect target is always served by the app host', () => {
    for (const p of APP_MOVED_PREFIXES) {
      expect(decide(`https://app.vireek.com${p}`).action).toBe('serve');
      expect(clientHostDecision({ hostname: 'app.vireek.com', pathname: p, search: '', hash: '' }, on, true)).toEqual({ action: 'stay' });
    }
    for (const p of PUBLIC_PATHS) {
      expect(clientHostDecision({ hostname: 'vireek.com', pathname: p, search: '', hash: '' }, on, true)).toEqual({ action: 'stay' });
    }
  });

  it('keeps status pages, embeds and protocol endpoints where they are', () => {
    for (const p of [...NEVER, '/offline', '/maintenance', '/error']) expect(isMovedPath(p), p).toBe(false);
  });
});

describe('redirect switch', () => {
  const url = new URL('https://vireek.com/dashboard');
  it('needs both the enabled host and an exact status', () => {
    expect(parseRedirectStatus('302')).toBe(302);
    expect(parseRedirectStatus(' 301 ')).toBe(301);
    for (const v of [undefined, '', 'true', '307', '30']) expect(parseRedirectStatus(v)).toBeNull();
    expect(apexRedirect(url, 'GET', off, 302, null)).toBeNull();
    expect(apexRedirect(url, 'GET', on, null, null)).toBeNull();
  });
  it('holds a browser with unsent changes', () => {
    expect(hasApexHold(`a=1; ${APEX_HOLD_COOKIE}=1`)).toBe(true);
    for (const c of [null, '', `${APEX_HOLD_COOKIE}=0`, `x${APEX_HOLD_COOKIE}=1`]) expect(hasApexHold(c)).toBe(false);
    expect(apexRedirect(url, 'GET', on, 302, `${APEX_HOLD_COOKIE}=1`)).toBeNull();
  });
});

describe('client navigation', () => {
  const at = (hostname: string, pathname: string) => ({ hostname, pathname, search: '?q=1', hash: '#h' });
  it('keeps query and hash in both directions', () => {
    expect(clientHostDecision(at('vireek.com', '/login'), on, true)).toEqual({ action: 'leave', to: 'app', url: 'https://app.vireek.com/login?q=1#h' });
    expect(clientHostDecision(at('app.vireek.com', '/pricing'), on, false)).toEqual({ action: 'leave', to: 'public', url: 'https://vireek.com/pricing?q=1#h' });
    expect(clientHostDecision(at('app.vireek.com', '/'), on, true)).toEqual({ action: 'internal', to: '/dashboard?q=1#h' });
  });
  it('does nothing when switched off or on other hosts', () => {
    expect(clientHostDecision(at('vireek.com', '/dashboard'), on, false)).toEqual({ action: 'stay' });
    expect(clientHostDecision(at('vireek.com', '/dashboard'), off, true)).toEqual({ action: 'stay' });
    for (const h of ['localhost', 'x.vercel.app', 'shop.acme.com']) expect(clientHostDecision(at(h, '/dashboard'), on, true)).toEqual({ action: 'stay' });
  });
});
