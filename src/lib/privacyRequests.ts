// Pure helpers for the staff privacy-request console (/staff/privacy-requests). No network, no React.
// Due dates are PARAMETERS (privacy_response_rules), never constants: this file contains no legal period.
// computeDueAt() is the TypeScript twin of public.privacy_compute_due_at() and must stay in lock-step with it.

export type RequestKind = 'dsar' | 'legal';
export type ClockStart = 'received' | 'verified';
export type SlaState = 'closed' | 'no_deadline' | 'overdue' | 'due_soon' | 'on_track';

export const DAY_MS = 86_400_000;
export const NOTE_MAX = 2000;
export const CLOSE_NOTE_MIN = 10;
export const CLOSE_NOTE_MAX = 1000;
export const REASON_MIN = 15;
export const REASON_MAX = 500;

export interface ResponseRule {
  scope: RequestKind;
  jurisdiction: string;
  responseDays: number | null;
  maxExtensionDays: number;
  clockStartsOn: ClockStart;
  dueSoonDays: number;
  confirmed: boolean;
  sourceNote: string | null;
}

export interface ExecLink {
  id: string;
  status: string;
  at: string | null; // completed_at, else scheduled_for / created_at
}

export interface PrivacyQueueRow {
  kind: RequestKind;
  id: string;
  reference: string;
  requestType: string;
  requester: string;
  requesterDetail: string;
  jurisdiction: string;
  verification: string;
  receivedAt: string;
  dueAt: string | null;
  status: string;
  assigneeId: string | null;
  assigneeEmail: string | null;
  outcome: string | null;
  closedAt: string | null;
  extensionDays: number;
  dueSoonDays: number;
  ruleConfirmed: boolean;
  erasure: ExecLink | null;
  exportJob: ExecLink | null;
}

export interface PrivacyEvent {
  id: string;
  eventType: string;
  actorEmail: string | null;
  body: string | null;
  createdAt: string;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown): string | null => (typeof x === 'string' && x.length > 0 ? x : null);
const validDate = (x: unknown): string | null => (typeof x === 'string' && !Number.isNaN(Date.parse(x)) ? x : null);

function parseExec(x: unknown, atKeys: string[]): ExecLink | null {
  if (!isObj(x) || typeof x.id !== 'string' || typeof x.status !== 'string') return null;
  const at = atKeys.map((k) => validDate(x[k])).find((v) => v !== null) ?? null;
  return { id: x.id, status: x.status, at };
}

export function parseQueueRows(raw: unknown): PrivacyQueueRow[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r): PrivacyQueueRow[] => {
    if (!isObj(r)) return [];
    const kind = r.o_kind;
    if ((kind !== 'dsar' && kind !== 'legal') || typeof r.o_id !== 'string') return [];
    const received = validDate(r.o_received_at);
    if (!received) return [];
    const exec = isObj(r.o_exec) ? r.o_exec : {};
    return [
      {
        kind,
        id: r.o_id,
        reference: str(r.o_reference) ?? r.o_id.slice(0, 8),
        requestType: str(r.o_request_type) ?? 'other',
        requester: str(r.o_requester) ?? '—',
        requesterDetail: str(r.o_requester_detail) ?? '',
        jurisdiction: str(r.o_jurisdiction) ?? '—',
        verification: str(r.o_verification) ?? 'unverified',
        receivedAt: received,
        dueAt: validDate(r.o_due_at),
        status: str(r.o_status) ?? 'open',
        assigneeId: str(r.o_assignee_id),
        assigneeEmail: str(r.o_assignee_email),
        outcome: str(r.o_outcome),
        closedAt: validDate(r.o_closed_at),
        extensionDays: typeof r.o_extension_days === 'number' ? r.o_extension_days : 0,
        dueSoonDays: typeof r.o_due_soon_days === 'number' && r.o_due_soon_days > 0 ? r.o_due_soon_days : 7,
        ruleConfirmed: r.o_rule_confirmed === true,
        erasure: parseExec(exec.erasure, ['completed_at', 'scheduled_for']),
        exportJob: parseExec(exec.export, ['completed_at', 'created_at']),
      },
    ];
  });
}

