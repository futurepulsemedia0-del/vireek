import { describe, expect, it } from 'vitest';
import { handleShop } from './shop';
import { SHOP_CATALOG, type ShopCatalog } from '../src/lib/shopRoutes';
import { SHOP_PAGE_FONT, renderShopStatusPage } from '../src/lib/shopStatusPage';

const env = { ENABLED_HOSTS: 'shop', ASSETS: { fetch: async () => new Response('file') } };
const get = async (path: string, catalog: ShopCatalog = SHOP_CATALOG, method = 'GET') =>
  (await handleShop(new Request(`https://shop.vireek.com${path}`, { method }), env, (r) => r, catalog))!;
const READY: ShopCatalog = {
  storeType: 't', title: 'T', description: 'D', orderLabel: 'Go',
  products: [{ id: 'a', name: 'N', description: 'd', priceText: 'p', orderUrl: 'https://example.com/a' }],
};

describe('shop status page', () => {
  it('answers 404 with the closed page, never indexed or cached', async () => {
    const res = await get('/');
    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type')).toContain('text/html');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.text()).toContain('store isn’t open yet');
  });

  it('allows only the script that carries this request’s nonce', async () => {
    const first = await get('/');
    const html = await first.text();
    const nonce = /<script nonce="([^"]+)">/.exec(html)![1];
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(first.headers.get('Content-Security-Policy')).toContain(`script-src 'nonce-${nonce}'`);
    expect(await (await get('/')).text()).not.toContain(nonce);
  });

  it('ships a script that parses', () => {
    const code = /<script[^>]*>([\s\S]*)<\/script>/.exec(renderShopStatusPage('closed', 'n'))![1];
    expect(() => new Function(code)).not.toThrow();
  });

  it('says "not found" for unknown paths once the store is open', async () => {
    const res = await get('/nope', READY);
    expect(res.status).toBe(404);
    expect(await res.text()).toContain('We can’t find that page');
  });

  it('keeps writes plain and serves a cacheable font', async () => {
    expect(await (await get('/', SHOP_CATALOG, 'POST')).text()).toBe('Not found');
    const font = await get(SHOP_PAGE_FONT);
    expect(font.status).toBe(200);
    expect(font.headers.get('Cache-Control')).toBe('public, max-age=86400');
  });
});
