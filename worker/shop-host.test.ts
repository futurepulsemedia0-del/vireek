import { describe, expect, it } from 'vitest';
import worker from './index';
import { handleShop } from './shop';
import { SHOP_CATALOG, isCatalogReady, type ShopCatalog } from '../src/lib/shopRoutes';
import { OPTIONAL_HOSTS, decideHost, parseEnabledHosts } from '../src/lib/hosts';

const assets = {
  async fetch(input: Request | string | URL): Promise<Response> {
    const path = new URL(input instanceof Request ? input.url : input).pathname;
    return path.startsWith('/favicon') ? new Response('icon') : new Response('nf', { status: 404 });
  },
};
const env = (hosts?: string) => ({ ASSETS: assets, ENABLED_HOSTS: hosts });
const same = (res: Response) => res;
const URL_ = 'https://shop.vireek.com';

// Test data only: never copy into SHOP_CATALOG.
const FIXTURE: ShopCatalog = {
  storeType: 'test', title: 'T <x>', description: 'D', orderLabel: 'Go',
  products: [{ id: 'a', name: 'N"', description: 'd', priceText: 'p', orderUrl: 'https://example.com/a' }],
};
const PATHS = ['/', '/robots.txt', '/sitemap.xml', '/favicon.ico', '/.well-known/assetlinks.json', '/dashboard', '/partners', '/sandbox', '/lp/x', '/index.html'];
const METHODS = ['GET', 'HEAD', 'POST', 'OPTIONS'];

describe('shop.vireek.com', () => {
  it('is registered once and off by default', async () => {
    expect(OPTIONAL_HOSTS.filter((h) => h.id === 'shop')).toHaveLength(1);
    expect(decideHost(new URL(`${URL_}/`), 'GET', parseEnabledHosts(''))).toEqual({ action: 'default' });
    expect(await handleShop(new Request(`${URL_}/`), env(), same, FIXTURE)).toBeNull();
    expect(await handleShop(new Request('https://vireek.com/'), env('shop'), same, FIXTURE)).toBeNull();
  });

  it('ships with a closed catalog', () => {
    expect(isCatalogReady(SHOP_CATALOG)).toBe(false);
    expect(isCatalogReady(FIXTURE)).toBe(true);
    expect(isCatalogReady({ ...FIXTURE, products: [{ ...FIXTURE.products[0], orderUrl: 'javascript:alert(1)' }] })).toBe(false);
  });

  for (const [label, catalog, open] of [
    ['closed', SHOP_CATALOG, ['/robots.txt', '/favicon.ico']],
    ['ready', FIXTURE, ['/', '/robots.txt', '/sitemap.xml', '/favicon.ico']],
  ] as const) {
    it(`path x method matrix, ${label} catalog`, async () => {
      for (const path of PATHS) {
        for (const method of METHODS) {
          const res = (await handleShop(new Request(`${URL_}${path}`, { method }), env('shop'), same, catalog))!;
          const ok = (method === 'GET' || method === 'HEAD') && (open as readonly string[]).includes(path);
          expect(res.status, `${method} ${path}`).toBe(ok ? 200 : 404);
          if (method === 'HEAD') expect(await res.text()).toBe('');
          expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
        }
      }
    });
  }

  it('escapes content and sends a strict policy', async () => {
    const res = (await handleShop(new Request(`${URL_}/`), env('shop'), same, FIXTURE))!;
    const html = await res.text();
    expect(html).toContain('<title>T &lt;x&gt;</title>');
    expect(html).toContain('N&quot;');
    expect(html).not.toContain('<script');
    const nonce = /nonce="([^"]+)"/.exec(html)![1];
    expect(res.headers.get('Content-Security-Policy')).toContain(`'nonce-${nonce}'`);
    expect(res.headers.get('X-Robots-Tag')).toBeNull();
  });

  it('is wired into the Worker before the other handlers', async () => {
    for (const path of ['/', '/partners', '/sandbox', '/dashboard']) {
      const res = await worker.fetch(new Request(`${URL_}${path}`), env('shop,partners,sandbox,app') as never);
      expect(res.status, path).toBe(404);
      expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
      expect(res.headers.get('Strict-Transport-Security')).toContain('max-age');
    }
  });
});
