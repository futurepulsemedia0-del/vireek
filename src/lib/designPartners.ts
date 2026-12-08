// Pure design-partner logic: types, normalisers, form parsing, flag-grant rules, feedback-cadence maths and
// error wording. No React and no network here, so everything is unit-tested in designPartners.test.ts.
// Data access lives in designPartnersApi.ts; the staff UI in pages/admin/DesignPartnersPage.tsx and
// components/staff/DesignPartner*.tsx.
//
// The rules (who may be active, who may receive a flag, what is revoked automatically) are enforced in SQL by
// supabase/migrations/20290312000101_design_partners.sql. The checks here only mirror them so staff get a clear
// message before a round trip; the database stays the authority. Policy: docs/product/design-partners.md.

export type DesignPartnerStatus = 'prospect' | 'invited' | 'active' | 'paused' | 'graduated' | 'ended';
export type FeedbackCadence = 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'ad_hoc';
export type AgreementStatus = 'none' | 'draft' | 'sent' | 'signed';
export type PartnerTone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';
export type FlagRisk = 'low' | 'medium' | 'high' | 'critical';

export const DESIGN_PARTNER_STATUSES: readonly DesignPartnerStatus[] = ['prospect', 'invited', 'active', 'paused', 'graduated', 'ended'];
export const FEEDBACK_CADENCES: readonly FeedbackCadence[] = ['weekly', 'biweekly', 'monthly', 'quarterly', 'ad_hoc'];
export const AGREEMENT_STATUSES: readonly AgreementStatus[] = ['none', 'draft', 'sent', 'signed'];

export const STATUS_LABEL: Record<DesignPartnerStatus, string> = {
  prospect: 'Prospect', invited: 'Invited', active: 'Active', paused: 'Paused', graduated: 'Graduated', ended: 'Ended',
};
export const STATUS_TONE: Record<DesignPartnerStatus, PartnerTone> = {
  prospect: 'neutral', invited: 'info', active: 'success', paused: 'warning', graduated: 'info', ended: 'neutral',
};
export const CADENCE_LABEL: Record<FeedbackCadence, string> = {
  weekly: 'Weekly', biweekly: 'Every two weeks', monthly: 'Monthly', quarterly: 'Quarterly', ad_hoc: 'Ad hoc',
};
export const AGREEMENT_LABEL: Record<AgreementStatus, string> = {
  none: 'No agreement', draft: 'Agreement drafted', sent: 'Agreement sent', signed: 'Agreement signed',
};

export const LIMITS = { display_name: 120, segment: 60, notes: 2000, agreement_ref: 500, focus_areas: 20 } as const;
export const SLUG_RE = /^[a-z][a-z0-9_]{1,62}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------
// Row types (what the RPCs return, after normalisation)
// ---------------------------------------------------------------------------

export interface DesignPartner {
  id: string;
  tenant_id: string | null;
  display_name: string;
  status: DesignPartnerStatus;
  segment: string | null;
  focus_areas: string[];
  started_on: string | null;
  ended_on: string | null;
  feedback_cadence: FeedbackCadence;
  last_feedback_on: string | null;
  next_feedback_due_on: string | null;
  feedback_overdue: boolean;
  agreement_status: AgreementStatus;
  agreement_ref: string | null;
  notes: string | null;
  tenant_email: string | null;
  company_name: string | null;
  plan: string | null;
  flag_grants: number;
  updated_at: string;
}

export interface PartnerFlag {
  flag_id: string;
  flag_key: string;
  flag_name: string;
  risk: FlagRisk;
  flag_enabled: boolean;
  rollout_pct: number;
  /** State of the tenant's override right now; null when it no longer exists. */
  override_state: 'on' | 'off' | null;
  /** True while the override still carries this programme's marker. False = a person changed it by hand. */
  override_is_programme: boolean;
  granted_at: string;
}

/** A flag staff could grant (from the feature_flags table). */
export interface GrantableFlag {
  id: string;
  key: string;
  name: string;
  enabled: boolean;
  risk: FlagRisk;
}

