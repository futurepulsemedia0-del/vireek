import { describe, expect, it } from 'vitest';
import { AUTH_ALIAS_PATHS, AUTH_HOSTNAME } from './authHost';
import { APP_HOST, APP_ROUTE_PREFIXES, decideHost, parseEnabledHosts } from './hosts';
import appSource from '../App.tsx?raw';

const on = parseEnabledHosts('app,auth');
const at = (path: string, method = 'GET', enabled = on) =>
  decideHost(new URL(`https://${AUTH_HOSTNAME}${path}`), method, enabled);
const to = (path: string) => ({ action: 'redirect', location: `https://${APP_HOST}${path}`, canBePermanent: true });

describe('auth host', () => {
  it('sends the root and unknown paths to /login, keeping the query', () => {
    expect(at('/')).toEqual(to('/login'));
    expect(at('/?next=%2Fdashboard&a=1&a=2')).toEqual(to('/login?next=%2Fdashboard&a=1&a=2'));
    expect(at('/a/deep/unknown/path?x=1')).toEqual(to('/login?x=1'));
    expect(at('/LOGIN')).toEqual(to('/login'));
    expect(at('/login/extra')).toEqual(to('/login'));
    expect(at('/dashboard')).toEqual(to('/login'));
  });

  it('keeps the path of every existing auth screen, with or without a trailing slash', () => {
    for (const path of AUTH_ALIAS_PATHS) {
      expect(at(`${path}?q=1`)).toEqual(to(`${path}?q=1`));
      expect(at(`${path}/`, 'HEAD')).toEqual(to(path));
    }
  });

  it('only aliases routes that the app declares and the app host serves', () => {
    for (const path of AUTH_ALIAS_PATHS) {
      expect(appSource).toContain(`path="${path}"`);
      expect(APP_ROUTE_PREFIXES).toContain(path);
    }
  });

  it('cannot be turned into an open redirect', () => {
    for (const path of ['//evil.example', '/\\evil.example', '/%2F%2Fevil.example', '/login@evil.example', '/?url=https://evil.example']) {
      const decision = at(path);
      expect(decision.action).toBe('redirect');
      if (decision.action === 'redirect') expect(new URL(decision.location).hostname).toBe(APP_HOST);
    }
  });

  it('never loops: the destination is not redirected back', () => {
    for (const path of AUTH_ALIAS_PATHS) {
      expect(decideHost(new URL(`https://${APP_HOST}${path}`), 'GET', on)).toEqual({ action: 'serve', noindex: true });
    }
  });

  it('refuses writes and never redirects .well-known', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) expect(at('/login', method)).toEqual({ action: 'not-found' });
    expect(at('/.well-known/security.txt')).toEqual({ action: 'serve', noindex: true });
    expect(at('/.well-known/webauthn')).toEqual({ action: 'not-found' });
  });

  it('does not redirect while the destination host is off', () => {
    expect(at('/', 'GET', parseEnabledHosts('auth'))).toEqual({ action: 'not-found' });
    expect(at('/login', 'GET', parseEnabledHosts('auth'))).toEqual({ action: 'not-found' });
  });

  it('is off by default', () => {
    expect(at('/', 'GET', parseEnabledHosts(undefined))).toEqual({ action: 'default' });
    expect(at('/', 'GET', parseEnabledHosts('app'))).toEqual({ action: 'default' });
  });
});
