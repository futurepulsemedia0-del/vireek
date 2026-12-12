import { describe, it, expect } from 'vitest';
import { claimStateFromResult, isLockedByOther, parseClaimResult } from './csrClaims';

describe('csrClaims', () => {
  it('maps the RPC result to a state', () => {
    expect(claimStateFromResult(parseClaimResult({ ok: true, claimed_by: 'u1', expires_at: '2026-12-12T10:00:00Z' }))).toBe('mine');
    expect(claimStateFromResult(parseClaimResult({ ok: false, claimed_by: 'u2', expires_at: '2026-12-12T10:00:00Z' }))).toBe('other');
  });
  it('treats malformed payloads as not ok without throwing', () => {
    expect(parseClaimResult(null)).toEqual({ ok: false, claimed_by: null, expires_at: null });
    expect(parseClaimResult('x')).toEqual({ ok: false, claimed_by: null, expires_at: null });
    expect(parseClaimResult({ ok: 'true' }).ok).toBe(false);
  });
  it('only a colleague lock blocks actions; unknown never does', () => {
    expect(isLockedByOther('other')).toBe(true);
    for (const s of ['free', 'mine', 'unknown'] as const) expect(isLockedByOther(s)).toBe(false);
  });
});
