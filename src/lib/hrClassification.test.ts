import { describe, it, expect } from 'vitest';
import {
  ALL_FACTOR_KEYS,
  FACTOR_COUNT,
  FACTOR_GROUPS,
  checklistProgress,
  defaultNextReviewDue,
  draftFromReview,
  emptyDraft,
  hasErrors,
  latestByEmployee,
  normalizeReview,
  normalizeReviews,
  payrollRecordDiffers,
  reviewDueState,
  sanitizeAnswers,
  sortReviews,
  summarizeClassification,
  validateDraft,
  type ClassificationDraft,
  type ClassificationReview,
} from '@/lib/hrClassification';

const TODAY = '2028-06-15';

function review(over: Partial<ClassificationReview> = {}): ClassificationReview {
  return {
    id: 'r1',
    employee_id: 'e1',
    recorded_status: 'employee',
    basis_note: 'Hourly, company truck, set schedule.',
    factor_set_version: 'v1-draft',
    factors: {},
    reviewed_on: '2028-01-10',
    next_review_due: '2029-01-10',
    created_at: '2028-01-10T10:00:00Z',
    ...over,
  };
}

function draft(over: Partial<ClassificationDraft> = {}): ClassificationDraft {
  return { status: 'contractor', basis: 'Own tools, own customers, written agreement.', reviewedOn: TODAY, nextDue: '2029-06-15', answers: {}, ...over };
}

describe('factor list', () => {
  it('has unique keys that satisfy the database key pattern', () => {
    expect(new Set(ALL_FACTOR_KEYS).size).toBe(ALL_FACTOR_KEYS.length);
    expect(FACTOR_COUNT).toBe(ALL_FACTOR_KEYS.length);
    for (const k of ALL_FACTOR_KEYS) expect(/^[a-z][a-z0-9_]{1,49}$/.test(k)).toBe(true);
  });

  it('never attaches a direction, weight or score to a factor', () => {
    for (const g of FACTOR_GROUPS) {
      for (const f of g.factors) {
        expect(Object.keys(f).sort()).toEqual(['key', 'statement']);
      }
    }
  });
});

describe('sanitizeAnswers', () => {
  it('keeps only known keys with valid answers', () => {
    const out = sanitizeAnswers({ schedule_set_by_business: 'yes', written_agreement: 'no', made_up: 'yes', open_ended: 'maybe', core_to_business: 5 });
    expect(out).toEqual({ schedule_set_by_business: 'yes', written_agreement: 'no' });
  });

  it('returns an empty object for non-objects', () => {
    expect(sanitizeAnswers(null)).toEqual({});
    expect(sanitizeAnswers([])).toEqual({});
    expect(sanitizeAnswers('yes')).toEqual({});
  });
});

describe('normalizeReview', () => {
  it('accepts a valid row', () => {
    const r = normalizeReview({ ...review(), factors: { open_ended: 'unsure', bogus: 'yes' } });
    expect(r?.recorded_status).toBe('employee');
    expect(r?.factors).toEqual({ open_ended: 'unsure' });
  });

  it('rejects unknown statuses, bad dates and missing ids', () => {
    expect(normalizeReview({ ...review(), recorded_status: 'w2' })).toBeNull();
    expect(normalizeReview({ ...review(), reviewed_on: '2028-02-30' })).toBeNull();
    expect(normalizeReview({ ...review(), next_review_due: 'soon' })).toBeNull();
    expect(normalizeReview({ ...review(), id: '' })).toBeNull();
    expect(normalizeReview(null)).toBeNull();
  });

  it('drops unusable rows from a list and tolerates non-arrays', () => {
    expect(normalizeReviews([review(), { nope: true }])).toHaveLength(1);
    expect(normalizeReviews(undefined)).toEqual([]);
  });
});

describe('latestByEmployee / sortReviews', () => {
  it('picks the newest review date per employee, then the newest creation time', () => {
    const rows = [
      review({ id: 'a', reviewed_on: '2027-01-01', next_review_due: '2028-01-01' }),
      review({ id: 'b', reviewed_on: '2028-01-10', created_at: '2028-01-10T09:00:00Z' }),
      review({ id: 'c', reviewed_on: '2028-01-10', created_at: '2028-01-10T11:00:00Z' }),
      review({ id: 'd', employee_id: 'e2', reviewed_on: '2026-05-05', next_review_due: '2027-05-05' }),
    ];
    const latest = latestByEmployee(rows);
    expect(latest.get('e1')?.id).toBe('c');
    expect(latest.get('e2')?.id).toBe('d');
    expect(sortReviews(rows).map((r) => r.id)).toEqual(['c', 'b', 'a', 'd']);
  });

  it('does not mutate its input', () => {
    const rows = [review({ id: 'a', reviewed_on: '2027-01-01', next_review_due: '2028-01-01' }), review({ id: 'b' })];
    const copy = rows.map((r) => r.id);
    sortReviews(rows);
    expect(rows.map((r) => r.id)).toEqual(copy);
  });
});

describe('defaultNextReviewDue', () => {
  it('adds one calendar year', () => {
    expect(defaultNextReviewDue('2028-06-15')).toBe('2029-06-15');
    expect(defaultNextReviewDue('2027-12-31')).toBe('2028-12-31');
  });

  it('turns 29 February into 28 February like PostgreSQL', () => {
    expect(defaultNextReviewDue('2028-02-29')).toBe('2029-02-28');
  });

  it('never exceeds the 366-day ceiling', () => {
    const d = defaultNextReviewDue('2027-03-01');
    expect(d).toBe('2028-03-01');
    expect(hasErrors(validateDraft(draft({ reviewedOn: '2027-03-01', nextDue: d }), '2027-03-01'))).toBe(false);
  });
});

