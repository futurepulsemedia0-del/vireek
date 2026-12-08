import { describe, expect, it } from 'vitest';
import {
  EMPTY_PARTNER_FORM, describeAuditEntry, describeDesignPartnerError, describeFeedback, describeGrant, filterPartners, grantBlockedReason,
  isValidIsoDate, nextDueFrom, parseDesignPartnerForm, parseSlugList, partnerLabel, partnerToForm, statusChangeWarning, summarisePartners,
  toAuditEntry, toDesignPartner, toGrantableFlag, toPartnerFlag,
  type DesignPartner, type DesignPartnerFormValues, type PartnerFlag,
} from './designPartners';

const raw = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'p1', tenant_id: '11111111-1111-4111-8111-111111111111', display_name: 'Partner A', status: 'active', segment: 'hvac',
  focus_areas: ['dispatch', 'invoicing'], started_on: '2029-03-01', ended_on: null, feedback_cadence: 'monthly',
  last_feedback_on: '2029-03-10', next_feedback_due_on: '2029-04-10', feedback_overdue: false, agreement_status: 'signed',
  agreement_ref: 'ticket 123', notes: null, tenant_email: 'a@example.com', company_name: 'Acme', plan: 'pro', flag_grants: '2',
  updated_at: '2029-03-11T10:00:00Z', ...over,
});
const partner = (over: Record<string, unknown> = {}): DesignPartner => toDesignPartner(raw(over));
const form = (over: Partial<DesignPartnerFormValues> = {}): DesignPartnerFormValues => ({ ...EMPTY_PARTNER_FORM, display_name: 'Partner A', ...over });
const TENANT = '11111111-1111-4111-8111-111111111111';

describe('normalisers', () => {
  it('coerces numeric strings and fills defaults', () => {
    const p = partner({ flag_grants: '3' });
    expect(p.flag_grants).toBe(3);
    expect(p.focus_areas).toEqual(['dispatch', 'invoicing']);
    expect(p.notes).toBeNull();
  });
  it('falls back safely on unknown enum values and bad arrays', () => {
    const p = partner({ status: 'weird', feedback_cadence: 'hourly', agreement_status: '??', focus_areas: 'nope' });
    expect(p.status).toBe('prospect');
    expect(p.feedback_cadence).toBe('ad_hoc');
    expect(p.agreement_status).toBe('none');
    expect(p.focus_areas).toEqual([]);
  });
  it('normalises flags, grantable flags and audit rows', () => {
    expect(toPartnerFlag({ flag_id: 'f', flag_key: 'k', risk: 'weird', override_state: 'maybe', rollout_pct: '5' }).risk).toBe('low');
    expect(toPartnerFlag({ flag_id: 'f', flag_key: 'k', override_state: 'on', override_is_programme: true, flag_enabled: true }).override_state).toBe('on');
    expect(toGrantableFlag({ id: 'f', key: 'k', risk: 'high', enabled: true }).risk).toBe('high');
    expect(toAuditEntry({ id: '7', action: 'flag_grant', changes: { flag_key: 'x' }, created_at: 't' }).id).toBe(7);
    expect(toAuditEntry({ id: 1, action: 'nonsense', changes: [] }).changes).toBeNull();
  });
});

