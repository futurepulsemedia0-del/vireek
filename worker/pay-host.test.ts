import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import worker from './index';

const T = 'ab12'.repeat(16);
const shell = readFileSync('index.html', 'utf8');
const vercel = readFileSync('vercel.json', 'utf8');

const assets = {
  async fetch(input: Request | string | URL): Promise<Response> {
    const path = new URL(input instanceof Request ? input.url : input).pathname;
    if (path === '/_spa.html') return new Response(shell, { headers: { 'Content-Type': 'text/html' } });
    if (path === '/assets/app.js') return new Response('1', { headers: { 'Content-Type': 'text/javascript' } });
    return new Response('nf', { status: 404 });
  },
};
const call = (url: string, init: RequestInit = {}, hosts = 'pay') =>
  worker.fetch(new Request(url, init), { ASSETS: assets, ENABLED_HOSTS: hosts } as never);

describe('pay host through the Worker', () => {
  it('moves old links with a 302 that browsers do not cache', async () => {
    const res = await call(`https://vireek.com/pay/${T}?canceled=1`);
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe(`https://pay.vireek.com/${T}?canceled=1`);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('serves a payment link with a private head and a Stripe-only policy', async () => {
    const res = await call(`https://pay.vireek.com/${T}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(res.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const csp = res.headers.get('Content-Security-Policy') ?? '';
    expect(csp).toContain('https://api.stripe.com');
    expect(csp).not.toContain('unsafe-eval');
    // Every inline-script hash of the site policy survives, or the boot scripts would be blocked.
    for (const hash of new Set(vercel.match(/'sha256-[^']+'/g) ?? [])) expect(csp).toContain(hash);
    const html = await res.text();
    expect(html).toContain('<title>Secure payment — Vireek Pay</title>');
    expect(html).not.toContain('rel="manifest"');
  });

  it('indexes only the home page and answers 404 for unknown pages', async () => {
    const home = await call('https://pay.vireek.com/');
    expect(home.status).toBe(200);
    expect(home.headers.get('X-Robots-Tag')).toBeNull();
    expect((await call('https://pay.vireek.com/pricing')).status).toBe(404);
    expect((await call('https://pay.vireek.com/sitemap.xml').then((r) => r.text()))).toContain('<loc>https://pay.vireek.com/</loc>');
    expect((await call('https://pay.vireek.com/robots.txt')).status).toBe(200);
    expect((await call('https://pay.vireek.com/assets/app.js')).status).toBe(200);
    expect((await call(`https://pay.vireek.com/${T}`, { method: 'POST' })).status).toBe(404);
  });
});
