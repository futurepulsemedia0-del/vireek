import { describe, expect, it } from 'vitest';
import { parseAuthLink } from './AuthLinkPage';

const th = 'a'.repeat(56);

describe('parseAuthLink', () => {
  it('reads a valid link', () => {
    expect(parseAuthLink(`#th=${th}&otp=809497`)).toEqual({ tokenHash: th, code: '809497' });
  });
  it('rejects missing or malformed values', () => {
    for (const hash of ['', `#th=${th}`, '#otp=809497', `#th=${th}&otp=<b>`, '#th=x&otp=809497']) {
      expect(parseAuthLink(hash)).toBeNull();
    }
  });
});
