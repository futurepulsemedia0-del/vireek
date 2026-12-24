// @vitest-environment node
import { describe, expect, it } from 'vitest';
import worker from './index';

const assets = {
  async fetch(request: Request) {
    return new URL(request.url).pathname === '/_spa.html' ? new Response('shell') : new Response('nf', { status: 404 });
  },
};
const call = (
  url: string,
  { method = 'GET', hosts = 'app,billing', status }: { method?: string; hosts?: string; status?: string } = {},
) => worker.fetch(new Request(url, { method }), { ASSETS: assets, ENABLED_HOSTS: hosts, BILLING_REDIRECT_STATUS: status });

const HOST = 'https://billing.vireek.com';
const TARGET = 'https://app.vireek.com/dashboard/billing';

describe('billing.vireek.com', () => {
  it.each([
    ['/', TARGET],
    ['/dashboard/billing', TARGET],
    ['/plans', `${TARGET}/plans`],
    ['/dashboard/billing/update-payment/', `${TARGET}/update-payment`],
    ['/?checkout=success', `${TARGET}?checkout=success`],
    ['/invoices?a=1&b=x%20y', `${TARGET}/invoices?a=1&b=x%20y`],
    ['/?next=https://evil.example', `${TARGET}?next=https://evil.example`],
  ])('redirects %s with an uncached 302', async (path, location) => {
    for (const method of ['GET', 'HEAD']) {
      const res = await call(`${HOST}${path}`, { method });
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe(location);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(res.headers.get('strict-transport-security')).toContain('includeSubDomains');
    }
  });

  it('lands on a page the app host serves, without a second redirect', async () => {
    const res = await call((await call(`${HOST}/plans`)).headers.get('location') as string);
    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
  });

  it('answers 404 for unknown paths, webhooks, .well-known files and writes', async () => {
    for (const path of ['/nope', '/dashboard', '/stripe-webhook', '/functions/v1/stripe-webhook', '/.well-known/security.txt']) {
      expect((await call(`${HOST}${path}`)).status, path).toBe(404);
    }
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
      expect((await call(`${HOST}/`, { method })).status, method).toBe(404);
    }
  });

  it('has its own 301 switch', async () => {
    expect((await call(`${HOST}/`, { status: '301' })).status).toBe(301);
    expect((await call(`${HOST}/`, { status: 'yes' })).status).toBe(302);
  });

  it.each(['', 'billing', 'app'])('does not redirect to billing when ENABLED_HOSTS is "%s"', async (hosts) => {
    const res = await call(`${HOST}/`, { hosts });
    expect(res.headers.get('location')).toBeNull();
  });

  it('does not touch the apex or lookalike hosts', async () => {
    for (const origin of ['https://vireek.com', 'https://billing.vireek.com.evil.example']) {
      expect((await call(`${origin}/plans`)).headers.get('location')).toBeNull();
    }
  });
});
