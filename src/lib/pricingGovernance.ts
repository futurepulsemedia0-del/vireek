// Pricing governance (task 32): pure helpers for the staff UI. No I/O and no '@/' imports, so it is unit-testable in plain Node.
// Database side: supabase/migrations/20290401000001_pricing_governance.sql (extends 20290307000000_pricing_changes.sql).
// Nothing here creates or edits a Stripe object. stripePriceId is a note about which price a human will change by hand.

export const CHANGE_STATUSES = ['proposed', 'approved', 'rejected', 'effective', 'withdrawn'] as const;
export type ChangeStatus = (typeof CHANGE_STATUSES)[number];

export const SUBJECT_KINDS = ['plan_price', 'add_on_price', 'plan_limit', 'plan_allowance', 'plan_feature', 'other'] as const;
export type SubjectKind = (typeof SUBJECT_KINDS)[number];

export const PLAN_IDS = ['free', 'starter', 'professional', 'business', 'enterprise', 'all'] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const GRANDFATHERING = ['not_applicable', 'grandfathered', 'migrate_at_renewal', 'immediate'] as const;
export type Grandfathering = (typeof GRANDFATHERING)[number];

export const ITEM_UNITS = ['minor_units', 'count', 'minutes', 'days', 'boolean', 'text'] as const;
export type ItemUnit = (typeof ITEM_UNITS)[number];

export type Scalar = number | string | boolean | null;

export interface PricingChangeRow {
  id: string;
  changeRef: string;
  kind: 'change' | 'baseline';
  title: string;
  summary: string;
  affectedPlans: string[];
  grandfathering: Grandfathering;
  noticeRequired: boolean;
  noticeDays: number | null;
  counselReview: 'not_requested' | 'pending' | 'completed';
  effectiveDate: string;
  status: ChangeStatus;
  requestedByEmail: string | null;
  requestedAt: string;
  approvedByEmail: string | null;
  approvedAt: string | null;
  decisionNote: string | null;
  gitCommit: string | null;
}

export interface PricingItemRow {
  id: string;
  subjectKind: SubjectKind;
  planId: PlanId | null;
  fieldKey: string;
  oldValue: Scalar;
  newValue: Scalar;
  unit: ItemUnit | null;
  currency: string | null;
  reason: string;
  stripePriceId: string | null;
  createdByEmail: string | null;
  createdAt: string;
}

export interface EntitlementLogRow {
  id: string;
  accountId: string;
  fieldKey: string;
  /** Any JSON value (custom_limits is an object); null = the column was NULL. */
  oldValue: unknown;
  newValue: unknown;
  actorKind: 'staff' | 'customer' | 'service' | 'database';
  actorEmail: string | null;
  reason: string | null;
  pricingChangeRef: string | null;
  createdAt: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null);
const isScalar = (v: unknown): v is Scalar => v === null || ['number', 'string', 'boolean'].includes(typeof v);

export function parsePricingChange(raw: unknown): PricingChangeRow | null {
  if (!isRecord(raw)) return null;
  const status = oneOf(CHANGE_STATUSES, raw.status);
  const grandfathering = oneOf(GRANDFATHERING, raw.grandfathering);
  const kind = oneOf(['change', 'baseline'] as const, raw.kind);
  const counsel = oneOf(['not_requested', 'pending', 'completed'] as const, raw.counsel_review);
  const id = str(raw.id);
  const changeRef = str(raw.change_ref);
  const title = str(raw.title);
  const effectiveDate = str(raw.effective_date);
  const requestedAt = str(raw.requested_at);
  if (!status || !grandfathering || !kind || !counsel || !id || !changeRef || !title || !effectiveDate || !requestedAt) return null;
  return {
    id,
    changeRef,
    kind,
    title,
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    affectedPlans: Array.isArray(raw.affected_plans) ? raw.affected_plans.filter((p): p is string => typeof p === 'string') : [],
    grandfathering,
    noticeRequired: raw.notice_required === true,
    noticeDays: typeof raw.notice_days === 'number' ? raw.notice_days : null,
    counselReview: counsel,
    effectiveDate,
    status,
    requestedByEmail: str(raw.requested_by_email),
    requestedAt,
    approvedByEmail: str(raw.approved_by_email),
    approvedAt: str(raw.approved_at),
    decisionNote: str(raw.decision_note),
    gitCommit: str(raw.git_commit),
  };
}

export function parsePricingChanges(raw: unknown): PricingChangeRow[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(parsePricingChange).filter((r): r is PricingChangeRow => r !== null);
}

