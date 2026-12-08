import { describe, expect, it } from 'vitest';
import {
  ACTIONABLE, addDays, buildStoragePath, contractDeadline, contractState, daysBetween, draftToPayload, emptyDraft, hasPdfHeader,
  isIsoDate, safeFileName, sortByUrgency, summarize, toDraft, validateDraft, validateLinkDraft, validateUpload,
  type ContractRow, type ContractState,
} from './vireekContracts';

const TODAY = '2027-06-15';
const term = { status: 'active' as const, auto_renew: false, term_end_on: '2027-12-31', notice_days: null, reminder_lead_days: 30 };

describe('contractState (mirrors vireek_contract_state in the migration)', () => {
  const cases: Array<[string, Parameters<typeof contractState>[0], ContractState]> = [
    ['far from the end', term, 'ok'],
    ['31 days out is still ok', { ...term, term_end_on: '2027-07-16' }, 'ok'],
    ['exactly lead days out', { ...term, term_end_on: '2027-07-15' }, 'expiring_soon'],
    ['ends today', { ...term, term_end_on: TODAY }, 'expiring_soon'],
    ['ended yesterday', { ...term, term_end_on: '2027-06-14' }, 'expired'],
    ['auto-renew, notice deadline in 7 days', { ...term, auto_renew: true, notice_days: 40, term_end_on: '2027-08-01' }, 'notice_soon'],
    ['auto-renew, notice date passed but term still running', { ...term, auto_renew: true, notice_days: 60, term_end_on: '2027-07-20' }, 'notice_passed'],
    ['auto-renew, term already ended', { ...term, auto_renew: true, notice_days: 30, term_end_on: '2027-06-01' }, 'term_stale'],
    ['auto-renew without a notice period', { ...term, auto_renew: true }, 'needs_notice'],
    ['active without a term end', { ...term, term_end_on: null }, 'no_term_end'],
    ['draft', { ...term, status: 'draft' }, 'inactive'],
    ['terminated', { ...term, status: 'terminated' }, 'inactive'],
  ];
  it.each(cases)('%s', (_n, row, expected) => {
    expect(contractState(row, TODAY)).toBe(expected);
  });
  it('deadline is the notice date for auto-renew and the term end otherwise', () => {
    expect(contractDeadline({ ...term, auto_renew: true, notice_days: 90 })).toBe('2027-10-02');
    expect(contractDeadline(term)).toBe('2027-12-31');
    expect(contractDeadline({ ...term, status: 'draft' })).toBeNull();
    expect(contractDeadline({ ...term, auto_renew: true })).toBeNull();
  });
  it('only data gaps and approaching dates are actionable', () => {
    expect(ACTIONABLE.has('ok')).toBe(false);
    expect(ACTIONABLE.has('inactive')).toBe(false);
    expect(ACTIONABLE.has('expired')).toBe(true);
  });
});

describe('dates', () => {
  it('rejects impossible dates and rolls days correctly', () => {
    expect(isIsoDate('2027-02-31')).toBe(false);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(daysBetween('2027-01-01', '2027-01-31')).toBe(30);
    expect(daysBetween('nope', '2027-01-31')).toBeNull();
  });
});

const row = (o: Partial<ContractRow>): ContractRow => ({
  id: 'id-1', contract_type: 'msa', title: 'MSA', customer_name: 'Acme', customer_account_id: null, vireek_party: null,
  parent_contract_id: null, status: 'active', effective_on: '2026-01-01', term_end_on: '2027-12-31', auto_renew: false,
  renewal_term_months: null, notice_days: null, reminder_lead_days: 30, terminated_on: null, owner: null, notes: null,
  updated_at: '2027-01-01T00:00:00Z', latest_version_no: 1, latest_signed_on: '2026-01-01', version_count: 1, link_count: 0, ...o,
});

describe('sortByUrgency / summarize', () => {
  const rows = [
    row({ id: 'ok', title: 'B ok' }),
    row({ id: 'draft', title: 'A draft', status: 'draft' }),
    row({ id: 'exp', title: 'C expired', term_end_on: '2027-06-01' }),
    row({ id: 'soon', title: 'D soon', term_end_on: '2027-07-01' }),
  ];
  it('puts expired first and not-in-force last, without mutating the input', () => {
    const copy = [...rows];
    expect(sortByUrgency(rows, TODAY).map((r) => r.id)).toEqual(['exp', 'soon', 'ok', 'draft']);
    expect(rows).toEqual(copy);
  });
  it('counts what needs action', () => {
    const s = summarize(rows, TODAY);
    expect(s.total).toBe(4);
    expect(s.actionable).toBe(2);
    expect(s.byState.inactive).toBe(1);
  });
});

