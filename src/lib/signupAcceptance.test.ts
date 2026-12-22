import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn(async (_name: string, _args?: unknown) => ({ data: null, error: null }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (n: string, a?: unknown) => rpc(n, a) } }));

import { fetchLegalAcceptanceState, markSignupAcceptance } from './legalAcceptanceApi';

const calls = () => rpc.mock.calls.map((c) => c[0]);

describe('pending signup acceptance', () => {
  beforeEach(() => {
    sessionStorage.clear();
    rpc.mockClear();
    vi.useRealTimers();
  });

  it('records the acceptance once, before reading the status', async () => {
    markSignupAcceptance();
    await fetchLegalAcceptanceState();
    await fetchLegalAcceptanceState();
    expect(calls()).toEqual(['accept_current_legal_documents', 'legal_acceptance_status', 'legal_acceptance_status']);
  });

  it('records nothing when the box was never ticked', async () => {
    await fetchLegalAcceptanceState();
    expect(calls()).toEqual(['legal_acceptance_status']);
  });

  it('ignores a stale mark', async () => {
    vi.useFakeTimers();
    markSignupAcceptance();
    vi.advanceTimersByTime(11 * 60 * 1000);
    await fetchLegalAcceptanceState();
    expect(calls()).toEqual(['legal_acceptance_status']);
  });
});
