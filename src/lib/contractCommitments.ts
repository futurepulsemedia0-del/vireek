/**
 * Contract-commitments register: pure logic (no I/O).
 *
 * One row per customer contract with the commitments Vireek made (SLA, DPA version, residency region) and the dates
 * that drive renewals. It records what staff enter or import; nothing here knows or guesses a customer's terms.
 * Not the call-promise `commitments` table (src/lib/commitments.ts).
 *
 * Field list and limits mirror supabase/migrations/20290401000001_contract_commitments_register.sql and
 * docs/registers/commitments.schema.json (contractCommitments.test.ts fails if they drift apart).
 * TODO(owner): SLA tiers, DPA version labels and residency regions are free text until you supply the real lists.
 */
import { parseCsv } from '@/lib/csvPreview';
import { toCsv } from '@/lib/cashConversion/csv';
import { stripBom } from '@/lib/registerCsv';

export const COMMITMENT_STATUSES = ['active', 'expired', 'terminated'] as const;
export type CommitmentStatus = (typeof COMMITMENT_STATUSES)[number];
export const COMMITMENT_STATUS_LABEL: Record<CommitmentStatus, string> = { active: 'Active', expired: 'Expired', terminated: 'Terminated' };

/** Days before the renewal date at which staff are alerted (largest first). Matches the SQL job. */
export const RENEWAL_ALERT_DAYS = [90, 60, 30] as const;
export type RenewalAlertDays = (typeof RENEWAL_ALERT_DAYS)[number];

export const MAX_IMPORT_ROWS = 500;
export const MAX_IMPORT_BYTES = 1_000_000;

/** Column limits (characters / days). Same numbers as the table's CHECK constraints. */
export const LIMITS = {
  customer_name: { min: 2, max: 160 },
  contract_ref: { max: 200 },
  sla_summary: { max: 500 },
  dpa_version: { max: 80 },
  residency_region: { max: 60 },
  notes: { max: 2000 },
  notice_period_days: { min: 0, max: 730 },
} as const;

/** Suggested regions from docs/compliance/adr-0001-data-residency.md. Suggestions only: the column is free text. */
export const REGION_SUGGESTIONS = ['US', 'EU', 'UK', 'CA', 'AU'] as const;

export interface CommitmentRow {
  id: string;
  customer_name: string;
  contract_ref: string | null;
  sla_summary: string | null;
  dpa_version: string | null;
  residency_region: string | null;
  renewal_date: string | null;
  notice_period_days: number | null;
  auto_renews: boolean;
  status: CommitmentStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
  updated_by: string | null;
}

// ------------------------------------------------------------------ dates (UTC, day precision)
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/** Whole days since 1970-01-01 for a strict YYYY-MM-DD, or null (rejects 2027-02-30). */
export function dayNumber(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = DATE_RE.exec(s);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return Math.round(t / DAY_MS);
}
export const todayUtc = (now: Date = new Date()): string => now.toISOString().slice(0, 10);
const fromDayNumber = (n: number): string => new Date(n * DAY_MS).toISOString().slice(0, 10);

/** Whole days from `today` to `date` (negative once `date` has passed), or null if either is invalid. */
export function daysUntil(date: string | null | undefined, today: string): number | null {
  const a = dayNumber(date);
  const b = dayNumber(today);
  return a === null || b === null ? null : a - b;
}

/** Last day on which notice can be given: renewal date minus the notice period. Null if either is missing/invalid. */
export function noticeDeadline(renewalDate: string | null, noticePeriodDays: number | null): string | null {
  const n = dayNumber(renewalDate);
  if (n === null || noticePeriodDays === null || !Number.isInteger(noticePeriodDays) || noticePeriodDays < 0) return null;
  return fromDayNumber(n - noticePeriodDays);
}

/**
 * Which alert tier applies for `daysLeft` days before renewal: the smallest of 30/60/90 that still covers it.
 * Null when the renewal is more than 90 days away or already in the past. Same rule as the SQL job.
 */
export function renewalAlertTier(daysLeft: number | null): RenewalAlertDays | null {
  if (daysLeft === null || !Number.isInteger(daysLeft) || daysLeft < 0 || daysLeft > 90) return null;
  if (daysLeft <= 30) return 30;
  if (daysLeft <= 60) return 60;
  return 90;
}

// ------------------------------------------------------------------ attention
export type AttentionLevel = 'lapsed' | 'notice_passed' | 'renews_30' | 'renews_60' | 'renews_90' | 'ok' | 'no_date' | 'inactive';

