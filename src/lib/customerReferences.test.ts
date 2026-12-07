import { describe, expect, it } from 'vitest';
import { PROVENANCE, isConsentComplete } from '@/lib/customerStories';
import {
  canDelete, daysBetween, decisiveRecord, draftFromReference, editableGroups, effectiveStatus, emptyDraft, expiresInDays, parseIsoDate,
  parseReferences, provenanceFindings, provenanceFromReference, provenanceSnippet, revokePayload, sortForReview, summarize, updatePayload,
  validateDraft, type CustomerReference, type ReferenceDraft,
} from '@/lib/customerReferences';

const TODAY = '2026-12-05';
const ACCOUNT = '11111111-1111-4111-8111-111111111111';

const ref = (over: Partial<CustomerReference> = {}): CustomerReference => ({
  id: 'r1', account_owner_id: ACCOUNT, public_name: 'Ramirez Plumbing', contact_name: 'Maria Ramirez', contact_role: 'owner', contact_email: null,
  status: 'granted', scopes: ['case_study', 'quote'], consent_on: '2026-10-01', consent_evidence_ref: 'approvals/2026-10-ramirez.pdf',
  approved_by: 'Maria Ramirez, Owner', expires_on: '2027-10-01', revoked_on: null, case_study_slug: 'ramirez-plumbing', notes: null,
  created_at: '2026-10-02T10:00:00+00:00', updated_at: '2026-10-02T10:00:00+00:00', ...over,
});

const draft = (over: Partial<ReferenceDraft> = {}): ReferenceDraft => ({
  ...emptyDraft(), accountOwnerId: ACCOUNT, publicName: 'Ramirez Plumbing', contactName: 'Maria Ramirez', contactRole: 'owner', ...over,
});

describe('dates', () => {
  it('rejects impossible calendar days and wrong formats', () => {
    expect(parseIsoDate('2026-02-30')).toBeNull();
    expect(parseIsoDate('2026-2-3')).toBeNull();
    expect(parseIsoDate('')).toBeNull();
    expect(parseIsoDate(null)).toBeNull();
    expect(parseIsoDate('2026-12-05')).not.toBeNull();
  });
  it('counts whole days', () => {
    expect(daysBetween('2026-12-05', '2026-12-06')).toBe(1);
    expect(daysBetween('2026-12-05', '2026-12-05')).toBe(0);
    expect(daysBetween('2026-12-05', 'nope')).toBeNull();
  });
});

describe('effectiveStatus', () => {
  it('is valid through the expiry date and expired the day after', () => {
    expect(effectiveStatus(ref({ expires_on: '2026-12-05' }), TODAY)).toBe('granted');
    expect(effectiveStatus(ref({ expires_on: '2026-12-04' }), TODAY)).toBe('expired');
  });
  it('passes non-granted statuses through', () => {
    for (const s of ['requested', 'declined', 'revoked'] as const) expect(effectiveStatus(ref({ status: s }), TODAY)).toBe(s);
  });
  it('treats a grant missing evidence as incomplete, never usable', () => {
    expect(effectiveStatus(ref({ consent_evidence_ref: ' ' }), TODAY)).toBe('incomplete');
    expect(effectiveStatus(ref({ approved_by: null }), TODAY)).toBe('incomplete');
    expect(effectiveStatus(ref({ scopes: [] }), TODAY)).toBe('incomplete');
    expect(effectiveStatus(ref({ expires_on: null }), TODAY)).toBe('incomplete');
    expect(effectiveStatus(ref({ expires_on: '2026-10-01' }), TODAY)).toBe('incomplete');
  });
  it('expiry warning window', () => {
    expect(expiresInDays(ref({ expires_on: '2026-12-05' }), TODAY)).toBe(0);
    expect(expiresInDays(ref({ expires_on: '2027-01-04' }), TODAY)).toBe(30);
    expect(expiresInDays(ref({ expires_on: '2027-01-05' }), TODAY)).toBeNull();
    expect(expiresInDays(ref({ expires_on: '2026-12-04' }), TODAY)).toBeNull();
  });
  it('summarises and sorts the problems first', () => {
    const rs = [ref({ id: 'ok' }), ref({ id: 'old', consent_on: '2025-01-01', expires_on: '2026-01-01' }), ref({ id: 'req', status: 'requested' }), ref({ id: 'soon', expires_on: '2026-12-20' })];
    const s = summarize(rs, TODAY);
    expect(s.total).toBe(4);
    expect(s.byStatus.expired).toBe(1);
    expect(s.expiringSoon).toBe(1);
    expect(sortForReview(rs, TODAY).map((r) => r.id)).toEqual(['old', 'soon', 'req', 'ok']);
  });
});

