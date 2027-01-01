// src/lib/portalLink.test.ts
import { describe, expect, it } from 'vitest';
import { securePortalPath } from '@/lib/portalLink';

describe('securePortalPath', () => {
  it('accepts token links, with or without a scheme', () => {
    expect(securePortalPath('https://portal.vireek.com/track/abc?x=1')).toBe('/track/abc?x=1');
    expect(securePortalPath('  portal.vireek.com/invoice/abc  ')).toBe('/invoice/abc');
  });

  it.each([
    '',
    'https://evil.example/track/abc',
    'https://portal.vireek.com.evil.example/track/abc',
    'https://portal.vireek.com@evil.example/track/abc',
    'javascript:alert(1)',
    'https://portal.vireek.com/track/',
    'https://portal.vireek.com/dashboard/abc',
    'https://portal.vireek.com/track/../login',
  ])('refuses %s', (value) => {
    expect(securePortalPath(value, 'localhost')).toBeNull();
  });
});
