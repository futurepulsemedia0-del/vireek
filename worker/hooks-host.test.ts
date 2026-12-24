// @vitest-environment node
import { existsSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './index';
import { MAX_BODY_BYTES } from './hooks';
import { HOOK_ROUTES, toHooksUrl } from '../src/lib/hooksRoutes';
import { registrationUrl } from '../supabase/functions/_shared/http/hooksUrl';

const BACKEND = 'https://tagpfcwwxnmsmjneciqh.supabase.co';
const TOKEN = 'ab'.repeat(32);
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

const assets = {
  async fetch(req: Request) {
    return new URL(req.url).pathname === '/favicon.ico' ? new Response('icon') : new Response('nf', { status: 404 });
  },
};

function stubBackend(response: () => Response = () => new Response('ok')) {
  const seen: { url: string; method: string; headers: Headers; bytes: Uint8Array }[] = [];
  vi.stubGlobal('fetch', async (req: Request) => {
    seen.push({ url: req.url, method: req.method, headers: req.headers, bytes: new Uint8Array(await req.arrayBuffer()) });
    return response();
  });
  return seen;
}

const call = (path: string, init: RequestInit = {}, env: object = {}, host = 'hooks.vireek.com') =>
  worker.fetch(new Request(`https://${host}${path}`, init), { ASSETS: assets, ENABLED_HOSTS: 'hooks', ...env });

const publicPath = (r: (typeof HOOK_ROUTES)[number]) => (r.tokenSegment ? `${r.path}/${TOKEN}` : r.path);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('hooks.vireek.com route table', () => {
  it('points only at functions that exist, with unique public paths', () => {
    for (const r of HOOK_ROUTES) expect(existsSync(`supabase/functions/${r.fn}/index.ts`), r.fn).toBe(true);
    expect(new Set(HOOK_ROUTES.map((r) => r.path)).size).toBe(HOOK_ROUTES.length);
    expect(new Set(HOOK_ROUTES.map((r) => r.fn)).size).toBe(HOOK_ROUTES.length);
  });

  it('keeps URL-signed and internal functions unreachable', () => {
    const exposed = new Set(HOOK_ROUTES.map((r) => r.fn));
    for (const fn of ['sms-webhook', 'phone-payment-webhook', 'dispatch-webhook', 'webhook-outbox-worker',
      'synthetic-webhook-sink', 'ovb-call-webhook', 'auth-send-sms-hook']) expect(exposed.has(fn)).toBe(false);
  });

  it.each(HOOK_ROUTES.map((r) => [r.path, r] as const))('%s × every method', async (_path, route) => {
    const seen = stubBackend();
    for (const method of METHODS) {
      const res = await call(publicPath(route), { method, body: method === 'POST' ? '{}' : undefined });
      const allowed = (route.methods as readonly string[]).includes(method);
      expect(res.status, method).toBe(allowed ? 200 : 405);
      expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    }
    const suffix = route.tokenSegment ? `/${TOKEN}` : '';
    expect(seen.map((s) => s.method)).toEqual([...route.methods]);
    for (const s of seen) expect(s.url).toBe(`${BACKEND}/functions/v1/${route.fn}${suffix}`);
  });
});

describe('forwarding', () => {
  it('passes the exact bytes, the query string and signature headers', async () => {
    const seen = stubBackend();
    const bytes = new Uint8Array([123, 32, 34, 195, 169, 34, 13, 10, 0, 255, 125]);
    await call('/v1/email?secret=a%2Bb+c&x=1', {
      method: 'POST',
      body: bytes,
      headers: {
        'stripe-signature': 't=1,v1=abc', authorization: 'Bearer k', 'content-type': 'application/json',
        cookie: 'session=1', 'cf-ray': 'z', 'x-forwarded-for': '1.2.3.4', 'x-real-ip': '1.2.3.4',
      },
    });
    const [s] = seen;
    expect(s.url).toBe(`${BACKEND}/functions/v1/email-webhook?secret=a%2Bb+c&x=1`);
    expect(Array.from(s.bytes)).toEqual(Array.from(bytes));
    expect(s.headers.get('stripe-signature')).toBe('t=1,v1=abc');
    expect(s.headers.get('authorization')).toBe('Bearer k');
    for (const h of ['cookie', 'cf-ray', 'x-forwarded-for', 'x-real-ip']) expect(s.headers.get(h)).toBeNull();
  });

  it('keeps the backend status and body but removes CORS grants and cookies', async () => {
    stubBackend(() => new Response('bad signature', {
      status: 401, headers: { 'access-control-allow-origin': '*', 'set-cookie': 'a=1' },
    }));
    const res = await call('/v1/stripe', { method: 'POST', body: '{}' });
    expect(res.status).toBe(401);
    expect(await res.text()).toBe('bad signature');
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
  });

  it('answers 502 with Retry-After when the backend is unreachable', async () => {
    vi.stubGlobal('fetch', async () => { throw new Error('down'); });
    const res = await call('/v1/xero', { method: 'POST', body: '{}' });
    expect(res.status).toBe(502);
    expect(res.headers.get('retry-after')).toBe('60');
  });

  it('logs the route name only, never the token or query', async () => {
    stubBackend();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await call(`/v1/direct-mail/${TOKEN}?k=topsecret`, { method: 'POST', body: '{}' });
    const line = log.mock.calls.flat().join(' ');
    expect(line).toContain('/v1/direct-mail');
    expect(line).not.toContain(TOKEN);
    expect(line).not.toContain('topsecret');
  });

  it('rejects an oversized declared body before calling the backend', async () => {
    const seen = stubBackend();
    const res = await call('/v1/stripe', { method: 'POST', body: '{}', headers: { 'content-length': String(MAX_BODY_BYTES + 1) } });
    expect(res.status).toBe(413);
    expect(seen).toHaveLength(0);
  });

  it('rate limits per route and client, and fails open if the limiter breaks', async () => {
    const seen = stubBackend();
    const keys: string[] = [];
    const deny = { limit: async ({ key }: { key: string }) => { keys.push(key); return { success: false }; } };
    const res = await call('/v1/stripe', { method: 'POST', body: '{}', headers: { 'cf-connecting-ip': '9.9.9.9' } }, { HOOKS_RATE_LIMITER: deny });
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('60');
    expect(keys).toEqual(['/v1/stripe|9.9.9.9']);
    const broken = { limit: async () => { throw new Error('x'); } };
    expect((await call('/v1/stripe', { method: 'POST', body: '{}' }, { HOOKS_RATE_LIMITER: broken })).status).toBe(200);
    expect(seen).toHaveLength(1);
  });
});

describe('everything that is not a webhook', () => {
  it.each([
    ['/', 'GET', 302],
    ['/robots.txt', 'GET', 200],
    ['/favicon.ico', 'GET', 200],
    ['/sitemap.xml', 'GET', 404],
    ['/dashboard', 'GET', 404],
    ['/.well-known/assetlinks.json', 'GET', 404],
    ['/v1/stripe/', 'POST', 404],
    ['/v1/unknown', 'POST', 404],
    ['/v1/direct-mail', 'POST', 404],
    ['/v1/direct-mail/short', 'POST', 404],
    ['/functions/v1/stripe-webhook', 'POST', 404],
  ])('%s %s -> %i', async (path, method, status) => {
    const seen = stubBackend();
    const res = await call(path, { method });
    expect(res.status).toBe(status);
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(seen).toHaveLength(0);
  });

  it('does nothing while switched off, or on another host', async () => {
    const seen = stubBackend();
    for (const env of [{ ENABLED_HOSTS: '' }, { ENABLED_HOSTS: 'mail' }]) {
      expect((await call('/v1/stripe', { method: 'POST', body: '{}' }, env)).status).toBe(405);
    }
    for (const host of ['vireek.com', 'localhost', 'hooks.vireek.com.evil.io', 'preview.workers.dev']) {
      expect((await call('/v1/stripe', { method: 'POST', body: '{}' }, {}, host)).status).toBe(405);
    }
    expect(seen).toHaveLength(0);
  });
});

describe('addresses for new registrations', () => {
  const on = (path: string) => toHooksUrl(`https://p.supabase.co/functions/v1/${path}`, true);

  it('maps known function URLs and keeps query and token', () => {
    expect(on('lead-marketplace-ingest?token=abc')).toBe('https://hooks.vireek.com/v1/leads?token=abc');
    expect(on(`direct-mail-webhook/${TOKEN}`)).toBe(`https://hooks.vireek.com/v1/direct-mail/${TOKEN}`);
  });

  it('leaves unknown, URL-signed, empty and switched-off values untouched', () => {
    for (const u of ['', 'not a url', 'https://p.supabase.co/functions/v1/sms-webhook', 'https://p.supabase.co/functions/v1/direct-mail-webhook']) {
      expect(toHooksUrl(u, true)).toBe(u);
    }
    const url = 'https://p.supabase.co/functions/v1/lead-marketplace-ingest?token=a';
    expect(toHooksUrl(url, false)).toBe(url);
  });

  it('Edge Function helper is opt-in, exact and agrees with the route table', () => {
    const route = HOOK_ROUTES.find((r) => r.fn === 'telegram-webhook')!;
    const build = (base?: string) => registrationUrl(base, 'https://p.supabase.co', '/v1/telegram', route.fn);
    expect(route.path).toBe('/v1/telegram');
    expect(build('https://hooks.vireek.com/')).toBe('https://hooks.vireek.com/v1/telegram');
    for (const bad of [undefined, '', 'http://hooks.vireek.com', 'https://evil.example']) {
      expect(build(bad)).toBe('https://p.supabase.co/functions/v1/telegram-webhook');
    }
  });
});
