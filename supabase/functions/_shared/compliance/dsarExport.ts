// supabase/functions/_shared/compliance/dsarExport.ts
//
// Pure building blocks for the DSAR ACCESS export: injection-safe CSV, a dependency-free ZIP writer
// (method "stored", UTF-8 names), and the archive layout. No Deno / Supabase globals, so it is unit-tested
// under Vitest (dsarExport.test.ts). The edge function dsar-fulfill does the I/O.
//
// Archive layout (format "vireek-dsar-access/1"):
//   README.txt            what is inside and what is deliberately not
//   manifest.json         per-table row counts, sha256 of each JSON file, redacted columns, excluded tables
//   data/<table>.json     every row, exact values
//   data/<table>.csv      same rows for spreadsheets (cells that could run as formulas are prefixed with ')
//
// Nothing is ever silently dropped: redactions and exclusions are listed in the manifest, and a bundle that
// would not hold every row is refused (ExportTooLargeError) instead of being truncated.

import { sha256Hex } from "../tenant-export/bundle.ts";
import { EXCLUSION_RULES } from "../tenant-export/coverage.ts";

export const DSAR_EXPORT_FORMAT = "vireek-dsar-access/1";
export const EXPORT_PAGE_SIZE = 1000;
export const MAX_ROWS_PER_TABLE = 50_000;
export const MAX_ARCHIVE_BYTES = 30 * 1024 * 1024;
/** Signed link lifetime sent to the requester. */
export const EXPORT_LINK_TTL_HOURS = 72;
/** How long the file stays in storage before the purge action removes it. */
export const EXPORT_RETENTION_DAYS = 7;

/** Column names (and JSON keys) that look like credentials. Passed to the database, which drops / redacts them. */
export const SECRET_COLUMN_PATTERN =
  "secret|passw(or)?d|token|api_?key|private_?key|credential|signing|auth_?key|service_?key|hmac|wrapped_dek|ciphertext";

/** Tables never exported. Single source: the same EXCLUSION_RULES the tenant-export coverage check uses. */
export const EXPORT_EXCLUDE_PATTERNS: string[] = EXCLUSION_RULES.map((r) => r.pattern);

export class ExportTooLargeError extends Error {
  readonly code = "export_too_large";
  readonly detail: string;
  constructor(detail: string) {
    super(`export_too_large:${detail}`);
    this.name = "ExportTooLargeError";
    this.detail = detail;
  }
}

export type Row = Record<string, unknown>;

// ---------------------------------------------------------------- CSV

/** Excel / Sheets run cells starting with these as formulas. A leading apostrophe makes them text. */
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: unknown): string {
  let s: string;
  if (value === null || value === undefined) return "";
  if (typeof value === "string") s = FORMULA_START.test(value) ? `'${value}` : value; // only text can be mistaken for a formula
  else if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") s = String(value);
  else s = JSON.stringify(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: Row[]): string {
  const columns: string[] = [];
  const seen = new Set<string>();
  for (const r of rows) for (const k of Object.keys(r)) if (!seen.has(k)) { seen.add(k); columns.push(k); }
  const lines = [columns.map(csvCell).join(",")];
  for (const r of rows) lines.push(columns.map((c) => csvCell(r[c])).join(","));
  return "\uFEFF" + lines.join("\r\n") + "\r\n"; // BOM so Excel reads UTF-8 names correctly
}

// ---------------------------------------------------------------- ZIP (stored)

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipEntry { name: string; data: Uint8Array }

const SAFE_ZIP_NAME = /^(?!\/)(?!.*\.\.)[A-Za-z0-9_.\-/]{1,120}$/;

function dosDateTime(d: Date): { time: number; date: number } {
  const year = Math.max(1980, d.getUTCFullYear());
  return {
    time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1),
    date: ((year - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
  };
}

export function buildZip(entries: ZipEntry[], modified: Date): Uint8Array {
  if (entries.length === 0 || entries.length > 60_000) throw new Error("zip: bad entry count");
  const enc = new TextEncoder();
  const { time, date } = dosDateTime(modified);
  const names = new Set<string>();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const e of entries) {
    if (!SAFE_ZIP_NAME.test(e.name) || names.has(e.name)) throw new Error("zip: bad or duplicate name");
    names.add(e.name);
    const name = enc.encode(e.name);
    const crc = crc32(e.data);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true);      // stored
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, e.data.length, true);
    local.setUint32(22, e.data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), name, e.data);

    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, 0, true);
    cd.setUint16(12, time, true);
    cd.setUint16(14, date, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, e.data.length, true);
    cd.setUint32(24, e.data.length, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);

    offset += 30 + name.length + e.data.length;
    if (offset > 0xfffffffe) throw new Error("zip: too large");
  }

  const cdSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);

  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