describe('reviewDueState', () => {
  it('is never when there is no review', () => {
    expect(reviewDueState(undefined, TODAY)).toBe('never');
  });
  it('is overdue after the due date, due_soon within 30 days, otherwise ok', () => {
    expect(reviewDueState(review({ next_review_due: '2028-06-14' }), TODAY)).toBe('overdue');
    expect(reviewDueState(review({ next_review_due: '2028-06-15' }), TODAY)).toBe('due_soon');
    expect(reviewDueState(review({ next_review_due: '2028-07-15' }), TODAY)).toBe('due_soon');
    expect(reviewDueState(review({ next_review_due: '2028-07-16' }), TODAY)).toBe('ok');
  });
});

describe('checklistProgress', () => {
  it('counts completeness only', () => {
    expect(checklistProgress({})).toEqual({ answered: 0, total: FACTOR_COUNT, complete: false });
    const all = Object.fromEntries(ALL_FACTOR_KEYS.map((k) => [k, 'unsure' as const]));
    expect(checklistProgress(all)).toEqual({ answered: FACTOR_COUNT, total: FACTOR_COUNT, complete: true });
  });
});

describe('validateDraft', () => {
  it('accepts a complete draft', () => {
    expect(validateDraft(draft(), TODAY)).toEqual({});
  });

  it('requires a status and a basis', () => {
    const e = validateDraft(draft({ status: '', basis: '   ' }), TODAY);
    expect(e.status).toBeTruthy();
    expect(e.basis).toBeTruthy();
  });

  it('caps the basis at 1000 characters', () => {
    expect(validateDraft(draft({ basis: 'x'.repeat(1000) }), TODAY).basis).toBeUndefined();
    expect(validateDraft(draft({ basis: 'x'.repeat(1001) }), TODAY).basis).toBeTruthy();
  });

  it('rejects review dates in the future (beyond one day) or more than a year back', () => {
    expect(validateDraft(draft({ reviewedOn: '2028-06-16', nextDue: '2029-06-16' }), TODAY).reviewedOn).toBeUndefined();
    expect(validateDraft(draft({ reviewedOn: '2028-06-17', nextDue: '2029-06-17' }), TODAY).reviewedOn).toBeTruthy();
    expect(validateDraft(draft({ reviewedOn: '2027-06-15', nextDue: '2028-06-14' }), TODAY).reviewedOn).toBeUndefined();
    expect(validateDraft(draft({ reviewedOn: '2027-06-14', nextDue: '2028-06-13' }), TODAY).reviewedOn).toBeTruthy();
  });

  it('requires the next review to fall within (0, 366] days after this review', () => {
    expect(validateDraft(draft({ nextDue: TODAY }), TODAY).nextDue).toBeTruthy();
    expect(validateDraft(draft({ nextDue: '2028-06-16' }), TODAY).nextDue).toBeUndefined();
    expect(validateDraft(draft({ nextDue: '2029-06-16' }), TODAY).nextDue).toBeUndefined();
    expect(validateDraft(draft({ nextDue: '2029-06-17' }), TODAY).nextDue).toBeTruthy();
  });

  it('rejects malformed dates', () => {
    const e = validateDraft(draft({ reviewedOn: '15/06/2028', nextDue: '' }), TODAY);
    expect(e.reviewedOn).toBeTruthy();
    expect(e.nextDue).toBeTruthy();
  });
});

describe('drafts', () => {
  it('starts empty with a 12-month next review', () => {
    const d = emptyDraft(TODAY);
    expect(d.status).toBe('');
    expect(d.nextDue).toBe('2029-06-15');
  });

  it('starts from the previous review but resets the dates to today', () => {
    const d = draftFromReview(review({ factors: { open_ended: 'yes' } }), TODAY);
    expect(d.status).toBe('employee');
    expect(d.reviewedOn).toBe(TODAY);
    expect(d.nextDue).toBe('2029-06-15');
    expect(d.answers).toEqual({ open_ended: 'yes' });
  });
});

describe('payrollRecordDiffers', () => {
  it('flags only a real disagreement', () => {
    expect(payrollRecordDiffers('contractor', 'w2')).toBe(true);
    expect(payrollRecordDiffers('employee', '1099')).toBe(true);
    expect(payrollRecordDiffers('employee', 'w2')).toBe(false);
    expect(payrollRecordDiffers('contractor', '1099')).toBe(false);
  });
  it('never flags needs_advice or unknown payroll types', () => {
    expect(payrollRecordDiffers('needs_advice', 'w2')).toBe(false);
    expect(payrollRecordDiffers('employee', undefined)).toBe(false);
    expect(payrollRecordDiffers('employee', 'other')).toBe(false);
  });
});

describe('summarizeClassification', () => {
  it('counts active employees only and uses the latest review', () => {
    const employees = [
      { id: 'e1', active: true },
      { id: 'e2', active: true },
      { id: 'e3', active: true },
      { id: 'e4', active: false },
      { id: 'e5', active: true },
    ];
    const reviews = [
      review({ id: 'old', employee_id: 'e1', reviewed_on: '2026-01-01', next_review_due: '2027-01-01' }),
      review({ id: 'new', employee_id: 'e1', reviewed_on: '2028-05-01', next_review_due: '2029-05-01' }),
      review({ id: 'x2', employee_id: 'e2', next_review_due: '2028-06-01', recorded_status: 'needs_advice' }),
      review({ id: 'x3', employee_id: 'e3', next_review_due: '2028-06-30' }),
      review({ id: 'x4', employee_id: 'e4', next_review_due: '2020-01-01' }),
    ];
    expect(summarizeClassification(employees, reviews, TODAY)).toEqual({ activeEmployees: 4, neverReviewed: 1, overdue: 1, dueSoon: 1, needsAdvice: 1 });
  });
});