export function parseRules(raw: unknown): ResponseRule[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r): ResponseRule[] => {
    if (!isObj(r) || (r.scope !== 'dsar' && r.scope !== 'legal') || typeof r.jurisdiction !== 'string') return [];
    return [
      {
        scope: r.scope,
        jurisdiction: r.jurisdiction,
        responseDays: typeof r.response_days === 'number' ? r.response_days : null,
        maxExtensionDays: typeof r.max_extension_days === 'number' ? r.max_extension_days : 0,
        clockStartsOn: r.clock_starts_on === 'received' ? 'received' : 'verified',
        dueSoonDays: typeof r.due_soon_days === 'number' ? r.due_soon_days : 7,
        confirmed: r.confirmed === true,
        sourceNote: str(r.source_note),
      },
    ];
  });
}

export function parseEvents(raw: unknown): PrivacyEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r): PrivacyEvent[] => {
    if (!isObj(r) || typeof r.id !== 'string' || typeof r.event_type !== 'string') return [];
    const at = validDate(r.created_at);
    return at ? [{ id: r.id, eventType: r.event_type, actorEmail: str(r.actor_email), body: str(r.body), createdAt: at }] : [];
  });
}

/** Same fallback as the SQL: the exact jurisdiction, else 'other' (dsar) / 'default' (legal). */
export function resolveRule(rules: ResponseRule[], scope: RequestKind, jurisdiction: string): ResponseRule | null {
  const fallback = scope === 'dsar' ? 'other' : 'default';
  return rules.find((r) => r.scope === scope && r.jurisdiction === jurisdiction) ?? rules.find((r) => r.scope === scope && r.jurisdiction === fallback) ?? null;
}

/**
 * TypeScript twin of privacy_compute_due_at(). UTC calendar-day arithmetic, extension capped by the rule.
 * null = no deadline can be derived (no days configured, or the clock has not started).
 */
export function computeDueAt(rule: ResponseRule | null, receivedAt: Date, verifiedAt: Date | null, extensionDays = 0): Date | null {
  if (!rule || rule.responseDays === null) return null;
  const start = rule.clockStartsOn === 'received' ? receivedAt : verifiedAt;
  if (!start || Number.isNaN(start.getTime())) return null;
  const ext = Math.min(Math.max(Math.trunc(extensionDays) || 0, 0), rule.maxExtensionDays);
  return new Date(start.getTime() + (rule.responseDays + ext) * DAY_MS);
}

/** Strict YYYY-MM-DD: rejects impossible dates such as 2030-02-30 (Date.parse would silently roll them over). */
export function parseIsoDate(v: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) ? d : null;
}

/** legal_requests.due_on is a date: "due on D" means the end of D (UTC), i.e. the start of D+1. Mirrors the SQL view. */
export function legalDueAtFromDate(dueOn: string): Date | null {
  const d = parseIsoDate(dueOn);
  return d ? new Date(d.getTime() + DAY_MS) : null;
}

export interface SlaInfo {
  state: SlaState;
  /** Whole days. overdue: days past the deadline (>=0). due_soon/on_track: days left, rounded up. */
  days: number | null;
}

export function slaOf(row: Pick<PrivacyQueueRow, 'status' | 'dueAt' | 'dueSoonDays' | 'closedAt'>, now: Date): SlaInfo {
  if (row.status === 'completed' || row.status === 'rejected' || row.status === 'cancelled' || row.status === 'closed') return { state: 'closed', days: null };
  if (row.status === 'pending_verification' || !row.dueAt) return { state: 'no_deadline', days: null };
  const delta = Date.parse(row.dueAt) - now.getTime();
  if (delta <= 0) return { state: 'overdue', days: Math.floor(-delta / DAY_MS) };
  const left = Math.ceil(delta / DAY_MS);
  return { state: delta <= row.dueSoonDays * DAY_MS ? 'due_soon' : 'on_track', days: left };
}

