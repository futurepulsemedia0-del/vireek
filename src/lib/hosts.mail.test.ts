import { describe, expect, it } from 'vitest';
import { decideHost, parseEnabledHosts } from './hosts';
import { isPlatformDomain, normalizeDomain } from '../../supabase/functions/_shared/messaging/emailSettings';

const on = parseEnabledHosts('mail');
const decide = (path: string, method = 'GET', enabled = on) =>
  decideHost(new URL(`https://mail.vireek.com${path}`), method, enabled);

const PATHS = ['/', '/?utm=1', '/pricing', '/dashboard', '/login', '/oauth/token', '/assets/a.js', '/sw.js', '/index.html',
  '/.well-known/assetlinks.json', '/.well-known/apple-app-site-association', '/feeds/indeed.xml'];
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS'];

describe('mail host', () => {
  it('changes nothing while switched off, even when another host is on', () => {
    for (const enabled of [parseEnabledHosts(''), parseEnabledHosts('app')]) {
      for (const p of PATHS) for (const m of METHODS) expect(decide(p, m, enabled)).toEqual({ action: 'default' });
    }
  });

  it('redirects only the root, without the query', () => {
    for (const p of ['/', '/?token=abc']) {
      expect(decide(p)).toEqual({ action: 'redirect', location: 'https://vireek.com/' });
      expect(decide(p, 'HEAD')).toEqual({ action: 'redirect', location: 'https://vireek.com/' });
    }
  });

  it('serves no page, app route, asset or app-link file, for any method', () => {
    for (const p of PATHS.filter((x) => !x.startsWith('/?') && x !== '/')) {
      for (const m of METHODS) expect(decide(p, m)).toEqual({ action: 'not-found' });
    }
    for (const m of ['POST', 'PUT', 'DELETE', 'OPTIONS']) expect(decide('/', m)).toEqual({ action: 'not-found' });
  });

  it('has robots.txt, no sitemap, and serves only its icons and security.txt', () => {
    expect(decide('/robots.txt').action).toBe('robots');
    expect(decide('/sitemap.xml').action).toBe('not-found');
    for (const p of ['/favicon.ico', '/favicon.svg', '/favicon-96x96.png', '/.well-known/security.txt']) {
      expect(decide(p)).toEqual({ action: 'serve', noindex: true });
      expect(decide(p, 'POST')).toEqual({ action: 'not-found' });
    }
  });

  it('does not affect the app host or look-alikes', () => {
    const both = parseEnabledHosts('app,mail');
    expect(decideHost(new URL('https://app.vireek.com/dashboard'), 'GET', both)).toEqual({ action: 'serve', noindex: true });
    for (const h of ['mail.vireek.com.evil.io', 'xmail.vireek.com', 'vireek.com', 'localhost']) {
      expect(decideHost(new URL(`https://${h}/`), 'GET', both)).toEqual({ action: 'default' });
    }
  });
});

describe('platform domains cannot be claimed by a tenant', () => {
  it('blocks the apex and every subdomain', () => {
    for (const d of ['vireek.com', 'mail.vireek.com', 'Send.Mail.Vireek.com', 'https://mail.vireek.com/x', 'a@mail.vireek.com', 'mail.vireek.com.']) {
      expect(normalizeDomain(d)).toBeNull();
    }
    expect(isPlatformDomain('MAIL.VIREEK.COM')).toBe(true);
    for (const d of ['notvireek.com', 'vireek.com.acme.io', 'mail.acme.com']) expect(normalizeDomain(d)).toBe(d);
  });
});