export interface DesignPartnerAuditEntry {
  id: number;
  action: 'create' | 'update' | 'delete' | 'flag_grant' | 'flag_revoke';
  changes: Record<string, unknown> | null;
  created_at: string;
  actor_email: string | null;
}

// ---------------------------------------------------------------------------
// Normalisers
// ---------------------------------------------------------------------------

const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback);
const int = (v: unknown): number => { const n = typeof v === 'number' ? v : Number(v); return Number.isFinite(n) ? Math.trunc(n) : 0; };
const strArray = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function toDesignPartner(raw: Record<string, unknown>): DesignPartner {
  return {
    id: String(raw.id),
    tenant_id: str(raw.tenant_id),
    display_name: typeof raw.display_name === 'string' ? raw.display_name : '',
    status: oneOf(DESIGN_PARTNER_STATUSES, raw.status, 'prospect'),
    segment: str(raw.segment),
    focus_areas: strArray(raw.focus_areas),
    started_on: str(raw.started_on),
    ended_on: str(raw.ended_on),
    feedback_cadence: oneOf(FEEDBACK_CADENCES, raw.feedback_cadence, 'ad_hoc'),
    last_feedback_on: str(raw.last_feedback_on),
    next_feedback_due_on: str(raw.next_feedback_due_on),
    feedback_overdue: raw.feedback_overdue === true,
    agreement_status: oneOf(AGREEMENT_STATUSES, raw.agreement_status, 'none'),
    agreement_ref: str(raw.agreement_ref),
    notes: str(raw.notes),
    tenant_email: str(raw.tenant_email),
    company_name: str(raw.company_name),
    plan: str(raw.plan),
    flag_grants: int(raw.flag_grants),
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : '',
  };
}

export function toPartnerFlag(raw: Record<string, unknown>): PartnerFlag {
  return {
    flag_id: String(raw.flag_id),
    flag_key: String(raw.flag_key),
    flag_name: typeof raw.flag_name === 'string' ? raw.flag_name : String(raw.flag_key),
    risk: oneOf<FlagRisk>(['low', 'medium', 'high', 'critical'], raw.risk, 'low'),
    flag_enabled: raw.flag_enabled === true,
    rollout_pct: int(raw.rollout_pct),
    override_state: raw.override_state === 'on' || raw.override_state === 'off' ? raw.override_state : null,
    override_is_programme: raw.override_is_programme === true,
    granted_at: typeof raw.granted_at === 'string' ? raw.granted_at : '',
  };
}

export function toGrantableFlag(raw: Record<string, unknown>): GrantableFlag {
  return {
    id: String(raw.id),
    key: String(raw.key),
    name: typeof raw.name === 'string' ? raw.name : String(raw.key),
    enabled: raw.enabled === true,
    risk: oneOf<FlagRisk>(['low', 'medium', 'high', 'critical'], raw.risk, 'low'),
  };
}

export function toAuditEntry(raw: Record<string, unknown>): DesignPartnerAuditEntry {
  const action = oneOf<DesignPartnerAuditEntry['action']>(['create', 'update', 'delete', 'flag_grant', 'flag_revoke'], raw.action, 'update');
  const changes = raw.changes && typeof raw.changes === 'object' && !Array.isArray(raw.changes) ? (raw.changes as Record<string, unknown>) : null;
  return { id: int(raw.id), action, changes, created_at: typeof raw.created_at === 'string' ? raw.created_at : '', actor_email: str(raw.actor_email) };
}

// ---------------------------------------------------------------------------
// Dates (all UTC, date-only strings)
// ---------------------------------------------------------------------------

export function isValidIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Calendar-month addition that clamps (31 Jan + 1 month = 28/29 Feb), never rolls into the next month. */
function addMonths(iso: string, months: number): string {
  const [y, m, day] = iso.split('-').map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

/** Suggested next touchpoint from the cadence. Null for ad-hoc (nothing to suggest) or an invalid date. */
export function nextDueFrom(cadence: FeedbackCadence, lastFeedbackOn: string): string | null {
  if (!isValidIsoDate(lastFeedbackOn)) return null;
  switch (cadence) {
    case 'weekly': return addDays(lastFeedbackOn, 7);
    case 'biweekly': return addDays(lastFeedbackOn, 14);
    case 'monthly': return addMonths(lastFeedbackOn, 1);
    case 'quarterly': return addMonths(lastFeedbackOn, 3);
    default: return null;
  }
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);
}

