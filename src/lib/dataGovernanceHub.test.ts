import { describe, expect, it } from 'vitest';
import { OWNED_TABLES } from '../../supabase/functions/_shared/compliance/ownedTables';
import { GOVERNABLE_DATASETS, type DeletionRequest } from '@/lib/dataGovernance';
import { ANONYMIZABLE, daysUntil, isDestructive, normalizeDays, sortRequests, toDraft, toPatch } from './dataGovernanceHub';

const base = { ...toDraft(), days: 365, auto: true };

describe('dataGovernanceHub', () => {
  it('matches the anonymization rules of the sweep job', () => {
    for (const { id } of GOVERNABLE_DATASETS) {
      const owned = OWNED_TABLES.find((t) => t.table === id);
      expect(owned?.dateColumn).toBe('created_at');
      expect(ANONYMIZABLE.has(id)).toBe(Boolean(owned?.pii?.length));
    }
  });

  it('flags only changes that can remove more data', () => {
    expect(isDestructive('jobs', toDraft(), base)).toBe(true);
    expect(isDestructive('jobs', base, { ...base, days: 90 })).toBe(true);
    expect(isDestructive('jobs', base, { ...base, days: 730 })).toBe(false);
    expect(isDestructive('jobs', base, { ...base, hold: true })).toBe(false);
    expect(isDestructive('jobs', { ...base, hold: true }, base)).toBe(true);
    expect(isDestructive('calls', base, { ...base, anonymize: false })).toBe(true);
    expect(isDestructive('jobs', base, { ...base, anonymize: false })).toBe(false);
  });

  it('normalizes days and clears the reason without a hold', () => {
    expect(normalizeDays(0)).toBe(1);
    expect(normalizeDays(Number.NaN)).toBeNull();
    expect(toPatch({ ...base, reason: 'x' }).legal_hold_reason).toBeNull();
  });

  it('sorts open requests by execution date', () => {
    const req = (id: string, status: DeletionRequest['status'], day: string) =>
      ({ id, status, scheduled_for: day, created_at: day }) as DeletionRequest;
    const out = sortRequests([req('old', 'completed', '2026-01-01'), req('b', 'grace_period', '2026-03-02'), req('a', 'grace_period', '2026-03-01')]);
    expect(out.map((r) => r.id)).toEqual(['a', 'b', 'old']);
    expect(daysUntil('2000-01-01')).toBe(0);
  });
});
