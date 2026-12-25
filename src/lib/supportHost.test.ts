import { describe, expect, it } from 'vitest';
import { clientHostAction, decideHost, helpCanonical, parseEnabledHosts, supportPathFor } from './hosts';

const on = parseEnabledHosts('support');
const off = parseEnabledHosts('');
const decide = (url: string, method = 'GET', enabled = on) => decideHost(new URL(url), method, enabled);
const S = 'https://support.vireek.com';

describe('switched off (default)', () => {
  it('changes nothing on any host, path or method', () => {
    for (const url of [`${S}/`, `${S}/x`, 'https://vireek.com/help', 'https://vireek.com/help/x']) {
      for (const m of ['GET', 'HEAD', 'POST']) expect(decide(url, m, off)).toEqual({ action: 'default' });
    }
  });
});

describe('apex -> support', () => {
  it.each([
    ['https://vireek.com/help', `${S}/`],
    ['https://vireek.com/help/', `${S}/`],
    ['https://www.vireek.com/help/x?q=1', `${S}/x?q=1`],
  ])('%s', (from, location) => expect(decide(from)).toEqual({ action: 'redirect', location }));

  it('never moves writes, look-alike paths, previews or localhost', () => {
    expect(decide('https://vireek.com/help', 'POST')).toEqual({ action: 'default' });
    for (const url of ['https://vireek.com/helpdesk', 'https://vireek.com/help/a/b', 'https://vireek.com/contact',
      'http://localhost:5173/help', 'https://vireek-x.vercel.app/help']) expect(decide(url)).toEqual({ action: 'default' });
  });
});

describe('support host matrix', () => {
  it.each([
    ['/', { action: 'page', source: '/help' }],
    ['/reset-password-x', { action: 'page', source: '/help/reset-password-x' }],
    ['/help/x?q=1', { action: 'redirect', location: `${S}/x?q=1` }],
    ['/x/', { action: 'redirect', location: `${S}/x` }],
    ['/sitemap.xml', { action: 'file', path: '/sitemap-support.xml' }],
    ['/sitemap-careers.xml', { action: 'not-found' }],
    ['/.well-known/security.txt', { action: 'serve', noindex: false }],
    ['/.well-known/apple-app-site-association', { action: 'not-found' }],
    ['/assets/a.js', { action: 'serve', noindex: false }],
    ['/favicon.ico', { action: 'serve', noindex: false }],
    ['/dashboard/support', { action: 'redirect', location: 'https://vireek.com/dashboard/support' }],
  ])('GET %s', (path, expected) => expect(decide(S + path)).toEqual(expected));

  it('refuses every write and serves its own robots.txt', () => {
    for (const p of ['/', '/help', '/x', '/.well-known/security.txt']) expect(decide(S + p, 'POST')).toEqual({ action: 'not-found' });
    expect(decide(`${S}/robots.txt`)).toMatchObject({ action: 'robots', body: expect.stringContaining(`${S}/sitemap.xml`) });
  });
});

describe('canonical and client routing', () => {
  it('maps canonical URLs by switch', () => {
    expect(helpCanonical('/help', off)).toBe('https://vireek.com/help');
    expect(helpCanonical('/help#billing', on)).toBe(`${S}/#billing`);
    expect(helpCanonical('/help/x', on)).toBe(`${S}/x`);
    expect(supportPathFor('/contact')).toBeNull();
  });
  const act = (hostname: string, pathname: string, initial = false) =>
    clientHostAction({ hostname, pathname, search: '?a=1', hash: '#h', initial, enabled: on });
  it('keeps query and hash, and never bounces a first load', () => {
    expect(act('vireek.com', '/help/x')).toEqual({ kind: 'leave', url: `${S}/x?a=1#h` });
    expect(act('support.vireek.com', '/help/x')).toEqual({ kind: 'rewrite', to: '/x?a=1#h' });
    expect(act('support.vireek.com', '/dashboard/x')).toEqual({ kind: 'leave', url: 'https://vireek.com/dashboard/x?a=1#h' });
    expect(act('support.vireek.com', '/dashboard/x', true)).toEqual({ kind: 'help' });
    expect(act('localhost', '/help')).toEqual({ kind: 'pass' });
  });
});
