// IRS-oriented 1099 filing CSV (one row per recipient per form). NO filing automation: this is a file the owner reviews and
// uploads/keys into their own filing channel.
// TODO(owner): map FILING_COLUMNS to the header names of the current IRS IRIS bulk-upload template you use (not verified offline).
import { formatTin, type TinType } from "./tin.ts";

export interface ReportPayee {
  id: string; legal_name: string; business_name: string | null; address_line1: string | null; address_line2: string | null;
  city: string | null; state: string | null; postal_code: string | null; email: string | null; tin_type: TinType | null; tin_last4: string | null;
  nec_cents: number; rents_cents: number; other_cents: number; needs_filing: boolean;
}

export const FILING_COLUMNS = [
  "Form Type", "Tax Year", "Recipient TIN Type", "Recipient TIN", "Recipient Name", "Business Name / DBA",
  "Address Line 1", "Address Line 2", "City", "State", "ZIP", "Email",
  "Nonemployee Compensation (NEC Box 1)", "Rents (MISC Box 1)", "Other Income (MISC Box 3)", "Federal Income Tax Withheld (Box 4)", "Account Number",
] as const;

const dollars = (c: number) => (Math.round(c) / 100).toFixed(2);

/** RFC-4180 quoting + spreadsheet formula-injection guard for text that came from users/vendors. */
export function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export type SkipReason = "missing_tin" | "tin_unreadable" | "missing_address" | "missing_name";
export interface Skipped { id: string; name: string; reasons: SkipReason[] }

export interface BuildInput {
  year: number;
  payees: ReportPayee[];
  /** payee id → full digits; omit for a masked export. */
  tins?: Map<string, string>;
  maskedLabel?: (type: TinType | null, last4: string | null) => string;
}

export function buildFilingCsv(i: BuildInput): { csv: string; exported: number; skipped: Skipped[] } {
  const rows: string[] = [FILING_COLUMNS.map(csvCell).join(",")];
  const skipped: Skipped[] = [];
  let exported = 0;
  for (const p of i.payees) {
    if (!p.needs_filing) continue;
    const reasons: SkipReason[] = [];
    if (!p.legal_name?.trim()) reasons.push("missing_name");
    if (!p.address_line1 || !p.city || !p.state || !p.postal_code) reasons.push("missing_address");
    let tinCell = "";
    if (!p.tin_type || !p.tin_last4) reasons.push("missing_tin");
    else if (i.tins) {
      const d = i.tins.get(p.id);
      if (!d) reasons.push("tin_unreadable"); else tinCell = formatTin(d, p.tin_type);
    } else tinCell = i.maskedLabel ? i.maskedLabel(p.tin_type, p.tin_last4) : `****${p.tin_last4}`;
    if (reasons.length) { skipped.push({ id: p.id, name: p.legal_name, reasons }); continue; }

    const common = [i.year, p.tin_type!.toUpperCase(), tinCell, p.legal_name, p.business_name, p.address_line1, p.address_line2, p.city, p.state, p.postal_code, p.email];
    if (p.nec_cents > 0) rows.push(["NEC", ...common, dollars(p.nec_cents), "", "", "0.00", p.id].map(csvCell).join(","));
    if (p.rents_cents > 0 || p.other_cents > 0) rows.push(["MISC", ...common, "", dollars(p.rents_cents), dollars(p.other_cents), "0.00", p.id].map(csvCell).join(","));
    exported++;
  }
  return { csv: "\uFEFF" + rows.join("\r\n") + "\r\n", exported, skipped };
}