describe('dates', () => {
  it('validates ISO dates strictly', () => {
    expect(isValidIsoDate('2029-02-28')).toBe(true);
    expect(isValidIsoDate('2029-02-30')).toBe(false);
    expect(isValidIsoDate('2029-2-3')).toBe(false);
    expect(isValidIsoDate('')).toBe(false);
  });
  it('suggests the next touchpoint from the cadence', () => {
    expect(nextDueFrom('weekly', '2029-03-10')).toBe('2029-03-17');
    expect(nextDueFrom('biweekly', '2029-03-10')).toBe('2029-03-24');
    expect(nextDueFrom('monthly', '2029-03-10')).toBe('2029-04-10');
    expect(nextDueFrom('quarterly', '2029-03-10')).toBe('2029-06-10');
    expect(nextDueFrom('ad_hoc', '2029-03-10')).toBeNull();
    expect(nextDueFrom('weekly', 'garbage')).toBeNull();
  });
  it('clamps month-end instead of rolling over', () => {
    expect(nextDueFrom('monthly', '2029-01-31')).toBe('2029-02-28');
    expect(nextDueFrom('monthly', '2028-01-31')).toBe('2028-02-29');
    expect(nextDueFrom('quarterly', '2029-11-30')).toBe('2030-02-28');
    expect(nextDueFrom('monthly', '2029-12-15')).toBe('2030-01-15');
  });
  it('describes feedback state against a given day', () => {
    const base = { status: 'active' as const, last_feedback_on: '2029-03-01' };
    expect(describeFeedback({ ...base, next_feedback_due_on: '2029-04-10' }, '2029-04-12')).toEqual({ label: 'Feedback overdue by 2 days', tone: 'danger' });
    expect(describeFeedback({ ...base, next_feedback_due_on: '2029-04-11' }, '2029-04-12').label).toBe('Feedback overdue by 1 day');
    expect(describeFeedback({ ...base, next_feedback_due_on: '2029-04-12' }, '2029-04-12').tone).toBe('warning');
    expect(describeFeedback({ ...base, next_feedback_due_on: '2029-04-13' }, '2029-04-12').label).toBe('Feedback due in 1 day');
    expect(describeFeedback({ ...base, next_feedback_due_on: null }, '2029-04-12').tone).toBe('warning');
    expect(describeFeedback({ status: 'paused', last_feedback_on: null, next_feedback_due_on: null }, '2029-04-12').label).toBe('No feedback logged');
  });
});

describe('parseSlugList', () => {
  it('normalises, dedupes and reports invalid tokens', () => {
    expect(parseSlugList('Field service, HVAC; hvac\n dispatch-board', 20).slugs).toEqual(['field_service', 'hvac', 'dispatch_board']);
    const r = parseSlugList('ok_area, 9bad, x', 20);
    expect(r.slugs).toEqual(['ok_area']);
    expect(r.invalid).toEqual(['9bad', 'x']);
  });
  it('flags too many', () => {
    expect(parseSlugList(Array.from({ length: 21 }, (_, i) => `area_${i}`).join(','), 20).tooMany).toBe(true);
    expect(parseSlugList('', 20)).toEqual({ slugs: [], invalid: [], tooMany: false });
  });
});

