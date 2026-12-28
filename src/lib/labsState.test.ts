import { describe, expect, it } from 'vitest';
import { labState, needsReview, type LabRow } from './labsState';

const now = Date.parse('2027-01-01T00:00:00Z');
const row = (p: Partial<LabRow>): LabRow => ({ path: '/dashboard/x', owner_name: 'a', status: 'beta', expires_at: '2027-03-01T00:00:00Z', extensions: 0, evidence: null, retired_at: null, ...p });

describe('labsState', () => {
  it('derives state', () => {
    expect(labState(undefined, now)).toBe('unset');
    expect(labState(row({ expires_at: '2026-12-01T00:00:00Z' }), now)).toBe('expired');
    expect(labState(row({ status: 'stable', expires_at: '2026-12-01T00:00:00Z' }), now)).toBe('stable');
    expect(labState(row({ retired_at: '2026-12-01T00:00:00Z' }), now)).toBe('retired');
  });
  it('flags only labs due within 30 days', () => {
    expect(needsReview(row({}), now)).toBe(false);
    expect(needsReview(row({ expires_at: '2027-01-20T00:00:00Z' }), now)).toBe(true);
  });
});
