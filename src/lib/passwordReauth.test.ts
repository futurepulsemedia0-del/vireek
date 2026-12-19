import { describe, it, expect } from 'vitest';
import { isReauthInvalid, isReauthNeeded, normalizeReauthCode } from './passwordReauth';

describe('passwordReauth', () => {
  it('detects "reauthentication needed" by code or message', () => {
    expect(isReauthNeeded({ code: 'reauthentication_needed' })).toBe(true);
    expect(isReauthNeeded({ message: 'Password update requires reauthentication' })).toBe(true);
    expect(isReauthNeeded({ message: 'Reauthentication needed' })).toBe(true);
    expect(isReauthNeeded({ code: 'weak_password', message: 'Password is too weak' })).toBe(false);
    expect(isReauthNeeded(null)).toBe(false);
    expect(isReauthNeeded(undefined)).toBe(false);
  });

  it('detects an invalid or expired code', () => {
    expect(isReauthInvalid({ code: 'reauthentication_not_valid' })).toBe(true);
    expect(isReauthInvalid({ message: 'Reauthentication nonce is not valid' })).toBe(true);
    expect(isReauthInvalid({ code: 'reauthentication_needed' })).toBe(false);
    expect(isReauthInvalid(null)).toBe(false);
  });

  it('normalizes pasted codes, including Persian and Arabic-Indic digits', () => {
    expect(normalizeReauthCode('123456')).toBe('123456');
    expect(normalizeReauthCode(' 123 456 ')).toBe('123456');
    expect(normalizeReauthCode('123-456')).toBe('123456');
    expect(normalizeReauthCode('۱۲۳۴۵۶')).toBe('123456');
    expect(normalizeReauthCode('١٢٣٤٥٦')).toBe('123456');
    expect(normalizeReauthCode('12345')).toBe('');
    expect(normalizeReauthCode('12345678901')).toBe('');
    expect(normalizeReauthCode('abcdef')).toBe('');
    expect(normalizeReauthCode('')).toBe('');
  });
});
