import { describe, expect, it } from 'vitest';
import {
  US_STATES, dayNumber, dollarsToCents, draftToPatch, earliestDue, reminderFor, sortByUrgency, summarize, toDraft, validateDraft,
  type RegistrationRow,
} from './telemarketingRegistrations';

const TODAY = '2027-03-01';

const row = (o: Partial<RegistrationRow> = {}): RegistrationRow => ({
  id: 'id-1', state_code: 'TX', requirement: 'unknown', responsible_party: 'undetermined', status: 'not_assessed',
  registration_number: null, effective_on: null, expires_on: null, bond_amount_cents: null, bond_expires_on: null,
  reminder_days: 60, owner: null, legal_basis: null, counsel_reviewed_on: null, notes: null,
  updated_at: '2027-01-01T00:00:00Z', updated_by: null, ...o,
});
const active = (o: Partial<RegistrationRow> = {}) =>
  row({ status: 'active', requirement: 'registration', responsible_party: 'vireek', registration_number: 'X-1', ...o });

describe('dayNumber', () => {
  it('accepts real dates and rejects impossible or malformed ones', () => {
    expect(dayNumber('2027-03-01')).toBe((dayNumber('2027-02-28') as number) + 1);
    expect(dayNumber('2028-02-29')).not.toBeNull();
    expect(dayNumber('2027-02-29')).toBeNull();
    expect(dayNumber('2027-13-01')).toBeNull();
    expect(dayNumber('27-03-01')).toBeNull();
    expect(dayNumber('')).toBeNull();
    expect(dayNumber(null)).toBeNull();
  });
});

describe('US_STATES', () => {
  it('covers 50 states and DC with 2-letter codes', () => {
    expect(Object.keys(US_STATES)).toHaveLength(51);
    expect(Object.keys(US_STATES).every((c) => /^[A-Z]{2}$/.test(c))).toBe(true);
  });
});

describe('earliestDue', () => {
  it('returns the earlier date, ignores missing or invalid values', () => {
    expect(earliestDue('2027-06-01', '2027-04-01')).toBe('2027-04-01');
    expect(earliestDue(null, '2027-04-01')).toBe('2027-04-01');
    expect(earliestDue('2027-06-01', 'bad')).toBe('2027-06-01');
    expect(earliestDue(null, null)).toBeNull();
  });
});

describe('reminderFor', () => {
  it('seeded rows are "not assessed", never a legal claim', () => {
    expect(reminderFor(row(), TODAY).level).toBe('needs_assessment');
  });
  it('not required means no action', () => {
    expect(reminderFor(row({ status: 'not_required', requirement: 'none' }), TODAY).level).toBe('none');
  });
  it('active: ok / due_soon / overdue by days left and the per-row window', () => {
    expect(reminderFor(active({ expires_on: '2027-12-31' }), TODAY).level).toBe('ok');
    expect(reminderFor(active({ expires_on: '2027-04-30' }), TODAY)).toMatchObject({ level: 'due_soon', daysLeft: 60 });
    expect(reminderFor(active({ expires_on: '2027-05-01' }), TODAY).level).toBe('ok'); // 61 days, window 60
    expect(reminderFor(active({ expires_on: '2027-03-01' }), TODAY)).toMatchObject({ level: 'due_soon', daysLeft: 0 });
    expect(reminderFor(active({ expires_on: '2027-02-28' }), TODAY)).toMatchObject({ level: 'overdue', daysLeft: -1 });
    expect(reminderFor(active({ expires_on: '2027-12-31', reminder_days: 365 }), TODAY).level).toBe('due_soon');
  });
  it('active without any expiry needs one', () => {
    expect(reminderFor(active(), TODAY).level).toBe('needs_expiry');
  });
  it('uses the earlier of registration and bond expiry', () => {
    expect(reminderFor(active({ expires_on: '2028-01-01', bond_expires_on: '2027-03-10' }), TODAY)).toMatchObject({ level: 'due_soon', dueOn: '2027-03-10' });
  });
  it('lapsed is its own level, regardless of dates', () => {
    expect(reminderFor(active({ status: 'lapsed', expires_on: '2030-01-01' }), TODAY).level).toBe('lapsed');
  });
  it('in progress needs an owner decision until responsibility is set', () => {
    expect(reminderFor(row({ status: 'in_progress', requirement: 'bond' }), TODAY).level).toBe('needs_decision');
    expect(reminderFor(row({ status: 'required_not_started', requirement: 'bond', responsible_party: 'customer' }), TODAY).level).toBe('open');
  });
});

