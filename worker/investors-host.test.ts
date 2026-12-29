import { describe, expect, it } from 'vitest';
import worker from './index';
import { handleInvestors, withoutInvestorsInSitemap } from './investors';
import { INVESTORS_APPROVAL, decideInvestors, isInvestorsReady } from '../src/lib/investorsRoutes';
import { OPTIONAL_HOSTS } from '../src/lib/hosts';

const assets = {
  async fetch(input: Request | string | URL): Promise<Response> {
    const path = new URL(input instanceof Request ? input.url : input).pathname;
    return path.startsWith('/favicon') ? new Response('icon') : new Response('nf', { status: 404 });
  },
};
const env = (hosts?: string, status?: string) => ({ ASSETS: assets, ENABLED_HOSTS: hosts, INVESTORS_REDIRECT_STATUS: status });
const same = (res: Response) => res;
const HOST = 'https://investors.vireek.com';
// Test data only.
const OK = { approvedOn: '2000-01-01', legalNotice: 'TEST NOTICE' };

const call = (url: string, method = 'GET', hosts = 'investors', approval = OK, status?: string) =>
  handleInvestors(new Request(url, { method }), env(hosts, status), same, approval);

describe('investors.vireek.com', () => {
  it('is registered once, off and unapproved by default', async () => {
    expect(OPTIONAL_HOSTS.filter((h) => h.id === 'investors')).toHaveLength(1);
    expect(isInvestorsReady(INVESTORS_APPROVAL)).toBe(false);
    expect(await call(`${HOST}/`, 'GET', '')).toBeNull();
    expect(await call('https://vireek.com/investors', 'GET', '')).toBeNull();
    expect(await call('https://vireek.com/investors', 'GET', 'investors', INVESTORS_APPROVAL)).toBeNull();
  });

  for (const [label, approval, open] of [
    ['unapproved', INVESTORS_APPROVAL, ['/robots.txt', '/favicon.ico']],
    ['approved', OK, ['/', '/robots.txt', '/sitemap.xml', '/favicon.ico']],
  ] as const) {
    it(`path x method matrix, ${label}`, async () => {
      for (const path of ['/', '/robots.txt', '/sitemap.xml', '/favicon.ico', '/investors', '/dashboard', '/partners', '/.well-known/assetlinks.json']) {
        for (const method of ['GET', 'HEAD', 'POST', 'OPTIONS']) {
          const res = (await call(`${HOST}${path}`, method, 'investors', approval))!;
          const ok = (method === 'GET' || method === 'HEAD') && (open as readonly string[]).includes(path);
          expect(res.status, `${method} ${path}`).toBe(ok ? 200 : 404);
          if (method === 'HEAD') expect(await res.text()).toBe('');
          expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
        }
      }
    });
  }

  it('moves only reads of the public page', async () => {
    const res = (await call('https://www.vireek.com/investors/?a=1'))!;
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe(`${HOST}/?a=1`);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect((await call('https://vireek.com/investors', 'GET', 'investors', OK, '301'))!.status).toBe(301);
    expect(await call('https://vireek.com/investors', 'POST')).toBeNull();
    expect(await call('https://vireek.com/investors-x')).toBeNull();
    expect(await call('http://localhost/investors')).toBeNull();
    expect(await call('https://preview.example.workers.dev/investors')).toBeNull();
  });

  it('renders the existing page with the notice and no script', async () => {
    const html = await (await call(`${HOST}/`))!.text();
    expect(html).toContain('<h1>Investor relations</h1>');
    expect(html).toContain('TEST NOTICE');
    expect(html).not.toContain('<script');
  });

  it('shares its card and lets the Worker serve it', async () => {
    const html = await (await call(`${HOST}/`))!.text();
    expect(html).toContain(`content="${HOST}/brand/investors-og.png"`);
    expect(decideInvestors('/brand/investors-og.png', 'GET', true)).toEqual({ action: 'file', path: '/brand/investors-og.png' });
  });

  it('drops the moved page from the apex sitemap', async () => {
    const xml = '<urlset><url><loc>https://vireek.com/investors</loc></url><url><loc>https://vireek.com/about</loc></url></urlset>';
    const res = await withoutInvestorsInSitemap(new Request('https://vireek.com/sitemap.xml'), env('investors'), async () => new Response(xml), OK);
    expect(await res.text()).toBe('<urlset><url><loc>https://vireek.com/about</loc></url></urlset>');
  });

  it('is wired into the Worker', async () => {
    for (const path of ['/', '/partners', '/sandbox']) {
      const res = await worker.fetch(new Request(`${HOST}${path}`), env('investors,partners,sandbox') as never);
      expect(res.status, path).toBe(404);
      expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    }
  });
});