export function describeFeedback(p: Pick<DesignPartner, 'status' | 'next_feedback_due_on' | 'last_feedback_on'>, today: string = todayIso()): { label: string; tone: PartnerTone } {
  if (p.status !== 'active') return { label: p.last_feedback_on ? `Last feedback ${p.last_feedback_on}` : 'No feedback logged', tone: 'neutral' };
  if (!p.next_feedback_due_on) return { label: 'No feedback date set', tone: 'warning' };
  const d = daysBetween(today, p.next_feedback_due_on);
  if (d < 0) return { label: `Feedback overdue by ${-d} day${d === -1 ? '' : 's'}`, tone: 'danger' };
  if (d === 0) return { label: 'Feedback due today', tone: 'warning' };
  return { label: `Feedback due in ${d} day${d === 1 ? '' : 's'}`, tone: 'success' };
}

// ---------------------------------------------------------------------------
// Form
// ---------------------------------------------------------------------------

export interface DesignPartnerFormValues {
  display_name: string;
  status: DesignPartnerStatus;
  tenant_id: string;
  segment: string;
  focus_areas: string;
  feedback_cadence: FeedbackCadence;
  last_feedback_on: string;
  next_feedback_due_on: string;
  agreement_status: AgreementStatus;
  agreement_ref: string;
  notes: string;
}

export interface DesignPartnerPayload {
  display_name: string;
  status: DesignPartnerStatus;
  tenant_id: string | null;
  segment: string | null;
  focus_areas: string[];
  feedback_cadence: FeedbackCadence;
  last_feedback_on: string | null;
  next_feedback_due_on: string | null;
  agreement_status: AgreementStatus;
  agreement_ref: string | null;
  notes: string | null;
}

export type FieldErrors = Record<string, string>;
export type ParseResult<T> = { ok: true; value: T } | { ok: false; errors: FieldErrors };

export const EMPTY_PARTNER_FORM: DesignPartnerFormValues = {
  display_name: '', status: 'prospect', tenant_id: '', segment: '', focus_areas: '', feedback_cadence: 'ad_hoc',
  last_feedback_on: '', next_feedback_due_on: '', agreement_status: 'none', agreement_ref: '', notes: '',
};

export function partnerToForm(p: DesignPartner): DesignPartnerFormValues {
  return {
    display_name: p.display_name, status: p.status, tenant_id: p.tenant_id ?? '', segment: p.segment ?? '',
    focus_areas: p.focus_areas.join(', '), feedback_cadence: p.feedback_cadence, last_feedback_on: p.last_feedback_on ?? '',
    next_feedback_due_on: p.next_feedback_due_on ?? '', agreement_status: p.agreement_status, agreement_ref: p.agreement_ref ?? '', notes: p.notes ?? '',
  };
}

/** "Field service, HVAC" -> ['field_service', 'hvac']. Invalid tokens are returned separately so the form can name them. */
export function parseSlugList(input: string, max: number): { slugs: string[]; invalid: string[]; tooMany: boolean } {
  const seen = new Set<string>();
  const slugs: string[] = [];
  const invalid: string[] = [];
  for (const token of input.split(/[,\n;]+/)) {
    const t = token.trim();
    if (!t) continue;
    const slug = t.toLowerCase().replace(/[\s-]+/g, '_');
    if (!SLUG_RE.test(slug)) { invalid.push(t); continue; }
    if (!seen.has(slug)) { seen.add(slug); slugs.push(slug); }
  }
  return { slugs, invalid, tooMany: slugs.length > max };
}

