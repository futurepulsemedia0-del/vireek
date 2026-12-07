import { describe, expect, it } from 'vitest';
import {
  allowedReviewStatuses,
  attestationState,
  parseDeclaration,
  parseMyStatus,
  reviewNeedsNote,
  sortForReview,
  validateDraft,
  type CoiDeclaration,
} from './coi';

const ok = { interestType: 'financial_stake', counterparty: 'Acme Supplies', description: 'I hold shares in Acme Supplies.' };

describe('validateDraft', () => {
  it('accepts a complete draft', () => expect(validateDraft(ok)).toEqual([]));
  it('rejects an unknown interest type', () => expect(validateDraft({ ...ok, interestType: 'bribe' })).toEqual(['interestType']));
  it('trims before measuring', () => {
    expect(validateDraft({ ...ok, counterparty: '  a  ' })).toEqual(['counterparty']);
    expect(validateDraft({ ...ok, description: '         x         ' })).toEqual(['description']);
  });
  it('enforces the upper bounds the database enforces', () => {
    expect(validateDraft({ ...ok, counterparty: 'x'.repeat(201) })).toEqual(['counterparty']);
    expect(validateDraft({ ...ok, description: 'x'.repeat(2001) })).toEqual(['description']);
    expect(validateDraft({ ...ok, description: 'x'.repeat(2000) })).toEqual([]);
  });
});

describe('attestationState (mirrors coi_my_status)', () => {
  it('never without an attestation or with garbage', () => {
    expect(attestationState(null, '2029-03-12')).toBe('never');
    expect(attestationState('nope', '2029-03-12')).toBe('never');
  });
  it('current until day 334, due_soon from day 335, overdue after day 365', () => {
    expect(attestationState('2028-03-12', '2029-02-08')).toBe('current'); // 333 days
    expect(attestationState('2028-03-12', '2029-02-10')).toBe('due_soon'); // 335 days
    expect(attestationState('2028-03-12', '2029-03-12')).toBe('due_soon'); // 365 days
    expect(attestationState('2028-03-12', '2029-03-13')).toBe('overdue'); // 366 days
  });
  it('same day is current', () => expect(attestationState('2029-03-12', '2029-03-12')).toBe('current'));
});

describe('review transitions', () => {
  it('matches the database state machine', () => {
    expect(allowedReviewStatuses('pending_review')).toEqual(['cleared', 'mitigation_required', 'mitigated']);
    expect(allowedReviewStatuses('mitigation_required')).toEqual(['mitigated', 'cleared']);
    expect(allowedReviewStatuses('cleared')).toEqual([]);
    expect(allowedReviewStatuses('mitigated')).toEqual([]);
    expect(allowedReviewStatuses('withdrawn')).toEqual([]);
  });
  it('requires a note for everything but cleared', () => {
    expect(reviewNeedsNote('cleared')).toBe(false);
    expect(reviewNeedsNote('mitigation_required')).toBe(true);
    expect(reviewNeedsNote('mitigated')).toBe(true);
  });
});

const row = {
  id: 'd1', declarant_id: 'u1', kind: 'interest', interest_type: 'other', counterparty: 'Acme', description: 'Long enough text.',
  declared_on: '2029-03-01', status: 'pending_review', reviewed_by: null, reviewed_at: null, review_note: null,
  self_reviewed: false, withdrawn_at: null,
};

describe('parsing', () => {
  it('parses a valid row', () => expect(parseDeclaration(row)?.status).toBe('pending_review'));
  it('rejects malformed rows', () => {
    expect(parseDeclaration(null)).toBeNull();
    expect(parseDeclaration({ ...row, status: 'weird' })).toBeNull();
    expect(parseDeclaration({ ...row, kind: 'x' })).toBeNull();
    expect(parseDeclaration({ ...row, id: 5 })).toBeNull();
  });
  it('drops an unknown interest type instead of trusting it', () => expect(parseDeclaration({ ...row, interest_type: 'zzz' })?.interestType).toBeNull());
  it('parses status rows from an array or object and defaults to never', () => {
    expect(parseMyStatus([{ last_attested_on: '2029-01-01', due_on: '2030-01-01', state: 'current' }]).state).toBe('current');
    expect(parseMyStatus({ state: 'overdue' }).state).toBe('overdue');
    expect(parseMyStatus(null).state).toBe('never');
    expect(parseMyStatus({ state: 'hacked' }).state).toBe('never');
  });
});

describe('sortForReview', () => {
  const mk = (id: string, status: CoiDeclaration['status'], declaredOn: string): CoiDeclaration => ({
    ...(parseDeclaration({ ...row, id, status, declared_on: declaredOn }) as CoiDeclaration),
  });
  it('puts pending first, then mitigation_required, then the rest by newest date', () => {
    const out = sortForReview([mk('a', 'cleared', '2029-03-05'), mk('b', 'mitigation_required', '2029-01-01'), mk('c', 'pending_review', '2028-01-01'), mk('d', 'cleared', '2029-03-09')]);
    expect(out.map((x) => x.id)).toEqual(['c', 'b', 'd', 'a']);
  });
  it('does not mutate its input', () => {
    const input = [mk('a', 'cleared', '2029-03-05'), mk('b', 'pending_review', '2029-01-01')];
    sortForReview(input);
    expect(input.map((x) => x.id)).toEqual(['a', 'b']);
  });
});
