// Pure helpers for the partner programme tiers (portal /partner-portal/tier and /staff/partner-tiers): types, defensive parsing of the
// partner_my_tier / staff_partner_tier_* RPC payloads, requirement wording and the request rules the UI mirrors.
// No I/O, no DOM. Source of truth for every number and every decision is the database
// (supabase/migrations/20290315000000_partner_tiers.sql); the UI only DISPLAYS requirements, it never decides eligibility.
// TODO(owner): every requirement value, default revenue share and tier label is configured in the database, not here.

export type TierCheckKey =
  | 'min_active_referrals'
  | 'min_active_mrr_cents'
  | 'min_tenure_days'
  | 'requires_certification'
  | 'requires_active_agreement';

export type TierRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type TierConfigStatus = 'todo_owner' | 'confirmed';

export interface TierCheck {
  key: TierCheckKey;
  required: number | boolean;
  actual: number | boolean | null;
  met: boolean;
}

export interface TierEvaluation {
  tier: string;
  label: string;
  /** false = the owner has not confirmed this tier's requirements (TODO(owner)); `met` is then unknown (null). */
  configured: boolean;
  met: boolean | null;
  defaultRevenueSharePct: number | null;
  checks: TierCheck[];
}

export interface TierMetrics {
  activeReferrals: number;
  /** null when the viewer may not see commission figures. */
  activeMrrCents: number | null;
  tenureDays: number;
  certified: boolean;
  hasActiveAgreement: boolean;
}

export interface TierRequestSummary {
  id: string;
  fromTier: string;
  toTier: string;
  initiatedBy: 'partner' | 'staff';
  status: TierRequestStatus;
  reason: string | null;
  decisionReason: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface MyTier {
  hasScope: boolean;
  partnerId: string;
  isOwner: boolean;
  canViewCommissions: boolean;
  current: { slug: string; label: string; configured: boolean } | null;
  metrics: TierMetrics | null;
  available: TierEvaluation[];
  pending: TierRequestSummary | null;
  history: TierRequestSummary[];
}

export const NO_TIER_SCOPE: MyTier = {
  hasScope: false, partnerId: '', isOwner: false, canViewCommissions: false,
  current: null, metrics: null, available: [], pending: null, history: [],
};

export interface StaffTierRequest extends TierRequestSummary {
  partnerId: string;
  companyName: string;
  requestedByMe: boolean;
  requirementsMet: boolean | null;
  overrideRequirements: boolean;
  evaluation: TierEvaluation | null;
}

export interface TierDefinition {
  slug: string;
  label: string;
  sortOrder: number;
  active: boolean;
  configStatus: TierConfigStatus;
  minActiveReferrals: number | null;
  minActiveMrrCents: number | null;
  minTenureDays: number | null;
  requiresCertification: boolean;
  requiresActiveAgreement: boolean;
  defaultRevenueSharePct: number | null;
  notes: string | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const num = (v: unknown, d = 0): number => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : d;
};
const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

const CHECK_KEYS: ReadonlySet<string> = new Set(['min_active_referrals', 'min_active_mrr_cents', 'min_tenure_days', 'requires_certification', 'requires_active_agreement']);
const REQUEST_STATUSES: ReadonlySet<string> = new Set(['pending', 'approved', 'rejected', 'cancelled']);

function parseCheck(raw: unknown): TierCheck | null {
  if (!isObj(raw) || !CHECK_KEYS.has(String(raw.key))) return null;
  const bool = typeof raw.required === 'boolean';
  return {
    key: raw.key as TierCheckKey,
    required: bool ? (raw.required as boolean) : num(raw.required),
    actual: typeof raw.actual === 'boolean' ? raw.actual : numOrNull(raw.actual),
    // fail closed: anything that is not literally `true` counts as not met
    met: raw.met === true,
  };
}

export function parseEvaluation(raw: unknown): TierEvaluation | null {
  if (!isObj(raw) || typeof raw.tier !== 'string' || raw.tier === '') return null;
  const checks: TierCheck[] = [];
  for (const c of Array.isArray(raw.checks) ? raw.checks : []) {
    const p = parseCheck(c);
    if (p) checks.push(p);
  }
  const configured = raw.configured === true;
  return {
    tier: raw.tier,
    label: str(raw.label, raw.tier),
    configured,
    // an unconfirmed tier is never "met", whatever the payload claims
    met: configured && raw.met === true ? true : configured && raw.met === false ? false : null,
    defaultRevenueSharePct: numOrNull(raw.default_revenue_share_pct),
    checks,
  };
}

function parseRequestSummary(raw: unknown): TierRequestSummary | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || !REQUEST_STATUSES.has(String(raw.status))) return null;
  return {
    id: raw.id,
    fromTier: str(raw.from_tier),
    toTier: str(raw.to_tier),
    initiatedBy: raw.initiated_by === 'staff' ? 'staff' : 'partner',
    status: raw.status as TierRequestStatus,
    reason: strOrNull(raw.reason),
    decisionReason: strOrNull(raw.decision_reason),
    createdAt: str(raw.created_at),
    decidedAt: strOrNull(raw.decided_at),
  };
}

function parseMetrics(raw: unknown): TierMetrics | null {
  if (!isObj(raw)) return null;
  return {
    activeReferrals: num(raw.active_referrals),
    activeMrrCents: numOrNull(raw.active_mrr_cents),
    tenureDays: num(raw.tenure_days),
    certified: raw.certified === true,
    hasActiveAgreement: raw.has_active_agreement === true,
  };
}

