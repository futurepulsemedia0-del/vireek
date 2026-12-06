import { describe, expect, it } from 'vitest';
import {
  METRICS, EMPTY_DRAFT, describePlanError, formatMetricValue, parseGoal, parseMoneyToCents, progressPct,
  reviewState, validateDraft, valueToInput, type GoalDraft,
} from './successPlan';

const now = new Date('2026-12-05T10:00:00Z');
const base: GoalDraft = {
  goal: 'Recover more after-hours revenue', metricKey: 'recovered_revenue_measured', currency: 'usd',
  baseline: '1,250.00', target: '2500', reviewDate: '2027-01-15', baselineNote: '',
};
const row = {
  id: 'g1', goal: 'Goal', metric_key: 'saved_minutes_estimated', currency: null, baseline_value: '60', baseline_note: null,
  target_value: 600, review_date: '2027-01-15', status: 'active', review_note: null, current_value: '330', closed_at: null,
};

describe('metric catalogue', () => {
  it('has six unique metrics, each measured or estimated', () => {
    expect(METRICS).toHaveLength(6);
    expect(new Set(METRICS.map((m) => m.key)).size).toBe(6);
  });
});

describe('parseMoneyToCents', () => {
  it('parses plain amounts exactly, without float drift', () => {
    expect(parseMoneyToCents('12.5')).toBe(1250);
    expect(parseMoneyToCents('1,200')).toBe(120000);
    expect(parseMoneyToCents('0.07')).toBe(7);
    expect(parseMoneyToCents('19.99')).toBe(1999);
  });
  it('rejects junk', () => {
    for (const bad of ['', 'abc', '-5', '1.234', '1e3', '$5', '1.']) expect(parseMoneyToCents(bad)).toBeNull();
  });
});

describe('validateDraft', () => {
  it('accepts a complete money goal and normalises it', () => {
    const r = validateDraft(base, now);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toMatchObject({ currency: 'USD', baseline: 125000, target: 250000, baselineNote: null });
  });
  it('time metrics take whole minutes and no currency', () => {
    const r = validateDraft({ ...base, metricKey: 'saved_minutes_estimated', currency: 'usd', baseline: '60', target: '600' }, now);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toMatchObject({ currency: null, baseline: 60, target: 600 });
  });
  it('requires a currency for money metrics', () => {
    const r = validateDraft({ ...base, currency: '' }, now);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.currency).toBeTruthy();
  });
  it('target must exceed baseline', () => {
    const r = validateDraft({ ...base, target: '1250' }, now);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.target).toBeTruthy();
  });
  it('review date: required, not in the past, within the cap; today is allowed', () => {
    expect(validateDraft({ ...base, reviewDate: '' }, now).ok).toBe(false);
    expect(validateDraft({ ...base, reviewDate: '2026-12-04' }, now).ok).toBe(false);
    expect(validateDraft({ ...base, reviewDate: '2026-12-05' }, now).ok).toBe(true);
    expect(validateDraft({ ...base, reviewDate: '2030-01-01' }, now).ok).toBe(false);
    expect(validateDraft({ ...base, reviewDate: '2027-02-31' }, now).ok).toBe(false);
  });
  it('an empty draft reports every required field and invents nothing', () => {
    const r = validateDraft(EMPTY_DRAFT, now);
    expect(r.ok).toBe(false);
    if (!r.ok) for (const f of ['goal', 'metricKey', 'reviewDate']) expect(Object.keys(r.errors)).toContain(f);
  });
  it('rejects goal text that is too short or too long', () => {
    expect(validateDraft({ ...base, goal: 'ab' }, now).ok).toBe(false);
    expect(validateDraft({ ...base, goal: 'x'.repeat(301) }, now).ok).toBe(false);
  });
  it('rejects values above the database limit', () => {
    expect(validateDraft({ ...base, target: '9999999999999' }, now).ok).toBe(false);
  });
});

describe('parseGoal', () => {
  it('reads bigint strings as numbers', () => {
    expect(parseGoal(row)).toMatchObject({ baseline: 60, target: 600, current: 330, currency: null, status: 'active' });
  });
  it('drops unusable rows', () => {
    expect(parseGoal(null)).toBeNull();
    expect(parseGoal({ ...row, metric_key: 'nope' })).toBeNull();
    expect(parseGoal({ ...row, status: 'weird' })).toBeNull();
    expect(parseGoal({ ...row, baseline_value: 'abc' })).toBeNull();
  });
});

describe('progress and review state', () => {
  it('computes the share of the way from baseline to target, clamped', () => {
    expect(progressPct({ baseline: 100, target: 200, current: 150 })).toBe(50);
    expect(progressPct({ baseline: 100, target: 200, current: 50 })).toBe(0);
    expect(progressPct({ baseline: 100, target: 200, current: 900 })).toBe(100);
    expect(progressPct({ baseline: 100, target: 200, current: null })).toBeNull();
  });
  it('compares UTC calendar days', () => {
    expect(reviewState('2026-12-04', now)).toMatchObject({ kind: 'overdue', days: 1 });
    expect(reviewState('2026-12-05', now)).toMatchObject({ kind: 'today', days: 0 });
    expect(reviewState('2026-12-20', now)).toMatchObject({ kind: 'upcoming', days: 15 });
  });
});

describe('formatting', () => {
  it('formats minutes and money', () => {
    expect(formatMetricValue('saved_minutes_estimated', 45, null)).toBe('45 min');
    expect(formatMetricValue('saved_minutes_estimated', 125, null)).toBe('2 h 5 min');
    expect(formatMetricValue('recovered_revenue_measured', 125000, 'USD')).toBe('$1,250.00');
  });
  it('round-trips a stored value into its input text', () => {
    expect(valueToInput('recovered_revenue_measured', 125000)).toBe('1250.00');
    expect(valueToInput('saved_minutes_estimated', 60)).toBe('60');
  });
});

describe('describePlanError', () => {
  it('maps known errors and hides raw text', () => {
    expect(describePlanError({ code: '23505', message: 'duplicate key value violates...' })).toMatch(/already has an active goal/);
    expect(describePlanError({ message: 'invalid_review_date' })).toMatch(/review date/);
    expect(describePlanError({ code: '42501', message: 'forbidden' })).toMatch(/permission/);
    expect(describePlanError({ message: 'select * from secrets' })).toBe('Something went wrong. Nothing was changed. Try again.');
  });
});
