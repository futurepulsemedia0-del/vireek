import { describe, expect, it } from 'vitest';
import { decideHost, parseEnabledHosts } from './hosts';
import { careersHref, careersMode } from './careersHost';
import { careersCleanPath, rewriteCareersUrls, stripCareersFromSitemap } from './careersRoutes';

const ON = parseEnabledHosts('careers');
const decide = (url: string, method = 'GET', enabled = ON) => decideHost(new URL(url), method, enabled);
const moved = (location: string) => ({ action: 'redirect', location, index: true });

describe('switch off', () => {
  it.each(['https://vireek.com/careers', 'https://vireek.com/careers/dev', 'https://careers.vireek.com/', 'https://vireek.com/sitemap-careers.xml'])(
    'leaves %s untouched',
    (url) => expect(decide(url, 'GET', parseEnabledHosts(''))).toEqual({ action: 'default' }),
  );
});

describe('apex -> careers host', () => {
  it.each([
    ['https://vireek.com/careers', 'https://careers.vireek.com'],
    ['https://vireek.com/careers/', 'https://careers.vireek.com'],
    ['https://vireek.com/careers?utm_source=x', 'https://careers.vireek.com/?utm_source=x'],
    ['https://vireek.com/careers/field-ops?utm_medium=job_board', 'https://careers.vireek.com/jobs/field-ops?utm_medium=job_board'],
    ['https://www.vireek.com/careers/field-ops', 'https://careers.vireek.com/jobs/field-ops'],
    ['https://vireek.com/sitemap-careers.xml', 'https://careers.vireek.com/sitemap.xml'],
  ])('%s', (from, to) => expect(decide(from)).toEqual(moved(to)));

  it.each(['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])('never redirects %s', (method) => {
    expect(decide('https://vireek.com/careers', method)).toEqual({ action: 'default' });
  });

  it.each(['/.well-known/security.txt', '/embed/badge', '/careers-sitemap', '/culture', '/careers/a/b', '/careers/x.json'])(
    'does not move %s',
    (path) => expect(decide(`https://vireek.com${path}`)).toEqual({ action: 'default' }),
  );
});

describe('careers host', () => {
  const host = 'https://careers.vireek.com';

  it.each([
    ['/', '/careers'],
    ['/jobs/field-ops', '/careers/field-ops'],
    ['/jobs/login', '/careers/login'],
  ])('serves %s from %s', (path, assetPath) => {
    expect(decide(host + path)).toEqual({ action: 'serve', noindex: false, assetPath });
  });

  it.each([
    ['/careers', `${host}/`],
    ['/careers/field-ops?a=1', `${host}/jobs/field-ops?a=1`],
    ['/jobs', `${host}/`],
    ['/jobs/field-ops/', `${host}/jobs/field-ops`],
    ['/pricing?x=1', 'https://vireek.com/pricing?x=1'],
    ['/login', 'https://vireek.com/login'],
  ])('redirects %s', (path, to) => expect(decide(host + path)).toEqual(moved(to)));

  it.each(['/assets/app.js', '/favicon.ico', '/sw.js'])('serves the file %s', (path) => {
    expect(decide(host + path)).toEqual({ action: 'serve', noindex: false });
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])('refuses %s', (method) => {
    expect(decide(`${host}/`, method)).toEqual({ action: 'not-found' });
  });

  it('never redirects .well-known', () => {
    expect(decide(`${host}/.well-known/security.txt`)).toEqual({ action: 'not-found' });
  });

  it('cannot loop: every apex target is served, every outbound target stays put', () => {
    for (const path of ['/careers', '/careers/field-ops']) {
      const first = decide(`https://vireek.com${path}`);
      expect(first.action).toBe('redirect');
      if (first.action === 'redirect') expect(decide(first.location).action).toBe('serve');
    }
    const out = decide(`${host}/pricing`);
    if (out.action === 'redirect') expect(decide(out.location)).toEqual({ action: 'default' });
  });
});

describe('client side', () => {
  it('knows where it is', () => {
    expect(careersMode('careers.vireek.com', ON)).toBe('on-careers');
    expect(careersMode('vireek.com', ON)).toBe('redirect');
    expect(careersMode('localhost', ON)).toBe('off');
    expect(careersMode('vireek-git-x.vercel.app', ON)).toBe('off');
    expect(careersMode('careers.vireek.com', parseEnabledHosts(''))).toBe('off');
  });
  it('builds links per mode', () => {
    expect(careersHref('/careers/a', 'off')).toBe('/careers/a');
    expect(careersHref('/careers/a', 'on-careers')).toBe('/jobs/a');
    expect(careersHref('/careers', 'redirect')).toBe('https://careers.vireek.com');
  });
  it('maps only careers paths', () => {
    expect(careersCleanPath('/careersx')).toBeNull();
    expect(careersCleanPath('/')).toBeNull();
  });
});

describe('text rewriting', () => {
  it('rewrites canonical and sitemap URLs only', () => {
    expect(rewriteCareersUrls('"https://vireek.com/careers/a" https://vireek.com/careers.')).toBe(
      '"https://careers.vireek.com/jobs/a" https://careers.vireek.com.',
    );
    const other = 'https://vireek.com/careers-sitemap https://vireek.com/apple-touch-icon.png https://vireek.com';
    expect(rewriteCareersUrls(other)).toBe(other);
  });
  it('strips moved entries from the apex sitemap', () => {
    const xml = '<urlset><url><loc>https://vireek.com/careers</loc></url><url><loc>https://vireek.com/culture</loc></url></urlset>';
    expect(stripCareersFromSitemap(xml)).toBe('<urlset><url><loc>https://vireek.com/culture</loc></url></urlset>');
  });
});
