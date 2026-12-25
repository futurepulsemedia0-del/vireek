// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { decideHost, parseEnabledHosts } from '../src/lib/hosts';

const go = (path: string, method = 'GET', hosts = 'docs,platform') =>
  decideHost(new URL(`https://docs.vireek.com${path}`), method, parseEnabledHosts(hosts));
const to = (path: string) => ({ action: 'alias', location: `https://platform.vireek.com${path}` });
const refused = { action: 'alias', location: null };

describe('docs.vireek.com alias', () => {
  it.each([
    ['/', '/docs'],
    ['/docs/', '/docs'],
    ['/a/b?x=1', '/docs/a/b?x=1'],
    ['/sdks', '/sdks'],
    ['/developers', '/'],
    ['//evil.com', '/docs/evil.com'],
    ['/.well-known/security.txt', '/.well-known/security.txt'],
  ])('%s -> %s', (from, target) => {
    expect(go(from)).toEqual(to(target));
  });

  it('refuses writes, app-link files and a missing destination', () => {
    expect(go('/', 'POST')).toEqual(refused);
    expect(go('/.well-known/assetlinks.json')).toEqual(refused);
    expect(go('/', 'GET', 'docs')).toEqual(refused);
  });

  it('does nothing while switched off', () => {
    expect(go('/', 'GET', 'platform')).toEqual({ action: 'default' });
  });
});