describe('parseDesignPartnerForm', () => {
  it('accepts a minimal prospect', () => {
    const r = parseDesignPartnerForm(form());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toEqual({
      display_name: 'Partner A', status: 'prospect', tenant_id: null, segment: null, focus_areas: [], feedback_cadence: 'ad_hoc',
      last_feedback_on: null, next_feedback_due_on: null, agreement_status: 'none', agreement_ref: null, notes: null,
    });
  });
  it('trims, slugs and nulls empty optionals', () => {
    const r = parseDesignPartnerForm(form({ display_name: '  Acme HVAC ', segment: ' hvac ', focus_areas: 'Dispatch, Invoicing', tenant_id: TENANT, notes: '  hi ' }));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.value.display_name).toBe('Acme HVAC'); expect(r.value.focus_areas).toEqual(['dispatch', 'invoicing']); expect(r.value.notes).toBe('hi'); expect(r.value.tenant_id).toBe(TENANT); }
  });
  it('requires a label and refuses emails or over-long text', () => {
    const e = (v: Partial<DesignPartnerFormValues>) => { const r = parseDesignPartnerForm(form(v)); return r.ok ? {} : r.errors; };
    expect(e({ display_name: '  ' }).display_name).toBeTruthy();
    expect(e({ display_name: 'jo@acme.com' }).display_name).toMatch(/business label/);
    expect(e({ display_name: 'x'.repeat(121) }).display_name).toBeTruthy();
    expect(e({ notes: 'x'.repeat(2001) }).notes).toBeTruthy();
    expect(e({ segment: 'x'.repeat(61) }).segment).toBeTruthy();
    expect(e({ agreement_ref: 'x'.repeat(501) }).agreement_ref).toBeTruthy();
  });
  it('mirrors the database rules for active partners', () => {
    const r1 = parseDesignPartnerForm(form({ status: 'active' }));
    expect(r1.ok).toBe(false);
    if (!r1.ok) { expect(r1.errors.tenant_id).toBeTruthy(); expect(r1.errors.agreement_status).toBeTruthy(); }
    expect(parseDesignPartnerForm(form({ status: 'active', tenant_id: TENANT, agreement_status: 'signed' })).ok).toBe(true);
    const r2 = parseDesignPartnerForm(form({ status: 'active', tenant_id: TENANT, agreement_status: 'sent' }));
    expect(r2.ok).toBe(false);
  });
  it('rejects bad tenant ids, bad areas and bad or inverted dates', () => {
    const e = (v: Partial<DesignPartnerFormValues>) => { const r = parseDesignPartnerForm(form(v)); return r.ok ? {} : r.errors; };
    expect(e({ tenant_id: 'not-a-uuid' }).tenant_id).toBeTruthy();
    expect(e({ focus_areas: '9bad' }).focus_areas).toMatch(/9bad/);
    expect(e({ last_feedback_on: '2029-02-30' }).last_feedback_on).toBeTruthy();
    expect(e({ last_feedback_on: '2029-03-10', next_feedback_due_on: '2029-03-01' }).next_feedback_due_on).toMatch(/before/);
    expect(e({ last_feedback_on: '2029-03-10', next_feedback_due_on: '2029-03-10' })).toEqual({});
  });
  it('round-trips through partnerToForm', () => {
    const p = partner();
    const r = parseDesignPartnerForm(partnerToForm(p));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.value.focus_areas).toEqual(p.focus_areas); expect(r.value.tenant_id).toBe(p.tenant_id); expect(r.value.status).toBe('active'); }
  });
  it('never puts server-owned dates into the payload', () => {
    const r = parseDesignPartnerForm(form());
    expect(r.ok && Object.keys(r.value).includes('started_on')).toBe(false);
    expect(r.ok && Object.keys(r.value).includes('ended_on')).toBe(false);
  });
});

describe('status change and grants', () => {
  it('warns only when leaving active with grants', () => {
    expect(statusChangeWarning('active', 'paused', 2)).toMatch(/all 2 flag grants/);
    expect(statusChangeWarning('active', 'ended', 1)).toMatch(/1 flag grant /);
    expect(statusChangeWarning('active', 'paused', 0)).toBeNull();
    expect(statusChangeWarning('invited', 'active', 3)).toBeNull();
    expect(statusChangeWarning('active', 'active', 3)).toBeNull();
  });
  it('mirrors staff_grant_design_partner_flag', () => {
    const active = { status: 'active' as const, tenant_id: TENANT };
    expect(grantBlockedReason(active, { risk: 'low' }, false)).toBeNull();
    expect(grantBlockedReason(active, { risk: 'medium' }, false)).toBeNull();
    expect(grantBlockedReason(active, { risk: 'high' }, false)).toMatch(/two-person/);
    expect(grantBlockedReason(active, { risk: 'critical' }, false)).toMatch(/two-person/);
    expect(grantBlockedReason(active, { risk: 'low' }, true)).toBe('Already granted.');
    expect(grantBlockedReason({ status: 'paused', tenant_id: TENANT }, { risk: 'low' }, false)).toMatch(/active/);
    expect(grantBlockedReason({ status: 'active', tenant_id: null }, { risk: 'low' }, false)).toMatch(/account/);
  });
  it('describes the live state of a grant', () => {
    const f = (o: Partial<PartnerFlag>): PartnerFlag => ({ flag_id: 'f', flag_key: 'k', flag_name: 'K', risk: 'low', flag_enabled: true, rollout_pct: 0, override_state: 'on', override_is_programme: true, granted_at: 't', ...o });
    expect(describeGrant(f({})).label).toBe('Live for partner');
    expect(describeGrant(f({ flag_enabled: false })).label).toBe('Master switch off');
    expect(describeGrant(f({ override_state: null })).label).toBe('Override removed');
    expect(describeGrant(f({ override_is_programme: false })).label).toBe('Changed by hand');
    expect(describeGrant(f({ override_state: 'off' })).label).toBe('Forced off');
  });
});