export const ATTENTION_RANK: Record<AttentionLevel, number> = {
  lapsed: 0, notice_passed: 1, renews_30: 2, renews_60: 3, renews_90: 4, no_date: 5, ok: 6, inactive: 7,
};
export const ATTENTION_LABEL: Record<AttentionLevel, string> = {
  lapsed: 'Renewal date passed',
  notice_passed: 'Notice deadline passed',
  renews_30: 'Renews within 30 days',
  renews_60: 'Renews within 60 days',
  renews_90: 'Renews within 90 days',
  no_date: 'No renewal date',
  ok: 'On track',
  inactive: 'Not active',
};
/** Levels that need someone to look at them. */
export const NEEDS_ACTION: ReadonlySet<AttentionLevel> = new Set<AttentionLevel>(['lapsed', 'notice_passed', 'renews_30', 'renews_60', 'renews_90']);

export interface Attention { level: AttentionLevel; daysLeft: number | null; noticeBy: string | null }

export function attentionFor(
  r: Pick<CommitmentRow, 'status' | 'renewal_date' | 'notice_period_days'>,
  today: string,
): Attention {
  const noticeBy = noticeDeadline(r.renewal_date, r.notice_period_days);
  if (r.status !== 'active') return { level: 'inactive', daysLeft: null, noticeBy };
  const daysLeft = daysUntil(r.renewal_date, today);
  if (daysLeft === null) return { level: 'no_date', daysLeft: null, noticeBy };
  if (daysLeft < 0) return { level: 'lapsed', daysLeft, noticeBy };
  const noticeLeft = daysUntil(noticeBy, today);
  // A notice deadline that has gone by matters most while the contract is still ahead of us.
  if (noticeLeft !== null && noticeLeft < 0) return { level: 'notice_passed', daysLeft, noticeBy };
  const tier = renewalAlertTier(daysLeft);
  if (tier === 30) return { level: 'renews_30', daysLeft, noticeBy };
  if (tier === 60) return { level: 'renews_60', daysLeft, noticeBy };
  if (tier === 90) return { level: 'renews_90', daysLeft, noticeBy };
  return { level: 'ok', daysLeft, noticeBy };
}

/** Most urgent first; ties by nearest renewal date, then customer name. Does not mutate the input. */
export function sortByAttention<T extends CommitmentRow>(rows: readonly T[], today: string): T[] {
  return rows
    .map((r) => ({ r, a: attentionFor(r, today) }))
    .sort((x, y) =>
      ATTENTION_RANK[x.a.level] - ATTENTION_RANK[y.a.level]
      || (dayNumber(x.r.renewal_date) ?? Number.MAX_SAFE_INTEGER) - (dayNumber(y.r.renewal_date) ?? Number.MAX_SAFE_INTEGER)
      || x.r.customer_name.localeCompare(y.r.customer_name))
    .map((x) => x.r);
}

export function countNeedingAction(rows: readonly CommitmentRow[], today: string): number {
  return rows.filter((r) => NEEDS_ACTION.has(attentionFor(r, today).level)).length;
}

// ------------------------------------------------------------------ validation (shared by the form and the CSV import)
export type ErrorKey =
  | 'customer_required' | 'customer_length' | 'too_long' | 'bad_date' | 'bad_notice' | 'bad_status' | 'bad_bool';

export const ERROR_MESSAGES: Record<ErrorKey, string> = {
  customer_required: 'Enter the customer name.',
  customer_length: `Customer name must be ${LIMITS.customer_name.min} to ${LIMITS.customer_name.max} characters.`,
  too_long: 'This is longer than the allowed length.',
  bad_date: 'Use a real date in the form YYYY-MM-DD.',
  bad_notice: `Notice period must be a whole number of days, ${LIMITS.notice_period_days.min} to ${LIMITS.notice_period_days.max}.`,
  bad_status: 'Status must be active, expired or terminated.',
  bad_bool: 'Use yes or no (true/false, 1/0 also work).',
};

/** Values as typed in a form or read from a CSV cell: everything is a string. */
export interface Draft {
  id: string;
  customer_name: string;
  contract_ref: string;
  sla_summary: string;
  dpa_version: string;
  residency_region: string;
  renewal_date: string;
  notice_period_days: string;
  auto_renews: string;
  status: string;
  notes: string;
}
export type DraftErrors = Partial<Record<keyof Draft, ErrorKey>>;

