/**
 * Customer reference program: pure logic (no I/O). Storage: supabase/migrations/20290315000000_customer_references.sql.
 * Program rules: docs/marketing/reference-program.md.
 *
 * Staff only. These records say whether a customer agreed to be used as a reference. They connect to the existing
 * case-study provenance rule in src/lib/customerStories.ts (isConsentComplete / PROVENANCE) but never change it:
 * this module only READS PROVENANCE and reports where it and the consent records disagree. Flipping a story to
 * "verified" (or back) stays a deliberate code edit.
 *
 * Mirrors of the SQL vocabularies and limits are guarded by src/lib/customerReferencesMigration.test.ts.
 */
import { PROVENANCE, isConsentComplete, type StoryProvenance } from '@/lib/customerStories';

export const SCOPES = ['logo', 'quote', 'case_study', 'video', 'reference_call', 'public_review'] as const;
export type Scope = (typeof SCOPES)[number];

export const CONTACT_ROLES = ['owner', 'general_manager', 'operations_lead', 'office_manager', 'finance_lead', 'technician_lead', 'other'] as const;
export type ContactRole = (typeof CONTACT_ROLES)[number];

export const STATUSES = ['requested', 'granted', 'declined', 'revoked'] as const;
export type Status = (typeof STATUSES)[number];

/** "expired" and "incomplete" are never stored; they are computed (see effectiveStatus). */
export type EffectiveStatus = Status | 'expired' | 'incomplete';

export const LIMITS = {
  publicName: 200,
  contactName: 120,
  contactEmail: 254,
  evidenceRef: 500,
  approvedBy: 200,
  notes: 2000,
  slug: 80,
  maxScopes: SCOPES.length,
  minDate: '2020-01-01',
} as const;

/** UI default for "expiring soon". The program owner sets the real lead time (docs/marketing/reference-program.md). */
export const EXPIRY_WARNING_DAYS = 30;

export interface CustomerReference {
  id: string;
  account_owner_id: string;
  public_name: string;
  contact_name: string;
  contact_role: ContactRole;
  contact_email: string | null;
  status: Status;
  scopes: Scope[];
  consent_on: string | null;
  consent_evidence_ref: string | null;
  approved_by: string | null;
  expires_on: string | null;
  revoked_on: string | null;
  case_study_slug: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

/* ------------------------------------------------------------------ */
/*  Dates (UTC calendar days, 'YYYY-MM-DD')                            */
/* ------------------------------------------------------------------ */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const todayUtc = (now: Date = new Date()): string => now.toISOString().slice(0, 10);

/** Milliseconds at UTC midnight, or null for anything that is not a real calendar date (rejects 2026-02-30). */
export function parseIsoDate(value: string | null | undefined): number | null {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10) === value ? ms : null;
}

/** Whole days from `from` to `to` (negative when `to` is earlier); null if either date is invalid. */
export function daysBetween(from: string, to: string): number | null {
  const a = parseIsoDate(from);
  const b = parseIsoDate(to);
  return a === null || b === null ? null : Math.round((b - a) / 86_400_000);
}

/* ------------------------------------------------------------------ */
/*  Status and usability                                               */
/* ------------------------------------------------------------------ */

/**
 * Consent is valid through its expiry date and is expired the day after.
 * A "granted" row that lacks the evidence the database requires is reported as "incomplete" and is never usable.
 */
export function effectiveStatus(r: Pick<CustomerReference, 'status' | 'scopes' | 'consent_on' | 'consent_evidence_ref' | 'approved_by' | 'expires_on'>, today: string): EffectiveStatus {
  if (r.status !== 'granted') return r.status;
  const consent = parseIsoDate(r.consent_on);
  const expiry = parseIsoDate(r.expires_on);
  const complete = consent !== null && expiry !== null && expiry > consent && r.scopes.length > 0
    && !!r.consent_evidence_ref?.trim() && !!r.approved_by?.trim();
  if (!complete) return 'incomplete';
  const t = parseIsoDate(today);
  if (t === null) return 'incomplete';
  return t > expiry ? 'expired' : 'granted';
}

