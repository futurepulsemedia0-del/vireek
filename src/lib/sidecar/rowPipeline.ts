// src/lib/sidecar/rowPipeline.ts
//
// Row validation + normalization for Sidecar imports. One RowProcessor instance handles ONE file: it
// normalizes each record, detects in-file duplicates, keeps counters, and never throws on bad data (a bad row
// becomes an error outcome so the import continues and ends with a row-level report).
//
// Privacy: issues carry row number + field + machine code only. They never contain cell values, so the
// downloadable report and any log line stay free of customer PII.

import { ENTITY_FIELDS, type FieldSpec, type SidecarEntity } from './columnDetect';
import { parseDateOnly, parseMoneyToCents, type DateOrder, type DecimalHint } from './valueParsers';

export type IssueCode =
  | 'required_missing' | 'invalid_number' | 'out_of_range' | 'invalid_date' | 'date_format_mismatch' | 'date_out_of_range'
  | 'zero_amount' | 'conflicting_duplicate' | 'row_limit'
  | 'unknown_status' | 'totals_mismatch' | 'balance_exceeds_total' | 'date_order' | 'negative_total' | 'extra_columns';

export interface RowIssue {
  row: number;
  field: string;
  code: IssueCode;
  severity: 'error' | 'warning';
}

export type FieldValue = string | number | null;
export interface NormalizedRecord {
  entity: SidecarEntity;
  sourceId: string;
  fields: Record<string, FieldValue>;
}

export type RowOutcome =
  | { kind: 'ok'; record: NormalizedRecord; issues: RowIssue[] }
  | { kind: 'duplicate'; sourceId: string; issues: RowIssue[] }
  | { kind: 'error'; issues: RowIssue[] };

export interface ProcessorOptions {
  entity: SidecarEntity;
  mapping: Readonly<Record<string, number | null>>;
  dateOrder: DateOrder;
  decimalSeparator: DecimalHint;
  /** In-file dedupe capacity. Beyond it rows fail with row_limit instead of growing memory without bound. */
  maxDistinctRows?: number;
  /** Max issues kept in memory for the report; counters stay exact beyond it. */
  maxStoredIssues?: number;
}

export interface ImportSummary {
  rowsRead: number;
  accepted: number;
  duplicatesSkipped: number;
  rowsWithErrors: number;
  warnings: number;
  byCode: Partial<Record<IssueCode, number>>;
  issues: RowIssue[];
  issuesTruncated: boolean;
}

export class SidecarConfigError extends Error {
  readonly missing: string[];
  constructor(missing: string[]) {
    super(`missing_required_mapping:${missing.join(',')}`);
    this.name = 'SidecarConfigError';
    this.missing = missing;
  }
}

const STATUS_MAP: [RegExp, string][] = [
  [/^(paid|closed|settled|paid in full|complete|completed)$/, 'paid'],
  [/^(partial|partially paid|part paid)$/, 'partial'],
  [/^(void|voided|cancel(l)?ed|written off|deleted)$/, 'void'],
  [/^(draft|unsent|pending approval)$/, 'draft'],
  [/^(open|sent|unpaid|outstanding|issued|pending|overdue|past due|due|active|scheduled|in progress)$/, 'sent'],
];
const METHOD_MAP: [RegExp, string][] = [
  [/^(cash)$/, 'cash'],
  [/^(check|cheque)$/, 'check'],
  [/(card|visa|master|amex|discover)/, 'card'],
  [/^(ach|eft|wire|bank transfer|bank|direct deposit|e transfer)$/, 'bank_transfer'],
];