export const emptyDraft = (): Draft => ({
  id: '', customer_name: '', contract_ref: '', sla_summary: '', dpa_version: '', residency_region: '',
  renewal_date: '', notice_period_days: '', auto_renews: 'no', status: 'active', notes: '',
});

export const toDraft = (r: CommitmentRow): Draft => ({
  id: r.id,
  customer_name: r.customer_name,
  contract_ref: r.contract_ref ?? '',
  sla_summary: r.sla_summary ?? '',
  dpa_version: r.dpa_version ?? '',
  residency_region: r.residency_region ?? '',
  renewal_date: r.renewal_date ?? '',
  notice_period_days: r.notice_period_days === null ? '' : String(r.notice_period_days),
  auto_renews: r.auto_renews ? 'yes' : 'no',
  status: r.status,
  notes: r.notes ?? '',
});

const TRUE_WORDS = new Set(['yes', 'y', 'true', '1']);
const FALSE_WORDS = new Set(['no', 'n', 'false', '0']);
/** yes/no style cell to boolean. Blank means false. Null when the word is not recognised. */
export function parseBool(v: string): boolean | null {
  const s = v.trim().toLowerCase();
  if (s === '') return false;
  if (TRUE_WORDS.has(s)) return true;
  if (FALSE_WORDS.has(s)) return false;
  return null;
}

export function validateDraft(d: Draft): DraftErrors {
  const e: DraftErrors = {};
  const name = d.customer_name.trim();
  if (name === '') e.customer_name = 'customer_required';
  else if (name.length < LIMITS.customer_name.min || name.length > LIMITS.customer_name.max) e.customer_name = 'customer_length';
  for (const k of ['contract_ref', 'sla_summary', 'dpa_version', 'residency_region', 'notes'] as const) {
    if (d[k].trim().length > LIMITS[k].max) e[k] = 'too_long';
  }
  const date = d.renewal_date.trim();
  if (date !== '' && dayNumber(date) === null) e.renewal_date = 'bad_date';
  const nd = d.notice_period_days.trim();
  if (nd !== '') {
    const n = Number(nd);
    if (!/^\d{1,3}$/.test(nd) || n < LIMITS.notice_period_days.min || n > LIMITS.notice_period_days.max) e.notice_period_days = 'bad_notice';
  }
  if (!(COMMITMENT_STATUSES as readonly string[]).includes(d.status.trim())) e.status = 'bad_status';
  if (parseBool(d.auto_renews) === null) e.auto_renews = 'bad_bool';
  return e;
}

const blankToNull = (s: string): string | null => (s.trim() === '' ? null : s.trim());

/** Database payload for a validated draft (the database trims and re-checks every constraint). */
export function draftToPatch(d: Draft) {
  return {
    customer_name: d.customer_name.trim(),
    contract_ref: blankToNull(d.contract_ref),
    sla_summary: blankToNull(d.sla_summary),
    dpa_version: blankToNull(d.dpa_version),
    residency_region: blankToNull(d.residency_region),
    renewal_date: blankToNull(d.renewal_date),
    notice_period_days: d.notice_period_days.trim() === '' ? null : Number(d.notice_period_days.trim()),
    auto_renews: parseBool(d.auto_renews) === true,
    status: d.status.trim() as CommitmentStatus,
    notes: blankToNull(d.notes),
  };
}
export type CommitmentPatch = ReturnType<typeof draftToPatch>;

// ------------------------------------------------------------------ CSV import
/** CSV column order. Only customer_name is required; every other column may be missing or blank. */
export const CSV_COLUMNS = [
  'customer_name', 'contract_ref', 'sla_summary', 'dpa_version', 'residency_region',
  'renewal_date', 'notice_period_days', 'auto_renews', 'status', 'notes',
] as const;

/** Columns the export adds. An exported file can be imported again; these two are read-only and ignored. */
export const COMPUTED_COLUMNS = ['notice_deadline', 'days_to_renewal'] as const;

/** Same identity the database uses for "the same contract" (unique index on lower(customer), lower(contract_ref)). */
export const contractKey = (customer: string, contractRef: string | null | undefined): string =>
  `${customer.trim().toLowerCase()}|${(contractRef ?? '').trim().toLowerCase()}`;