describe('validateDraft', () => {
  const ok = { ...emptyDraft(), title: 'Acme MSA', customer_name: 'Acme Inc.' };
  it('accepts a minimal draft', () => expect(validateDraft(ok)).toEqual({}));
  it('requires title and customer', () => {
    expect(Object.keys(validateDraft(emptyDraft())).sort()).toEqual(['customer_name', 'title']);
  });
  it('mirrors the database rules', () => {
    expect(validateDraft({ ...ok, status: 'active' }).effective_on).toBe('active_needs_start');
    expect(validateDraft({ ...ok, auto_renew: true }).renewal_term_months).toBe('renew_needs_months');
    expect(validateDraft({ ...ok, effective_on: '2027-02-01', term_end_on: '2027-01-01' }).term_end_on).toBe('term_before_start');
    expect(validateDraft({ ...ok, notice_days: '400' }).notice_days).toBe('notice_range');
    expect(validateDraft({ ...ok, reminder_lead_days: '0' }).reminder_lead_days).toBe('lead_range');
    expect(validateDraft({ ...ok, status: 'terminated' }).terminated_on).toBe('terminated_needs_date');
    expect(validateDraft({ ...ok, terminated_on: '2027-01-01' }).terminated_on).toBe('terminated_date_only');
    expect(validateDraft({ ...ok, customer_account_id: 'not-a-uuid' }).customer_account_id).toBe('account_uuid');
    expect(validateDraft({ ...ok, parent_contract_id: '11111111-1111-4111-8111-111111111111' }).parent_contract_id).toBe('parent_not_allowed');
  });
  it('sends contract_type only on create', () => {
    expect(draftToPayload(ok)).toHaveProperty('contract_type', 'msa');
    expect(draftToPayload({ ...ok, id: 'x' })).not.toHaveProperty('contract_type');
  });
  it('round-trips a row through the form without changing it', () => {
    const r = row({ auto_renew: true, renewal_term_months: 12, notice_days: 60 });
    const p = draftToPayload(toDraft(r));
    expect(p).toMatchObject({ auto_renew: true, renewal_term_months: 12, notice_days: 60, terminated_on: null, notes: null });
  });
});

describe('signed PDF upload checks', () => {
  const pdf = new TextEncoder().encode('%PDF-1.7');
  const meta = { name: 'msa.pdf', size: 1000, type: 'application/pdf' };
  it('accepts a real PDF header with a valid past signing date', () => {
    expect(hasPdfHeader(pdf)).toBe(true);
    expect(validateUpload(meta, pdf, '2027-01-01', TODAY)).toBeNull();
  });
  it('rejects empty, oversized, wrong type, wrong header and bad dates', () => {
    expect(validateUpload({ ...meta, size: 0 }, pdf, '2027-01-01', TODAY)).toBe('empty');
    expect(validateUpload({ ...meta, size: 26 * 1024 * 1024 }, pdf, '2027-01-01', TODAY)).toBe('too_large');
    expect(validateUpload({ name: 'a.docx', size: 10, type: 'application/msword' }, pdf, '2027-01-01', TODAY)).toBe('not_pdf');
    expect(validateUpload(meta, new Uint8Array([1, 2, 3, 4, 5]), '2027-01-01', TODAY)).toBe('bad_header');
    expect(validateUpload(meta, pdf, '', TODAY)).toBe('signed_on_required');
    expect(validateUpload(meta, pdf, '2027-13-01', TODAY)).toBe('signed_on_invalid');
    expect(validateUpload(meta, pdf, '2027-06-16', TODAY)).toBe('signed_on_future');
  });
  it('builds only well-formed storage paths and sanitises file names', () => {
    const a = '11111111-1111-4111-8111-111111111111';
    const b = '22222222-2222-4222-8222-222222222222';
    expect(buildStoragePath(a, b)).toBe(`${a}/${b}.pdf`);
    expect(() => buildStoragePath('../x', b)).toThrow();
    expect(safeFileName('C:\\temp\\..\\evil\u0000.pdf')).toBe('evil.pdf');
    expect(safeFileName('   ')).toBe('contract.pdf');
  });
});

describe('validateLinkDraft', () => {
  it('requires id and description', () => {
    expect(Object.keys(validateLinkDraft({ commitment_ref: '', commitment_label: '', obligation_kind: 'sla', source_clause: '', notes: '' })).sort())
      .toEqual(['commitment_label', 'commitment_ref']);
    expect(validateLinkDraft({ commitment_ref: 'c-1', commitment_label: '99.9% uptime', obligation_kind: 'sla', source_clause: '', notes: '' })).toEqual({});
  });
});
