/**
 * Vireek <-> customer contract lifecycle: pure logic (no I/O).
 *
 * The register stores what staff enter from the SIGNED document. Nothing here interprets contract text or decides
 * a legal question: dates, notice periods and parties are copied by a person from the PDF.
 * TODO(owner): supply the Vireek contracting entity name(s) and the real notice periods from the signed documents.
 *
 * The term logic (contractState / contractDeadline) mirrors public.vireek_contract_state() and
 * public.vireek_contract_deadline() in supabase/migrations/20290402000000_vireek_contracts.sql.
 */

export const CONTRACT_TYPES = ['msa', 'dpa', 'order_form'] as const;
export const CONTRACT_STATUSES = ['draft', 'active', 'terminated'] as const;
export const OBLIGATION_KINDS = ['sla', 'security', 'data_protection', 'residency', 'renewal', 'other'] as const;
export const CONTRACT_STATES = [
  'inactive', 'no_term_end', 'needs_notice', 'term_stale', 'expired', 'notice_passed', 'notice_soon', 'expiring_soon', 'ok',
] as const;

export type ContractType = (typeof CONTRACT_TYPES)[number];
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];
export type ObligationKind = (typeof OBLIGATION_KINDS)[number];
export type ContractState = (typeof CONTRACT_STATES)[number];

export const BUCKET = 'vireek-contracts';
export const MAX_PDF_BYTES = 25 * 1024 * 1024; // keep equal to the bucket limit in the migration
export const DEFAULT_LEAD_DAYS = 30; // a proposal, not a decision

export const TYPE_LABEL: Record<ContractType, string> = { msa: 'MSA', dpa: 'DPA', order_form: 'Order Form' };
export const STATUS_LABEL: Record<ContractStatus, string> = { draft: 'Draft', active: 'Active', terminated: 'Terminated' };
export const OBLIGATION_LABEL: Record<ObligationKind, string> = {
  sla: 'SLA', security: 'Security', data_protection: 'Data protection', residency: 'Data residency', renewal: 'Renewal', other: 'Other',
};
export const STATE_LABEL: Record<ContractState, string> = {
  inactive: 'Not in force',
  no_term_end: 'No term end recorded',
  needs_notice: 'Notice period missing',
  term_stale: 'Term end passed: update the term',
  expired: 'Expired',
  notice_passed: 'Notice date passed: will auto-renew',
  notice_soon: 'Notice deadline approaching',
  expiring_soon: 'Expiring soon',
  ok: 'OK',
};
/** States a person should look at. 'inactive' and 'ok' are quiet. */
export const ACTIONABLE: ReadonlySet<ContractState> = new Set<ContractState>([
  'no_term_end', 'needs_notice', 'term_stale', 'expired', 'notice_passed', 'notice_soon', 'expiring_soon',
]);

export interface ContractRow {
  id: string;
  contract_type: ContractType;
  title: string;
  customer_name: string;
  customer_account_id: string | null;
  vireek_party: string | null;
  parent_contract_id: string | null;
  status: ContractStatus;
  effective_on: string | null;
  term_end_on: string | null;
  auto_renew: boolean;
  renewal_term_months: number | null;
  notice_days: number | null;
  reminder_lead_days: number;
  terminated_on: string | null;
  owner: string | null;
  notes: string | null;
  updated_at: string;
  latest_version_no: number | null;
  latest_signed_on: string | null;
  version_count: number;
  link_count: number;
}

export interface VersionRow {
  id: string;
  contract_id: string;
  version_no: number;
  version_label: string | null;
  change_note: string | null;
  signed_on: string;
  storage_path: string;
  file_name: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
}

export interface LinkRow {
  id: string;
  contract_id: string;
  commitment_ref: string;
  commitment_label: string;
  obligation_kind: ObligationKind;
  source_clause: string | null;
  notes: string | null;
  created_at: string;
}

// ---------- dates (UTC, whole days) ----------

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function dayNumber(iso: string): number | null {
  if (!DATE_RE.test(iso)) return null;
  const t = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(t)) return null;
  // Reject rollovers such as 2027-02-31.
  return new Date(t).toISOString().slice(0, 10) === iso ? Math.round(t / DAY_MS) : null;
}

export function isIsoDate(v: string): boolean {
  return dayNumber(v) !== null;
}

export function daysBetween(fromIso: string, toIso: string): number | null {
  const a = dayNumber(fromIso);
  const b = dayNumber(toIso);
  return a === null || b === null ? null : b - a;
}

export function addDays(iso: string, days: number): string | null {
  const n = dayNumber(iso);
  return n === null ? null : new Date((n + days) * DAY_MS).toISOString().slice(0, 10);
}

