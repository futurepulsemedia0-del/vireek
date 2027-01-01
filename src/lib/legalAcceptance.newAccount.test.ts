import { describe, expect, it } from 'vitest';
import { decideLegalGate, parseLegalAcceptanceState } from '@/lib/legalAcceptance';

const doc = { doc_key: 'terms', version_id: 'v1', version: 1, title: 'Terms', blocking: true, versions: [] };

describe('new account consent', () => {
  it('flags a brand-new account and gates protected pages', () => {
    const state = parseLegalAcceptanceState({ decision: 'must_accept', reason: 'new_account', required: [doc] });
    expect(state?.newAccount).toBe(true);
    expect(decideLegalGate(state, '/dashboard')).toBe('must_accept');
    expect(decideLegalGate(state, '/legal/accept')).toBe('allow');
    expect(decideLegalGate(state, '/terms')).toBe('allow');
  });

  it('does not flag an ordinary terms update', () => {
    expect(parseLegalAcceptanceState({ decision: 'must_accept', required: [doc] })?.newAccount).toBeUndefined();
  });
});
