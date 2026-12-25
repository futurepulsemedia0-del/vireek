// @vitest-environment node
// Host x path x method for mcp.vireek.com, and a PKCE flow through the Worker into the real OAuth handler.
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleOAuthRequest } from '../supabase/functions/_shared/mcp-oauth/handler';
import worker from './index';

const SUPABASE = 'https://tagpfcwwxnmsmjneciqh.supabase.co/functions/v1';
const assets = {
  async fetch(req: Request) {
    return new URL(req.url).pathname === '/favicon.ico' ? new Response('icon') : new Response('nf', { status: 404 });
  },
};

const upstream = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}', { headers: { 'Set-Cookie': '__cf_bm=1' } }));
beforeEach(() => { upstream.mockClear(); vi.stubGlobal('fetch', upstream); });
afterEach(() => vi.unstubAllGlobals());

const call = (url: string, init: RequestInit = {}, hosts = 'mcp') =>
  worker.fetch(new Request(url, init), { ASSETS: assets, ENABLED_HOSTS: hosts });
const mcp = (path: string, init?: RequestInit) => call(`https://mcp.vireek.com${path}`, init);

describe('worker on mcp.vireek.com', () => {
  it('forwards an MCP call with an allow-list of headers and no query string', async () => {
    const res = await mcp('/mcp?access_token=leak', {
      method: 'POST', body: '{"jsonrpc":"2.0","id":1,"method":"ping"}',
      headers: {
        Authorization: 'Bearer vrk_agent_x', 'Content-Type': 'application/json', 'Mcp-Protocol-Version': '2025-11-25',
        Cookie: 'a=1', 'x-vireek-host': 'forged', 'x-forwarded-host': 'evil.test',
      },
    });
    const [url, init] = upstream.mock.calls[0];
    const sent = new Headers(init!.headers);
    expect(url).toBe(`${SUPABASE}/mcp-server/mcp`);
    expect(sent.get('authorization')).toBe('Bearer vrk_agent_x');
    expect(sent.get('mcp-protocol-version')).toBe('2025-11-25');
    expect(sent.get('x-vireek-host')).toBe('mcp');
    expect(sent.get('cookie')).toBeNull();
    expect(sent.get('x-forwarded-host')).toBeNull();
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it.each([
    ['/robots.txt', 'GET', 200], ['/favicon.ico', 'GET', 200], ['/pricing', 'GET', 404], ['/sitemap.xml', 'GET', 404],
    ['/oauth/token', 'GET', 405], ['/mcp', 'PUT', 405], ['/.well-known/oauth-authorization-server', 'GET', 404],
  ])('%s %s -> %i without calling upstream', async (path, method, status) => {
    const res = await mcp(path, { method });
    expect(res.status).toBe(status);
    expect(res.headers.get('strict-transport-security')).toContain('max-age=');
    expect(upstream).not.toHaveBeenCalled();
  });

  it('rejects oversized bodies at the edge', async () => {
    expect((await mcp('/mcp', { method: 'POST', body: 'x'.repeat(64 * 1024 + 1) })).status).toBe(413);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('answers 502 when the upstream cannot be reached', async () => {
    upstream.mockRejectedValueOnce(new Error('down'));
    expect((await mcp('/mcp', { method: 'POST', body: '{}' })).status).toBe(502);
  });

  it('is a plain 404 while switched off, and leaves the apex rewrites alone', async () => {
    expect((await call('https://mcp.vireek.com/mcp', { method: 'POST', body: '{}' }, '')).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });
});

describe('PKCE through the branded host', () => {
  const RESOURCE = 'https://mcp.vireek.com/mcp';
  const VERIFIER = 'v'.repeat(64);
  const challenge = createHash('sha256').update(VERIFIER).digest('base64url');
  const admin = {
    async rpc(fn: string) {
      if (fn === 'mcp_oauth_code_consume') return { data: { ok: true, challenge, resource: RESOURCE, scopes: ['jobs:read'] }, error: null };
      if (fn === 'mcp_oauth_issue_grant') return { data: { ok: true, scopes: ['jobs:read'], expires_in: 3600 }, error: null };
      return { data: null, error: null };
    },
  };
  const token = (extra: Record<string, string>) => mcp('/oauth/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code', client_id: `vrk_oc_${'a'.repeat(32)}`, code: 'c', redirect_uri: 'http://127.0.0.1/cb',
      code_verifier: VERIFIER, resource: RESOURCE, ...extra,
    }).toString(),
  });

  beforeEach(() => {
    upstream.mockImplementation(async (url, init) => handleOAuthRequest(new Request(url, init), { admin, siteUrl: 'https://vireek.com' }));
  });
  afterEach(() => { upstream.mockReset(); });

  it('issues tokens for the right verifier and resource', async () => {
    const res = await token({});
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'jobs:read' });
  });

  it.each([
    [{ code_verifier: 'w'.repeat(64) }, 'invalid_grant'],
    [{ resource: 'https://evil.test/mcp' }, 'invalid_target'],
  ])('refuses %o', async (extra, error) => {
    const res = await token(extra);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error });
  });
});
