import { describe, expect, it } from 'vitest';
import { decidePortal, portalClientTarget, redactPortalTokens } from './portalRoutes';
import { portalMode } from './portalHost';
import { customerSiteUrl } from '../../supabase/functions/_shared/customerLinks';

const at = (url: string, method = 'GET') => decidePortal(new URL(url), method);

describe('decidePortal: host x path x method', () => {
  const moved = ['/portal/t', '/portal/t/history', '/portal/t/inventory', '/quote/t', '/sign/t', '/invoice/t', '/review/t'];
  it.each(['vireek.com', 'www.vireek.com', 'app.vireek.com'])('moves token links off %s, reads only', (host) => {
    for (const path of moved) {
      for (const method of ['GET', 'HEAD']) {
        expect(at(`https://${host}${path}?a=1`, method)).toEqual({
          action: 'redirect', location: `https://portal.vireek.com${path}?a=1`, movable: true,
        });
      }
      expect(at(`https://${host}${path}`, 'POST')).toEqual({ action: 'pass' });
    }
  });

  it.each([
    '/', '/portal', '/quote', '/track', '/track/t', '/reschedule/t', '/pay/t', '/embed/x.js',
    '/.well-known/security.txt', '/oauth/token', '/review-requests',
  ])('leaves %s alone on the apex', (path) => {
    expect(at(`https://vireek.com${path}`).action).toBe('pass');
  });

  it('never moves preview, localhost or custom domains', () => {
    for (const host of ['localhost', 'x.vercel.app', 'portal.acme.com']) {
      expect(at(`https://${host}/portal/t`).action).toBe('pass');
    }
  });

  it.each([
    ['/', 'shell'], ['/track', 'shell'], ['/track/', 'shell'], ['/track/t', 'shell'], ['/portal/t/history', 'shell'],
    ['/quote/t', 'shell'], ['/reschedule/t', 'shell'], ['/portal', 'shell'],
    ['/robots.txt', 'robots'], ['/sitemap.xml', 'not-found'], ['/sitemap-careers.xml', 'not-found'],
    ['/assets/a.js', 'file'], ['/sw.js', 'file'], ['/homeowner.webmanifest', 'file'], ['/favicon.ico', 'file'],
    ['/.well-known/security.txt', 'file'], ['/.well-known/assetlinks.json', 'not-found'],
    ['/.well-known/apple-app-site-association', 'not-found'],
    ['/pricing', 'redirect'], ['/dashboard', 'redirect'], ['/pay/t', 'redirect'], ['/book/acme', 'redirect'],
  ])('portal host %s -> %s', (path, action) => {
    expect(at(`https://portal.vireek.com${path}`).action).toBe(action);
  });

  it('refuses writes on the portal host', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(at('https://portal.vireek.com/portal/t', method).action).toBe('not-found');
    }
  });

  it('cannot loop: whatever the portal sends to the apex is not sent back', () => {
    for (const path of ['/pricing', '//evil.example', '/pay/t', '/book/x']) {
      const first = at(`https://portal.vireek.com${path}`);
      if (first.action !== 'redirect') throw new Error(path);
      expect(new URL(first.location).hostname).toBe('vireek.com');
      expect(at(first.location).action).toBe('pass');
    }
  });
});

describe('portalClientTarget', () => {
  const loc = (pathname: string, search = '', hash = '') => ({ pathname, search, hash });
  const browser = { standalone: false, rememberedJob: null };

  it('keeps query and hash', () => {
    expect(portalClientTarget(loc('/quote/t', '?lang=fa', '#x'), browser)).toBe('https://portal.vireek.com/quote/t?lang=fa#x');
  });
  it('never moves an installed tracking app', () => {
    expect(portalClientTarget(loc('/track/t'), { ...browser, standalone: true })).toBeNull();
    expect(portalClientTarget(loc('/track/', '?source=pwa'), browser)).toBeNull();
  });
  it('carries the remembered visit across origins', () => {
    expect(portalClientTarget(loc('/track'), { standalone: false, rememberedJob: 'abc' })).toBe('https://portal.vireek.com/track/abc');
  });
  it('ignores other pages', () => {
    expect(portalClientTarget(loc('/pricing'), browser)).toBeNull();
  });
});

describe('switches and privacy', () => {
  it('is off unless enabled', () => {
    expect(portalMode('portal.vireek.com', new Set())).toBe('off');
    expect(portalMode('portal.vireek.com', new Set(['portal']))).toBe('on-portal');
    expect(portalMode('vireek.com', new Set(['portal']))).toBe('redirect');
    expect(portalMode('localhost', new Set(['portal']))).toBe('off');
  });
  it('redacts tokens', () => {
    expect(redactPortalTokens('GET https://vireek.com/portal/SECRET/history?x=1 then /sign/S2')).toBe(
      'GET https://vireek.com/portal/[redacted]/history?x=1 then /sign/[redacted]',
    );
  });
  it('edge links change only for the exact portal origin', () => {
    expect(customerSiteUrl('https://vireek.com', undefined)).toBe('https://vireek.com');
    expect(customerSiteUrl('https://vireek.com', 'https://evil.example')).toBe('https://vireek.com');
    expect(customerSiteUrl('https://vireek.com', 'https://portal.vireek.com/')).toBe('https://portal.vireek.com');
  });
});