export interface SlaSummary {
  overdue: number;
  dueSoon: number;
  onTrack: number;
  noDeadline: number;
  unconfirmedRules: number;
}

export function summarizeSla(rows: PrivacyQueueRow[], now: Date): SlaSummary {
  const s: SlaSummary = { overdue: 0, dueSoon: 0, onTrack: 0, noDeadline: 0, unconfirmedRules: 0 };
  const open = rows.filter((r) => slaOf(r, now).state !== 'closed');
  for (const r of open) {
    const st = slaOf(r, now).state;
    if (st === 'overdue') s.overdue += 1;
    else if (st === 'due_soon') s.dueSoon += 1;
    else if (st === 'on_track') s.onTrack += 1;
    else s.noDeadline += 1;
  }
  s.unconfirmedRules = open.filter((r) => !r.ruleConfirmed).length;
  return s;
}

const SLA_ORDER: Record<SlaState, number> = { overdue: 0, due_soon: 1, on_track: 2, no_deadline: 3, closed: 4 };

/** Most urgent first; ties by earliest deadline, then oldest received. Does not mutate the input. */
export function sortByUrgency(rows: PrivacyQueueRow[], now: Date): PrivacyQueueRow[] {
  return [...rows].sort((a, b) => {
    const d = SLA_ORDER[slaOf(a, now).state] - SLA_ORDER[slaOf(b, now).state];
    if (d !== 0) return d;
    const da = a.dueAt ? Date.parse(a.dueAt) : Infinity;
    const db = b.dueAt ? Date.parse(b.dueAt) : Infinity;
    if (da !== db) return da < db ? -1 : 1;
    return Date.parse(a.receivedAt) - Date.parse(b.receivedAt);
  });
}

// ---- closing --------------------------------------------------------------------------------------------------
export const DSAR_CLOSE_OPTIONS: Record<'completed' | 'rejected' | 'cancelled', readonly string[]> = {
  completed: ['fulfilled', 'partially_fulfilled', 'no_data_found'],
  rejected: ['denied', 'not_applicable'],
  cancelled: ['withdrawn'],
};
export const LEGAL_CLOSE_OUTCOMES = ['complied_in_full', 'complied_in_part', 'objected', 'challenged', 'rejected_invalid', 'no_data_found', 'withdrawn_by_requester'] as const;
export const LEGAL_DISCLOSING_OUTCOMES: readonly string[] = ['complied_in_full', 'complied_in_part'];

export interface CloseInput {
  kind: RequestKind;
  status: string;
  outcome: string;
  note: string;
  counselReviewedOn: string;
  requestType: string;
}

export function validateClose(i: CloseInput): Partial<Record<'status' | 'outcome' | 'note' | 'counselReviewedOn', string>> {
  const e: Partial<Record<'status' | 'outcome' | 'note' | 'counselReviewedOn', string>> = {};
  const note = i.note.trim().length;
  if (note < CLOSE_NOTE_MIN || note > CLOSE_NOTE_MAX) e.note = `Write a note of ${CLOSE_NOTE_MIN} to ${CLOSE_NOTE_MAX} characters.`;
  if (i.kind === 'dsar') {
    const allowed = DSAR_CLOSE_OPTIONS[i.status as keyof typeof DSAR_CLOSE_OPTIONS];
    if (!allowed) e.status = 'Choose how this request ends.';
    else if (!allowed.includes(i.outcome)) e.outcome = 'Choose an outcome that matches the status.';
  } else {
    if (!(LEGAL_CLOSE_OUTCOMES as readonly string[]).includes(i.outcome)) e.outcome = 'Choose an outcome.';
    else if (LEGAL_DISCLOSING_OUTCOMES.includes(i.outcome) && i.requestType !== 'emergency_disclosure' && !parseIsoDate(i.counselReviewedOn)) {
      e.counselReviewedOn = 'Disclosure needs the date counsel reviewed it.';
    }
  }
  return e;
}