/** Trims, strips control characters and caps length. Applied to every text cell. */
export function cleanText(v: string, max: number): string {
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** 53-bit string hash (cyrb53). In-file conflict detection only; the DB idempotency key uses sha256Hex. */
export function cyrb53(str: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export function stableStringify(fields: Readonly<Record<string, FieldValue>>): string {
  return JSON.stringify(Object.keys(fields).sort().map((k) => [k, fields[k]]));
}

/** SHA-256 of a normalized record: the idempotent re-import key (same source row -> same fingerprint). */
export async function fingerprintRecord(record: NormalizedRecord): Promise<string> {
  const data = new TextEncoder().encode(`${record.entity}|${record.sourceId}|${stableStringify(record.fields)}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function normalizeEnum(raw: string, table: [RegExp, string][], fallback: string): { value: string; known: boolean } {
  const n = raw.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  for (const [re, v] of table) if (re.test(n)) return { value: v, known: true };
  return { value: fallback, known: false };
}

export class RowProcessor {
  private readonly o: ProcessorOptions;
  private readonly fields: readonly FieldSpec[];
  private readonly seen = new Map<string, number>();
  private readonly maxDistinct: number;
  private readonly maxStored: number;
  private readonly s: ImportSummary = { rowsRead: 0, accepted: 0, duplicatesSkipped: 0, rowsWithErrors: 0, warnings: 0, byCode: {}, issues: [], issuesTruncated: false };

  constructor(options: ProcessorOptions) {
    this.o = options;
    this.fields = ENTITY_FIELDS[options.entity];
    const missing = this.fields.filter((f) => f.required && options.mapping[f.key] == null).map((f) => f.key);
    if (missing.length > 0) throw new SidecarConfigError(missing);
    this.maxDistinct = options.maxDistinctRows ?? 2_000_000;
    this.maxStored = options.maxStoredIssues ?? 1000;
  }

  process(cells: readonly string[], rowNumber: number): RowOutcome {
    this.s.rowsRead++;
    const issues: RowIssue[] = [];
    const add = (field: string, code: IssueCode, severity: 'error' | 'warning') => issues.push({ row: rowNumber, field, code, severity });
    const out: Record<string, FieldValue> = {};

    for (const spec of this.fields) {
      const idx = this.o.mapping[spec.key];
      const raw = idx == null ? '' : (cells[idx] ?? '');
      if (raw.trim() === '') {
        if (spec.required) add(spec.key, 'required_missing', 'error');
        out[spec.key] = null;
        continue;
      }
      switch (spec.kind) {
        case 'money': {
          const r = parseMoneyToCents(raw, this.o.decimalSeparator);
          if (r.ok) out[spec.key] = r.cents;
          else {
            add(spec.key, r.code === 'out_of_range' ? 'out_of_range' : 'invalid_number', 'error');
            out[spec.key] = null;
          }
          break;
        }
        case 'date': {
          const r = parseDateOnly(raw, this.o.dateOrder);
          if (r.ok) out[spec.key] = r.iso;
          else {
            add(spec.key, r.code === 'empty' ? 'invalid_date' : r.code, 'error');
            out[spec.key] = null;
          }
          break;
        }
        case 'status': {
          const r = normalizeEnum(raw, STATUS_MAP, 'unknown');
          if (!r.known) add(spec.key, 'unknown_status', 'warning');
          out[spec.key] = r.value;
          break;
        }
        case 'method':
          out[spec.key] = normalizeEnum(raw, METHOD_MAP, 'other').value;
          break;
        default:
          out[spec.key] = cleanText(raw, spec.maxLength ?? 200) || null;
      }
    }

    this.crossChecks(out, add);
    const sourceId = typeof out.source_id === 'string' ? out.source_id : '';
    if (issues.some((i) => i.severity === 'error')) return this.finishError(issues);

    const fp = cyrb53(stableStringify(out));
    const prior = this.seen.get(sourceId);
    if (prior !== undefined) {
      if (prior === fp) {
        this.s.duplicatesSkipped++;
        this.record(issues);
        return { kind: 'duplicate', sourceId, issues };
      }
      add('source_id', 'conflicting_duplicate', 'error');
      return this.finishError(issues);
    }
    if (this.seen.size >= this.maxDistinct) {
      add('source_id', 'row_limit', 'error');
      return this.finishError(issues);
    }
    this.seen.set(sourceId, fp);
    this.s.accepted++;
    this.record(issues);
    return { kind: 'ok', record: { entity: this.o.entity, sourceId, fields: out }, issues };
  }

  summary(): ImportSummary {
    return { ...this.s, byCode: { ...this.s.byCode }, issues: [...this.s.issues] };
  }

  private crossChecks(out: Record<string, FieldValue>, add: (f: string, c: IssueCode, s: 'error' | 'warning') => void): void {
    const num = (k: string): number | null => (typeof out[k] === 'number' ? (out[k] as number) : null);
    if (this.o.entity === 'payment' && num('amount') === 0) add('amount', 'zero_amount', 'error');
    if (this.o.entity === 'invoice') {
      const total = num('total');
      const sub = num('subtotal');
      const tax = num('tax');
      if (total !== null && total < 0) add('total', 'negative_total', 'warning');
      if (total !== null && sub !== null && tax !== null && Math.abs(sub + tax - total) > 1) add('total', 'totals_mismatch', 'warning');
      const bal = num('balance');
      if (total !== null && bal !== null && Math.abs(bal) > Math.abs(total)) add('balance', 'balance_exceeds_total', 'warning');
      const issued = out.issued_on;
      const paid = out.paid_on;
      if (typeof issued === 'string' && typeof paid === 'string' && paid < issued) add('paid_on', 'date_order', 'warning');
    }
  }

  private finishError(issues: RowIssue[]): RowOutcome {
    this.s.rowsWithErrors++;
    this.record(issues);
    return { kind: 'error', issues };
  }

  private record(issues: RowIssue[]): void {
    for (const i of issues) {
      this.s.byCode[i.code] = (this.s.byCode[i.code] ?? 0) + 1;
      if (i.severity === 'warning') this.s.warnings++;
      if (this.s.issues.length < this.maxStored) this.s.issues.push(i);
      else this.s.issuesTruncated = true;
    }
  }
}

/** Dry-run preview: runs the first `limit` data rows through a throwaway processor. Row 1 is the header. */
export function previewRows(options: ProcessorOptions, rows: readonly (readonly string[])[], limit = 50): { outcomes: RowOutcome[]; summary: ImportSummary } {
  const p = new RowProcessor(options);
  const outcomes = rows.slice(0, limit).map((cells, i) => p.process(cells, i + 2));
  return { outcomes, summary: p.summary() };
}

/** Neutralizes spreadsheet formula injection: =, +, -, @, TAB, CR at the start of a cell get a leading quote. */
export function csvSafe(value: string): string {
  const v = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** Row-level error report (machine codes only; the UI maps codes to Persian/English text). */
export function issuesToCsv(issues: readonly { row: number; field: string; code: string; severity: string }[]): string {
  const lines = ['row_number,field,code,severity'];
  for (const i of issues) lines.push([String(i.row), csvSafe(i.field), csvSafe(i.code), i.severity].join(','));
  return `${lines.join('\r\n')}\r\n`;
}
