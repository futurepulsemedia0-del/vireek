import { describe, expect, it } from 'vitest';
import { decideHost, legalNavigation, parseEnabledHosts } from './hosts';
import { LEGAL_PATHS } from './legalRoutes';
import { resolveCanonical } from './seo';

const on = parseEnabledHosts('legal');
const off = parseEnabledHosts('app');
const decide = (url: string, method = 'GET') => decideHost(new URL(url), method, on);

describe('legal host x path x method', () => {
  it('is inert while off', () => {
    for (const h of ['vireek.com', 'legal.vireek.com']) {
      for (const p of ['/', '/terms']) expect(decideHost(new URL(`https://${h}${p}`), 'GET', off)).toEqual({ action: 'default' });
    }
    expect(legalNavigation('vireek.com', '/terms', '', '', off)).toEqual({ action: 'stay' });
  });

  it('moves every old apex and www address in one hop, keeping the query', () => {
    for (const h of ['vireek.com', 'www.vireek.com']) {
      for (const p of LEGAL_PATHS) {
        expect(decide(`https://${h}${p}?a=1`)).toMatchObject({ action: 'redirect', location: `https://legal.vireek.com${p}?a=1` });
      }
    }
    expect(decide('https://vireek.com/legal')).toMatchObject({ location: 'https://legal.vireek.com/' });
  });

  it('never redirects writes, .well-known, webhooks, embeds, forms or private legal screens', () => {
    for (const p of LEGAL_PATHS) expect(decide(`https://vireek.com${p}`, 'POST')).toEqual({ action: 'default' });
    for (const p of ['/.well-known/security.txt', '/embed/badge.v1.js', '/oauth/token', '/data-request', '/speak-up', '/legal/accept', '/pricing']) {
      expect(decide(`https://vireek.com${p}`)).toEqual({ action: 'default' });
    }
    expect(decide('https://legal.vireek.com/oauth/token', 'POST')).toEqual({ action: 'not-found' });
    expect(decide('https://legal.vireek.com/.well-known/assetlinks.json')).toEqual({ action: 'not-found' });
  });

  it('cannot loop: whatever it redirects to is served', () => {
    for (const p of [...LEGAL_PATHS, '/legal']) {
      const first = decide(`https://vireek.com${p}`);
      if (first.action !== 'redirect') throw new Error(p);
      expect(decide(first.location).action).toBe('legal-serve');
    }
    const back = decide('https://legal.vireek.com/pricing');
    if (back.action !== 'redirect') throw new Error('expected redirect');
    expect(decide(back.location)).toEqual({ action: 'default' });
  });

  it('applies the same rules to client navigation, keeping query and hash', () => {
    expect(legalNavigation('vireek.com', '/privacy', '?q=1', '#data-retention', on)).toEqual({
      action: 'leave', url: 'https://legal.vireek.com/privacy?q=1#data-retention',
    });
    expect(legalNavigation('legal.vireek.com', '/', '', '', on)).toEqual({ action: 'hub' });
    expect(legalNavigation('legal.vireek.com', '/login', '', '', on)).toEqual({ action: 'leave', url: 'https://vireek.com/login' });
    for (const h of ['localhost', 'x.pages.dev']) expect(legalNavigation(h, '/terms', '', '', on)).toEqual({ action: 'stay' });
  });

  it('moves canonicals only for legal pages', () => {
    expect(resolveCanonical('https://vireek.com/terms', 'legal')).toBe('https://legal.vireek.com/terms');
    expect(resolveCanonical('https://vireek.com/legal', 'legal')).toBe('https://legal.vireek.com/');
    expect(resolveCanonical('https://vireek.com/pricing', 'legal')).toBe('https://vireek.com/pricing');
    expect(resolveCanonical('https://vireek.com/terms', '')).toBe('https://vireek.com/terms');
  });
});