export interface LegalForm {
  requestType: string;
  country: string;
  region: string;
  authority: string;
  receivedOn: string;
  dueOn: string;
  scopeSummary: string;
  reference: string;
  nondisclosure: boolean;
}

export const LEGAL_TYPES = ['subpoena', 'court_order', 'search_warrant', 'preservation_request', 'emergency_disclosure', 'regulator_inquiry', 'civil_discovery', 'other'] as const;

export function validateLegalForm(f: LegalForm, today: Date): Partial<Record<keyof LegalForm, string>> {
  const e: Partial<Record<keyof LegalForm, string>> = {};
  if (!(LEGAL_TYPES as readonly string[]).includes(f.requestType)) e.requestType = 'Choose a type.';
  if (!/^[A-Za-z]{2}$/.test(f.country.trim())) e.country = 'Two-letter country code, e.g. US.';
  if (f.authority.trim().length < 1 || f.authority.trim().length > 200) e.authority = 'Enter the court or agency (max 200 characters).';
  if (f.scopeSummary.trim().length < 1 || f.scopeSummary.trim().length > 2000) e.scopeSummary = 'Describe the kind of data requested, not the data (max 2000 characters).';
  if (f.reference.trim().length > 80) e.reference = 'Max 80 characters.';
  if (f.region.trim().length > 80) e.region = 'Max 80 characters.';
  const rec = parseIsoDate(f.receivedOn);
  if (!f.receivedOn) e.receivedOn = 'Enter the date received.';
  else if (!rec || rec.getTime() < Date.UTC(2020, 0, 1)) e.receivedOn = 'Enter a valid date (2020 or later).';
  else if (rec.getTime() > today.getTime() + DAY_MS) e.receivedOn = 'The received date cannot be in the future.';
  if (f.dueOn) {
    if (!parseIsoDate(f.dueOn)) e.dueOn = 'Enter a valid date or leave empty.';
    else if (!e.receivedOn && f.dueOn < f.receivedOn) e.dueOn = 'The due date cannot be before the received date.';
  }
  return e;
}

const RPC_MESSAGES: Record<string, string> = {
  forbidden: 'Staff access is required.',
  aal2_required: 'Verify with your authenticator (two-factor) first, then try again.',
  invalid_kind: 'Unknown request type.',
  assignee_not_staff: 'Only staff can own a request.',
  not_found_or_closed: 'That request is closed or no longer exists. Refresh the queue.',
  note_required: 'The note has the wrong length.',
  invalid_result: 'Choose confirmed or failed.',
  method_required: 'Describe how identity was checked (5 to 200 characters).',
  reason_required: `Write a reason of ${REASON_MIN} to ${REASON_MAX} characters.`,
  invalid_days: 'Enter a whole number of days.',
  no_due_date: 'This request has no due date yet.',
  extension_not_allowed: 'The rule for this jurisdiction does not allow that extension.',
  invalid_status: 'Choose how this request ends.',
  invalid_outcome: 'That outcome does not match the status.',
  verification_incomplete: 'Verify the requester before completing.',
  erasure_not_finished: 'The linked erasure is still running or blocked. Finish or cancel it first.',
  counsel_review_required: 'A disclosing outcome needs the counsel review date.',
  duplicate_reference: 'A request with that reference already exists.',
  invalid_value: 'One of the values is not allowed.',
};

/** Maps an RPC error to a human message. Never echoes raw database text. */
export function mapPrivacyRpcError(err: { message?: string } | null | undefined): string {
  return RPC_MESSAGES[(err?.message ?? '').trim()] ?? 'Could not complete that. Try again.';
}
