import { describe, expect, it } from 'vitest';
import { securityTarget } from './securityRoutes';

describe('securityTarget', () => {
  it('maps only paths that exist in the trust URL map', () => {
    expect(securityTarget('/')).toBe('/security');
    expect(securityTarget('/whitepaper/')).toBe('/security/whitepaper');
    for (const path of ['/portal', '/compliance', '/securityx', '/constructor']) expect(securityTarget(path)).toBeNull();
  });
});