describe('provenance integration', () => {
  it('builds an entry that passes isConsentComplete only for a usable case-study grant', () => {
    const p = provenanceFromReference(ref(), TODAY);
    expect(p).not.toBeNull();
    expect(isConsentComplete(p ?? undefined)).toBe(true);
    expect(p?.evidenceRef).toContain('customer_references:r1');
    expect(provenanceFromReference(ref({ scopes: ['logo'] }), TODAY)).toBeNull();
    expect(provenanceFromReference(ref({ status: 'revoked', revoked_on: TODAY }), TODAY)).toBeNull();
    expect(provenanceFromReference(ref({ consent_on: '2025-01-01', expires_on: '2026-01-01' }), TODAY)).toBeNull();
    expect(provenanceFromReference(ref({ status: 'requested' }), TODAY)).toBeNull();
  });
  it('escapes the pasted snippet', () => {
    const p = provenanceFromReference(ref({ approved_by: "O'Neil\nOwner" }), TODAY);
    const line = provenanceSnippet('ramirez-plumbing', p!);
    expect(line).toContain("O\\'Neil Owner");
    expect(line.includes('\n')).toBe(false);
  });
  it('the newest grant or revocation decides; requests and refusals never override', () => {
    const grant = ref({ id: 'g', created_at: '2026-10-01T00:00:00+00:00' });
    const revoked = ref({ id: 'v', status: 'revoked', revoked_on: '2026-11-01', created_at: '2026-11-01T00:00:00+00:00' });
    const pending = ref({ id: 'p', status: 'requested', created_at: '2026-12-01T00:00:00+00:00' });
    const declined = ref({ id: 'd', status: 'declined', created_at: '2026-12-02T00:00:00+00:00' });
    expect(decisiveRecord([grant, pending, declined], 'ramirez-plumbing')?.id).toBe('g');
    expect(decisiveRecord([grant, revoked, pending], 'ramirez-plumbing')?.id).toBe('v');
    expect(decisiveRecord([pending], 'ramirez-plumbing')).toBeNull();
    expect(decisiveRecord([grant], 'other')).toBeNull();
  });
  const verified = { provenance: 'verified' as const, consentOn: '2026-10-01', evidenceRef: 'x', approvedBy: 'Maria Ramirez, Owner' };
  it('flags a verified story whose consent is revoked, expired or missing', () => {
    const slugs = ['ramirez-plumbing'];
    const revoked = ref({ status: 'revoked', revoked_on: '2026-11-01' });
    expect(provenanceFindings([revoked], slugs, TODAY, { 'ramirez-plumbing': verified })).toEqual([{ slug: 'ramirez-plumbing', kind: 'verified_consent_unusable', severity: 'action', referenceId: 'r1' }]);
    expect(provenanceFindings([ref({ expires_on: '2026-11-30' })], slugs, TODAY, { 'ramirez-plumbing': verified })[0].kind).toBe('verified_consent_unusable');
    expect(provenanceFindings([], slugs, TODAY, { 'ramirez-plumbing': verified })[0]).toMatchObject({ kind: 'verified_no_record', severity: 'review', referenceId: null });
  });
  it('flags mismatches and ready stories, and stays quiet when everything agrees', () => {
    const slugs = ['ramirez-plumbing'];
    expect(provenanceFindings([ref()], slugs, TODAY, { 'ramirez-plumbing': verified })).toEqual([]);
    expect(provenanceFindings([ref({ consent_on: '2026-10-02' })], slugs, TODAY, { 'ramirez-plumbing': verified })[0].kind).toBe('verified_mismatch');
    expect(provenanceFindings([ref()], slugs, TODAY, { 'ramirez-plumbing': { provenance: 'illustrative' } })[0]).toMatchObject({ kind: 'ready_to_verify', severity: 'info' });
    expect(provenanceFindings([], slugs, TODAY, {})).toEqual([]);
  });
  it('the shipped PROVENANCE has no unexplained findings against an empty table beyond verified stories', () => {
    const slugs = Object.keys(PROVENANCE);
    const f = provenanceFindings([], slugs, TODAY);
    for (const x of f) expect(PROVENANCE[x.slug].provenance).toBe('verified');
  });
});