/** Fails closed: anything unexpected becomes NO_TIER_SCOPE (no rights, nothing to show). */
export function parseMyTier(raw: unknown): MyTier {
  if (!isObj(raw) || raw.has_scope !== true || typeof raw.partner_id !== 'string') return NO_TIER_SCOPE;
  const cur = isObj(raw.current) && typeof raw.current.slug === 'string'
    ? { slug: raw.current.slug, label: str(raw.current.label, raw.current.slug), configured: raw.current.configured === true }
    : null;
  const available: TierEvaluation[] = [];
  for (const e of Array.isArray(raw.available) ? raw.available : []) {
    const p = parseEvaluation(e);
    if (p) available.push(p);
  }
  const history: TierRequestSummary[] = [];
  for (const h of Array.isArray(raw.history) ? raw.history : []) {
    const p = parseRequestSummary(h);
    if (p) history.push(p);
  }
  return {
    hasScope: true,
    partnerId: raw.partner_id,
    isOwner: raw.is_owner === true,
    canViewCommissions: raw.can_view_commissions === true,
    current: cur,
    metrics: parseMetrics(raw.metrics),
    available,
    pending: parseRequestSummary(raw.pending),
    history,
  };
}

export function parseStaffRequests(raw: unknown): StaffTierRequest[] {
  if (!Array.isArray(raw)) return [];
  const out: StaffTierRequest[] = [];
  for (const r of raw) {
    const base = parseRequestSummary(r);
    if (!base || !isObj(r)) continue;
    const evidence = isObj(r.evidence) ? r.evidence : {};
    out.push({
      ...base,
      partnerId: str(r.partner_id),
      companyName: str(r.company_name, '—'),
      requestedByMe: r.requested_by_me === true,
      requirementsMet: typeof r.requirements_met === 'boolean' ? r.requirements_met : null,
      overrideRequirements: r.override_requirements === true,
      evaluation: parseEvaluation(evidence.evaluation),
    });
  }
  return out;
}

export function parseDefinitions(raw: unknown): TierDefinition[] {
  if (!Array.isArray(raw)) return [];
  const out: TierDefinition[] = [];
  for (const d of raw) {
    if (!isObj(d) || typeof d.slug !== 'string') continue;
    out.push({
      slug: d.slug,
      label: str(d.label, d.slug),
      sortOrder: num(d.sort_order),
      active: d.active === true,
      configStatus: d.config_status === 'confirmed' ? 'confirmed' : 'todo_owner',
      minActiveReferrals: numOrNull(d.min_active_referrals),
      minActiveMrrCents: numOrNull(d.min_active_mrr_cents),
      minTenureDays: numOrNull(d.min_tenure_days),
      requiresCertification: d.requires_certification === true,
      requiresActiveAgreement: d.requires_active_agreement === true,
      defaultRevenueSharePct: numOrNull(d.default_revenue_share_pct),
      notes: strOrNull(d.notes),
    });
  }
  return out;
}

/* ------------------------------------------------------------------------------------------------ wording / rules */

const usd = (cents: number): string => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** "Active referrals: 3 of 5" — one line per requirement, same wording in the portal and the staff console. */
export function describeCheck(c: TierCheck): string {
  const money = c.key === 'min_active_mrr_cents';
  const fmt = (n: number | boolean | null): string => (typeof n === 'number' ? (money ? usd(n) : String(n)) : n === true ? 'yes' : n === false ? 'no' : '—');
  switch (c.key) {
    case 'min_active_referrals': return `Active referrals: ${fmt(c.actual)} of ${fmt(c.required)}`;
    case 'min_active_mrr_cents': return `Active recurring revenue: ${fmt(c.actual)} of ${fmt(c.required)}`;
    case 'min_tenure_days': return `Days as an approved partner: ${fmt(c.actual)} of ${fmt(c.required)}`;
    case 'requires_certification': return `Partner certification: ${c.met ? 'done' : 'not done yet'}`;
    case 'requires_active_agreement': return `Active partner agreement: ${c.met ? 'in place' : 'not in place yet'}`;
  }
}

/** The owner can request a tier only when nothing is pending and the database evaluated the requirements as met. */
export function canRequestTier(my: MyTier, e: TierEvaluation): boolean {
  return my.hasScope && my.isOwner && my.pending === null && e.configured && e.met === true;
}

export function requirementsSummary(e: TierEvaluation): string {
  if (!e.configured) return 'Requirements are not published yet.';
  if (e.checks.length === 0) return 'No additional requirements.';
  return e.met ? 'You meet every requirement.' : 'Some requirements are not met yet.';
}

export const REQUEST_STATUS_LABEL: Record<TierRequestStatus, string> = {
  pending: 'Awaiting staff review',
  approved: 'Approved',
  rejected: 'Not approved',
  cancelled: 'Cancelled',
};

export const TIER_REASON_MIN = 10;
export const TIER_REASON_MAX = 1000;

export function reasonProblem(reason: string): string | null {
  const n = reason.trim().length;
  if (n < TIER_REASON_MIN) return `Please write at least ${TIER_REASON_MIN} characters.`;
  if (n > TIER_REASON_MAX) return `Please keep it under ${TIER_REASON_MAX} characters.`;
  return null;
}

/** The staff decide buttons are only offered for a pending request that the same person did not make (four eyes). */
export function canDecide(r: StaffTierRequest): boolean {
  return r.status === 'pending' && !r.requestedByMe;
}

export function cleanTierError(message: string): string {
  const m = /(?:tier_guardrail|stale_tier_request):\s*(.+)$/s.exec(message);
  if (m) return m[1].trim();
  if (/Staff only/i.test(message)) return 'Staff only.';
  if (/No partner access|Authentication required/i.test(message)) return 'You do not have access to this.';
  return message;
}