export function isUsableFor(r: CustomerReference, scope: Scope, today: string): boolean {
  return effectiveStatus(r, today) === 'granted' && r.scopes.includes(scope);
}

/** Days left (0 = last valid day) for a usable grant that ends within `withinDays`; otherwise null. */
export function expiresInDays(r: CustomerReference, today: string, withinDays: number = EXPIRY_WARNING_DAYS): number | null {
  if (effectiveStatus(r, today) !== 'granted' || !r.expires_on) return null;
  const d = daysBetween(today, r.expires_on);
  return d !== null && d >= 0 && d <= withinDays ? d : null;
}

export interface ReferenceSummary {
  total: number;
  byStatus: Record<EffectiveStatus, number>;
  expiringSoon: number;
}

export function summarize(records: CustomerReference[], today: string, withinDays: number = EXPIRY_WARNING_DAYS): ReferenceSummary {
  const byStatus: Record<EffectiveStatus, number> = { requested: 0, granted: 0, declined: 0, revoked: 0, expired: 0, incomplete: 0 };
  let expiringSoon = 0;
  for (const r of records) {
    byStatus[effectiveStatus(r, today)] += 1;
    if (expiresInDays(r, today, withinDays) !== null) expiringSoon += 1;
  }
  return { total: records.length, byStatus, expiringSoon };
}

/** Everything that needs a person first: expired and incomplete grants, then soonest expiry. */
export function sortForReview(records: CustomerReference[], today: string): CustomerReference[] {
  const rank = (r: CustomerReference): number => {
    const s = effectiveStatus(r, today);
    if (s === 'incomplete' || s === 'expired') return 0;
    if (s === 'granted') return expiresInDays(r, today) !== null ? 1 : 3;
    if (s === 'requested') return 2;
    return 4;
  };
  return [...records].sort((a, b) =>
    rank(a) - rank(b)
    || (a.expires_on ?? '9999-12-31').localeCompare(b.expires_on ?? '9999-12-31')
    || b.created_at.localeCompare(a.created_at)
    || a.id.localeCompare(b.id));
}

/* ------------------------------------------------------------------ */
/*  Provenance integration (reads PROVENANCE; never writes it)         */
/* ------------------------------------------------------------------ */

/**
 * The record that currently decides a story's consent: the newest grant or revocation for that slug.
 * A newer revocation overrides an older grant; a pending request or a refusal never overrides a valid grant.
 */
export function decisiveRecord(records: CustomerReference[], slug: string): CustomerReference | null {
  const decided = records.filter((r) => r.case_study_slug === slug && (r.status === 'granted' || r.status === 'revoked'));
  if (decided.length === 0) return null;
  return decided.reduce((a, b) => (b.created_at.localeCompare(a.created_at) > 0 || (b.created_at === a.created_at && b.id.localeCompare(a.id) > 0) ? b : a));
}

/**
 * The PROVENANCE entry this record would justify, or null unless it is a usable case-study grant whose entry passes
 * isConsentComplete. The evidence reference keeps both the stored approval and the database row id.
 */
export function provenanceFromReference(r: CustomerReference, today: string): StoryProvenance | null {
  if (!isUsableFor(r, 'case_study', today) || !r.consent_on || !r.consent_evidence_ref || !r.approved_by) return null;
  const p: StoryProvenance = {
    provenance: 'verified',
    consentOn: r.consent_on,
    evidenceRef: `${r.consent_evidence_ref.trim()} [customer_references:${r.id}]`,
    approvedBy: r.approved_by.trim(),
  };
  return isConsentComplete(p) ? p : null;
}

const tsString = (s: string): string => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[\r\n]+/g, ' ')}'`;

