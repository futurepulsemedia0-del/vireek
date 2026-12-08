import { describe, expect, it } from 'vitest';
import {
  RISK_CATEGORIES, RISK_STATUSES, addDays, countOverdue, daysOverdue, draftToPatch, emptyDraft, filterRisks, DEFAULT_FILTER,
  isReviewOverdue, risksToCsv, riskScore, sortRisks, toDraft, validateDraft, validateNextReview, type Draft, type RiskRow,
} from './enterpriseRisks';

const TODAY = '2027-03-10';
const risk = (o: Partial<RiskRow> = {}): RiskRow => ({
  id: 'r1', title: 'Key vendor outage', description: null, category: 'vendor', owner: 'COO', likelihood: 3, impact: 4, score: 12,
  mitigation: null, status: 'open', next_review_date: '2027-06-01', last_reviewed_on: null,
  created_at: '2027-01-01T00:00:00Z', updated_at: '2027-01-01T00:00:00Z', updated_by: null, ...o,
});

describe('riskScore', () => {
  it('is likelihood x impact for every combination of 1-5', () => {
    for (let l = 1; l <= 5; l++) for (let i = 1; i <= 5; i++) expect(riskScore(l, i)).toBe(l * i);
  });
  it('has the right range: lowest 1, highest 25', () => {
    expect(riskScore(1, 1)).toBe(1);
    expect(riskScore(5, 5)).toBe(25);
  });
  it('is null unless both are whole numbers from 1 to 5', () => {
    for (const bad of [0, 6, -1, 2.5, Number.NaN, Infinity, '3', null, undefined]) {
      expect(riskScore(bad, 3)).toBeNull();
      expect(riskScore(3, bad)).toBeNull();
    }
  });
});

describe('daysOverdue / isReviewOverdue', () => {
  const at = (date: string, status: RiskRow['status'] = 'open') => daysOverdue({ status, next_review_date: date }, TODAY);
  it('is not overdue when due today or later', () => {
    expect(at(TODAY)).toBe(0);
    expect(at('2027-03-11')).toBe(0);
    expect(at('2030-01-01')).toBe(0);
  });
  it('is overdue from the day after the due date, counting whole days', () => {
    expect(at('2027-03-09')).toBe(1);
    expect(at('2027-03-01')).toBe(9);
    expect(at('2026-03-10')).toBe(365);
  });
  it('counts across a month end and a leap day', () => {
    expect(daysOverdue({ status: 'open', next_review_date: '2028-02-28' }, '2028-03-01')).toBe(2);
    expect(daysOverdue({ status: 'open', next_review_date: '2026-12-31' }, '2027-01-01')).toBe(1);
  });
  it('never flags a closed risk, however old', () => {
    expect(at('2020-01-01', 'closed')).toBe(0);
    expect(isReviewOverdue({ status: 'closed', next_review_date: '2020-01-01' }, TODAY)).toBe(false);
  });
  it('flags open, mitigating and accepted risks alike', () => {
    for (const s of ['open', 'mitigating', 'accepted'] as const) expect(isReviewOverdue({ status: s, next_review_date: '2027-03-09' }, TODAY)).toBe(true);
  });
  it('treats a malformed date as overdue (cannot be shown to be on time) and a malformed today as not overdue', () => {
    expect(at('not-a-date')).toBe(1);
    expect(at('2027-02-30')).toBe(1);
    expect(daysOverdue({ status: 'open', next_review_date: '2020-01-01' }, 'garbage')).toBe(0);
  });
  it('counts overdue risks', () => {
    expect(countOverdue([risk({ id: 'a', next_review_date: '2027-03-01' }), risk({ id: 'b' }), risk({ id: 'c', status: 'closed', next_review_date: '2020-01-01' })], TODAY)).toBe(1);
  });
});

