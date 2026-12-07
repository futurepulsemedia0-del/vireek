// supabase/functions/_shared/payers/payerEngine.ts
//
// Pure helpers for home-warranty payer claims on jobs: statuses, money parsing and
// CSV import preparation. No I/O, no clock, no imports. Unit-tested with `node --test`
// (payerEngine.test.mjs) and shared by the dashboard client.
//
// The database is authoritative (20290312000102_job_payer_claims.sql re-validates every
// row). This file exists so the importer can show a clear preview before anything is sent.
//
// No payer API and NO assumptions about any company's export format: the importer asks the
// user which CSV column holds which field. `suggestMapping` only proposes generic header
// names; the user confirms.

export type ClaimStatus = "pending" | "authorized" | "invoiced" | "paid" | "denied" | "closed";

export const CLAIM_STATUSES: ClaimStatus[] = ["pending", "authorized", "invoiced", "paid", "denied", "closed"];

export const CLAIM_STATUS_LABEL: Record<ClaimStatus, string> = {
  pending: "Pending authorization",
  authorized: "Authorized",
  invoiced: "Invoiced to payer",
  paid: "Paid",
  denied: "Denied",
  closed: "Closed",
};

export const MAX_IMPORT_ROWS = 500;
export const MAX_CSV_BYTES = 1_000_000;
export const AUTH_MAX = 60;
export const NOTES_MAX = 1000;
export const MAX_AMOUNT_CENTS = 100_000_000_000;

export function isClaimStatus(v: unknown): v is ClaimStatus {
  return typeof v === "string" && (CLAIM_STATUSES as string[]).includes(v);
}

/** Same rule as the table CHECKs: what a status needs before it can be saved. */
export function claimProblem(input: { status: ClaimStatus; authorizationNumber: string | null; approvedAmountCents: number | null }): string | null {
  if (["authorized", "invoiced", "paid"].includes(input.status) && !input.authorizationNumber) {
    return "An authorization number is required for this status.";
  }
  if (input.status === "paid" && input.approvedAmountCents === null) {
    return "An approved amount is required to mark a claim paid.";
  }
  return null;
}

export function normalizeAuthNumber(input: unknown): string | null {
  // eslint-disable-next-line no-control-regex
  const t = String(input ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  return t.length > AUTH_MAX ? null : t;
}

/**
 * Parses US-style money ("1234", "1,234.50", "$1,234.5", "(25.00)" is rejected) into cents.
 * Returns null for blank, undefined for malformed so callers can tell "no value" from "bad value".
 * Never uses floating point arithmetic on the cents.
 */
export function parseMoneyToCents(input: unknown): number | null | undefined {
  const raw = String(input ?? "").trim();
  if (raw === "") return null;
  const t = raw.replace(/^\$\s*/, "");
  if (!/^\d{1,3}(,\d{3})*(\.\d{1,2})?$|^\d+(\.\d{1,2})?$/.test(t)) return undefined;
  const [whole, frac = ""] = t.replace(/,/g, "").split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > MAX_AMOUNT_CENTS) return undefined;
  return cents;
}

export function formatCents(cents: number | null | undefined, currency = "USD"): string {
  if (cents === null || cents === undefined) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}

// ------------------------------------------------------------------
// CSV (RFC 4180: quoted fields, doubled quotes, CRLF/LF, BOM, embedded newlines)
// ------------------------------------------------------------------

export interface ParsedCsv {
  headers: string[];
  rows: string[][];
  error: string | null;
}

export function parseCsv(text: string): ParsedCsv {
  if (text.length > MAX_CSV_BYTES) return { headers: [], rows: [], error: "That file is too large (limit 1 MB)." };
  const src = text.replace(/^\uFEFF/, "");
  const table: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i += 1; continue;
      }
      field += c; i += 1; continue;
    }
    if (c === '"' && field === "") { inQuotes = true; i += 1; continue; }
    if (c === ",") { row.push(field); field = ""; i += 1; continue; }
    if (c === "\r" || c === "\n") {
      if (c === "\r" && src[i + 1] === "\n") i += 1;
      row.push(field); field = "";
      if (row.some((v) => v.trim() !== "")) table.push(row);
      row = []; i += 1; continue;
    }
    field += c; i += 1;
  }
  if (inQuotes) return { headers: [], rows: [], error: "The file has an unclosed quote." };
  row.push(field);
  if (row.some((v) => v.trim() !== "")) table.push(row);

  if (table.length === 0) return { headers: [], rows: [], error: "The file is empty." };
  const headers = table[0].map((h) => h.trim());
  if (new Set(headers.map((h) => h.toLowerCase())).size !== headers.length || headers.some((h) => h === "")) {
    return { headers, rows: [], error: "Every column needs a unique, non-empty header." };
  }
  const rows = table.slice(1);
  if (rows.length > MAX_IMPORT_ROWS) return { headers, rows: [], error: `Too many rows (limit ${MAX_IMPORT_ROWS} per import).` };
  return { headers, rows, error: null };
}

