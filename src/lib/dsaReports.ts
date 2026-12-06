// Pure logic for DSA notice-and-action (Art. 16-17). No React, no Supabase: safe to unit-test.
// Server rules live in supabase/migrations/20290312000100_dsa_notice_and_action.sql; this mirrors them for instant feedback only.

export const REPORT_REASONS = [
  'child_sexual_abuse', 'terrorist_content', 'hate_or_discrimination', 'fraud_or_scam', 'intellectual_property',
  'privacy_violation', 'defamation', 'consumer_protection', 'violates_terms', 'other_illegal',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export type TargetType = 'community_thread' | 'community_reply' | 'talent_posting';

export const LIMITS = { explanationMin: 20, explanationMax: 3000, nameMin: 2, nameMax: 120, emailMax: 200, urlMax: 2000 } as const;

export interface ReportInput {
  reason: ReportReason | '';
  explanation: string;
  name: string;
  email: string;
  bonaFide: boolean;
}
export type ReportErrors = Partial<Record<'reason' | 'explanation' | 'name' | 'email' | 'bonaFide', string>>;

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Name and e-mail are optional only for the child-sexual-abuse category (Art. 16(2)(c)). */
export function identityRequired(reason: ReportReason | ''): boolean {
  return reason !== 'child_sexual_abuse';
}

export function validateReport(i: ReportInput): ReportErrors {
  const e: ReportErrors = {};
  if (!i.reason || !(REPORT_REASONS as readonly string[]).includes(i.reason)) e.reason = 'reason';
  const len = i.explanation.trim().length;
  if (len < LIMITS.explanationMin || len > LIMITS.explanationMax) e.explanation = 'explanation';
  if (identityRequired(i.reason)) {
    const n = i.name.trim().length;
    if (n < LIMITS.nameMin || n > LIMITS.nameMax) e.name = 'name';
    if (!EMAIL.test(i.email.trim()) || i.email.trim().length > LIMITS.emailMax) e.email = 'email';
  } else if (i.email.trim() && !EMAIL.test(i.email.trim())) {
    e.email = 'email';
  }
  if (!i.bonaFide) e.bonaFide = 'bonaFide';
  return e;
}
export const hasErrors = (e: ReportErrors): boolean => Object.keys(e).length > 0;

/** Exact location of the content (Art. 16(2)(b)). Full https URL when available, otherwise the absolute path. */
export function contentUrl(origin: string, path: string): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  const clean = p.split(/[\s]/)[0].slice(0, LIMITS.urlMax);
  return /^https:\/\/[^\s/]+$/.test(origin) ? `${origin}${clean}`.slice(0, LIMITS.urlMax) : clean;
}

export type ReportErrorKind =
  | 'bona_fide_required' | 'invalid_reason' | 'invalid_explanation' | 'invalid_url' | 'name_required' | 'email_required'
  | 'invalid_target' | 'rate_limited' | 'not_allowed' | 'conflict' | 'already_decided' | 'claimed_by_other'
  | 'invalid_decision' | 'invalid_ground' | 'invalid_note' | 'not_found' | 'generic';

const KINDS: readonly ReportErrorKind[] = [
  'bona_fide_required', 'invalid_reason', 'invalid_explanation', 'invalid_url', 'name_required', 'email_required', 'invalid_target',
  'rate_limited', 'not_allowed', 'conflict', 'already_decided', 'claimed_by_other', 'invalid_decision', 'invalid_ground', 'invalid_note', 'not_found',
];

/** Maps a database error ("dsa:<kind>") to a UI error key. Unknown errors become "generic" (never leak SQL text). */
export function classifyError(error: { message?: string } | null | undefined): ReportErrorKind {
  const m = /dsa:([a-z_]+)/.exec(error?.message ?? '');
  const k = m?.[1] as ReportErrorKind | undefined;
  return k && KINDS.includes(k) ? k : 'generic';
}

export interface SubmitResult { reference: string; received_at: string; duplicate: boolean }
export function parseSubmitResult(data: unknown): SubmitResult | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (typeof d.reference !== 'string' || !/^DSA-[A-Z0-9]{12}$/.test(d.reference)) return null;
  return { reference: d.reference, received_at: String(d.received_at ?? ''), duplicate: d.duplicate === true };
}

// ---- staff queue ----
export type ReportStatus = 'open' | 'under_review' | 'actioned' | 'no_action';
export type Decision = 'remove' | 'no_action';
export type Ground = 'illegal_content' | 'terms';
export const NOTE_LIMITS = { min: 10, max: 2000 } as const;

export interface StaffRow { id: string; reference: string; target_type: TargetType; reason_code: ReportReason; status: ReportStatus; assigned_to: string | null; received_at: string }
export interface StaffDetail extends StaffRow {
  target_ref: string; content_url: string; explanation: string; reporter_name: string | null; reporter_email: string | null;
  content: string | null; content_unchanged: boolean; decision: Decision | null; decision_reason_code: string | null; decision_note: string | null;
  decided_at: string | null; conflict: boolean;
}

const STATUSES: readonly string[] = ['open', 'under_review', 'actioned', 'no_action'];
export function parseStaffList(data: unknown): StaffRow[] {
  if (!Array.isArray(data)) return [];
  return data.filter((r): r is StaffRow => !!r && typeof r === 'object' && typeof (r as StaffRow).id === 'string'
    && typeof (r as StaffRow).reference === 'string' && STATUSES.includes((r as StaffRow).status));
}
export function parseStaffDetail(data: unknown): StaffDetail | null {
  const rows = parseStaffList([data]);
  return rows.length === 1 ? (data as StaffDetail) : null;
}

export function validateDecision(decision: Decision | '', ground: Ground | '', reason: string, note: string): Partial<Record<'decision' | 'ground' | 'reason' | 'note', true>> {
  const e: Partial<Record<'decision' | 'ground' | 'reason' | 'note', true>> = {};
  if (decision !== 'remove' && decision !== 'no_action') e.decision = true;
  if (ground !== 'illegal_content' && ground !== 'terms') e.ground = true;
  if (!(REPORT_REASONS as readonly string[]).includes(reason)) e.reason = true;
  const n = note.trim().length;
  if (n < NOTE_LIMITS.min || n > NOTE_LIMITS.max) e.note = true;
  return e;
}
