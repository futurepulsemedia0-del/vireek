// supabase/functions/_shared/compliance/dsarCorrection.ts
//
// Pure validation for DSAR CORRECTIONS. The database function public.dsar_apply_correction() enforces the same
// rules again (this copy gives staff precise errors before a round trip). CORRECTABLE_FIELDS must stay equal
// to the seed in supabase/migrations/20290312000100_dsar_access_correct.sql; dsarCorrection.test.ts compares them.
//
// Identity and billing columns (profiles.email, plan, stripe ids, ...) are intentionally absent.

export type CorrectionKind = "text" | "email" | "phone";

export interface CorrectableField {
  table: string;
  column: string;
  ownerColumn: "id" | "user_id";
  kind: CorrectionKind;
  maxLength: number;
}

export const CORRECTABLE_FIELDS: readonly CorrectableField[] = [
  { table: "profiles", column: "full_name", ownerColumn: "id", kind: "text", maxLength: 120 },
  { table: "profiles", column: "company_name", ownerColumn: "id", kind: "text", maxLength: 200 },
  { table: "profiles", column: "legal_business_name", ownerColumn: "id", kind: "text", maxLength: 200 },
  { table: "profiles", column: "phone", ownerColumn: "id", kind: "phone", maxLength: 40 },
  { table: "customers", column: "name", ownerColumn: "user_id", kind: "text", maxLength: 200 },
  { table: "customers", column: "email", ownerColumn: "user_id", kind: "email", maxLength: 254 },
  { table: "customers", column: "phone", ownerColumn: "user_id", kind: "phone", maxLength: 40 },
  { table: "customers", column: "address", ownerColumn: "user_id", kind: "text", maxLength: 500 },
  { table: "customer_contacts", column: "full_name", ownerColumn: "user_id", kind: "text", maxLength: 200 },
  { table: "customer_contacts", column: "email", ownerColumn: "user_id", kind: "email", maxLength: 254 },
  { table: "customer_contacts", column: "phone", ownerColumn: "user_id", kind: "phone", maxLength: 40 },
  { table: "leads", column: "name", ownerColumn: "user_id", kind: "text", maxLength: 200 },
  { table: "leads", column: "email", ownerColumn: "user_id", kind: "email", maxLength: 254 },
  { table: "leads", column: "phone", ownerColumn: "user_id", kind: "phone", maxLength: 40 },
];

export function findCorrectableField(table: unknown, column: unknown): CorrectableField | null {
  return CORRECTABLE_FIELDS.find((f) => f.table === table && f.column === column) ?? null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[0-9()\-. ]{5,40}$/;
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

export interface CorrectionInput {
  requestId: string;
  table: string;
  rowId: string;
  column: string;
  value: string;
  idempotencyKey: string;
}

export type CorrectionValidation =
  | { ok: true; value: CorrectionInput; field: CorrectableField }
  | { ok: false; code: "validation" | "field_not_correctable" | "value_invalid"; error: string };

/** Normalised value (trimmed; email lower-cased) or null when invalid for this field. */
export function normalizeCorrectionValue(field: CorrectableField, raw: unknown): string | null {
  if (typeof raw !== "string" || CONTROL_RE.test(raw)) return null;
  let v = raw.trim();
  if (v.length < 1 || v.length > field.maxLength) return null;
  if (field.kind === "email") {
    v = v.toLowerCase();
    if (!EMAIL_RE.test(v)) return null;
  } else if (field.kind === "phone") {
    const digits = v.replace(/\D/g, "").length;
    if (!PHONE_RE.test(v) || digits < 5 || digits > 15) return null;
  }
  return v;
}

export function validateCorrectionInput(raw: unknown): CorrectionValidation {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  for (const k of ["requestId", "rowId", "idempotencyKey"] as const) {
    if (typeof src[k] !== "string" || !UUID_RE.test(src[k] as string)) return { ok: false, code: "validation", error: `${k} must be a UUID.` };
  }
  const field = findCorrectableField(src.table, src.column);
  if (!field) return { ok: false, code: "field_not_correctable", error: "That field cannot be corrected through this process." };
  const value = normalizeCorrectionValue(field, src.value);
  if (value === null) return { ok: false, code: "value_invalid", error: `The new value is not valid for ${field.table}.${field.column}.` };
  return {
    ok: true,
    field,
    value: {
      requestId: (src.requestId as string).toLowerCase(),
      table: field.table,
      rowId: (src.rowId as string).toLowerCase(),
      column: field.column,
      value,
      idempotencyKey: (src.idempotencyKey as string).toLowerCase(),
    },
  };
}

/** Maps a message raised by the database functions to an HTTP answer. Unknown messages are 500 and never echoed. */
export function mapDsarDbError(message: string | undefined): { code: string; status: number; message: string } {
  const m = message ?? "";
  const table: Record<string, { code: string; status: number; message: string }> = {
    DSAR_NOT_ELIGIBLE: { code: "not_eligible", status: 409, message: "This request is not in a state that allows that action (or identity is not fully verified)." },
    DSAR_FIELD_NOT_CORRECTABLE: { code: "field_not_correctable", status: 422, message: "That field cannot be corrected through this process." },
    DSAR_VALUE_INVALID: { code: "value_invalid", status: 422, message: "The new value is not valid for that field." },
    DSAR_ROW_NOT_FOUND: { code: "row_not_found", status: 404, message: "No such record for this account." },
    DSAR_NOTE_REQUIRED: { code: "note_required", status: 422, message: "A written reason of at least 10 characters is required." },
    DSAR_NOTHING_DONE: { code: "nothing_done", status: 409, message: "Nothing has been done for this request yet, so it cannot be marked completed." },
    DSAR_TABLE_NOT_EXPORTABLE: { code: "table_not_exportable", status: 409, message: "That table is not part of the export." },
  };
  for (const key of Object.keys(table)) if (m.includes(key)) return table[key];
  return { code: "server_error", status: 500, message: "Something went wrong." };
}