export type ImportField = "authorization_number" | "approved_amount" | "claim_status" | "notes" | "job_id";
export const IMPORT_FIELDS: { field: ImportField; label: string; required: boolean }[] = [
  { field: "authorization_number", label: "Authorization number", required: true },
  { field: "approved_amount", label: "Approved amount", required: false },
  { field: "claim_status", label: "Claim status", required: false },
  { field: "notes", label: "Notes", required: false },
  { field: "job_id", label: "Vireek job ID (needed to create new claims)", required: false },
];

/** field -> header name (or "" for not mapped) */
export type ColumnMapping = Record<ImportField, string>;

const HEADER_HINTS: Record<ImportField, string[]> = {
  authorization_number: ["authorization number", "authorization", "authorization #", "auth number", "auth #", "auth no", "auth"],
  approved_amount: ["approved amount", "approved", "authorized amount", "amount approved", "amount"],
  claim_status: ["claim status", "status"],
  notes: ["notes", "note", "comments", "comment"],
  job_id: ["job id", "vireek job id", "job_id"],
};

/** Proposes a mapping from generic header names only. The user always confirms it. */
export function suggestMapping(headers: string[]): ColumnMapping {
  const lower = headers.map((h) => h.trim().toLowerCase());
  const out = {} as ColumnMapping;
  for (const f of Object.keys(HEADER_HINTS) as ImportField[]) {
    const hit = HEADER_HINTS[f].map((hint) => lower.indexOf(hint)).find((ix) => ix >= 0);
    out[f] = hit === undefined ? "" : headers[hit];
  }
  return out;
}

export function statusFromText(input: unknown): ClaimStatus | null | undefined {
  const t = String(input ?? "").trim().toLowerCase();
  if (t === "") return null;
  if (isClaimStatus(t)) return t;
  const byLabel = CLAIM_STATUSES.find((s) => CLAIM_STATUS_LABEL[s].toLowerCase() === t);
  return byLabel ?? undefined; // unknown text is reported, never guessed
}

export interface ImportRow {
  row: number; // 1-based line number in the file (header = 1)
  authorization_number: string;
  approved_amount_cents: number | null;
  claim_status: ClaimStatus | null;
  notes: string | null;
  job_id: string | null;
}

export interface ImportReject {
  row: number;
  reason: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const REJECT_LABEL: Record<string, string> = {
  missing_or_invalid_authorization_number: "Missing or invalid authorization number",
  duplicate_authorization_in_file: "Authorization number appears more than once in the file",
  invalid_amount: "Approved amount is not a valid amount",
  invalid_status: "Claim status is not one of the supported statuses",
  invalid_job_id: "Job ID is not valid",
  notes_too_long: "Notes are too long",
  no_matching_claim_and_no_job_id: "No existing claim with this authorization number, and no job ID to create one",
  job_not_found: "Job ID does not match a job in this account",
  job_already_has_a_claim: "That job already has a payer claim",
  paid_requires_amount: "Marking a claim paid needs an approved amount",
};

/** Applies the mapping; rows that cannot be sent are returned with a reason instead. */
export function buildImportRows(parsed: Pick<ParsedCsv, "headers" | "rows">, mapping: ColumnMapping): { rows: ImportRow[]; rejected: ImportReject[]; mappingError: string | null } {
  if (!mapping.authorization_number) return { rows: [], rejected: [], mappingError: "Choose the column that holds the authorization number." };
  const idx = (f: ImportField) => (mapping[f] ? parsed.headers.indexOf(mapping[f]) : -1);
  const ix = {
    auth: idx("authorization_number"),
    amount: idx("approved_amount"),
    status: idx("claim_status"),
    notes: idx("notes"),
    job: idx("job_id"),
  };
  if (ix.auth < 0) return { rows: [], rejected: [], mappingError: "The authorization column was not found in the file." };

  const rows: ImportRow[] = [];
  const rejected: ImportReject[] = [];
  const seen = new Set<string>();
  parsed.rows.forEach((cells, n) => {
    const row = n + 2;
    const auth = normalizeAuthNumber(cells[ix.auth]);
    if (!auth) return void rejected.push({ row, reason: "missing_or_invalid_authorization_number" });
    if (seen.has(auth)) return void rejected.push({ row, reason: "duplicate_authorization_in_file" });
    seen.add(auth);

    let amount: number | null = null;
    if (ix.amount >= 0) {
      const a = parseMoneyToCents(cells[ix.amount]);
      if (a === undefined) return void rejected.push({ row, reason: "invalid_amount" });
      amount = a;
    }
    let status: ClaimStatus | null = null;
    if (ix.status >= 0) {
      const s = statusFromText(cells[ix.status]);
      if (s === undefined) return void rejected.push({ row, reason: "invalid_status" });
      status = s;
    }
    let jobId: string | null = null;
    if (ix.job >= 0) {
      const j = String(cells[ix.job] ?? "").trim();
      if (j) {
        if (!UUID_RE.test(j)) return void rejected.push({ row, reason: "invalid_job_id" });
        jobId = j.toLowerCase();
      }
    }
    // eslint-disable-next-line no-control-regex
    const notes = ix.notes >= 0 ? String(cells[ix.notes] ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim() : "";
    if (notes.length > NOTES_MAX) return void rejected.push({ row, reason: "notes_too_long" });
    rows.push({ row, authorization_number: auth, approved_amount_cents: amount, claim_status: status, notes: notes || null, job_id: jobId });
  });
  return { rows, rejected, mappingError: null };
}
