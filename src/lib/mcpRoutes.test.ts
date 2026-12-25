// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { BRANDED_MCP_ORIGIN, mcpRoots, resourceMatches } from '../../supabase/functions/_shared/mcp-oauth/core';
import { activeHost, parseEnabledHosts } from './hosts';
import { decideMcp } from './mcpRoutes';
import { resourceIsOurs } from './oauthConsent';

const INTERNAL = 'https://p.supabase.co/functions/v1/mcp-server';

describe('mcpRoots', () => {
  it.each([undefined, '', 'https://evil.test', 'http://mcp.vireek.com', 'https://mcp.vireek.com/mcp'])(
    'stays internal only for MCP_PUBLIC_URL=%s', (value) => {
      expect(mcpRoots(INTERNAL, value, 'mcp')).toEqual({ advertised: INTERNAL, accepted: [INTERNAL] });
    });

  it('advertises the branded root only through the branded host, and always keeps the internal one', () => {
    const on = `${BRANDED_MCP_ORIGIN}/`;
    expect(mcpRoots(INTERNAL, on, 'mcp')).toEqual({ advertised: BRANDED_MCP_ORIGIN, accepted: [INTERNAL, BRANDED_MCP_ORIGIN] });
    expect(mcpRoots(INTERNAL, on, null)).toEqual({ advertised: INTERNAL, accepted: [INTERNAL, BRANDED_MCP_ORIGIN] });
  });

  it('matches both branded spellings and nothing that only looks like them', () => {
    for (const ok of [BRANDED_MCP_ORIGIN, `${BRANDED_MCP_ORIGIN}/`, `${BRANDED_MCP_ORIGIN}/mcp`]) {
      expect(resourceMatches(ok, BRANDED_MCP_ORIGIN)).toBe(true);
    }
    for (const bad of ['https://mcp.vireek.com.evil.test/mcp', 'https://mcp.vireek.com/a2a', 'http://mcp.vireek.com/mcp']) {
      expect(resourceMatches(bad, BRANDED_MCP_ORIGIN)).toBe(false);
    }
  });
});

describe('consent screen audience', () => {
  it('accepts the branded resource only while the host is enabled', () => {
    const branded = `${BRANDED_MCP_ORIGIN}/mcp`;
    expect(resourceIsOurs(branded, 'https://p.supabase.co')).toBe(false);
    expect(resourceIsOurs(branded, 'https://p.supabase.co', BRANDED_MCP_ORIGIN)).toBe(true);
    expect(resourceIsOurs(`${INTERNAL}/mcp`, 'https://p.supabase.co', BRANDED_MCP_ORIGIN)).toBe(true);
    expect(resourceIsOurs('https://evil.test/mcp', 'https://p.supabase.co', BRANDED_MCP_ORIGIN)).toBe(false);
  });
});

describe('decideMcp', () => {
  it.each([
    ['/', 'POST', '/mcp-server'],
    ['/mcp', 'POST', '/mcp-server/mcp'],
    ['/mcp/', 'POST', '/mcp-server/mcp'],
    ['/mcp', 'GET', '/mcp-server/mcp'],
    ['/.well-known/oauth-protected-resource', 'GET', '/mcp-server/.well-known/oauth-protected-resource'],
    ['/.well-known/oauth-protected-resource/mcp', 'GET', '/mcp-server/.well-known/oauth-protected-resource/mcp'],
    ['/oauth/register', 'POST', '/mcp-oauth/register'],
    ['/oauth/token', 'POST', '/mcp-oauth/token'],
    ['/oauth/revoke', 'OPTIONS', '/mcp-oauth/revoke'],
  ])('%s %s -> %s', (path, method, functionPath) => {
    expect(decideMcp(path, method)).toEqual({ action: 'proxy', functionPath });
  });

  it.each([['/mcp', 'PUT'], ['/oauth/token', 'GET'], ['/.well-known/oauth-protected-resource', 'POST'], ['/robots.txt', 'POST']])(
    'refuses %s %s', (path, method) => expect(decideMcp(path, method).action).toBe('method-not-allowed'));

  // The issuer stays on vireek.com, so its metadata must not be served from here (RFC 8414).
  it.each([
    '/.well-known/oauth-authorization-server', '/.well-known/openid-configuration', '/.well-known/agent-card.json', '/a2a',
    '/oauth/authorize', '/oauth/metadata', '/dashboard', '/sitemap.xml', '/index.html', '/assets/app.js', '/MCP',
  ])('does not serve %s', (path) => {
    for (const method of ['GET', 'POST']) expect(decideMcp(path, method)).toEqual({ action: 'not-found' });
  });
});

describe('host registry', () => {
  it('knows mcp only when enabled', () => {
    expect(activeHost('mcp.vireek.com', parseEnabledHosts(''))).toBeNull();
    expect(activeHost('mcp.vireek.com', parseEnabledHosts('mcp'))).toMatchObject({ id: 'mcp', noindex: true });
  });
});