export function parsePricingItem(raw: unknown): PricingItemRow | null {
  if (!isRecord(raw)) return null;
  const subjectKind = oneOf(SUBJECT_KINDS, raw.subject_kind);
  const id = str(raw.id);
  const fieldKey = str(raw.field_key);
  const reason = str(raw.reason);
  const createdAt = str(raw.created_at);
  if (!subjectKind || !id || !fieldKey || !reason || !createdAt) return null;
  if (!isScalar(raw.old_value) || !isScalar(raw.new_value)) return null;
  return {
    id,
    subjectKind,
    planId: oneOf(PLAN_IDS, raw.plan_id),
    fieldKey,
    oldValue: raw.old_value,
    newValue: raw.new_value,
    unit: oneOf(ITEM_UNITS, raw.unit),
    currency: str(raw.currency),
    reason,
    stripePriceId: str(raw.stripe_price_id),
    createdByEmail: str(raw.created_by_email),
    createdAt,
  };
}

export function parseChangeDetail(raw: unknown): { change: PricingChangeRow; items: PricingItemRow[] } | null {
  if (!isRecord(raw)) return null;
  const change = parsePricingChange(raw.change);
  if (!change) return null;
  const items = Array.isArray(raw.items) ? raw.items.map(parsePricingItem).filter((i): i is PricingItemRow => i !== null) : [];
  return { change, items };
}

export function parseEntitlementLog(raw: unknown): EntitlementLogRow[] {
  if (!Array.isArray(raw)) return [];
  const out: EntitlementLogRow[] = [];
  for (const r of raw) {
    if (!isRecord(r)) continue;
    const id = str(r.id);
    const accountId = str(r.account_id);
    const fieldKey = str(r.field_key);
    const createdAt = str(r.created_at);
    const actorKind = oneOf(['staff', 'customer', 'service', 'database'] as const, r.actor_kind);
    if (!id || !accountId || !fieldKey || !createdAt || !actorKind) continue;
    out.push({
      id,
      accountId,
      fieldKey,
      oldValue: r.old_value ?? null,
      newValue: r.new_value ?? null,
      actorKind,
      actorEmail: str(r.actor_email),
      reason: str(r.reason),
      pricingChangeRef: str(r.pricing_change_ref),
      createdAt,
    });
  }
  return out;
}

// ---- display -----------------------------------------------------------------------------------

/** Money formatter injected by the UI (the repo's formatCurrency); keeps this module free of Intl/locale code. */
export type MoneyFormatter = (amountMajor: number, currency: string) => string;

/** Renders one side of an item. Prices are stored as integer minor units (cents) and shown as major units. */
export function formatItemValue(value: Scalar, item: Pick<PricingItemRow, 'unit' | 'currency' | 'subjectKind'>, money: MoneyFormatter): string {
  if (value === null) return item.subjectKind === 'plan_limit' || item.subjectKind === 'plan_allowance' ? 'Unlimited / none' : 'None';
  if (item.unit === 'minor_units' && typeof value === 'number' && item.currency) return money(value / 100, item.currency.toUpperCase());
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  const suffix = item.unit === 'minutes' ? ' min' : item.unit === 'days' ? ' days' : '';
  return `${String(value)}${suffix}`;
}

export function formatJsonValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

export function statusLabel(s: ChangeStatus): string {
  return { proposed: 'Awaiting approval', approved: 'Approved', rejected: 'Rejected', effective: 'In effect', withdrawn: 'Withdrawn' }[s];
}

// ---- drafting an item in the form ----------------------------------------------------------------

export interface ItemDraft {
  subjectKind: SubjectKind;
  planId: PlanId | '';
  fieldKey: string;
  /** Raw text from the form. Prices are typed in MAJOR units ("109" or "109.50"); everything else as typed. */
  oldText: string;
  newText: string;
  currency: string;
  reason: string;
  stripePriceId: string;
}

export const emptyDraft = (): ItemDraft => ({
  subjectKind: 'plan_price', planId: '', fieldKey: '', oldText: '', newText: '', currency: 'usd', reason: '', stripePriceId: '',
});

const isPrice = (k: SubjectKind) => k === 'plan_price' || k === 'add_on_price';

/** "109" / "109.50" -> 10900 / 10950. Anything else (3 decimals, negative, text) -> null. Pure integer arithmetic: no float drift. */
export function majorToMinor(text: string): number | null {
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!m) return null;
  const cents = m[2] === undefined ? 0 : Number(m[2].padEnd(2, '0'));
  return Number(m[1]) * 100 + cents;
}