describe('sortRisks', () => {
  const rows = [
    risk({ id: 'low', title: 'Low', score: 2, next_review_date: '2027-05-01' }),
    risk({ id: 'high', title: 'High', score: 20, next_review_date: '2027-06-01' }),
    risk({ id: 'od-short', title: 'Overdue short', score: 25, next_review_date: '2027-03-09' }),
    risk({ id: 'od-long', title: 'Overdue long', score: 1, next_review_date: '2027-01-01' }),
    risk({ id: 'closed', title: 'Closed', score: 25, status: 'closed', next_review_date: '2020-01-01' }),
    risk({ id: 'tie-b', title: 'B tie', score: 20, next_review_date: '2027-06-01' }),
    risk({ id: 'tie-early', title: 'Z early', score: 20, next_review_date: '2027-04-01' }),
  ];
  it('puts the longest-overdue first, then by score, then review date, then title; closed last', () => {
    expect(sortRisks(rows, TODAY).map((r) => r.id)).toEqual(['od-long', 'od-short', 'tie-early', 'tie-b', 'high', 'low', 'closed']);
  });
  it('does not mutate the input', () => {
    const copy = rows.map((r) => r.id);
    sortRisks(rows, TODAY);
    expect(rows.map((r) => r.id)).toEqual(copy);
  });
});

describe('filterRisks', () => {
  const rows = [
    risk({ id: 'a', category: 'legal' }),
    risk({ id: 'b', category: 'vendor', status: 'closed' }),
    risk({ id: 'c', category: 'vendor', next_review_date: '2027-01-01' }),
  ];
  it('hides closed risks by default', () => expect(filterRisks(rows, DEFAULT_FILTER, TODAY).map((r) => r.id)).toEqual(['a', 'c']));
  it('filters by category, status and overdue', () => {
    expect(filterRisks(rows, { ...DEFAULT_FILTER, status: 'all', category: 'vendor' }, TODAY).map((r) => r.id)).toEqual(['b', 'c']);
    expect(filterRisks(rows, { ...DEFAULT_FILTER, status: 'closed' }, TODAY).map((r) => r.id)).toEqual(['b']);
    expect(filterRisks(rows, { ...DEFAULT_FILTER, overdueOnly: true }, TODAY).map((r) => r.id)).toEqual(['c']);
  });
});

describe('addDays', () => {
  it('adds days across month and year ends', () => {
    expect(addDays('2027-03-10', 90)).toBe('2027-06-08');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('nope', 1)).toBeNull();
  });
});

