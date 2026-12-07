// supabase/functions/_shared/billing/billingProfile.ts
//
// Pure helpers for the billing profile: invoice/checkout language and B2B tax ID capture.
// No tax rate, registration threshold or "is this ID valid" rule lives here: Stripe validates tax IDs and Stripe Tax decides
// tax. This file only whitelists the ID TYPES offered in the UI and rejects obviously malformed input before a Stripe call.
// [VERIFY] the type list and the locale lists below against Stripe's current documentation before release.

/* ----------------------------------------------------------------------------------------------- language */

/** App UI language (i18n) -> Stripe Checkout `locale`. Languages Checkout does not support map to "auto" (browser language). */
const CHECKOUT_LOCALE: Record<string, string> = {
  en: "en", es: "es", fr: "fr", de: "de", ja: "ja", zh: "zh",
  // ar, fa, hi: not offered by Stripe Checkout -> "auto"
};

/** App UI language -> Stripe customer.preferred_locales entry (language of invoices, receipts and the hosted invoice page). */
const INVOICE_LOCALE: Record<string, string> = {
  en: "en-US", es: "es-ES", fr: "fr-FR", de: "de-DE", ja: "ja-JP", zh: "zh-Hans-CN",
  // ar, fa, hi: no Stripe invoice language -> leave unset (Stripe falls back to English / the browser)
};

export type AppLanguage = keyof typeof INVOICE_LOCALE;

/** Every value invoiceLocaleFor() can return; the profiles_billing_locale_check constraint must list exactly these. */
export const STORED_INVOICE_LOCALES: readonly string[] = Object.values(INVOICE_LOCALE);

/** "de-AT", "DE", "de_DE" -> "de"; anything unusable -> null. */
export function baseLanguage(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const m = /^([a-zA-Z]{2,3})(?:[-_].*)?$/.exec(raw.trim());
  return m ? m[1].toLowerCase() : null;
}

export function checkoutLocaleFor(appLanguage: unknown): string {
  const b = baseLanguage(appLanguage);
  return (b && CHECKOUT_LOCALE[b]) || "auto";
}

/** null = do not set preferred_locales (never guess a language Stripe cannot render). */
export function invoiceLocaleFor(appLanguage: unknown): string | null {
  const b = baseLanguage(appLanguage);
  return (b && INVOICE_LOCALE[b]) || null;
}

/** Locales the profile may store (what invoiceLocaleFor can produce). */
export function isStoredInvoiceLocale(v: unknown): v is string {
  return typeof v === "string" && Object.values(INVOICE_LOCALE).includes(v);
}

/* ----------------------------------------------------------------------------------------------- tax IDs */

/**
 * Stripe `customers.createTaxId` types offered in the UI. Limited to the regions of the currencies Vireek can bill in
 * (see currencyPricing.ts). Stripe remains the validator; a wrong type/value is rejected by Stripe with a clear error.
 */
export const TAX_ID_TYPES = [
  { type: "eu_vat", label: "EU VAT number", example: "DE123456789" },
  { type: "gb_vat", label: "UK VAT number", example: "GB123456789" },
  { type: "ca_gst_hst", label: "Canada GST/HST number", example: "123456789RT0002" },
  { type: "au_abn", label: "Australia ABN", example: "12345678912" },
  { type: "ae_trn", label: "UAE tax registration number", example: "123456789012345" },
  { type: "tr_tin", label: "Turkey tax identification number", example: "0123456789" },
  { type: "us_ein", label: "US EIN", example: "12-3456789" },
] as const;

export type TaxIdType = (typeof TAX_ID_TYPES)[number]["type"];

export function isTaxIdType(v: unknown): v is TaxIdType {
  return typeof v === "string" && TAX_ID_TYPES.some((t) => t.type === v);
}

export type TaxIdCheck = { ok: true; type: TaxIdType; value: string } | { ok: false; message: string };

/** Trims, collapses inner spaces, upper-cases letters. Rejects control characters, markup and absurd lengths. */
export function checkTaxIdInput(type: unknown, value: unknown): TaxIdCheck {
  if (!isTaxIdType(type)) return { ok: false, message: "Choose a tax ID type from the list." };
  if (typeof value !== "string") return { ok: false, message: "Enter your tax ID." };
  const v = value.trim().replace(/\s+/g, "").toUpperCase();
  if (v.length < 4 || v.length > 32) return { ok: false, message: "That tax ID looks too short or too long." };
  if (!/^[A-Z0-9][A-Z0-9.\-/]*$/.test(v)) return { ok: false, message: "Use only letters, numbers, dots, dashes and slashes." };
  return { ok: true, type, value: v };
}

export interface TaxIdView {
  id: string;
  type: string;
  value: string;
  /** Stripe's verification state: pending | verified | unverified | unavailable. Display only; it never blocks checkout. */
  status: string;
}

/** Defensive mapping of a Stripe tax id object (or anything) into what the UI may show. */
export function toTaxIdView(raw: unknown): TaxIdView | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as { id?: unknown; type?: unknown; value?: unknown; verification?: { status?: unknown } | null };
  if (typeof r.id !== "string" || typeof r.type !== "string" || typeof r.value !== "string") return null;
  return { id: r.id, type: r.type, value: r.value, status: typeof r.verification?.status === "string" ? r.verification.status : "unavailable" };
}

/** Customers can hold many IDs; keep the list small and the UI honest. */
export const MAX_TAX_IDS = 5;
