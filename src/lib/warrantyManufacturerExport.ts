/**
 * Manufacturer warranty claim export: pure, dependency-free helpers.
 *
 * The claim object is NOT rebuilt here. It is the existing `warranty_claims` row plus the packet returned by the
 * `warranty_claim_packet` RPC (job, equipment, failure, parts, labor, registration). This module only decides how
 * that data is laid out for a given manufacturer profile.
 *
 * Manufacturer formats are DATA (src/lib/warrantyManufacturerExport.ts BUILTIN_PROFILES + the account's
 * `warranty_export_profiles` rows). No manufacturer-specific format is shipped because none is documented in this
 * repository: the owner supplies the columns from the manufacturer's own claim form and records where it came from
 * (`specReference`). There is no manufacturer API integration for the same reason.
 *
 * Keep EXPORT_SOURCES in sync with warranty_export_columns_valid() in
 * supabase/migrations/20290312000100_warranty_manufacturer_exports.sql (a test compares them).
 */
import type { WarrantyClaimPacket } from './warrantyClaimRecovery';

export const EXPORT_SOURCES = [
  'claim_number', 'rma_number', 'claim_status', 'submitted_date', 'claim_deadline',
  'manufacturer', 'distributor', 'model_number', 'serial_number', 'install_date', 'warranty_expires_at',
  'unit_registered', 'warranty_status_at_failure',
  'customer_name', 'customer_phone', 'property_address',
  'job_completed_date', 'service_type',
  'failure_date', 'failure_description', 'failed_part',
  'part_number', 'part_name', 'part_quantity', 'part_unit_cost', 'part_line_total',
  'parts_total', 'labor_hours', 'labor_cost', 'claimed_amount', 'photo_count',
] as const;
export type ExportSource = (typeof EXPORT_SOURCES)[number];

/** Sources that read one part line; they are only meaningful in the `part_lines` layout. */
export const PART_SOURCES: ReadonlySet<ExportSource> = new Set(['part_number', 'part_name', 'part_quantity', 'part_unit_cost', 'part_line_total']);

export type ExportFormat = 'csv' | 'pdf';
export type ExportLayout = 'claim' | 'part_lines';
export type Delimiter = ',' | ';' | '\t';

export interface ExportColumn {
  header: string;
  source: ExportSource;
  required?: boolean;
}

export interface ExportProfile {
  /** [a-z0-9_]{2,40}, unique per account. */
  key: string;
  label: string;
  format: ExportFormat;
  layout: ExportLayout;
  columns: ExportColumn[];
  delimiter: Delimiter;
  includeBom: boolean;
  /** Lower-case manufacturer names this profile is for. Empty = any manufacturer. */
  manufacturerMatch: string[];
  /** Where the column list comes from (form name, version, URL). Mandatory for every non-built-in profile. */
  specReference: string | null;
  builtin: boolean;
  /** Database id for custom profiles; null for built-ins. */
  id?: string | null;
}

/** Minimal structural view of a warranty_claims row (src/lib/supabase.ts WarrantyClaim satisfies it). */
export interface ClaimLike {
  id: string;
  status: string;
  customer_name: string;
  customer_phone: string | null;
  property_address: string | null;
  manufacturer: string | null;
  distributor: string | null;
  model_number: string | null;
  serial_number: string | null;
  part_description: string | null;
  failure_description: string | null;
  install_date: string | null;
  failure_date: string | null;
  warranty_expires_at: string | null;
  claim_deadline: string | null;
  part_cost_cents: number | null;
  labor_cost_cents: number | null;
  claimed_amount_cents: number | null;
  rma_number: string | null;
  claim_number: string | null;
  submitted_at: string | null;
}

export type PacketLike = Pick<WarrantyClaimPacket, 'unit' | 'job' | 'failure_notes' | 'parts' | 'labor' | 'photos'>;

export const MAX_COLUMNS = 60;
export const MAX_HEADER = 80;
export const MAX_ROWS = 500;

// ---------------------------------------------------------------------------
// Built-in profiles: Vireek-defined, deliberately NOT manufacturer-specific.
// ---------------------------------------------------------------------------

const col = (header: string, source: ExportSource, required = false): ExportColumn => ({ header, source, required });

