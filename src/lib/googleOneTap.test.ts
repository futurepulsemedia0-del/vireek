import { beforeEach, describe, expect, it } from 'vitest';
import { createNonce, isDismissedRecently, markDismissed, oneTapModeFor } from './googleOneTap';

describe('oneTapModeFor', () => {
  it('prompts immediately on auth pages', () => {
    expect(oneTapModeFor('/login')).toBe('immediate');
    expect(oneTapModeFor('/signup/')).toBe('immediate');
  });
  it('prompts on idle for marketing entry pages only', () => {
    expect(oneTapModeFor('/')).toBe('idle');
    expect(oneTapModeFor('/pricing')).toBe('idle');
  });
  it('never prompts inside the app or on legal pages', () => {
    for (const p of ['/dashboard', '/dashboard/jobs', '/privacy', '/terms', '/reset-password']) {
      expect(oneTapModeFor(p)).toBe('off');
    }
  });
});

describe('dismiss cooldown', () => {
  beforeEach(() => localStorage.clear());
  it('is false until dismissed, true within 3 days, false after', () => {
    const t0 = 1_000_000_000_000;
    expect(isDismissedRecently(t0)).toBe(false);
    markDismissed(t0);
    expect(isDismissedRecently(t0 + 60_000)).toBe(true);
    expect(isDismissedRecently(t0 + 4 * 24 * 3600 * 1000)).toBe(false);
  });
});

describe('createNonce', () => {
  it('returns a raw nonce and its SHA-256 hex digest', async () => {
    const { raw, hashed } = await createNonce();
    expect(raw).toMatch(/^[0-9a-f]{32}$/);
    expect(hashed).toMatch(/^[0-9a-f]{64}$/);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    expect(hashed).toBe(hex);
  });
  it('is unique per call', async () => {
    expect((await createNonce()).raw).not.toBe((await createNonce()).raw);
  });
});
