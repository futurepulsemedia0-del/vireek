import { describe, expect, it } from 'vitest';
import { decideHost, parseEnabledHosts } from './hosts';
import { PAY_ORIGIN_URL, buildPayCsp, cleanPayPath, payPageFor, renderPayHead } from './payRoutes';
import { payMode } from './payHost';
import { buildReturnUrl } from './paymentElement';

const T = 'ab12'.repeat(16);
const on = parseEnabledHosts('pay');
const off = parseEnabledHosts('');
const run = (url: string, method = 'GET', enabled = on) => decideHost(new URL(url), method, enabled);

describe('address mapping', () => {
  it('maps every old payment address and nothing else', () => {
    expect(cleanPayPath(`/pay/${T}`)).toBe(`/${T}`);
    expect(cleanPayPath(`/pay/${T}/`)).toBe(`/${T}`);
    expect(cleanPayPath(`/pay-share/${T}`)).toBe(`/share/${T}`);
    expect(cleanPayPath('/pay-result')).toBe('/result');
    for (const p of ['/pay', '/pay/', `/pay/${T}/x`, '/payments', '/pricing', `/invoice/${T}`, '/pay/not-a-token']) expect(cleanPayPath(p)).toBeNull();
  });

  it('recognises only the four pages on the pay host', () => {
    expect([payPageFor('/'), payPageFor(`/${T}`), payPageFor(`/share/${T}`), payPageFor('/result')]).toEqual(['home', 'pay', 'share', 'result']);
    for (const p of ['/pricing', '/share', '/share/x', `/share/${T}/x`, `/${T}/x`, '/dashboard']) expect(payPageFor(p)).toBeNull();
  });
});

describe('Host × Path × Method', () => {
  const hosts = ['https://vireek.com', 'https://www.vireek.com'];
  const moved: [string, string][] = [[`/pay/${T}`, `/${T}`], [`/pay-share/${T}`, `/share/${T}`], ['/pay-result', '/result']];

  it.each(hosts)('%s redirects reads and keeps the query', (host) => {
    for (const [from, to] of moved) {
      for (const method of ['GET', 'HEAD']) {
        expect(run(`${host}${from}?status=success&redirect_status=failed`, method)).toEqual({
          action: 'redirect', location: `${PAY_ORIGIN_URL}${to}?status=success&redirect_status=failed`, index: true,
        });
      }
    }
  });

  it('never redirects writes, well-known files or webhooks', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) expect(run(`https://vireek.com/pay/${T}`, method)).toEqual({ action: 'default' });
    for (const p of ['/.well-known/security.txt', '/status/v1/summary.json', '/embed/x', '/pricing']) expect(run(`https://vireek.com${p}`)).toEqual({ action: 'default' });
  });

  it('changes nothing while the host is off, and nothing on previews or localhost', () => {
    for (const url of [`https://vireek.com/pay/${T}`, `https://pay.vireek.com/${T}`]) expect(run(url, 'GET', off)).toEqual({ action: 'default' });
    for (const origin of ['http://localhost:5173', 'https://x.pages.dev', 'https://pay.example.com']) expect(run(`${origin}/pay/${T}`)).toEqual({ action: 'default' });
  });

  it('serves the pay host', () => {
    const page = (p: string) => run(`https://pay.vireek.com${p}`);
    expect(page('/')).toEqual({ action: 'pay-page', page: 'home' });
    expect(page(`/${T}?canceled=1`)).toEqual({ action: 'pay-page', page: 'pay' });
    expect(page(`/share/${T}`)).toEqual({ action: 'pay-page', page: 'share' });
    expect(page('/result')).toEqual({ action: 'pay-page', page: 'result' });
    expect(page('/nope')).toEqual({ action: 'pay-page', page: 'not-found' });
    expect(page('/dashboard')).toEqual({ action: 'pay-page', page: 'not-found' });
    expect(page('/assets/app.js')).toEqual({ action: 'serve', noindex: false });
    expect(page('/.well-known/apple-developer-merchantid-domain-association')).toEqual({ action: 'serve', noindex: false });
    for (const p of ['/.well-known/assetlinks.json', '/.well-known/apple-app-site-association', '/sw.js', '/site.webmanifest']) expect(page(p)).toEqual({ action: 'not-found' });
    expect(page('/privacy')).toEqual({ action: 'redirect', location: 'https://vireek.com/privacy', index: true });
    expect(run(`https://pay.vireek.com/${T}`, 'POST')).toEqual({ action: 'not-found' });
  });

  it('cannot loop', () => {
    const starts = hosts.concat(PAY_ORIGIN_URL, 'https://app.vireek.com').flatMap((h) =>
      ['/', '/privacy', '/privacy/', '/pricing', `/${T}`, `/${T}/`, `/share/${T}`, '/result', ...moved.map(([from]) => from)].map((p) => `${h}${p}`));
    for (const start of starts) {
      let url = start;
      let hops = 0;
      for (;;) {
        const d = decideHost(new URL(url), 'GET', parseEnabledHosts('pay,app'));
        if (d.action !== 'redirect') break;
        url = d.location;
        expect(++hops, start).toBeLessThan(4);
      }
    }
  });
});

