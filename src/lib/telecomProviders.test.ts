import { describe, expect, it } from 'vitest';
import { addDays, attentionFor, countNeedingAction, dayNumber, draftToPatch, sortByAttention, toDraft, validateDraft, type ProviderRow } from './telecomProviders';

const TODAY = '2027-03-01';

const row = (o: Partial<ProviderRow> = {}): ProviderRow => ({
  id: 'p1', provider_name: 'Acme Telecom', used_for: null, rmd_number: null, rmd_status: 'not_checked', rmd_verified_on: null,
  rmd_evidence_ref: null, attestation_level: 'unknown', attestation_checked_on: null, attestation_evidence_ref: null,
  reverify_days: 180, contract_ref: null, owner: null, notes: null, updated_at: '2027-01-01T00:00:00Z', updated_by: null, ...o,
});
const listed = (o: Partial<ProviderRow> = {}) =>
  row({ rmd_status: 'listed', rmd_number: 'N-1', rmd_verified_on: '2027-02-01', rmd_evidence_ref: 'ticket-1', attestation_level: 'A', ...o });

describe('dates', () => {
  it('validates real calendar dates and adds days across month and leap-year boundaries', () => {
    expect(dayNumber('2027-02-29')).toBeNull();
    expect(addDays('2027-02-01', 180)).toBe('2027-07-31');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('nope', 1)).toBeNull();
  });
});

describe('attentionFor', () => {
  it('a seeded provider is "RMD not checked", never assumed listed', () => {
    expect(attentionFor(row(), TODAY).level).toBe('unchecked');
  });
  it('not listed escalates; not applicable needs no action', () => {
    expect(attentionFor(row({ rmd_status: 'not_listed' }), TODAY).level).toBe('not_listed');
    expect(attentionFor(row({ rmd_status: 'not_applicable', notes: 'counsel: n/a' }), TODAY).level).toBe('none');
  });
  it('listed: ok, then re-verify once the interval passes (boundary day is still ok)', () => {
    expect(attentionFor(listed(), TODAY).level).toBe('ok');
    expect(attentionFor(listed({ rmd_verified_on: '2026-09-02' }), TODAY)).toMatchObject({ level: 'ok', reverifyOn: '2027-03-01' });
    expect(attentionFor(listed({ rmd_verified_on: '2026-09-01' }), TODAY).level).toBe('reverify_due');
  });
  it('listed with unknown attestation is flagged; a listed row with no usable date is due', () => {
    expect(attentionFor(listed({ attestation_level: 'unknown' }), TODAY).level).toBe('attestation_unknown');
    expect(attentionFor(listed({ rmd_verified_on: null }), TODAY).level).toBe('reverify_due');
  });
});

describe('sorting and counting', () => {
  const rows = [row({ id: 'a', provider_name: 'B Corp' }), listed({ id: 'b', provider_name: 'A Corp' }), row({ id: 'c', provider_name: 'C Corp', rmd_status: 'not_listed' })];
  it('puts "not listed" first, OK last', () => {
    expect(sortByAttention(rows, TODAY).map((r) => r.id)).toEqual(['c', 'a', 'b']);
  });
  it('counts rows needing action', () => {
    expect(countNeedingAction(rows, TODAY)).toBe(2);
  });
});

describe('validateDraft', () => {
  const base = toDraft(row());
  it('accepts an untouched seeded row', () => {
    expect(validateDraft(base, TODAY)).toEqual({});
  });
  it('"listed" needs number, check date and evidence', () => {
    const e = validateDraft({ ...base, rmd_status: 'listed' }, TODAY);
    expect(e).toMatchObject({ rmd_number: 'listed_needs_number', rmd_verified_on: 'listed_needs_date', rmd_evidence_ref: 'listed_needs_evidence' });
    expect(validateDraft({ ...base, rmd_status: 'listed', rmd_number: 'N-1', rmd_verified_on: '2027-02-01', rmd_evidence_ref: 'x' }, TODAY)).toEqual({});
  });
  it('"not applicable" needs a reason in notes', () => {
    expect(validateDraft({ ...base, rmd_status: 'not_applicable' }, TODAY).notes).toBe('na_needs_reason');
    expect(validateDraft({ ...base, rmd_status: 'not_applicable', notes: 'counsel email 2027-02-10' }, TODAY)).toEqual({});
  });
  it('rejects odd characters in the RMD number, future and impossible dates, bad intervals, long text', () => {
    expect(validateDraft({ ...base, rmd_number: 'N-1; drop' }, TODAY).rmd_number).toBe('number_format');
    expect(validateDraft({ ...base, rmd_verified_on: '2027-03-02' }, TODAY).rmd_verified_on).toBe('date_future');
    expect(validateDraft({ ...base, attestation_checked_on: '2027-02-30' }, TODAY).attestation_checked_on).toBe('date_invalid');
    for (const bad of ['0', '731', '', 'x', '1.5']) expect(validateDraft({ ...base, reverify_days: bad }, TODAY).reverify_days).toBe('reverify_invalid');
    expect(validateDraft({ ...base, provider_name: ' a ' }, TODAY).provider_name).toBe('name_required');
    expect(validateDraft({ ...base, notes: 'x'.repeat(2001) }, TODAY).notes).toBe('too_long');
  });
});

describe('draftToPatch', () => {
  it('trims, nulls blanks and round-trips', () => {
    const patch = draftToPatch(toDraft(listed({ owner: ' Pat ' })));
    expect(patch).toMatchObject({ rmd_status: 'listed', rmd_number: 'N-1', owner: 'Pat', contract_ref: null, reverify_days: 180, attestation_level: 'A' });
  });
});
