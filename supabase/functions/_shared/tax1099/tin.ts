// TIN (SSN / EIN) validation + masking. Pure; never logs. Structural checks only — we cannot verify a TIN is
// IRS-matched (that is the IRS TIN Matching program, out of scope). TODO(counsel): confirm invalid-prefix rules you want enforced.

export type TinType = "ssn" | "ein";

export const digitsOnly = (v: string): string => v.replace(/[\s-]/g, "");

export type TinCheck = { ok: true; digits: string; last4: string } | { ok: false; reason: "format" | "type" | "invalid_pattern" };

export function validateTin(input: string, type: string): TinCheck {
  if (type !== "ssn" && type !== "ein") return { ok: false, reason: "type" };
  const d = digitsOnly(String(input ?? ""));
  if (!/^\d{9}$/.test(d)) return { ok: false, reason: "format" };
  if (/^(\d)\1{8}$/.test(d)) return { ok: false, reason: "invalid_pattern" };
  if (type === "ssn") {
    const area = d.slice(0, 3), group = d.slice(3, 5), serial = d.slice(5);
    if (area === "000" || area === "666" || area[0] === "9" || group === "00" || serial === "0000") return { ok: false, reason: "invalid_pattern" };
  } else if (d.slice(0, 2) === "00") {
    return { ok: false, reason: "invalid_pattern" };
  }
  return { ok: true, digits: d, last4: d.slice(-4) };
}

/** "***-**-6789" / "**-***6789" — never reveals more than the last four. */
export function maskTin(type: string | null, last4: string | null): string {
  if (!last4 || !/^\d{4}$/.test(last4)) return "";
  return type === "ein" ? `**-***${last4}` : `***-**-${last4}`;
}

export function formatTin(digits: string, type: TinType): string {
  return type === "ein" ? `${digits.slice(0, 2)}-${digits.slice(2)}` : `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
}