/** One line to paste into PROVENANCE in src/lib/customerStories.ts. */
export function provenanceSnippet(slug: string, p: StoryProvenance): string {
  return `  ${tsString(slug)}: { provenance: 'verified', consentOn: ${tsString(p.consentOn ?? '')}, evidenceRef: ${tsString(p.evidenceRef ?? '')}, approvedBy: ${tsString(p.approvedBy ?? '')} },`;
}

export type FindingKind =
  | 'verified_consent_unusable' // action: code says verified, but the deciding consent is revoked / expired / incomplete
  | 'verified_no_record' // review: code says verified, no consent record decides it
  | 'verified_mismatch' // review: code says verified, but its date or approver differs from the deciding record
  | 'ready_to_verify'; // info: consent on file and usable, code still says illustrative

export type FindingSeverity = 'action' | 'review' | 'info';

export interface ProvenanceFinding {
  slug: string;
  kind: FindingKind;
  severity: FindingSeverity;
  /** The record that decides this slug, when there is one. */
  referenceId: string | null;
}

const SEVERITY: Record<FindingKind, FindingSeverity> = {
  verified_consent_unusable: 'action',
  verified_no_record: 'review',
  verified_mismatch: 'review',
  ready_to_verify: 'info',
};

/**
 * Compares the code-defined PROVENANCE with the consent records, for the given story slugs. Only reports
 * disagreements; a story that is illustrative and has no usable consent produces nothing.
 */
export function provenanceFindings(
  records: CustomerReference[],
  slugs: string[],
  today: string,
  provenance: Record<string, StoryProvenance> = PROVENANCE,
): ProvenanceFinding[] {
  const out: ProvenanceFinding[] = [];
  for (const slug of slugs) {
    const code = provenance[slug];
    const verified = isConsentComplete(code);
    const rec = decisiveRecord(records, slug);
    const usable = rec !== null && isUsableFor(rec, 'case_study', today);
    let kind: FindingKind | null = null;
    if (verified && rec === null) kind = 'verified_no_record';
    else if (verified && !usable) kind = 'verified_consent_unusable';
    else if (verified && rec && (code?.consentOn !== rec.consent_on || code?.approvedBy?.trim() !== rec.approved_by?.trim())) kind = 'verified_mismatch';
    else if (!verified && usable) kind = 'ready_to_verify';
    if (kind) out.push({ slug, kind, severity: SEVERITY[kind], referenceId: rec?.id ?? null });
  }
  const order: Record<FindingSeverity, number> = { action: 0, review: 1, info: 2 };
  return out.sort((a, b) => order[a.severity] - order[b.severity] || a.slug.localeCompare(b.slug));
}

/* ------------------------------------------------------------------ */
/*  Form draft, validation and payloads                                */
/* ------------------------------------------------------------------ */

export interface ReferenceDraft {
  accountOwnerId: string;
  publicName: string;
  contactName: string;
  contactRole: ContactRole | '';
  contactEmail: string;
  status: Status;
  scopes: Scope[];
  consentOn: string;
  consentEvidenceRef: string;
  approvedBy: string;
  expiresOn: string;
  caseStudySlug: string;
  notes: string;
}

export type DraftErrorCode =
  | 'required' | 'tooLong' | 'invalidEmail' | 'invalidDate' | 'dateTooEarly' | 'futureDate' | 'expiryNotAfterConsent'
  | 'scopesRequired' | 'unknownScope' | 'invalidSlug' | 'slugNeedsScope' | 'invalidRole';
export type DraftErrors = Partial<Record<keyof ReferenceDraft, DraftErrorCode>>;

export interface ReferencePayload {
  account_owner_id: string;
  public_name: string;
  contact_name: string;
  contact_role: ContactRole;
  contact_email: string | null;
  status: Status;
  scopes: Scope[];
  consent_on: string | null;
  consent_evidence_ref: string | null;
  approved_by: string | null;
  expires_on: string | null;
  revoked_on: string | null;
  case_study_slug: string | null;
  notes: string | null;
}