const CLAIM_COLUMNS: ExportColumn[] = [
  col('Manufacturer', 'manufacturer', true), col('Model number', 'model_number', true), col('Serial number', 'serial_number', true),
  col('Install date', 'install_date', true), col('Warranty expires', 'warranty_expires_at'), col('Unit registered', 'unit_registered'),
  col('Warranty status at failure', 'warranty_status_at_failure'), col('Failure date', 'failure_date'),
  col('Failure description', 'failure_description', true), col('Failed part', 'failed_part'),
  col('Customer', 'customer_name'), col('Service address', 'property_address'), col('Job completed', 'job_completed_date'),
  col('Parts total', 'parts_total'), col('Labor hours', 'labor_hours'), col('Labor cost', 'labor_cost'), col('Claimed amount', 'claimed_amount'),
  col('Claim number', 'claim_number'), col('RMA number', 'rma_number'), col('Filing deadline', 'claim_deadline'),
];

export const BUILTIN_PROFILES: readonly ExportProfile[] = [
  {
    key: 'generic_csv_claim', label: 'Generic CSV, one row per claim', format: 'csv', layout: 'claim', columns: CLAIM_COLUMNS,
    delimiter: ',', includeBom: true, manufacturerMatch: [], specReference: null, builtin: true,
  },
  {
    key: 'generic_csv_parts', label: 'Generic CSV, one row per part', format: 'csv', layout: 'part_lines',
    columns: [
      col('Claim number', 'claim_number'), col('Manufacturer', 'manufacturer', true), col('Model number', 'model_number', true),
      col('Serial number', 'serial_number', true), col('Failure date', 'failure_date'), col('Part number', 'part_number'),
      col('Part description', 'part_name', true), col('Quantity', 'part_quantity', true), col('Unit cost', 'part_unit_cost'),
      col('Line total', 'part_line_total'), col('Labor hours', 'labor_hours'),
    ],
    delimiter: ',', includeBom: true, manufacturerMatch: [], specReference: null, builtin: true,
  },
  {
    key: 'generic_pdf', label: 'Generic claim sheet (PDF)', format: 'pdf', layout: 'part_lines', columns: CLAIM_COLUMNS,
    delimiter: ',', includeBom: false, manufacturerMatch: [], specReference: null, builtin: true,
  },
];

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const KEY_RE = /^[a-z0-9_]{2,40}$/;
const SOURCE_SET: ReadonlySet<string> = new Set(EXPORT_SOURCES);

export function validateProfile(p: Partial<ExportProfile>): string[] {
  const errs: string[] = [];
  if (!p.key || !KEY_RE.test(p.key)) errs.push('key must match [a-z0-9_]{2,40}');
  if (!p.label || p.label.trim().length < 2 || p.label.length > 120) errs.push('label must be 2-120 characters');
  if (p.format !== 'csv' && p.format !== 'pdf') errs.push('format must be csv or pdf');
  if (p.layout !== 'claim' && p.layout !== 'part_lines') errs.push('layout must be claim or part_lines');
  if (p.delimiter !== undefined && ![',', ';', '\t'].includes(p.delimiter)) errs.push('delimiter must be comma, semicolon or tab');
  const cols = p.columns;
  if (!Array.isArray(cols) || cols.length < 1 || cols.length > MAX_COLUMNS) {
    errs.push(`columns must list 1-${MAX_COLUMNS} columns`);
  } else {
    const seen = new Set<string>();
    cols.forEach((c, i) => {
      const h = typeof c?.header === 'string' ? c.header.trim() : '';
      if (h.length < 1 || h.length > MAX_HEADER) errs.push(`column ${i + 1}: header must be 1-${MAX_HEADER} characters`);
      if (h && seen.has(h.toLowerCase())) errs.push(`column ${i + 1}: duplicate header "${h}"`);
      seen.add(h.toLowerCase());
      if (!SOURCE_SET.has(String(c?.source))) errs.push(`column ${i + 1}: unknown source "${String(c?.source)}"`);
      else if (p.layout === 'claim' && PART_SOURCES.has(c.source)) errs.push(`column ${i + 1}: "${c.source}" needs the part_lines layout`);
    });
  }
  if (!p.builtin && (!p.specReference || p.specReference.trim().length < 5)) {
    errs.push("specReference is required: name the manufacturer's form, version or URL these columns come from");
  }
  if (p.manufacturerMatch && (p.manufacturerMatch.length > 20 || p.manufacturerMatch.some((m) => !m || m.length > 80))) {
    errs.push('manufacturerMatch must be at most 20 names of up to 80 characters');
  }
  return errs;
}