/** `row` is the 1-based position among the DATA rows (the header is not counted); 0 means the file or header itself. */
export interface ImportRowError { row: number; field: string; message: string }
export interface ImportResult {
  rows: CommitmentPatch[];
  errors: ImportRowError[];
  /** Data rows read (excluding the header), before any were rejected. */
  total: number;
}

/**
 * Reads CSV text into rows ready for `contract_commitments_import`. All-or-nothing: if `errors` is not empty the
 * caller must not import. Blank lines are skipped, so `row` counts data rows, not physical lines.
 */
export function parseImport(text: string): ImportResult {
  const errors: ImportRowError[] = [];
  const fail = (row: number, field: string, message: string) => errors.push({ row, field, message });
  if (text.length > MAX_IMPORT_BYTES) {
    fail(0, 'file', `The file is larger than ${MAX_IMPORT_BYTES / 1_000_000} MB.`);
    return { rows: [], errors, total: 0 };
  }
  const parsed = parseCsv(stripBom(text), MAX_IMPORT_ROWS + 1);
  if (parsed.headers.length === 0) {
    fail(0, 'file', 'The file is empty.');
    return { rows: [], errors, total: 0 };
  }
  const headers = parsed.headers.map((h) => h.toLowerCase());
  const known = new Set<string>([...CSV_COLUMNS, ...COMPUTED_COLUMNS]);
  const unknown = headers.filter((h) => !known.has(h));
  if (unknown.length > 0) fail(0, 'header', `Unknown column: ${unknown.join(', ')}. Allowed: ${CSV_COLUMNS.join(', ')}.`);
  if (new Set(headers).size !== headers.length) fail(0, 'header', 'A column name appears more than once.');
  if (!headers.includes('customer_name')) fail(0, 'header', 'The customer_name column is required.');
  if (parsed.totalRowCount === 0) fail(0, 'file', 'The file has a header but no data rows.');
  if (parsed.totalRowCount > MAX_IMPORT_ROWS) fail(0, 'file', `At most ${MAX_IMPORT_ROWS} rows per import (this file has ${parsed.totalRowCount}).`);
  if (errors.length > 0) return { rows: [], errors, total: parsed.totalRowCount };

  const rows: CommitmentPatch[] = [];
  const seen = new Map<string, number>();
  parsed.previewRows.forEach((raw, i) => {
    const row = i + 1;
    const cell = (k: keyof Draft): string => {
      const header = headers.indexOf(k);
      // parseCsv keys previewRows by the ORIGINAL header text, so look the value up by that spelling.
      return header === -1 ? '' : (raw[parsed.headers[header]] ?? '');
    };
    const draft: Draft = {
      id: '',
      customer_name: cell('customer_name'),
      contract_ref: cell('contract_ref'),
      sla_summary: cell('sla_summary'),
      dpa_version: cell('dpa_version'),
      residency_region: cell('residency_region'),
      renewal_date: cell('renewal_date'),
      notice_period_days: cell('notice_period_days'),
      auto_renews: cell('auto_renews'),
      status: cell('status').trim() === '' ? 'active' : cell('status').trim().toLowerCase(),
      notes: cell('notes'),
    };
    const found = validateDraft(draft);
    const keys = Object.keys(found) as (keyof Draft)[];
    keys.forEach((k) => fail(row, k, ERROR_MESSAGES[found[k] as ErrorKey]));
    if (keys.length === 0) {
      const key = contractKey(draft.customer_name, draft.contract_ref);
      const first = seen.get(key);
      if (first !== undefined) fail(row, 'customer_name', `Same customer and contract_ref as row ${first}. Merge them or give each its own contract_ref.`);
      else seen.set(key, row);
      rows.push(draftToPatch(draft));
    }
  });
  return { rows: errors.length > 0 ? [] : rows, errors, total: parsed.totalRowCount };
}

// ------------------------------------------------------------------ CSV export
export function commitmentsToCsv(rows: readonly CommitmentRow[], today: string): string {
  return toCsv(sortByAttention(rows, today), [
    ...CSV_COLUMNS.map((c) => ({
      header: c,
      value: (r: CommitmentRow): string | number | null => {
        const v = r[c];
        return typeof v === 'boolean' ? (v ? 'yes' : 'no') : v;
      },
    })),
    { header: 'notice_deadline', value: (r: CommitmentRow) => noticeDeadline(r.renewal_date, r.notice_period_days) },
    { header: 'days_to_renewal', value: (r: CommitmentRow) => daysUntil(r.renewal_date, today) },
  ]);
}