// ---------- term logic (mirrors the SQL functions) ----------

type TermFields = Pick<ContractRow, 'status' | 'auto_renew' | 'term_end_on' | 'notice_days' | 'reminder_lead_days'>;

/** Date by which staff must act: the non-renewal notice date for an auto-renewing agreement, otherwise the term end. */
export function contractDeadline(r: Pick<TermFields, 'status' | 'auto_renew' | 'term_end_on' | 'notice_days'>): string | null {
  if (r.status !== 'active' || !r.term_end_on) return null;
  if (r.auto_renew) return r.notice_days === null ? null : addDays(r.term_end_on, -r.notice_days);
  return r.term_end_on;
}

export function contractState(r: TermFields, today: string): ContractState {
  if (r.status !== 'active') return 'inactive';
  if (!r.term_end_on) return 'no_term_end';
  if (r.auto_renew && r.notice_days === null) return 'needs_notice';
  const deadline = contractDeadline(r);
  if (deadline === null) return 'no_term_end';
  const left = daysBetween(today, deadline);
  if (left === null) return 'no_term_end';
  if (left < 0) {
    if (!r.auto_renew) return 'expired';
    return (daysBetween(today, r.term_end_on) ?? -1) >= 0 ? 'notice_passed' : 'term_stale';
  }
  if (left <= Math.max(r.reminder_lead_days, 0)) return r.auto_renew ? 'notice_soon' : 'expiring_soon';
  return 'ok';
}

export interface Reminder {
  state: ContractState;
  actionable: boolean;
  deadline: string | null;
  daysLeft: number | null;
}

export function reminderFor(r: TermFields, today: string): Reminder {
  const state = contractState(r, today);
  const deadline = contractDeadline(r);
  return { state, actionable: ACTIONABLE.has(state), deadline, daysLeft: deadline ? daysBetween(today, deadline) : null };
}

const URGENCY: Record<ContractState, number> = {
  expired: 0, term_stale: 1, notice_passed: 2, notice_soon: 3, expiring_soon: 4, needs_notice: 5, no_term_end: 6, ok: 7, inactive: 8,
};

/** Most urgent first; ties by earliest deadline, then title. Does not mutate the input. */
export function sortByUrgency(rows: readonly ContractRow[], today: string): ContractRow[] {
  const key = (r: ContractRow) => ({ rank: URGENCY[contractState(r, today)], deadline: contractDeadline(r) ?? '9999-12-31' });
  return [...rows].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    return ka.rank - kb.rank || ka.deadline.localeCompare(kb.deadline) || a.title.localeCompare(b.title);
  });
}

export interface Summary {
  total: number;
  actionable: number;
  byState: Record<ContractState, number>;
}

export function summarize(rows: readonly ContractRow[], today: string): Summary {
  const byState = Object.fromEntries(CONTRACT_STATES.map((s) => [s, 0])) as Record<ContractState, number>;
  for (const r of rows) byState[contractState(r, today)] += 1;
  const actionable = CONTRACT_STATES.filter((s) => ACTIONABLE.has(s)).reduce((n, s) => n + byState[s], 0);
  return { total: rows.length, actionable, byState };
}

// ---------- contract form ----------

export interface ContractDraft {
  id: string | null; // null = new
  contract_type: ContractType;
  title: string;
  customer_name: string;
  customer_account_id: string;
  vireek_party: string;
  parent_contract_id: string;
  status: ContractStatus;
  effective_on: string;
  term_end_on: string;
  auto_renew: boolean;
  renewal_term_months: string;
  notice_days: string;
  reminder_lead_days: string;
  terminated_on: string;
  owner: string;
  notes: string;
}

export type DraftErrorCode =
  | 'title_required' | 'title_long' | 'customer_required' | 'customer_long' | 'party_long' | 'account_uuid' | 'parent_not_allowed'
  | 'date_invalid' | 'term_before_start' | 'active_needs_start' | 'renew_needs_months' | 'months_range' | 'notice_range'
  | 'lead_range' | 'terminated_needs_date' | 'terminated_date_only' | 'owner_long' | 'notes_long';
export type DraftErrors = Partial<Record<keyof ContractDraft, DraftErrorCode>>;