describe('validateDraft', () => {
  const good: Draft = { ...emptyDraft(), title: 'Key vendor outage', category: 'vendor', owner: 'COO', likelihood: '3', impact: '4', next_review_date: '2027-06-01' };
  it('accepts a complete draft', () => expect(validateDraft(good, TODAY)).toEqual({}));
  it('requires title, owner, category, both scores and a review date', () => {
    const e = validateDraft(emptyDraft(), TODAY);
    expect(Object.keys(e).sort()).toEqual(['category', 'impact', 'likelihood', 'next_review_date', 'owner', 'title']);
  });
  it('rejects scores outside 1-5 and non-integers', () => {
    for (const v of ['0', '6', '2.5', 'x', '-1', '']) {
      expect(validateDraft({ ...good, likelihood: v }, TODAY).likelihood).toBe('bad_scale');
      expect(validateDraft({ ...good, impact: v }, TODAY).impact).toBe('bad_scale');
    }
    for (const v of ['1', '5']) expect(validateDraft({ ...good, likelihood: v, impact: v }, TODAY)).toEqual({});
  });
  it('rejects an unknown category and status', () => {
    expect(validateDraft({ ...good, category: 'security' }, TODAY).category).toBe('bad_category');
    expect(validateDraft({ ...good, status: 'paused' }, TODAY).status).toBe('bad_status');
  });
  it('lists the six categories that were asked for', () => expect([...RISK_CATEGORIES]).toEqual(['strategic', 'financial', 'legal', 'vendor', 'people', 'reputational']));
  it('lists the four statuses', () => expect([...RISK_STATUSES]).toEqual(['open', 'mitigating', 'accepted', 'closed']));
  it('needs a mitigation for mitigating and accepted risks only', () => {
    expect(validateDraft({ ...good, status: 'mitigating' }, TODAY).mitigation).toBe('mitigation_required');
    expect(validateDraft({ ...good, status: 'accepted', mitigation: '  ' }, TODAY).mitigation).toBe('mitigation_required');
    expect(validateDraft({ ...good, status: 'accepted', mitigation: 'Board accepted.' }, TODAY)).toEqual({});
    expect(validateDraft({ ...good, status: 'open' }, TODAY)).toEqual({});
    expect(validateDraft({ ...good, status: 'closed' }, TODAY)).toEqual({});
  });
  it('checks the review date: real date, not in the past (unless unchanged)', () => {
    expect(validateDraft({ ...good, next_review_date: '2027-02-30' }, TODAY).next_review_date).toBe('bad_date');
    expect(validateDraft({ ...good, next_review_date: '2027-03-09' }, TODAY).next_review_date).toBe('review_in_past');
    expect(validateDraft({ ...good, next_review_date: TODAY }, TODAY)).toEqual({});
    expect(validateDraft({ ...good, next_review_date: '2027-03-09' }, TODAY, '2027-03-09')).toEqual({});
    expect(validateDraft({ ...good, next_review_date: '2027-03-08' }, TODAY, '2027-03-09').next_review_date).toBe('review_in_past');
  });
  it('enforces text limits', () => {
    expect(validateDraft({ ...good, title: 'ab' }, TODAY).title).toBe('title_length');
    expect(validateDraft({ ...good, title: 'x'.repeat(201) }, TODAY).title).toBe('title_length');
    expect(validateDraft({ ...good, title: 'x'.repeat(200) }, TODAY)).toEqual({});
    expect(validateDraft({ ...good, owner: 'x'.repeat(121) }, TODAY).owner).toBe('owner_length');
    expect(validateDraft({ ...good, description: 'x'.repeat(2001) }, TODAY).description).toBe('too_long');
    expect(validateDraft({ ...good, mitigation: 'x'.repeat(3001) }, TODAY).mitigation).toBe('too_long');
  });
});

describe('draftToPatch / toDraft', () => {
  it('converts to numbers, trims, nulls blanks and never sends score', () => {
    const p = draftToPatch({ ...emptyDraft(), title: ' T title ', category: 'legal', owner: ' CFO ', likelihood: '2', impact: '5', next_review_date: '2027-06-01' });
    expect(p).toEqual({ title: 'T title', description: null, category: 'legal', owner: 'CFO', likelihood: 2, impact: 5, mitigation: null, status: 'open', next_review_date: '2027-06-01' });
    expect(Object.keys(p)).not.toContain('score');
  });
  it('round-trips a row', () => {
    const r = risk({ description: 'd', mitigation: 'm' });
    expect(draftToPatch(toDraft(r))).toMatchObject({ title: r.title, likelihood: 3, impact: 4, mitigation: 'm', description: 'd' });
  });
});

describe('validateNextReview', () => {
  it('requires a real date strictly after today', () => {
    expect(validateNextReview('2027-03-11', TODAY)).toBeNull();
    expect(validateNextReview(TODAY, TODAY)).toBe('review_in_past');
    expect(validateNextReview('2027-03-01', TODAY)).toBe('review_in_past');
    expect(validateNextReview('', TODAY)).toBe('bad_date');
  });
});

describe('risksToCsv', () => {
  it('exports every column, most urgent first, with overdue days, and neutralises formulas', () => {
    const csv = risksToCsv([
      risk({ id: 'a', title: '=SUM(1)', next_review_date: '2027-06-01' }),
      risk({ id: 'b', title: 'Late, "very"', next_review_date: '2027-03-01', mitigation: 'Line1\nLine2' }),
    ], TODAY);
    const body = csv.replace(/^\uFEFF/, '');
    expect(body.startsWith('title,category,owner,likelihood,impact,score,status,mitigation,next_review_date,last_reviewed_on,review_overdue_days,description\r\n')).toBe(true);
    expect(body).toContain('"Late, ""very"""');
    expect(body).toContain('"Line1\nLine2"');
    expect(body).toContain("'=SUM(1)");
    expect(body).toContain(',2027-03-01,,9,');
  });
});