// ---------------------------------------------------------------- archive

const TABLE_NAME = /^[a-z0-9_]{1,63}$/;

export interface ExportTable { name: string; rows: Row[]; redactedColumns: string[] }

export interface ArchiveInput {
  reference: string;
  generatedAt: Date;
  ownerId: string;
  tables: ExportTable[];
  excludedTables: string[];
  /** Sealed (customer-key encrypted) items the bundle cannot contain: reported, never hidden. */
  sealedItems: number;
}

export interface ArchiveResult {
  bytes: Uint8Array;
  sha256: string;
  tableCount: number;
  rowCount: number;
  manifest: Record<string, unknown>;
}

export async function buildExportArchive(input: ArchiveInput): Promise<ArchiveResult> {
  const enc = new TextEncoder();
  const entries: ZipEntry[] = [];
  const manifestTables: Record<string, unknown>[] = [];
  let rowCount = 0;

  for (const t of [...input.tables].sort((a, b) => a.name.localeCompare(b.name))) {
    if (!TABLE_NAME.test(t.name)) throw new Error("export: unsafe table name");
    if (t.rows.length > MAX_ROWS_PER_TABLE) throw new ExportTooLargeError(`rows:${t.name}`);
    const json = JSON.stringify(t.rows, null, 2) + "\n";
    const csv = toCsv(t.rows);
    entries.push({ name: `data/${t.name}.json`, data: enc.encode(json) }, { name: `data/${t.name}.csv`, data: enc.encode(csv) });
    rowCount += t.rows.length;
    manifestTables.push({
      name: t.name,
      rows: t.rows.length,
      json: `data/${t.name}.json`,
      csv: `data/${t.name}.csv`,
      sha256: await sha256Hex(json),
      redacted_columns: [...t.redactedColumns].sort(),
    });
  }

  const manifest = {
    format: DSAR_EXPORT_FORMAT,
    reference: input.reference,
    generated_at: input.generatedAt.toISOString(),
    account_id: input.ownerId,
    tables: manifestTables,
    excluded_tables: [...input.excludedTables].sort(),
    not_included: input.sealedItems > 0
      ? [{ what: "sealed_items", count: input.sealedItems, why: "Encrypted with your own key and stored in your region; they are not decrypted into this bundle." }]
      : [],
  };

  const readme = [
    "Vireek data copy",
    `Request: ${input.reference}`,
    `Generated: ${input.generatedAt.toISOString()}`,
    "",
    "data/<table>.json   every row, exact values.",
    "data/<table>.csv    the same rows for spreadsheets. A cell that starts with = + - @ is prefixed with an apostrophe so a",
    "                    spreadsheet shows it as text instead of running it; the JSON file has the exact value.",
    "manifest.json       row counts, checksums, and what was left out and why.",
    "",
    "Left out on purpose: credentials and key material (column names and JSON keys that look like secrets are",
    "replaced or removed and listed in manifest.json), and platform counters. Items encrypted with your own key",
    "are counted in the manifest but not decrypted here.",
    "",
  ].join("\n");

  entries.unshift(
    { name: "README.txt", data: enc.encode(readme) },
    { name: "manifest.json", data: enc.encode(JSON.stringify(manifest, null, 2) + "\n") },
  );

  const bytes = buildZip(entries, input.generatedAt);
  if (bytes.length > MAX_ARCHIVE_BYTES) throw new ExportTooLargeError("bytes");
  return { bytes, sha256: await sha256Hex(bytes), tableCount: input.tables.length, rowCount, manifest };
}