export const DRAFT_MESSAGES: Record<DraftErrorCode, string> = {
  title_required: 'Enter a title.',
  title_long: 'Keep the title under 200 characters.',
  customer_required: 'Enter the customer name as the signed document writes it.',
  customer_long: 'Keep the customer name under 200 characters.',
  party_long: 'Keep this under 200 characters.',
  account_uuid: 'Enter a valid account id (UUID) or leave it empty.',
  parent_not_allowed: 'Only a DPA or an Order Form can belong to an MSA.',
  date_invalid: 'Enter a valid date.',
  term_before_start: 'The term end cannot be before the effective date.',
  active_needs_start: 'An active contract needs an effective date.',
  renew_needs_months: 'Auto-renew needs the renewal term in months.',
  months_range: 'Enter a whole number from 1 to 120.',
  notice_range: 'Enter a whole number from 0 to 365.',
  lead_range: 'Enter a whole number from 1 to 365.',
  terminated_needs_date: 'A terminated contract needs a termination date.',
  terminated_date_only: 'Only a terminated contract has a termination date.',
  owner_long: 'Keep this under 120 characters.',
  notes_long: 'Keep the notes under 2000 characters.',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string): boolean => UUID_RE.test(v);

export function emptyDraft(type: ContractType = 'msa'): ContractDraft {
  return {
    id: null, contract_type: type, title: '', customer_name: '', customer_account_id: '', vireek_party: '', parent_contract_id: '',
    status: 'draft', effective_on: '', term_end_on: '', auto_renew: false, renewal_term_months: '', notice_days: '',
    reminder_lead_days: String(DEFAULT_LEAD_DAYS), terminated_on: '', owner: '', notes: '',
  };
}

export function toDraft(r: ContractRow): ContractDraft {
  return {
    id: r.id, contract_type: r.contract_type, title: r.title, customer_name: r.customer_name,
    customer_account_id: r.customer_account_id ?? '', vireek_party: r.vireek_party ?? '', parent_contract_id: r.parent_contract_id ?? '',
    status: r.status, effective_on: r.effective_on ?? '', term_end_on: r.term_end_on ?? '', auto_renew: r.auto_renew,
    renewal_term_months: r.renewal_term_months === null ? '' : String(r.renewal_term_months),
    notice_days: r.notice_days === null ? '' : String(r.notice_days), reminder_lead_days: String(r.reminder_lead_days),
    terminated_on: r.terminated_on ?? '', owner: r.owner ?? '', notes: r.notes ?? '',
  };
}

