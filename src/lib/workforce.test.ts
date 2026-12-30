import { describe, expect, it } from 'vitest';
import type { HrDocument } from '@/lib/hrOnboarding';
import { bestCell, buildMatrix, needsAttention, summarizeMatrix } from '@/lib/workforce';

const today = '2026-12-29';
const doc = (over: Partial<HrDocument>) =>
  ({ employee_id: 'e1', doc_type: 'license', status: 'verified', expires_on: null, ...over }) as HrDocument;

describe('workforce matrix', () => {
  it('lets a valid renewal replace an expired copy', () => {
    const cell = bestCell([doc({ expires_on: '2026-01-01' }), doc({ expires_on: '2027-12-01' })], today);
    expect(cell).toEqual({ state: 'verified', expiresOn: '2027-12-01' });
  });
  it('shows a lapsed credential over a new request', () => {
    expect(bestCell([doc({ status: 'requested' }), doc({ expires_on: '2026-01-01' })], today).state).toBe('expired');
  });
  it('skips inactive people, never mixes employees and counts risk', () => {
    const rows = buildMatrix(
      [{ id: 'e1', full_name: 'A', active: true }, { id: 'e2', full_name: 'B', active: false }],
      [doc({ expires_on: '2027-01-10' }), doc({ employee_id: 'e2', doc_type: 'insurance' })],
      today,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].cells.insurance.state).toBe('missing');
    expect(needsAttention(rows[0])).toBe(true);
    expect(summarizeMatrix(rows)).toEqual({ people: 1, expired: 0, expiring: 1, requested: 0 });
  });
});
