// @vitest-environment node
import { describe, expect, it } from 'vitest';
import worker from '../../worker/index';
import { parseEnabledHosts } from './hosts';
import { platformTarget } from './platformHost';

const on = parseEnabledHosts('platform');
const go = (u: string, e = on) => platformTarget(new URL(u), e);
const assets = { fetch: async () => new Response('<link rel="canonical" href="https://vireek.com/docs">', { headers: { 'content-type': 'text/html' } }) };
const call = (u: string, method = 'GET') => worker.fetch(new Request(u, { method }), { ASSETS: assets, ENABLED_HOSTS: 'platform' });

describe('platform host', () => {
  it('moves docs pages and keeps query and hash', () => {
    expect(go('https://vireek.com/docs?a=1#x')).toBe('https://platform.vireek.com/docs?a=1#x');
    expect(go('https://www.vireek.com/developers')).toBe('https://platform.vireek.com/');
  });
  it('cannot loop and leaves other addresses alone', () => {
    for (const u of ['https://platform.vireek.com/', 'https://platform.vireek.com/docs', 'https://vireek.com/',
      'https://vireek.com/platform', 'https://vireek.com/sandbox', 'http://localhost:5173/docs']) expect(go(u)).toBeNull();
    expect(go('https://vireek.com/docs', parseEnabledHosts(''))).toBeNull();
  });
  it('sends dashboard links away from the platform host', () => {
    expect(go('https://platform.vireek.com/dashboard')).toBe('https://vireek.com/dashboard');
    expect(go('https://platform.vireek.com/dashboard', parseEnabledHosts('app,platform'))).toBe('https://app.vireek.com/dashboard');
  });
  it('never redirects integration paths', () => {
    for (const p of ['/.well-known/agent-card.json', '/embed/widget']) expect(go(`https://platform.vireek.com${p}`)).toBeNull();
  });
  it('is indexable, rewrites canonical and refuses writes', async () => {
    const page = await call('https://platform.vireek.com/docs');
    expect(page.headers.get('x-robots-tag')).toBeNull();
    expect(await page.text()).toContain('href="https://platform.vireek.com/docs"');
    expect((await call('https://platform.vireek.com/docs', 'POST')).status).toBe(404);
    expect(await (await call('https://platform.vireek.com/sitemap.xml')).text()).toContain('platform.vireek.com/sdks');
  });
});