export const emptyDraft = (): ReferenceDraft => ({
  accountOwnerId: '', publicName: '', contactName: '', contactRole: '', contactEmail: '', status: 'requested', scopes: [],
  consentOn: '', consentEvidenceRef: '', approvedBy: '', expiresOn: '', caseStudySlug: '', notes: '',
});

export const draftFromReference = (r: CustomerReference): ReferenceDraft => ({
  accountOwnerId: r.account_owner_id,
  publicName: r.public_name,
  contactName: r.contact_name,
  contactRole: r.contact_role,
  contactEmail: r.contact_email ?? '',
  status: r.status,
  scopes: [...r.scopes],
  consentOn: r.consent_on ?? '',
  consentEvidenceRef: r.consent_evidence_ref ?? '',
  approvedBy: r.approved_by ?? '',
  expiresOn: r.expires_on ?? '',
  caseStudySlug: r.case_study_slug ?? '',
  notes: r.notes ?? '',
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const blank = (s: string): string | null => (s.trim() === '' ? null : s.trim());

/**
 * Mirrors the database constraints so staff get a precise message before a round trip. The database stays the
 * authority: every rule here is also a CHECK or trigger there.
 */
export function validateDraft(d: ReferenceDraft, today: string): { ok: true; payload: ReferencePayload } | { ok: false; errors: DraftErrors } {
  const errors: DraftErrors = {};
  const text = (key: 'publicName' | 'contactName', max: number) => {
    const v = d[key].trim();
    if (!v) errors[key] = 'required';
    else if (v.length > max) errors[key] = 'tooLong';
  };

  if (!UUID_RE.test(d.accountOwnerId)) errors.accountOwnerId = 'required';
  text('publicName', LIMITS.publicName);
  text('contactName', LIMITS.contactName);
  if (!d.contactRole) errors.contactRole = 'required';
  else if (!(CONTACT_ROLES as readonly string[]).includes(d.contactRole)) errors.contactRole = 'invalidRole';

  const email = blank(d.contactEmail);
  if (email && (email.length > LIMITS.contactEmail || !EMAIL_RE.test(email))) errors.contactEmail = 'invalidEmail';

  if (d.scopes.some((s) => !(SCOPES as readonly string[]).includes(s))) errors.scopes = 'unknownScope';
  else if (d.status === 'granted' && d.scopes.length === 0) errors.scopes = 'scopesRequired';

  const slug = blank(d.caseStudySlug);
  if (slug) {
    if (slug.length > LIMITS.slug || !SLUG_RE.test(slug)) errors.caseStudySlug = 'invalidSlug';
    else if (!d.scopes.includes('case_study')) errors.caseStudySlug = 'slugNeedsScope';
  }

  const evidence = blank(d.consentEvidenceRef);
  const approver = blank(d.approvedBy);
  if (evidence && evidence.length > LIMITS.evidenceRef) errors.consentEvidenceRef = 'tooLong';
  if (approver && approver.length > LIMITS.approvedBy) errors.approvedBy = 'tooLong';
  if ((blank(d.notes) ?? '').length > LIMITS.notes) errors.notes = 'tooLong';

  const consent = blank(d.consentOn);
  const expiry = blank(d.expiresOn);
  const checkDate = (key: 'consentOn' | 'expiresOn', v: string | null, allowFuture: boolean) => {
    if (!v) return;
    const ms = parseIsoDate(v);
    if (ms === null) errors[key] = 'invalidDate';
    else if (v < LIMITS.minDate) errors[key] = 'dateTooEarly';
    else if (!allowFuture && v > today) errors[key] = 'futureDate';
  };
  checkDate('consentOn', consent, false);
  checkDate('expiresOn', expiry, true);

  if (d.status === 'granted') {
    if (!consent) errors.consentOn ??= 'required';
    if (!evidence) errors.consentEvidenceRef = 'required';
    if (!approver) errors.approvedBy = 'required';
    if (!expiry) errors.expiresOn ??= 'required';
    if (consent && expiry && !errors.consentOn && !errors.expiresOn && expiry <= consent) errors.expiresOn = 'expiryNotAfterConsent';
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    payload: {
      account_owner_id: d.accountOwnerId,
      public_name: d.publicName.trim(),
      contact_name: d.contactName.trim(),
      contact_role: d.contactRole as ContactRole,
      contact_email: email ? email.toLowerCase() : null,
      status: d.status,
      scopes: [...new Set(d.scopes)].sort() as Scope[],
      consent_on: consent,
      consent_evidence_ref: evidence,
      approved_by: approver,
      expires_on: expiry,
      revoked_on: null,
      case_study_slug: slug,
      notes: blank(d.notes),
    },
  };
}

/**
 * Which parts of a record may still be edited. The database enforces the same locks (granted terms are fixed and a
 * revoked row is final); this only keeps the form from offering edits that would be rejected.
 */
export type EditableGroup = 'account' | 'contact' | 'terms' | 'notes';
export function editableGroups(status: Status | null): EditableGroup[] {
  if (status === null) return ['account', 'contact', 'terms', 'notes'];
  if (status === 'granted') return ['contact', 'notes'];
  if (status === 'revoked') return ['notes'];
  return ['contact', 'terms', 'notes'];
}

/** Update payload limited to the fields the existing record's status still allows. */
export function updatePayload(full: ReferencePayload, existingStatus: Status): Partial<ReferencePayload> {
  const groups = editableGroups(existingStatus);
  const out: Partial<ReferencePayload> = {};
  if (groups.includes('contact')) {
    out.contact_name = full.contact_name;
    out.contact_role = full.contact_role;
    out.contact_email = full.contact_email;
  }
  if (groups.includes('terms')) {
    out.public_name = full.public_name;
    out.status = full.status;
    out.scopes = full.scopes;
    out.consent_on = full.consent_on;
    out.consent_evidence_ref = full.consent_evidence_ref;
    out.approved_by = full.approved_by;
    out.expires_on = full.expires_on;
    out.case_study_slug = full.case_study_slug;
  }
  if (groups.includes('notes')) out.notes = full.notes;
  return out;
}

/** Revocation keeps the grant on the row and adds the date the customer withdrew it. */
export function revokePayload(today: string): { status: 'revoked'; revoked_on: string } {
  return { status: 'revoked', revoked_on: today };
}

/** Only rows that never became a grant can be removed (mirrors the DELETE policy). */
export const canDelete = (status: Status): boolean => status === 'requested' || status === 'declined';

/** Defensive parse of rows coming back from the API; drops anything that is not a well-formed record. */
export function parseReferences(data: unknown): CustomerReference[] {
  if (!Array.isArray(data)) return [];
  const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
  const out: CustomerReference[] = [];
  for (const row of data) {
    if (typeof row !== 'object' || row === null) continue;
    const r = row as Record<string, unknown>;
    const id = str(r.id);
    const account = str(r.account_owner_id);
    const status = r.status;
    const role = r.contact_role;
    if (!id || !account || !(STATUSES as readonly unknown[]).includes(status) || !(CONTACT_ROLES as readonly unknown[]).includes(role)) continue;
    const scopes = Array.isArray(r.scopes) ? (r.scopes.filter((s): s is Scope => (SCOPES as readonly unknown[]).includes(s))) : [];
    out.push({
      id,
      account_owner_id: account,
      public_name: str(r.public_name) ?? '',
      contact_name: str(r.contact_name) ?? '',
      contact_role: role as ContactRole,
      contact_email: str(r.contact_email),
      status: status as Status,
      scopes,
      consent_on: str(r.consent_on),
      consent_evidence_ref: str(r.consent_evidence_ref),
      approved_by: str(r.approved_by),
      expires_on: str(r.expires_on),
      revoked_on: str(r.revoked_on),
      case_study_slug: str(r.case_study_slug),
      notes: str(r.notes),
      created_at: str(r.created_at) ?? '',
      updated_at: str(r.updated_at) ?? '',
    });
  }
  return out;
}
