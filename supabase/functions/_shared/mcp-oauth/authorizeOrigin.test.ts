import { describe, expect, it } from 'vitest';
import { consentOrigin } from './handler';

const issuer = 'https://vireek.com';

describe('consentOrigin', () => {
  it('defaults to the issuer', () => {
    expect(consentOrigin(undefined, issuer)).toBe(issuer);
    expect(consentOrigin('', issuer)).toBe(issuer);
  });
  it('accepts only the exact known origins', () => {
    expect(consentOrigin('https://app.vireek.com/', issuer)).toBe('https://app.vireek.com');
    for (const bad of ['http://app.vireek.com', 'https://evil.com', 'https://app.vireek.com.evil.com', 'https://app.vireek.com/x']) {
      expect(consentOrigin(bad, issuer)).toBe(issuer);
    }
  });
});