describe('list helpers', () => {
  const rows = [
    partner({ id: 'a', display_name: 'Alpha', status: 'active', flag_grants: 2, feedback_overdue: true }),
    partner({ id: 'b', display_name: 'Beta', status: 'prospect', agreement_status: 'draft', flag_grants: 0, tenant_id: null, company_name: null, tenant_email: null, focus_areas: ['quotes'] }),
    partner({ id: 'c', display_name: 'Gamma', status: 'ended', flag_grants: 0, feedback_overdue: true }),
  ];
  it('filters by status, open and free text', () => {
    expect(filterPartners(rows, 'all', '').length).toBe(3);
    expect(filterPartners(rows, 'open', '').map((p) => p.id)).toEqual(['a', 'b']);
    expect(filterPartners(rows, 'ended', '').map((p) => p.id)).toEqual(['c']);
    expect(filterPartners(rows, 'all', 'QUOTES').map((p) => p.id)).toEqual(['b']);
    expect(filterPartners(rows, 'all', 'acme').length).toBe(2);
  });
  it('summarises, counting overdue only for active partners', () => {
    expect(summarisePartners(rows)).toEqual({ total: 3, active: 1, overdue: 1, grants: 2, awaitingAgreement: 1 });
  });
  it('labels partners', () => {
    expect(partnerLabel({ display_name: '', company_name: 'Acme' })).toBe('Acme');
    expect(partnerLabel({ display_name: '', company_name: null })).toBe('Unnamed partner');
  });
});

describe('audit and errors', () => {
  it('describes audit entries without leaking text', () => {
    const e = (action: string, changes: Record<string, unknown> | null) => describeAuditEntry(toAuditEntry({ id: 1, action, changes, created_at: 't' }));
    expect(e('create', { status: 'prospect' })).toBe('Registered as prospect');
    expect(e('flag_grant', { flag_key: 'new_board' })).toBe('Granted new_board');
    expect(e('flag_revoke', { reason: 'status_paused', grants: 2 })).toBe('Revoked 2 grants (status → paused)');
    expect(e('flag_revoke', { reason: 'manual', flag_key: 'x' })).toBe('Revoked x (manual)');
    expect(e('flag_revoke', { reason: 'deleted', grants: 1 })).toBe('Revoked 1 grant (partner deleted)');
    expect(e('update', { status: { from: 'invited', to: 'active' }, notes: { changed: true } })).toBe('status: invited → active · notes changed');
    expect(e('delete', null)).toBe('Partner deleted');
  });
  it('maps database errors to safe messages', () => {
    expect(describeDesignPartnerError({ code: '23514', message: 'violates check constraint "design_partners_active_needs_agreement"' }, 'x')).toMatch(/signed agreement/);
    expect(describeDesignPartnerError({ code: '23505', message: 'duplicate key' }, 'x')).toMatch(/open design-partner/);
    expect(describeDesignPartnerError({ code: '42501', message: 'High and critical flags follow the two-person flow' }, 'x')).toMatch(/two-person/);
    expect(describeDesignPartnerError({ code: '42501', message: 'secret internal detail' }, 'x')).toBe('Staff access is required for this action.');
    expect(describeDesignPartnerError({ code: '55000', message: 'This tenant already has a manual override' }, 'x')).toMatch(/manual override/);
    expect(describeDesignPartnerError({ code: 'XX000', message: 'boom with internals' }, 'Could not save.')).toBe('Could not save.');
    expect(describeDesignPartnerError(null, 'fallback')).toBe('fallback');
  });
});