// ---------------------------------------------------------------------------
// Value formatting
// ---------------------------------------------------------------------------

/** Integer cents -> "1234.50". Never uses locale formatting, so the file is identical on every machine. */
export function centsToDecimal(cents: number | null | undefined): string {
  if (typeof cents !== 'number' || !Number.isFinite(cents)) return '';
  const neg = cents < 0;
  const abs = Math.abs(Math.round(cents));
  return `${neg ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

const isoDate = (v: string | null | undefined): string => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '');
const text = (v: string | null | undefined): string => (typeof v === 'string' ? v.trim() : '');
const num = (v: number | null | undefined): string => (typeof v === 'number' && Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : '');

type PartLine = PacketLike['parts'][number];

export function warrantyStatusAtFailure(failureDate: string | null | undefined, expiresAt: string | null | undefined): string {
  const f = isoDate(failureDate);
  const e = isoDate(expiresAt);
  if (!f || !e) return '';
  return f <= e ? 'In warranty at failure' : 'Failure after warranty expiry';
}

export function partsTotalCents(parts: readonly PartLine[], fallback: number | null | undefined): number | null {
  if (parts.length > 0 && parts.every((p) => typeof p.unit_cost_cents === 'number' && Number.isFinite(p.quantity))) {
    return Math.round(parts.reduce((s, p) => s + p.quantity * (p.unit_cost_cents as number), 0));
  }
  return typeof fallback === 'number' ? fallback : null;
}

export function sourceValue(source: ExportSource, claim: ClaimLike, packet: PacketLike | null, part: PartLine | null): string {
  const u = packet?.unit;
  switch (source) {
    case 'claim_number': return text(claim.claim_number);
    case 'rma_number': return text(claim.rma_number);
    case 'claim_status': return text(claim.status);
    case 'submitted_date': return isoDate(claim.submitted_at);
    case 'claim_deadline': return isoDate(claim.claim_deadline);
    case 'manufacturer': return text(u?.manufacturer) || text(claim.manufacturer);
    case 'distributor': return text(claim.distributor);
    case 'model_number': return text(u?.model_number) || text(claim.model_number);
    case 'serial_number': return text(u?.serial_number) || text(claim.serial_number);
    case 'install_date': return isoDate(u?.install_date) || isoDate(claim.install_date);
    case 'warranty_expires_at': return isoDate(u?.warranty_expires_at) || isoDate(claim.warranty_expires_at);
    case 'unit_registered': return packet ? (u?.registration?.registered === true ? 'Yes' : 'No') : '';
    case 'warranty_status_at_failure':
      return warrantyStatusAtFailure(claim.failure_date, isoDate(u?.warranty_expires_at) || claim.warranty_expires_at);
    case 'customer_name': return text(claim.customer_name);
    case 'customer_phone': return text(claim.customer_phone);
    case 'property_address': return text(claim.property_address);
    case 'job_completed_date': return isoDate(packet?.job?.completed_at);
    case 'service_type': return text(packet?.job?.service_type);
    case 'failure_date': return isoDate(claim.failure_date);
    case 'failure_description': return text(packet?.failure_notes?.text) || text(claim.failure_description);
    case 'failed_part': return text(claim.part_description);
    case 'part_number': return text(part?.part_number);
    case 'part_name': return text(part?.name);
    case 'part_quantity': return num(part?.quantity);
    case 'part_unit_cost': return centsToDecimal(part?.unit_cost_cents);
    case 'part_line_total':
      return part && typeof part.unit_cost_cents === 'number' ? centsToDecimal(Math.round(part.quantity * part.unit_cost_cents)) : '';
    case 'parts_total': return centsToDecimal(partsTotalCents(packet?.parts ?? [], claim.part_cost_cents));
    case 'labor_hours': return num(packet?.labor?.hours ?? null);
    case 'labor_cost': return centsToDecimal(claim.labor_cost_cents);
    case 'claimed_amount': return centsToDecimal(claim.claimed_amount_cents);
    case 'photo_count': return packet ? String(packet.photos.length) : '';
  }
}

export interface BuiltExport {
  headers: string[];
  rows: string[][];
  /** Required columns that are empty in at least one row, listed once each. */
  missing: { header: string; source: ExportSource }[];
  truncated: boolean;
}

export function buildExport(profile: ExportProfile, claim: ClaimLike, packet: PacketLike | null): BuiltExport {
  const headers = profile.columns.map((c) => c.header.trim());
  const lines: (PartLine | null)[] = profile.layout === 'part_lines'
    ? (packet && packet.parts.length > 0 ? [...packet.parts] : [null])
    : [null];
  const truncated = lines.length > MAX_ROWS;
  const rows = lines.slice(0, MAX_ROWS).map((part) => profile.columns.map((c) => sourceValue(c.source, claim, packet, part)));
  const missing = profile.columns
    .map((c, i) => ({ c, i }))
    .filter(({ c, i }) => c.required === true && rows.some((r) => r[i] === ''))
    .map(({ c }) => ({ header: c.header.trim(), source: c.source }));
  return { headers, rows, missing, truncated };
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

const NUMERIC_RE = /^-?\d+(\.\d+)?$/;
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * Spreadsheet formula injection guard (OWASP CSV injection): a text cell that a spreadsheet would read as a formula
 * gets a leading apostrophe. Plain numbers (including negative amounts) are left alone.
 */
export function neutralizeCell(value: string): string {
  const v = value.replace(/\u0000/g, '');
  return FORMULA_START.test(v) && !NUMERIC_RE.test(v) ? `'${v}` : v;
}

