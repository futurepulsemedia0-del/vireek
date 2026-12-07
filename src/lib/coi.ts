/**
 * Conflict-of-interest declarations (staff). Pure logic and types only; I/O lives in coiApi.ts.
 * Mirrors supabase/migrations/20290312000101_coi_declarations.sql — keep the constants in sync with it.
 */

export const COI_INTEREST_TYPES = [
  'financial_stake',
  'outside_employment',
  'board_or_advisory_role',
  'family_or_close_relationship',
  'vendor_or_customer_tie',
  'gift_or_hospitality',
  'other',
] as const;
export type CoiInterestType = (typeof COI_INTEREST_TYPES)[number];

export const COI_STATUSES = ['pending_review', 'cleared', 'mitigation_required', 'mitigated', 'withdrawn'] as const;
export type CoiStatus = (typeof COI_STATUSES)[number];
export type CoiReviewStatus = Extract<CoiStatus, 'cleared' | 'mitigation_required' | 'mitigated'>;

export type CoiKind = 'interest' | 'annual_attestation';

/** Same windows as coi_my_status() and coi_send_due_reminders() in SQL. */
export const COI_VALID_DAYS = 365;
export const COI_DUE_SOON_AFTER_DAYS = 335;

export const COI_LIMITS = { counterpartyMin: 2, counterpartyMax: 200, descriptionMin: 10, descriptionMax: 2000, noteMax: 1000 } as const;

export interface CoiDeclaration {
  id: string;
  declarantId: string;
  kind: CoiKind;
  interestType: CoiInterestType | null;
  counterparty: string | null;
  description: string | null;
  declaredOn: string; // YYYY-MM-DD
  status: CoiStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  selfReviewed: boolean;
  withdrawnAt: string | null;
}

export type CoiAttestationState = 'never' | 'current' | 'due_soon' | 'overdue';
export interface CoiMyStatus {
  lastAttestedOn: string | null;
  dueOn: string | null;
  state: CoiAttestationState;
}

export interface CoiDraft {
  interestType: string;
  counterparty: string;
  description: string;
}
export type CoiDraftError = 'interestType' | 'counterparty' | 'description';

export function validateDraft(d: CoiDraft): CoiDraftError[] {
  const errors: CoiDraftError[] = [];
  if (!(COI_INTEREST_TYPES as readonly string[]).includes(d.interestType)) errors.push('interestType');
  const c = d.counterparty.trim().length;
  if (c < COI_LIMITS.counterpartyMin || c > COI_LIMITS.counterpartyMax) errors.push('counterparty');
  const n = d.description.trim().length;
  if (n < COI_LIMITS.descriptionMin || n > COI_LIMITS.descriptionMax) errors.push('description');
  return errors;
}

const DAY_MS = 86_400_000;
const toUtcDay = (iso: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(t) ? null : t;
};

/** Client-side mirror of coi_my_status(); `today` is a YYYY-MM-DD UTC day. */
export function attestationState(lastAttestedOn: string | null, today: string): CoiAttestationState {
  if (!lastAttestedOn) return 'never';
  const last = toUtcDay(lastAttestedOn);
  const now = toUtcDay(today);
  if (last === null || now === null) return 'never';
  const age = Math.floor((now - last) / DAY_MS);
  if (age > COI_VALID_DAYS) return 'overdue';
  if (age >= COI_DUE_SOON_AFTER_DAYS) return 'due_soon';
  return 'current';
}

/** Moves the database accepts for a reviewer (see coi_review_declaration). */
export function allowedReviewStatuses(from: CoiStatus): CoiReviewStatus[] {
  if (from === 'pending_review') return ['cleared', 'mitigation_required', 'mitigated'];
  if (from === 'mitigation_required') return ['mitigated', 'cleared'];
  return [];
}

export const reviewNeedsNote = (to: CoiReviewStatus): boolean => to !== 'cleared';

const isStr = (v: unknown): v is string => typeof v === 'string';
const strOrNull = (v: unknown): string | null => (isStr(v) ? v : null);

/** Defensive row parser: returns null for anything that is not a valid declaration row. */
export function parseDeclaration(row: unknown): CoiDeclaration | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  if (!isStr(r.id) || !isStr(r.declarant_id) || !isStr(r.declared_on)) return null;
  if (r.kind !== 'interest' && r.kind !== 'annual_attestation') return null;
  if (!isStr(r.status) || !(COI_STATUSES as readonly string[]).includes(r.status)) return null;
  const it = strOrNull(r.interest_type);
  return {
    id: r.id,
    declarantId: r.declarant_id,
    kind: r.kind,
    interestType: it && (COI_INTEREST_TYPES as readonly string[]).includes(it) ? (it as CoiInterestType) : null,
    counterparty: strOrNull(r.counterparty),
    description: strOrNull(r.description),
    declaredOn: r.declared_on,
    status: r.status as CoiStatus,
    reviewedBy: strOrNull(r.reviewed_by),
    reviewedAt: strOrNull(r.reviewed_at),
    reviewNote: strOrNull(r.review_note),
    selfReviewed: r.self_reviewed === true,
    withdrawnAt: strOrNull(r.withdrawn_at),
  };
}

export function parseMyStatus(row: unknown): CoiMyStatus {
  const r = (Array.isArray(row) ? row[0] : row) as Record<string, unknown> | null | undefined;
  const state = r?.state;
  return {
    lastAttestedOn: strOrNull(r?.last_attested_on),
    dueOn: strOrNull(r?.due_on),
    state: state === 'current' || state === 'due_soon' || state === 'overdue' ? state : 'never',
  };
}

/** Open items first (what a reviewer must act on), then newest. */
export function sortForReview(list: CoiDeclaration[]): CoiDeclaration[] {
  const open = (s: CoiStatus) => (s === 'pending_review' ? 0 : s === 'mitigation_required' ? 1 : 2);
  return [...list].sort((a, b) => open(a.status) - open(b.status) || b.declaredOn.localeCompare(a.declaredOn));
}