describe('browser side', () => {
  it('uses the hostname on the pay host and the flag elsewhere', () => {
    expect(payMode('pay.vireek.com', off)).toBe('on-pay');
    expect(payMode('vireek.com', off)).toBe('off');
    expect(payMode('vireek.com', on)).toBe('redirect');
    expect(payMode('app.vireek.com', on)).toBe('redirect');
    expect(payMode('localhost', on)).toBe('off');
  });

  it('returns from 3-D Secure to the matching result page', () => {
    expect(buildReturnUrl(PAY_ORIGIN_URL)).toBe(`${PAY_ORIGIN_URL}/result?status=success`);
    expect(buildReturnUrl('https://vireek.com/')).toBe('https://vireek.com/pay-result?status=success');
  });
});

describe('response policy', () => {
  const site = "default-src 'self'; script-src 'self' 'unsafe-eval' 'sha256-abc=' https://evil.example; connect-src 'self' https://p.supabase.co wss://p.supabase.co https://o1.ingest.sentry.io https://api.mapbox.com";

  it('keeps hashes and backends, drops everything else', () => {
    const csp = buildPayCsp(site);
    for (const want of ["'sha256-abc='", 'https://p.supabase.co', 'https://o1.ingest.sentry.io', 'https://api.stripe.com', 'https://hooks.stripe.com', "frame-ancestors 'none'"]) expect(csp).toContain(want);
    for (const unwanted of ['unsafe-eval', 'evil.example', 'mapbox']) expect(csp).not.toContain(unwanted);
  });

  it('replaces the marketing head and hides private pages from search', () => {
    const html = '<html><head><title>Vireek AI</title><meta name="description" content="x"><meta property="og:image" content="/og.png"><link rel="canonical" href="https://vireek.com/"><link rel="manifest" href="/site.webmanifest"><script type="application/ld+json">{}</script></head><body></body></html>';
    const out = renderPayHead(html, 'pay');
    expect(out).toContain('<title>Secure payment — Vireek Pay</title>');
    expect(out).toContain('noindex, nofollow');
    for (const gone of ['Vireek AI', 'og.png', 'rel="canonical"', 'rel="manifest"', 'ld+json']) expect(out).not.toContain(gone);
    expect(renderPayHead(html, 'home')).toContain(`<link rel="canonical" href="${PAY_ORIGIN_URL}/">`);
  });
});

describe('telemetry', () => {
  it('redacts payment tokens but not trace ids', async () => {
    const { scrubText } = await import('./sentryScrub');
    expect(scrubText(`https://pay.vireek.com/${T}?canceled=1`)).toBe('https://pay.vireek.com/[token]?canceled=1');
    expect(scrubText('c'.repeat(32))).toBe('c'.repeat(32));
  });
});