/** A non-price value as typed: "null"/"unlimited"/"none" -> null, numbers, true/false, otherwise text. Empty -> undefined (invalid). */
export function parseLooseScalar(text: string): Scalar | undefined {
  const t = text.trim();
  if (t === '') return undefined;
  const lower = t.toLowerCase();
  if (lower === 'null' || lower === 'unlimited' || lower === 'none') return null;
  if (lower === 'true') return true;
  if (lower === 'false') return false;
  if (/^-?\d+(?:\.\d+)?$/.test(t)) return Number(t);
  return t.slice(0, 200);
}

export type DraftResult = { ok: true; payload: Record<string, unknown> } | { ok: false; error: string };

/** Builds the JSON the RPC expects (p_items element) or says what is wrong, in plain English. */
export function draftToPayload(d: ItemDraft): DraftResult {
  const fieldKey = d.fieldKey.trim();
  if (!/^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/.test(fieldKey)) return { ok: false, error: 'Field name: letters, digits and _ . : - only, starting with a letter (max 64).' };
  const reason = d.reason.trim();
  if (reason.length < 10 || reason.length > 1000) return { ok: false, error: 'Write a reason of 10 to 1000 characters for every line.' };
  const stripe = d.stripePriceId.trim();
  if (stripe !== '' && !/^price_[A-Za-z0-9]{6,64}$/.test(stripe)) return { ok: false, error: 'Stripe price id must look like price_… (or leave it empty).' };

  let oldV: Scalar | undefined;
  let newV: Scalar | undefined;
  let unit: ItemUnit | null = null;
  let currency: string | null = null;
  if (isPrice(d.subjectKind)) {
    const o = majorToMinor(d.oldText);
    const n = majorToMinor(d.newText);
    if (o === null || n === null) return { ok: false, error: 'Prices: a whole amount or up to two decimals, for example 109 or 109.50.' };
    oldV = o;
    newV = n;
    unit = 'minor_units';
    currency = d.currency.trim().toLowerCase();
    if (!/^[a-z]{3}$/.test(currency)) return { ok: false, error: 'Currency must be a 3-letter code, for example usd.' };
  } else {
    oldV = parseLooseScalar(d.oldText);
    newV = parseLooseScalar(d.newText);
    if (oldV === undefined || newV === undefined) return { ok: false, error: 'Fill in both the old and the new value (type "unlimited" for no limit).' };
  }
  if (oldV === newV) return { ok: false, error: 'Old and new value are identical, so this line changes nothing.' };

  const payload: Record<string, unknown> = {
    subject_kind: d.subjectKind,
    plan_id: d.planId === '' ? null : d.planId,
    field_key: fieldKey,
    old: oldV,
    new: newV,
    reason,
  };
  if (unit) payload.unit = unit;
  if (currency) payload.currency = currency;
  if (stripe !== '') payload.stripe_price_id = stripe;
  return { ok: true, payload };
}

// ---- error mapping ------------------------------------------------------------------------------

const ERROR_TEXT: Readonly<Record<string, string>> = {
  forbidden: 'Staff access is required.',
  not_an_approver: 'You are not on the approver list.',
  two_person_rule: 'A second person must approve: you cannot approve a change you requested.',
  items_required: 'List at least one old → new line before approving or proposing.',
  too_many_items: 'A change can hold at most 50 lines.',
  counsel_review_required: 'Counsel review must be recorded as completed first.',
  notice_period_too_short: 'The effective date is inside the notice period.',
  effective_date_in_past: 'The effective date is in the past.',
  note_required: 'A written note is required for this action.',
  not_proposed: 'This change is no longer awaiting approval.',
  not_found: 'Change not found.',
  invalid_item: 'One of the lines is incomplete.',
  pricing_change_items_frozen: 'Lines cannot be added after a decision.',
};

/** Maps a PostgREST / RPC error to a safe sentence. Unknown errors never leak raw database text. */
export function governanceErrorMessage(err: unknown): string {
  const msg = isRecord(err) && typeof err.message === 'string' ? err.message : typeof err === 'string' ? err : '';
  for (const key of Object.keys(ERROR_TEXT)) if (msg.includes(key)) return ERROR_TEXT[key];
  const code = isRecord(err) && typeof err.code === 'string' ? err.code : '';
  if (code === '23514') return 'A value was rejected by a database rule. Check prices, old/new values and field names.';
  if (code === '23505') return 'The same field is listed twice for this plan.';
  return 'Could not complete the action. Try again.';
}

export const isForbidden = (err: unknown): boolean => isRecord(err) && (err.code === '42501' || (typeof err.message === 'string' && err.message.includes('forbidden')));
