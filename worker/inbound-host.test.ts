// in.vireek.com is mail only (MX). These tests fail if anyone gives it a website, route or CNAME target.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OPTIONAL_HOSTS, activeHost, decideHost, parseEnabledHosts } from '../src/lib/hosts';

const HOST = 'in.vireek.com';
const everything = parseEnabledHosts(OPTIONAL_HOSTS.map((h) => h.id).join(','));

describe(HOST, () => {
  it('is not a web host, whatever is enabled', () => {
    expect(OPTIONAL_HOSTS.some((h) => h.hostname === HOST)).toBe(false);
    expect(activeHost(HOST, everything)).toBeNull();
    for (const method of ['GET', 'HEAD', 'POST', 'OPTIONS']) {
      for (const path of ['/', '/robots.txt', '/sitemap.xml', '/v1/email', '/dashboard', '/.well-known/security.txt']) {
        expect(decideHost(new URL(`https://${HOST}${path}`), method, everything)).toEqual({ action: 'default' });
      }
    }
  });

  it('has no Worker route (a custom domain would create a record that conflicts with MX)', () => {
    expect(readFileSync('wrangler.jsonc', 'utf8')).not.toContain(HOST);
  });
});