function quote(cell: string, delimiter: string): string {
  return /["\r\n]/.test(cell) || cell.includes(delimiter) ? `"${cell.replace(/"/g, '""')}"` : cell;
}

/** RFC 4180 with CRLF line endings. Headers are neutralised too: they can be user-defined. */
export function toCsv(headers: readonly string[], rows: readonly (readonly string[])[], opts: { delimiter?: Delimiter; bom?: boolean } = {}): string {
  const d = opts.delimiter ?? ',';
  const line = (cells: readonly string[]) => cells.map((c) => quote(neutralizeCell(c), d)).join(d);
  return `${opts.bom ? '\uFEFF' : ''}${[line(headers), ...rows.map(line)].join('\r\n')}\r\n`;
}

export function buildCsv(profile: ExportProfile, claim: ClaimLike, packet: PacketLike | null): { csv: string; built: BuiltExport } {
  const built = buildExport(profile, claim, packet);
  return { csv: toCsv(built.headers, built.rows, { delimiter: profile.delimiter, bom: profile.includeBom }), built };
}

export async function sha256Hex(textValue: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(textValue));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function exportFileName(profile: Pick<ExportProfile, 'key' | 'format'>, claim: Pick<ClaimLike, 'id' | 'claim_number' | 'serial_number' | 'manufacturer'>): string {
  const safe = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
  const ref = safe(claim.claim_number ?? '') || safe(claim.serial_number ?? '') || claim.id.slice(0, 8);
  const make = safe(claim.manufacturer ?? '');
  return `warranty-claim${make ? `-${make}` : ''}-${ref}-${profile.key}.${profile.format}`;
}

// ---------------------------------------------------------------------------
// Profile selection
// ---------------------------------------------------------------------------

export function profilesFor(manufacturer: string | null | undefined, custom: readonly ExportProfile[]): ExportProfile[] {
  const m = (manufacturer ?? '').trim().toLowerCase();
  const matches = (p: ExportProfile) => p.manufacturerMatch.length === 0 || (m !== '' && p.manufacturerMatch.some((x) => x.trim().toLowerCase() === m));
  const own = custom.filter(matches);
  // Manufacturer-specific profiles first, then the account's generic ones, then built-ins.
  return [...own.filter((p) => p.manufacturerMatch.length > 0), ...own.filter((p) => p.manufacturerMatch.length === 0), ...BUILTIN_PROFILES];
}

/** PDF content as label/value rows plus a parts table, so drawing code stays dumb. */
export function buildPdfModel(profile: ExportProfile, claim: ClaimLike, packet: PacketLike | null) {
  const claimCols = profile.columns.filter((c) => !PART_SOURCES.has(c.source));
  const partCols = profile.layout === 'part_lines' ? profile.columns.filter((c) => PART_SOURCES.has(c.source)) : [];
  const fields = claimCols.map((c) => ({ label: c.header.trim(), value: sourceValue(c.source, claim, packet, null) }));
  const parts = partCols.length && packet
    ? packet.parts.slice(0, MAX_ROWS).map((p) => partCols.map((c) => sourceValue(c.source, claim, packet, p)))
    : [];
  return { title: profile.label, fields, partHeaders: partCols.map((c) => c.header.trim()), parts, missing: buildExport(profile, claim, packet).missing };
}