describe('summarize and sortByUrgency', () => {
  const rows = [
    row({ id: 'a', state_code: 'AL' }),
    active({ id: 'b', state_code: 'CA', expires_on: '2027-12-31' }),
    active({ id: 'c', state_code: 'FL', expires_on: '2027-03-20' }),
    active({ id: 'd', state_code: 'GA', expires_on: '2027-01-01' }),
    row({ id: 'e', state_code: 'HI', status: 'not_required', requirement: 'none' }),
  ];
  it('counts levels and actionable rows', () => {
    const s = summarize(rows, TODAY);
    expect(s.total).toBe(5);
    expect(s.actionable).toBe(2);
    expect(s.byLevel).toMatchObject({ overdue: 1, due_soon: 1, ok: 1, needs_assessment: 1, none: 1 });
  });
  it('orders overdue first, then due soon; no-action rows last', () => {
    expect(sortByUrgency(rows, TODAY).map((r) => r.id)).toEqual(['d', 'c', 'a', 'b', 'e']);
  });
});

describe('dollarsToCents', () => {
  it('parses plain and grouped dollar amounts', () => {
    expect(dollarsToCents('')).toBeNull();
    expect(dollarsToCents('10000')).toBe(1_000_000);
    expect(dollarsToCents('10,000.5')).toBe(1_000_050);
    expect(dollarsToCents('0.99')).toBe(99);
  });
  it('rejects junk, negatives, 3 decimals and overflow', () => {
    for (const bad of ['abc', '-5', '1.234', '1e3', '$5', '99999999']) expect(dollarsToCents(bad)).toBeNaN();
  });
});

describe('validateDraft', () => {
  const base = toDraft(row());
  it('accepts the untouched seeded row', () => {
    expect(validateDraft(base)).toEqual({});
  });
  it('a status that says "applies" needs a real requirement; "not required" needs none', () => {
    expect(validateDraft({ ...base, status: 'in_progress' }).requirement).toBe('requirement_required');
    expect(validateDraft({ ...base, status: 'in_progress', requirement: 'none' }).requirement).toBe('requirement_required');
    expect(validateDraft({ ...base, status: 'not_required', requirement: 'unknown' }).requirement).toBe('requirement_not_none');
    expect(validateDraft({ ...base, status: 'not_required', requirement: 'none' })).toEqual({});
  });
  it('active registration needs a number; bond-only does not', () => {
    const d = { ...base, status: 'active' as const, requirement: 'registration' as const };
    expect(validateDraft(d).registration_number).toBe('number_required');
    expect(validateDraft({ ...d, registration_number: ' R-7 ' })).toEqual({});
    expect(validateDraft({ ...d, requirement: 'bond' })).toEqual({});
  });
  it('checks dates, order, bond amount and reminder window', () => {
    expect(validateDraft({ ...base, expires_on: '2027-02-30' }).expires_on).toBe('date_invalid');
    expect(validateDraft({ ...base, effective_on: '2027-05-01', expires_on: '2027-04-01' }).expires_on).toBe('dates_order');
    expect(validateDraft({ ...base, bond_amount: 'ten' }).bond_amount).toBe('bond_invalid');
    for (const bad of ['0', '366', '', '1.5', 'x']) expect(validateDraft({ ...base, reminder_days: bad }).reminder_days).toBe('reminder_invalid');
  });
  it('limits free-text length', () => {
    expect(validateDraft({ ...base, notes: 'x'.repeat(2001) }).notes).toBe('too_long');
    expect(validateDraft({ ...base, legal_basis: 'x'.repeat(501) }).legal_basis).toBe('too_long');
  });
});

describe('draftToPatch', () => {
  it('round-trips a row and turns blanks into null', () => {
    const r = active({ expires_on: '2027-12-31', bond_amount_cents: 1_000_050, notes: ' hi ' });
    const patch = draftToPatch(toDraft(r));
    expect(patch).toMatchObject({ status: 'active', registration_number: 'X-1', expires_on: '2027-12-31', bond_amount_cents: 1_000_050, notes: 'hi', owner: null, effective_on: null, reminder_days: 60 });
  });
});
