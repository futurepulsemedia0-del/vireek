// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CDN_LOADER_CACHE, CDN_ORIGIN, decideCdn, loaderUrl, scriptOriginFor } from './cdnRoutes';
import { activeHost, parseEnabledHosts, publicOriginFor } from './hosts';

const LOADERS = ['/chat-widget.js', '/website-widgets.js', '/dni.js'] as const;

describe('decideCdn', () => {
  it.each(LOADERS)('%s is served at both its old and its /v1 path', (path) => {
    for (const asked of [path, `/v1${path}`]) {
      expect(decideCdn(asked, 'GET')).toEqual({ action: 'file', assetPath: path, cache: CDN_LOADER_CACHE });
      expect(decideCdn(asked, 'HEAD').action).toBe('file');
      expect(decideCdn(asked, 'POST')).toEqual({ action: 'method-not-allowed', allow: 'GET, HEAD' });
    }
  });

  it('keeps the vercel.json cache rule for the badge loader', () => {
    expect(decideCdn('/embed/badge.v1.js', 'GET')).toEqual({ action: 'file', assetPath: '/embed/badge.v1.js', cache: null });
  });

  it.each(['/badge-api/render', '/badge-api/verify'])('proxies reads and preflights of %s only', (path) => {
    for (const method of ['GET', 'HEAD', 'OPTIONS']) expect(decideCdn(path, method).action).toBe('proxy');
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) expect(decideCdn(path, method).action).toBe('method-not-allowed');
  });

  // Everything else is the R2 bucket (or a 404 from it), never the app.
  it.each([
    '/', '/images/team.webp', '/videos/demo-v1.mp4', '/index.html', '/dashboard', '/sitemap.xml', '/chat-widget.js.map',
    '/CHAT-WIDGET.JS', '/v2/chat-widget.js', '/embed/other.js', '/badge-api/admin', '/oauth/token', '/constructor',
  ])('leaves %s to the origin for every method', (path) => {
    for (const method of ['GET', 'POST']) expect(decideCdn(path, method)).toEqual({ action: 'origin' });
  });

  it('allows crawlers so that customer pages can be rendered', () => {
    expect(decideCdn('/robots.txt', 'GET')).toEqual({ action: 'robots', body: 'User-agent: *\nAllow: /\n' });
  });
});

describe('snippet addresses', () => {
  it('versions loaders on the CDN and nowhere else', () => {
    expect(loaderUrl(`${CDN_ORIGIN}/`, '/dni.js')).toBe('https://cdn.vireek.com/v1/dni.js');
    expect(loaderUrl('https://vireek.com/', '/dni.js')).toBe('https://vireek.com/dni.js');
  });

  it.each(['vireek.com', 'www.vireek.com', 'app.vireek.com', 'APP.VIREEK.COM'])('uses the CDN from %s', (host) => {
    expect(scriptOriginFor(`https://${host}`, host, true, false)).toBe(CDN_ORIGIN);
  });

  it.each(['localhost', 'vireek.pages.dev', 'x.vercel.app', 'evilvireek.com', 'vireek.com.evil.test'])(
    'keeps the current origin on %s', (host) => {
      expect(scriptOriginFor(`https://${host}`, host, true, false)).toBe(`https://${host}`);
    });

  it('uses the CDN inside the native apps and changes nothing while switched off', () => {
    expect(scriptOriginFor('capacitor://localhost', 'localhost', true, true)).toBe(CDN_ORIGIN);
    expect(scriptOriginFor('https://vireek.com', 'vireek.com', false, false)).toBe('https://vireek.com');
  });
});

describe('host registry', () => {
  it('knows cdn only when enabled and never hands its origin out as a public link', () => {
    expect(activeHost('cdn.vireek.com', parseEnabledHosts(''))).toBeNull();
    const enabled = parseEnabledHosts('cdn');
    expect(activeHost('cdn.vireek.com', enabled)).toMatchObject({ id: 'cdn', noindex: true });
    expect(publicOriginFor(CDN_ORIGIN, 'cdn.vireek.com', enabled, 'https://vireek.com')).toBe('https://vireek.com');
  });
});
