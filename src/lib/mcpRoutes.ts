// src/lib/mcpRoutes.ts
// Rules for mcp.vireek.com: the branded address of the MCP server and its OAuth endpoints.
// It is a front door only. The edge functions, the OAuth issuer and the database stay where they are.
// Pure and dependency-free: runs in the browser, in a Cloudflare Worker and under `node --test`.
import { BRANDED_MCP_ORIGIN } from '../../supabase/functions/_shared/mcp-oauth/core.ts';

export const MCP_ORIGIN = BRANDED_MCP_ORIGIN;
export const MCP_HOSTNAME = new URL(BRANDED_MCP_ORIGIN).hostname;

/** The functions cap bodies themselves (64 KB MCP, 8 KB OAuth); this stops larger ones at the edge. */
export const MCP_MAX_BODY_BYTES = 64 * 1024;

const PRM = '/.well-known/oauth-protected-resource';

// public path -> [path below /functions/v1, methods]
const PROXIED: ReadonlyMap<string, readonly [string, readonly string[]]> = new Map<string, readonly [string, readonly string[]]>([
  ['/', ['/mcp-server', ['GET', 'POST', 'DELETE', 'OPTIONS']]],
  ['/mcp', ['/mcp-server/mcp', ['GET', 'POST', 'DELETE', 'OPTIONS']]],
  [PRM, [`/mcp-server${PRM}`, ['GET', 'OPTIONS']]],
  [`${PRM}/mcp`, [`/mcp-server${PRM}/mcp`, ['GET', 'OPTIONS']]],
  ['/oauth/register', ['/mcp-oauth/register', ['POST', 'OPTIONS']]],
  ['/oauth/token', ['/mcp-oauth/token', ['POST', 'OPTIONS']]],
  ['/oauth/revoke', ['/mcp-oauth/revoke', ['POST', 'OPTIONS']]],
]);

const STATIC: ReadonlySet<string> = new Set(['/favicon.ico', '/favicon.svg', '/favicon-96x96.png', '/.well-known/security.txt']);

export type McpDecision =
  | { action: 'proxy'; functionPath: string }
  | { action: 'file' }
  | { action: 'robots'; body: string }
  | { action: 'method-not-allowed'; allow: string }
  | { action: 'not-found' };

export function decideMcp(pathname: string, method: string): McpDecision {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') || '/' : pathname;
  const target = PROXIED.get(path);
  if (target) {
    const [functionPath, methods] = target;
    return methods.includes(method) ? { action: 'proxy', functionPath } : { action: 'method-not-allowed', allow: methods.join(', ') };
  }
  const isStatic = STATIC.has(path);
  if (!isStatic && path !== '/robots.txt') return { action: 'not-found' };
  if (method !== 'GET' && method !== 'HEAD') return { action: 'method-not-allowed', allow: 'GET, HEAD' };
  // Crawlers may fetch, so that they see the noindex header.
  return isStatic ? { action: 'file' } : { action: 'robots', body: 'User-agent: *\nAllow: /\n' };
}
