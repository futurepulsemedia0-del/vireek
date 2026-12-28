import { describe, expect, it, vi } from 'vitest';
import { compliancePct, creditableBreaches, daysLeft, isRenewalDue, slaState } from './contractLedger';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

const breach = { id: 'b', contract_id: 'c', penalty_amount_cents: 500, resolved: false };
const claim = { contract_id: 'c', breach_id: 'b', claim_type: 'sla_credit', status: 'approved', approved_cents: 500, settled_cents: null };
const now = new Date(2026, 11, 27, 12);

describe('contract ledger', () => {
  it('ranks breached above near breach and ignores stopped timers', () => {
    const risk = { contract_id: 'c', state: 'at_risk', stopped_at: null };
    expect(slaState([], [risk])).toBe('near');
    expect(slaState([breach], [risk])).toBe('breached');
    expect(slaState([], [{ ...risk, stopped_at: '2026-12-01' }])).toBe('ok');
  });
  it('never offers the same credit twice, but allows a retry after denial', () => {
    expect(creditableBreaches([breach], [claim])).toEqual([]);
    expect(creditableBreaches([breach], [{ ...claim, status: 'denied' }])).toHaveLength(1);
  });
  it('returns null compliance without data', () => {
    expect(compliancePct([], now)).toBeNull();
    const met = { contract_id: 'c', state: 'met', stopped_at: '2026-12-10T10:00:00Z' };
    expect(compliancePct([met, { ...met, state: 'missed' }], now)).toBe(50);
  });
  it('counts renewals only for live contracts within 90 days', () => {
    expect(daysLeft('2027-01-06', now)).toBe(10);
    expect(isRenewalDue({ status: 'active', daysLeft: 90 })).toBe(true);
    expect(isRenewalDue({ status: 'draft', daysLeft: 10 })).toBe(false);
    expect(isRenewalDue({ status: 'active', daysLeft: -1 })).toBe(false);
  });
});