function wholeNumber(v: string, min: number, max: number): number | null {
  const t = v.trim();
  if (!/^\d{1,4}$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}

/** Mirrors the database constraints, so a bad save is stopped before any request is sent. */
export function validateDraft(d: ContractDraft): DraftErrors {
  const e: DraftErrors = {};
  const title = d.title.trim();
  if (!title) e.title = 'title_required';
  else if (title.length > 200) e.title = 'title_long';
  const customer = d.customer_name.trim();
  if (!customer) e.customer_name = 'customer_required';
  else if (customer.length > 200) e.customer_name = 'customer_long';
  if (d.vireek_party.trim().length > 200) e.vireek_party = 'party_long';
  if (d.customer_account_id.trim() && !isUuid(d.customer_account_id.trim())) e.customer_account_id = 'account_uuid';
  if (d.parent_contract_id && d.contract_type === 'msa') e.parent_contract_id = 'parent_not_allowed';

  for (const k of ['effective_on', 'term_end_on', 'terminated_on'] as const) {
    if (d[k] && !isIsoDate(d[k])) e[k] = 'date_invalid';
  }
  if (!e.effective_on && !e.term_end_on && d.effective_on && d.term_end_on && d.term_end_on < d.effective_on) e.term_end_on = 'term_before_start';
  if (d.status === 'active' && !d.effective_on) e.effective_on = 'active_needs_start';

  if (d.renewal_term_months.trim() && wholeNumber(d.renewal_term_months, 1, 120) === null) e.renewal_term_months = 'months_range';
  else if (d.auto_renew && !d.renewal_term_months.trim()) e.renewal_term_months = 'renew_needs_months';
  if (d.notice_days.trim() && wholeNumber(d.notice_days, 0, 365) === null) e.notice_days = 'notice_range';
  if (wholeNumber(d.reminder_lead_days, 1, 365) === null) e.reminder_lead_days = 'lead_range';

  if (d.status === 'terminated' && !d.terminated_on && !e.terminated_on) e.terminated_on = 'terminated_needs_date';
  if (d.status !== 'terminated' && d.terminated_on) e.terminated_on = 'terminated_date_only';
  if (d.owner.trim().length > 120) e.owner = 'owner_long';
  if (d.notes.trim().length > 2000) e.notes = 'notes_long';
  return e;
}

const orNull = (v: string): string | null => (v.trim() ? v.trim() : null);
const intOrNull = (v: string): number | null => (v.trim() ? Number(v.trim()) : null);

/** Database payload. contract_type is only sent on create: the database treats it as immutable. */
export function draftToPayload(d: ContractDraft): Record<string, string | number | boolean | null> {
  const base = {
    title: d.title.trim(),
    customer_name: d.customer_name.trim(),
    customer_account_id: orNull(d.customer_account_id),
    vireek_party: orNull(d.vireek_party),
    parent_contract_id: orNull(d.parent_contract_id),
    status: d.status,
    effective_on: orNull(d.effective_on),
    term_end_on: orNull(d.term_end_on),
    auto_renew: d.auto_renew,
    renewal_term_months: intOrNull(d.renewal_term_months),
    notice_days: intOrNull(d.notice_days),
    reminder_lead_days: Number(d.reminder_lead_days.trim()),
    terminated_on: d.status === 'terminated' ? orNull(d.terminated_on) : null,
    owner: orNull(d.owner),
    notes: orNull(d.notes),
  };
  return d.id === null ? { contract_type: d.contract_type, ...base } : base;
}

// ---------- signed PDF upload ----------

export interface UploadMeta {
  name: string;
  size: number;
  type: string;
}
export type UploadErrorCode = 'empty' | 'too_large' | 'not_pdf' | 'bad_header' | 'signed_on_required' | 'signed_on_invalid' | 'signed_on_future';
export const UPLOAD_MESSAGES: Record<UploadErrorCode, string> = {
  empty: 'This file is empty.',
  too_large: 'The PDF is larger than 25 MB.',
  not_pdf: 'Only PDF files can be uploaded.',
  bad_header: 'This file does not look like a PDF.',
  signed_on_required: 'Enter the date the agreement was signed.',
  signed_on_invalid: 'Enter a valid signing date.',
  signed_on_future: 'The signing date cannot be in the future.',
};

/** True when the bytes start with the PDF signature "%PDF-". */
export function hasPdfHeader(bytes: Uint8Array): boolean {
  return bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
}

export function validateUpload(meta: UploadMeta, head: Uint8Array, signedOn: string, today: string): UploadErrorCode | null {
  if (meta.size <= 0) return 'empty';
  if (meta.size > MAX_PDF_BYTES) return 'too_large';
  if (meta.type !== 'application/pdf' && !meta.name.toLowerCase().endsWith('.pdf')) return 'not_pdf';
  if (!hasPdfHeader(head)) return 'bad_header';
  if (!signedOn.trim()) return 'signed_on_required';
  if (!isIsoDate(signedOn)) return 'signed_on_invalid';
  if (signedOn > today) return 'signed_on_future';
  return null;
}

/** Storage object name: <contract id>/<new uuid>.pdf. The caller supplies the random id (crypto.randomUUID()). */
export function buildStoragePath(contractId: string, objectId: string): string {
  if (!isUuid(contractId) || !isUuid(objectId)) throw new Error('Invalid id for storage path');
  return `${contractId.toLowerCase()}/${objectId.toLowerCase()}.pdf`;
}

/** Keeps a display name only: strips path parts and control characters, caps the length. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200);
  return cleaned || 'contract.pdf';
}

export function bytesToHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// ---------- commitment link form ----------

export interface LinkDraft {
  commitment_ref: string;
  commitment_label: string;
  obligation_kind: ObligationKind;
  source_clause: string;
  notes: string;
}
export type LinkErrorCode = 'ref_required' | 'ref_long' | 'label_required' | 'label_long' | 'clause_long' | 'notes_long';
export type LinkErrors = Partial<Record<keyof LinkDraft, LinkErrorCode>>;
export const LINK_MESSAGES: Record<LinkErrorCode, string> = {
  ref_required: 'Enter the commitment id from the commitments register.',
  ref_long: 'Keep the id under 120 characters.',
  label_required: 'Enter a short description of the commitment.',
  label_long: 'Keep the description under 200 characters.',
  clause_long: 'Keep the clause reference under 200 characters.',
  notes_long: 'Keep the notes under 1000 characters.',
};

export const emptyLinkDraft = (): LinkDraft => ({ commitment_ref: '', commitment_label: '', obligation_kind: 'other', source_clause: '', notes: '' });

export function validateLinkDraft(d: LinkDraft): LinkErrors {
  const e: LinkErrors = {};
  const ref = d.commitment_ref.trim();
  if (!ref) e.commitment_ref = 'ref_required';
  else if (ref.length > 120) e.commitment_ref = 'ref_long';
  const label = d.commitment_label.trim();
  if (!label) e.commitment_label = 'label_required';
  else if (label.length > 200) e.commitment_label = 'label_long';
  if (d.source_clause.trim().length > 200) e.source_clause = 'clause_long';
  if (d.notes.trim().length > 1000) e.notes = 'notes_long';
  return e;
}