describe('validateDraft', () => {
  it('accepts a minimal request', () => {
    const r = validateDraft(draft(), TODAY);
    expect(r.ok).toBe(true);
  });
  it('requires the identifying fields', () => {
    const r = validateDraft(emptyDraft(), TODAY);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.accountOwnerId).toBe('required');
      expect(r.errors.publicName).toBe('required');
      expect(r.errors.contactName).toBe('required');
      expect(r.errors.contactRole).toBe('required');
    }
  });
  const grant = (over: Partial<ReferenceDraft> = {}) => draft({ status: 'granted', scopes: ['case_study'], consentOn: '2026-10-01', consentEvidenceRef: 'approvals/x.pdf', approvedBy: 'Maria, Owner', expiresOn: '2027-10-01', ...over });
  it('a grant needs scope, date, evidence, approver and expiry', () => {
    expect(validateDraft(grant(), TODAY).ok).toBe(true);
    const bad = validateDraft(draft({ status: 'granted' }), TODAY);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors).sort()).toEqual(['approvedBy', 'consentEvidenceRef', 'consentOn', 'expiresOn', 'scopes']);
  });
  it('rejects bad dates, future consent and expiry not after consent', () => {
    const e = (o: Partial<ReferenceDraft>) => { const r = validateDraft(grant(o), TODAY); return r.ok ? {} : r.errors; };
    expect(e({ consentOn: '2026-12-06' }).consentOn).toBe('futureDate');
    expect(e({ consentOn: '2026-02-30' }).consentOn).toBe('invalidDate');
    expect(e({ consentOn: '2019-12-31' }).consentOn).toBe('dateTooEarly');
    expect(e({ expiresOn: '2026-10-01' }).expiresOn).toBe('expiryNotAfterConsent');
    expect(e({ expiresOn: '2026-09-01' }).expiresOn).toBe('expiryNotAfterConsent');
  });
  it('validates email, slug and the slug-needs-scope rule', () => {
    const e = (o: Partial<ReferenceDraft>) => { const r = validateDraft(draft(o), TODAY); return r.ok ? {} : r.errors; };
    expect(e({ contactEmail: 'not an email' }).contactEmail).toBe('invalidEmail');
    expect(e({ caseStudySlug: 'Bad Slug' , scopes: ['case_study'] }).caseStudySlug).toBe('invalidSlug');
    expect(e({ caseStudySlug: 'ramirez-plumbing' }).caseStudySlug).toBe('slugNeedsScope');
    expect(e({ caseStudySlug: 'ramirez-plumbing', scopes: ['case_study'] }).caseStudySlug).toBeUndefined();
  });
  it('rejects unknown scopes and over-long text; normalises the payload', () => {
    const e = validateDraft(draft({ scopes: ['logo', 'billboard' as never] }), TODAY);
    expect(e.ok).toBe(false);
    const long = validateDraft(draft({ publicName: 'x'.repeat(201) }), TODAY);
    expect(long.ok).toBe(false);
    const ok = validateDraft(draft({ publicName: '  Ramirez  ', contactEmail: ' MARIA@X.COM ', scopes: ['quote', 'logo', 'quote'], notes: '  ' }), TODAY);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.payload.public_name).toBe('Ramirez');
      expect(ok.payload.contact_email).toBe('maria@x.com');
      expect(ok.payload.scopes).toEqual(['logo', 'quote']);
      expect(ok.payload.notes).toBeNull();
      expect(ok.payload.revoked_on).toBeNull();
    }
  });
});

describe('edit locks mirror the database', () => {
  it('limits editable groups by status', () => {
    expect(editableGroups(null)).toEqual(['account', 'contact', 'terms', 'notes']);
    expect(editableGroups('requested')).toEqual(['contact', 'terms', 'notes']);
    expect(editableGroups('granted')).toEqual(['contact', 'notes']);
    expect(editableGroups('revoked')).toEqual(['notes']);
  });
  it('a granted record only sends contact and notes; account is never sent on update', () => {
    const r = validateDraft(draftFromReference(ref()), TODAY);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(Object.keys(updatePayload(r.payload, 'granted')).sort()).toEqual(['contact_email', 'contact_name', 'contact_role', 'notes']);
      expect(Object.keys(updatePayload(r.payload, 'revoked'))).toEqual(['notes']);
      expect('account_owner_id' in updatePayload(r.payload, 'requested')).toBe(false);
    }
  });
  it('revocation and deletion rules', () => {
    expect(revokePayload(TODAY)).toEqual({ status: 'revoked', revoked_on: TODAY });
    expect(canDelete('requested')).toBe(true);
    expect(canDelete('declined')).toBe(true);
    expect(canDelete('granted')).toBe(false);
    expect(canDelete('revoked')).toBe(false);
  });
});

describe('parseReferences', () => {
  it('drops malformed rows and unknown scopes', () => {
    expect(parseReferences(null)).toEqual([]);
    const rows = parseReferences([{ ...ref(), scopes: ['logo', 'x'] }, { id: 'bad' }, null, { ...ref({ id: 'r2' }), status: 'weird' }]);
    expect(rows).toHaveLength(1);
    expect(rows[0].scopes).toEqual(['logo']);
  });
});
