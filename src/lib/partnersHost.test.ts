import { describe, expect, it } from 'vitest';
import { parseEnabledHosts, publicOriginFor } from './hosts';
import {
  decidePartners, movedPath, partnersCanonical, partnersClientTarget, partnersSitemap,
  rewritePartnersUrls, stripPartnersFromSitemap,
} from './partnersRoutes';

const on = parseEnabledHosts('partners');
const off = parseEnabledHosts('');
const isFile = (p: string) => p.startsWith('/assets/') || p === '/favicon.ico';
const decide = (url: string, method = 'GET', enabled = on) => decidePartners(new URL(url), method, enabled, isFile);
const to = (location: string) => ({ action: 'redirect', location });

describe('partners host: switch off', () => {
  it.each(['https://vireek.com/partners', 'https://partners.vireek.com/', 'https://vireek.com/partner-portal'])('%s passes', (u) => {
    expect(decide(u, 'GET', off)).toEqual({ action: 'pass' });
  });
});

describe('partners host: old addresses', () => {
  it.each([
    ['https://vireek.com/partners', 'https://partners.vireek.com'],
    ['https://vireek.com/partners/?utm_source=a', 'https://partners.vireek.com/?utm_source=a'],
    ['https://www.vireek.com/affiliate?x=1', 'https://partners.vireek.com/affiliate?x=1'],
    ['https://vireek.com/partner-portal', 'https://partners.vireek.com/partner-portal'],
    ['https://app.vireek.com/partner-portal/tier', 'https://partners.vireek.com/partner-portal/tier'],
  ])('%s moves', (from, location) => {
    for (const method of ['GET', 'HEAD']) expect(decide(from, method)).toEqual(to(location));
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) expect(decide(from, method)).toEqual({ action: 'pass' });
  });
  it.each([
    'https://vireek.com/', 'https://vireek.com/r/AB12', 'https://vireek.com/partners/directory',
    'https://vireek.com/partner-portalx', 'https://vireek.com/.well-known/security.txt',
    'https://vireek.com/staff/partners', 'https://vireek.com/embed/badge.v1.js',
    'http://localhost/partners', 'https://vireek.vercel.app/partners', 'https://trust.vireek.com/partners',
  ])('%s stays', (u) => expect(decide(u)).toEqual({ action: 'pass' }));
});

describe('partners host: requests on the host', () => {
  const h = 'https://partners.vireek.com';
  it('serves public pages from their existing routes', () => {
    expect(decide(`${h}/`)).toEqual({ action: 'page', assetPath: '/partners' });
    expect(decide(`${h}/affiliate`)).toEqual({ action: 'page', assetPath: '/affiliate' });
  });
  it.each(['/partner-portal', '/partner-portal/apply', '/login', '/mfa', '/reset-password', '/verify-email'])('%s is private app', (p) => {
    expect(decide(h + p)).toEqual({ action: 'app' });
  });
  it('normalises old and slashed forms without looping', () => {
    expect(decide(`${h}/partners?a=1`)).toEqual(to(`${h}/?a=1`));
    expect(decide(`${h}/affiliate/`)).toEqual(to(`${h}/affiliate`));
  });
  it.each([['/r/AB12', '/r/AB12'], ['/signup', '/signup'], ['/pricing?x=1', '/pricing?x=1'], ['/dashboard', '/dashboard']])(
    '%s goes to the public site', (p, q) => expect(decide(h + p)).toEqual(to(`https://vireek.com${q}`)),
  );
  it('never redirects writes or .well-known', () => {
    expect(decide(`${h}/partner-portal`, 'POST')).toEqual({ action: 'not-found' });
    expect(decide(`${h}/oauth/token`, 'POST')).toEqual({ action: 'not-found' });
    expect(decide(`${h}/.well-known/assetlinks.json`)).toEqual({ action: 'not-found' });
    expect(decide(`${h}/.well-known/security.txt`)).toEqual({ action: 'file' });
  });
  it('serves files, robots and its own sitemap', () => {
    expect(decide(`${h}/assets/a.js`)).toEqual({ action: 'file' });
    expect(decide(`${h}/robots.txt`)).toEqual({ action: 'robots' });
    expect(decide(`${h}/sitemap.xml`)).toEqual({ action: 'sitemap' });
    expect(partnersSitemap()).toContain('<loc>https://partners.vireek.com/affiliate</loc>');
  });
  it('every redirect target is final (no loops)', () => {
    const paths = ['/', '/partners', '/partners/', '/affiliate', '/affiliate/', '/partner-portal', '/partner-portal/', '/r/x', '/signup', '/login', '/pricing'];
    for (const host of ['vireek.com', 'www.vireek.com', 'app.vireek.com', 'partners.vireek.com']) {
      for (const p of paths) {
        const first = decide(`https://${host}${p}`);
        if (first.action !== 'redirect') continue;
        expect(decide(first.location).action, `${host}${p}`).not.toBe('redirect');
      }
    }
  });
});

describe('partners host: browser navigation', () => {
  it('leaves the public site for moved pages and keeps query and hash', () => {
    expect(partnersClientTarget('vireek.com', '/affiliate', '?a=1#b', on)).toEqual({ kind: 'leave', to: 'https://partners.vireek.com/affiliate?a=1#b' });
  });
  it('maps home, old path and dashboard on the host', () => {
    const t = (p: string) => partnersClientTarget('partners.vireek.com', p, '', on);
    expect(t('/')).toEqual({ kind: 'home-page' });
    expect(t('/partners')).toEqual({ kind: 'navigate', to: '/' });
    expect(t('/dashboard')).toEqual({ kind: 'navigate', to: '/partner-portal' });
    expect(t('/signup')).toEqual({ kind: 'leave', to: 'https://vireek.com/signup' });
    expect(t('/partner-portal/tier')).toEqual({ kind: 'stay' });
  });
  it('does nothing while off or on unrelated hosts', () => {
    expect(partnersClientTarget('vireek.com', '/partners', '', off)).toEqual({ kind: 'stay' });
    expect(partnersClientTarget('localhost', '/partners', '', on)).toEqual({ kind: 'stay' });
  });
});

describe('partners host: URLs', () => {
  it('rewrites only moved addresses', () => {
    expect(rewritePartnersUrls('"https://vireek.com/partners" https://vireek.com/partner-portal/tier')).toBe('"https://partners.vireek.com" https://partners.vireek.com/partner-portal/tier');
    for (const same of ['https://vireek.com/partners/directory', 'https://vireek.com/affiliate.png', 'https://vireek.com/']) {
      expect(rewritePartnersUrls(same)).toBe(same);
    }
    expect(partnersCanonical('https://vireek.com/partners', off)).toBe('https://vireek.com/partners');
    expect(movedPath('/affiliate/x')).toBeNull();
  });
  it('strips moved pages from the apex sitemap', () => {
    const xml = '<urlset>\n<url><loc>https://vireek.com/partners</loc></url>\n<url><loc>https://vireek.com/pricing</loc></url></urlset>';
    expect(stripPartnersFromSitemap(xml)).toBe('<urlset>\n<url><loc>https://vireek.com/pricing</loc></url></urlset>');
  });
  it('keeps outbound links on the public origin', () => {
    expect(publicOriginFor('https://partners.vireek.com', 'partners.vireek.com', on, 'https://vireek.com')).toBe('https://vireek.com');
  });
});