export function parseDesignPartnerForm(v: DesignPartnerFormValues): ParseResult<DesignPartnerPayload> {
  const errors: FieldErrors = {};
  const name = v.display_name.trim();
  if (!name) errors.display_name = 'Enter a label for this partner.';
  else if (name.length > LIMITS.display_name) errors.display_name = `Keep it under ${LIMITS.display_name} characters.`;
  else if (/@/.test(name)) errors.display_name = 'Use a business label, not an email address or a person’s name.';

  const segment = v.segment.trim();
  if (segment.length > LIMITS.segment) errors.segment = `Keep it under ${LIMITS.segment} characters.`;

  const areas = parseSlugList(v.focus_areas, LIMITS.focus_areas);
  if (areas.invalid.length > 0) errors.focus_areas = `Not a valid area: ${areas.invalid.slice(0, 3).join(', ')}. Use letters, digits and underscores, starting with a letter (2+ characters).`;
  else if (areas.tooMany) errors.focus_areas = `At most ${LIMITS.focus_areas} areas.`;

  const tenant = v.tenant_id.trim();
  if (tenant && !UUID_RE.test(tenant)) errors.tenant_id = 'Pick the account from the search results.';

  const dateField = (key: 'last_feedback_on' | 'next_feedback_due_on', label: string): string | null => {
    const s = v[key].trim();
    if (!s) return null;
    if (!isValidIsoDate(s)) { errors[key] = `${label} must be a valid date (YYYY-MM-DD).`; return null; }
    return s;
  };
  const last = dateField('last_feedback_on', 'Last feedback');
  const next = dateField('next_feedback_due_on', 'Next feedback');
  if (last && next && next < last) errors.next_feedback_due_on = 'The next feedback date cannot be before the last one.';

  const ref = v.agreement_ref.trim();
  if (ref.length > LIMITS.agreement_ref) errors.agreement_ref = `Keep it under ${LIMITS.agreement_ref} characters.`;
  const notes = v.notes.trim();
  if (notes.length > LIMITS.notes) errors.notes = `Keep it under ${LIMITS.notes} characters.`;

  if (v.status === 'active') {
    if (!tenant) errors.tenant_id = errors.tenant_id ?? 'An active partner must be linked to an account.';
    if (v.agreement_status !== 'signed') errors.agreement_status = 'An active partner needs a signed agreement.';
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      display_name: name, status: v.status, tenant_id: tenant || null, segment: segment || null, focus_areas: areas.slugs,
      feedback_cadence: v.feedback_cadence, last_feedback_on: last, next_feedback_due_on: next,
      agreement_status: v.agreement_status, agreement_ref: ref || null, notes: notes || null,
    },
  };
}

