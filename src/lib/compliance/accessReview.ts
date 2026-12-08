// Presentation + validation logic for the periodic access review (/staff/access-review, ACC-03). Pure functions only:
// the authoritative rules live in SQL (staff_access_review_* RPCs). Nothing here is an attestation.

export const REVIEW_KINDS = ['staff', 'staff_device', 'staff_api_key', 'team_admin'] as const;
export type ReviewKind = (typeof REVIEW_KINDS)[number];
export type Decision = 'confirmed' | 'revoked';

export interface ReviewItem {
  kind: ReviewKind;
  subject_id: string;
  label: string;
  role: string;
  status: string;
  last_login: string | null;
  can_revoke: boolean;
  is_self: boolean;
  decision: Decision | null;
  decided_at: string | null;
  decided_by_email: string | null;
  note: string | null;
}

export interface ItemsPage {
  total: number;
  limit: number;
  offset: number;
  counts: Partial<Record<ReviewKind, { total: number; decided: number }>>;
  items: ReviewItem[];
}

export type DueState = 'due' | 'overdue' | 'completed';
export interface DueInfo {
  period_year: number;
  period_quarter: number;
  due_at: string;
  state: DueState;
  grace_days: number;
  days_overdue: number;
  reviewed_at: string | null;
}

export interface ReviewRecord {
  period_year: number;
  period_quarter: number;
  reviewer_email: string;
  reviewed_at: string;
  outcome: 'completed' | 'completed_with_exceptions';
  items_confirmed: number;
  items_revoked: number;
  note: string | null;
}

export interface ReviewOverview {
  due: DueInfo;
  current_period: { year: number; quarter: number };
  records: ReviewRecord[];
}

export const NOTE_MAX = 500;
export const REVOKE_NOTE_MIN = 10;

export const quarterLabel = (year: number, quarter: number): string => `Q${quarter} ${year}`;

/** Confirm/Revoke buttons are offered only for an undecided item that is not the reviewer's own access. */
export function canDecide(item: ReviewItem): boolean {
  return item.decision === null && !item.is_self;
}

export function canRevoke(item: ReviewItem): boolean {
  return canDecide(item) && item.can_revoke;
}

export function pendingTotal(counts: ItemsPage['counts']): number {
  return REVIEW_KINDS.reduce((n, k) => n + Math.max(0, (counts[k]?.total ?? 0) - (counts[k]?.decided ?? 0)), 0);
}

export function itemsTotal(counts: ItemsPage['counts']): number {
  return REVIEW_KINDS.reduce((n, k) => n + (counts[k]?.total ?? 0), 0);
}

/** Error keys (i18n suffix under accessReview.errors.*) for a revoke note. Empty array = valid. */
export function validateRevokeNote(note: string): string[] {
  const n = note.trim();
  if (n.length < REVOKE_NOTE_MIN) return ['noteTooShort'];
  if (n.length > NOTE_MAX) return ['noteTooLong'];
  return [];
}

/** Sign-off needs every item decided; exceptions (any revoke) need a note. */
export function validateSignOff(counts: ItemsPage['counts'], revoked: number, note: string): string[] {
  const errors: string[] = [];
  if (itemsTotal(counts) === 0) errors.push('nothingToReview');
  if (pendingTotal(counts) > 0) errors.push('itemsPending');
  const n = note.trim();
  if (n.length > NOTE_MAX) errors.push('noteTooLong');
  if (revoked > 0 && n.length < REVOKE_NOTE_MIN) errors.push('exceptionsNoteRequired');
  return errors;
}

/** Banner tone for the due state; "due" turns urgent only once overdue. */
export function bannerTone(due: DueInfo): 'ok' | 'info' | 'danger' {
  return due.state === 'completed' ? 'ok' : due.state === 'overdue' ? 'danger' : 'info';
}

/** Map a thrown RPC message to an i18n error key. Unknown messages fall back to "generic" (never shown raw). */
export function errorKey(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('step_up_required')) return 'stepUp';
  if (m.includes('cannot_review_own_access')) return 'ownAccess';
  if (m.includes('already_decided')) return 'alreadyDecided';
  if (m.includes('already_signed_off')) return 'alreadySignedOff';
  if (m.includes('last_staff_user')) return 'lastStaff';
  if (m.includes('items_pending')) return 'itemsPending';
  if (m.includes('exceptions_note_required') || m.includes('revocation_note_required')) return 'exceptionsNoteRequired';
  if (m.includes('not_revocable')) return 'notRevocable';
  if (m.includes('not_found')) return 'notFound';
  if (m.includes('forbidden')) return 'forbidden';
  return 'generic';
}

const csvCell = (v: string | null): string => {
  let s = v ?? '';
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection guard
  return `"${s.replace(/"/g, '""')}"`;
};

/** Export of the visible page for the auditor pack. Labels contain e-mail addresses: handle as restricted. */
export function buildReviewCsv(items: ReviewItem[]): string {
  const head = ['kind', 'label', 'role', 'status', 'last_login', 'decision', 'decided_at', 'decided_by', 'note'];
  const rows = items.map((i) => [i.kind, i.label, i.role, i.status, i.last_login, i.decision, i.decided_at, i.decided_by_email, i.note].map(csvCell).join(','));
  return [head.join(','), ...rows].join('\n') + '\n';
}
