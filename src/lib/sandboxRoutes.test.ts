import { describe, expect, it } from 'vitest';
import { decideHost, parseEnabledHosts, publicOriginFor } from './hosts';
import { decideSandbox, isTestKey, rewriteSandboxUrls, sandboxClientTarget, stripSandboxFromSitemap } from './sandboxRoutes';

const on = parseEnabledHosts('sandbox');
const off = parseEnabledHosts('');
const isFile = (p: string) => p.startsWith('/assets/') || p === '/sw.js';
const decide = (url: string, method = 'GET', enabled = on) => decideSandbox(new URL(url), method, enabled, isFile);
const to = (location: string) => ({ action: 'redirect', location });
const h = 'https://sandbox.vireek.com';

describe('sandbox host: routing matrix', () => {
  it('is inert while off', () => {
    for (const u of ['https://vireek.com/sandbox', `${h}/`]) expect(decide(u, 'GET', off)).toEqual({ action: 'pass' });
  });
  it.each(['vireek.com', 'www.vireek.com', 'app.vireek.com'])('%s/sandbox moves for reads only', (host) => {
    expect(decide(`https://${host}/sandbox/?a=1`)).toEqual(to(`${h}/?a=1`));
    expect(decide(`https://${host}/sandbox`, 'HEAD')).toEqual(to(h));
    for (const m of ['POST', 'PUT', 'DELETE', 'OPTIONS']) expect(decide(`https://${host}/sandbox`, m)).toEqual({ action: 'pass' });
  });
  it.each([
    'https://vireek.com/sandbox-x', 'https://vireek.com/dashboard/operations-sandbox', 'https://vireek.com/.well-known/security.txt',
    'https://vireek.com/embed/badge.v1.js', 'http://localhost/sandbox', 'https://x.vercel.app/sandbox',
  ])('%s is untouched', (u) => expect(decide(u)).toEqual({ action: 'pass' }));
  it('answers on the host', () => {
    expect(decide(`${h}/`)).toEqual({ action: 'page' });
    for (const p of ['/assets/a.js', '/sw.js', '/index.html', '/offline.html']) expect(decide(h + p)).toEqual({ action: 'file' });
    expect(decide(`${h}/sandbox?a=1`)).toEqual(to(`${h}/?a=1`));
    expect(decide(`${h}/robots.txt`)).toEqual({ action: 'robots' });
    expect(decide(`${h}/sitemap.xml`)).toEqual({ action: 'sitemap' });
    expect(decide(`${h}/login`)).toEqual(to('https://vireek.com/login'));
    expect(decide(`${h}/dashboard/api-keys`)).toEqual(to('https://vireek.com/dashboard/api-keys'));
    expect(decide(`${h}/`, 'POST')).toEqual({ action: 'not-found' });
    expect(decide(`${h}/.well-known/assetlinks.json`)).toEqual({ action: 'not-found' });
  });
  it('never chains redirects', () => {
    for (const host of ['vireek.com', 'www.vireek.com', 'sandbox.vireek.com']) {
      for (const p of ['/', '/sandbox', '/sandbox/', '/login', '/x/']) {
        const first = decide(`https://${host}${p}`);
        if (first.action === 'redirect') expect(decide(first.location).action).not.toBe('redirect');
      }
    }
  });
  it('registry knows the host and keeps outbound links public', () => {
    expect(decideHost(new URL(`${h}/`), 'GET', on)).toEqual({ action: 'default' });
    expect(publicOriginFor(h, 'sandbox.vireek.com', on, 'https://vireek.com')).toBe('https://vireek.com');
  });
});

describe('sandbox host: browser and keys', () => {
  const t = (host: string, path: string, suffix = '') => sandboxClientTarget(host, path, suffix, on);
  it('mirrors the Worker', () => {
    expect(t('vireek.com', '/sandbox', '?a=1#x')).toEqual({ kind: 'leave', to: `${h}/?a=1#x` });
    expect(t('platform.vireek.com', '/sandbox')).toEqual({ kind: 'leave', to: h });
    expect(t('sandbox.vireek.com', '/')).toEqual({ kind: 'page' });
    expect(t('sandbox.vireek.com', '/pricing')).toEqual({ kind: 'leave', to: 'https://vireek.com/pricing' });
    expect(t('localhost', '/sandbox')).toEqual({ kind: 'stay' });
  });
  it('accepts only test keys', () => {
    expect(isTestKey(' vrk_test_abc ')).toBe(true);
    for (const k of ['vrk_live_abc', '', 'xvrk_test_', 'VRK_TEST_a']) expect(isTestKey(k)).toBe(false);
  });
  it('rewrites and strips only the sandbox page', () => {
    expect(rewriteSandboxUrls('https://vireek.com/sandbox https://vireek.com/sandbox-x')).toBe(`${h} https://vireek.com/sandbox-x`);
    expect(stripSandboxFromSitemap('<urlset><url><loc>https://vireek.com/sandbox</loc></url></urlset>')).toBe('<urlset></urlset>');
  });
});