/** What the user should be told before saving a status change. Null when nothing needs a warning. */
export function statusChangeWarning(from: DesignPartnerStatus, to: DesignPartnerStatus, grants: number): string | null {
  if (from === 'active' && to !== 'active' && grants > 0) {
    return `Leaving “Active” removes all ${grants} flag grant${grants === 1 ? '' : 's'} for this partner immediately. Reactivating does not bring them back.`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Flag-grant rules (mirrors staff_grant_design_partner_flag)
// ---------------------------------------------------------------------------

/** Why a flag cannot be granted to this partner right now, or null if it can. */
export function grantBlockedReason(partner: Pick<DesignPartner, 'status' | 'tenant_id'>, flag: Pick<GrantableFlag, 'risk'>, alreadyGranted: boolean): string | null {
  if (partner.status !== 'active') return 'The partner must be active.';
  if (!partner.tenant_id) return 'The partner is not linked to an account yet.';
  if (flag.risk === 'high' || flag.risk === 'critical') return 'High and critical flags use the two-person flow in Feature Flags.';
  if (alreadyGranted) return 'Already granted.';
  return null;
}

export function describeGrant(f: PartnerFlag): { label: string; tone: PartnerTone; detail: string } {
  if (!f.flag_enabled) return { label: 'Master switch off', tone: 'warning', detail: 'The flag is switched off for everyone, so the partner cannot see it.' };
  if (f.override_state === null) return { label: 'Override removed', tone: 'warning', detail: 'The override was cleared outside this programme. Release the grant to tidy up.' };
  if (!f.override_is_programme) return { label: 'Changed by hand', tone: 'warning', detail: 'A person edited the override after the grant. Revoking only releases the grant and leaves the override alone.' };
  if (f.override_state === 'off') return { label: 'Forced off', tone: 'warning', detail: 'The override is set to off.' };
  return { label: 'Live for partner', tone: 'success', detail: 'The partner receives this flag.' };
}

// ---------------------------------------------------------------------------
// List helpers
// ---------------------------------------------------------------------------

export function partnerLabel(p: Pick<DesignPartner, 'display_name' | 'company_name'>): string {
  return p.display_name || p.company_name || 'Unnamed partner';
}

export function filterPartners(rows: DesignPartner[], status: DesignPartnerStatus | 'all' | 'open', search: string): DesignPartner[] {
  const q = search.trim().toLowerCase();
  return rows.filter((p) => {
    if (status === 'open' ? !['prospect', 'invited', 'active', 'paused'].includes(p.status) : status !== 'all' && p.status !== status) return false;
    if (!q) return true;
    return [p.display_name, p.company_name, p.tenant_email, p.segment, ...p.focus_areas].some((x) => (x ?? '').toLowerCase().includes(q));
  });
}

export interface PartnerSummary { total: number; active: number; overdue: number; grants: number; awaitingAgreement: number }

export function summarisePartners(rows: DesignPartner[]): PartnerSummary {
  return {
    total: rows.length,
    active: rows.filter((p) => p.status === 'active').length,
    overdue: rows.filter((p) => p.status === 'active' && p.feedback_overdue).length,
    grants: rows.reduce((n, p) => n + p.flag_grants, 0),
    awaitingAgreement: rows.filter((p) => (p.status === 'prospect' || p.status === 'invited') && p.agreement_status !== 'signed').length,
  };
}

export function describeAuditEntry(e: DesignPartnerAuditEntry): string {
  const c = e.changes ?? {};
  switch (e.action) {
    case 'create': return `Registered as ${typeof c.status === 'string' ? c.status : 'prospect'}`;
    case 'delete': return 'Partner deleted';
    case 'flag_grant': return `Granted ${typeof c.flag_key === 'string' ? c.flag_key : 'a flag'}`;
    case 'flag_revoke': {
      const key = typeof c.flag_key === 'string' ? c.flag_key : null;
      const n = typeof c.grants === 'number' ? c.grants : null;
      const reason = typeof c.reason === 'string' ? c.reason.replace(/^status_/, 'status → ').replace('deleted', 'partner deleted') : 'manual';
      return key ? `Revoked ${key} (${reason})` : `Revoked ${n ?? 'all'} grant${n === 1 ? '' : 's'} (${reason})`;
    }
    default: {
      const parts = Object.entries(c).map(([k, v]) => {
        if (v && typeof v === 'object' && 'changed' in v) return `${k} changed`;
        if (v && typeof v === 'object' && 'to' in v) return `${k}: ${String((v as { from?: unknown }).from ?? '—')} → ${String((v as { to?: unknown }).to ?? '—')}`;
        return k;
      });
      return parts.length ? parts.join(' · ') : 'Updated';
    }
  }
}

// ---------------------------------------------------------------------------
// Errors (Postgres error -> message that is safe and useful to show)
// ---------------------------------------------------------------------------

const CONSTRAINT_MESSAGE: Record<string, string> = {
  design_partners_active_needs_tenant: 'An active partner must be linked to an account.',
  design_partners_active_needs_agreement: 'An active partner needs a signed agreement.',
  design_partners_dates_ordered: 'The end date cannot be before the start date.',
  uq_design_partners_one_open: 'This account already has an open design-partner record.',
};

export function describeDesignPartnerError(error: { message?: string; code?: string } | null | undefined, fallback: string): string {
  const msg = error?.message ?? '';
  for (const [name, text] of Object.entries(CONSTRAINT_MESSAGE)) if (msg.includes(name)) return text;
  switch (error?.code) {
    case '23505': return 'This account already has an open design-partner record.';
    case '23514': return 'One of the values breaks a programme rule. Check the form and try again.';
    case '42501': return /two-person|High and critical/i.test(msg) ? msg : 'Staff access is required for this action.';
    case 'P0002': case '22023': case '55000': return msg || fallback;
    default: return fallback;
  }
}
