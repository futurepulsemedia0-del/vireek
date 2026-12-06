// ACH authorization (Reg E / NACHA) — pure helpers (no Deno/Node-only APIs; WebCrypto only). Unit-tested under vitest.
//
// LEGAL STATUS: the wording below is an engineering DRAFT. It is never shown to customers until counsel has approved it
// AND the approved version string is set in the ACH_AUTHORIZATION_APPROVED_VERSION secret (see isAchTextApproved).
// TODO(counsel): review/replace every sentence in the constants below, then change ACH_AUTH_TEXT_VERSION (drop "DRAFT").
import { formatMoney } from "../paymentPlans/logic.ts";

/** Bump on ANY wording change. A version containing "DRAFT" can never be approved. */
export const ACH_AUTH_TEXT_VERSION = "v1-DRAFT";

export type AchAuthorizationType = "recurring" | "single";

export interface AchScheduleLine { label: string; cents: number; dueDate: string | null }

export interface AchTextInput {
  merchantName: string;
  customerName: string;
  type: AchAuthorizationType;
  currency: string;
  schedule: AchScheduleLine[];
  /** Retry policy of the plan (only used for recurring). */
  maxAttempts: number;
  retryIntervalDays: number;
  /** One line from the plan's own terms about late fees (already buildTerms-derived), or null when none apply. */
  lateFeeSentence: string | null;
  /** How the customer reaches the business. Never invented: null falls back to "the contact details in your messages". */
  merchantContact: string | null;
}

// ---------------------------------------------------------------------------------------------------------------
// Wording constants. TODO(counsel): all of these.
// ---------------------------------------------------------------------------------------------------------------
const W = {
  authRecurring: (m: string) =>
    `I authorize ${m} to electronically debit (ACH) the bank account I provide in the next step for the payments listed below, on or after each due date.`,
  authSingle: (m: string) =>
    `I authorize ${m} to electronically debit (ACH) the bank account I provide in the next step for the one payment listed below.`,
  signer: "I confirm that I am an authorized signer on that bank account.",
  retry: (n: number, d: number) =>
    `If a debit is returned unpaid, the business may try again up to ${n} time${n === 1 ? "" : "s"} in total, ${d} day${d === 1 ? "" : "s"} apart.`,
  varying: "The amount debited can be higher than the scheduled amount only by a late fee that is described in the plan terms.",
  // TODO(counsel): the stop-payment lead time (commonly 3 business days under Reg E) and whether a varying-amount notice is needed.
  revoke: (contact: string) =>
    `You can revoke this authorization at any time. Use the revocation link in the copy we send you, or contact ${contact}. A revocation stops future debits. To stop a debit that is already scheduled, tell us at least 3 business days before its date.`,
  copy: "We will send you a copy of this authorization.",
  agree: "By checking the box and continuing, I agree to this authorization.",
} as const;

const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();

/** Deterministic: the same input always yields byte-identical text (the page and the POST both rebuild it and compare hashes). */
export function buildAchAuthorizationText(i: AchTextInput): { version: string; body: string } {
  const merchant = clean(i.merchantName) || "the business";
  const contact = i.merchantContact ? clean(i.merchantContact) : `${merchant} using the contact details in your payment plan messages`;
  const money = (c: number) => formatMoney(c, i.currency);
  const lines = i.schedule.map((l) => `- ${clean(l.label)}: ${money(l.cents)}${l.dueDate ? `, due ${l.dueDate}` : ""}`);
  const parts: string[] = [
    "Bank debit (ACH) authorization",
    i.type === "recurring" ? W.authRecurring(merchant) : W.authSingle(merchant),
    lines.join("\n"),
  ];
  if (i.lateFeeSentence) parts.push(`${clean(i.lateFeeSentence)} ${W.varying}`);
  if (i.type === "recurring") parts.push(W.retry(Math.max(1, i.maxAttempts), Math.max(1, i.retryIntervalDays)));
  parts.push(W.signer, W.revoke(contact), W.copy, W.agree);
  return { version: ACH_AUTH_TEXT_VERSION, body: parts.join("\n\n") };
}

/** Fail closed: bank options are offered only when counsel's approved version equals this build's version. */
export function isAchTextApproved(approvedVersion: string | null | undefined, version: string = ACH_AUTH_TEXT_VERSION): boolean {
  if (!approvedVersion || !version) return false;
  if (/draft/i.test(version)) return false;
  return approvedVersion.trim() === version;
}

export const authorizationTypeFor = (autoCharge: boolean): AchAuthorizationType => (autoCharge ? "recurring" : "single");

// ---------------------------------------------------------------------------------------------------------------
// Hashing / tokens
// ---------------------------------------------------------------------------------------------------------------
const toHex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

export async function sha256Hex(text: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

export const TOKEN_RE = /^[0-9a-f]{64}$/;

/** 256 bits of CSPRNG output, hex. Only its SHA-256 is stored. */
export function generateRevocationToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)).buffer);
}

export const isWellFormedToken = (t: string | null | undefined): t is string => typeof t === "string" && TOKEN_RE.test(t);

export const hashToken = (token: string) => sha256Hex(token);

// ---------------------------------------------------------------------------------------------------------------
// Request metadata
// ---------------------------------------------------------------------------------------------------------------
const IPV4 = /^(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const IPV6 = /^[0-9a-f:]{2,45}$/i;

export function isPlausibleIp(v: string): boolean {
  if (IPV4.test(v)) return true;
  return v.includes(":") && IPV6.test(v) && (v.match(/:/g)?.length ?? 0) >= 2 && !/:::/.test(v);
}

/** Cloudflare / platform headers first, then the left-most X-Forwarded-For hop. Returns null rather than a guess. */
export function extractClientIp(headers: { get(name: string): string | null }): string | null {
  const candidates = [headers.get("cf-connecting-ip"), headers.get("x-real-ip"), (headers.get("x-forwarded-for") ?? "").split(",")[0]];
  for (const raw of candidates) {
    const v = (raw ?? "").trim();
    if (v && isPlausibleIp(v)) return v.slice(0, 64);
  }
  return null;
}

export function sanitizeUserAgent(ua: string | null | undefined): string | null {
  const v = (ua ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 512);
  return v || null;
}

// ---------------------------------------------------------------------------------------------------------------
// Consent form
// ---------------------------------------------------------------------------------------------------------------
export type ConsentChoice = "card" | "bank";

export interface ConsentFormResult {
  choice: ConsentChoice | null;
  agreed: boolean;
  version: string;
  hash: string;
}

export function parseConsentForm(form: { get(name: string): FormDataEntryValue | string | null }): ConsentFormResult {
  const str = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : "");
  const c = str("choice");
  return { choice: c === "card" || c === "bank" ? c : null, agreed: str("agree") === "on", version: str("v").slice(0, 64), hash: str("h").slice(0, 64) };
}

export type ConsentVerdict = "ok" | "needs_agreement" | "text_changed" | "no_choice";

/** The customer must have seen exactly the text we are about to store. */
export function verifyConsent(f: ConsentFormResult, current: { version: string; hash: string }): ConsentVerdict {
  if (!f.choice) return "no_choice";
  if (f.choice === "card") return "ok";
  if (f.version !== current.version || f.hash !== current.hash) return "text_changed";
  return f.agreed ? "ok" : "needs_agreement";
}

// ---------------------------------------------------------------------------------------------------------------
// Notices
// ---------------------------------------------------------------------------------------------------------------
export function consentCopyEmail(v: { merchantName: string; customerName: string; body: string; copyUrl: string }): { subject: string; text: string } {
  return {
    subject: `Your bank debit authorization for ${clean(v.merchantName) || "your payment plan"}`,
    text: `Hi ${clean(v.customerName)}, this is your copy of the bank debit authorization you agreed to.\n\n${v.body}\n\nView it or revoke it any time: ${v.copyUrl}`,
  };
}

export function consentCopySms(v: { merchantName: string; copyUrl: string }): string {
  return `${clean(v.merchantName) || "Your business"}: you authorized bank debits for your payment plan. Read your copy or revoke it any time: ${v.copyUrl}`;
}

export function revocationNotice(v: { merchantName: string; customerName: string; last4: string | null }): { subject: string; text: string } {
  const acct = v.last4 ? ` ending ${v.last4}` : "";
  return {
    subject: "Your bank debit authorization was revoked",
    text: `Hi ${clean(v.customerName)}, we received your request. ${clean(v.merchantName) || "The business"} will no longer debit your bank account${acct} under this authorization. A debit that is already in progress may still complete. Questions? Contact ${clean(v.merchantName) || "the business"}.`,
  };
}

export function debitBlockedNotice(v: { customerName: string; amountLabel: string; payUrl: string }): { subject: string; text: string } {
  return {
    subject: `Action needed: ${v.amountLabel} payment`,
    text: `Hi ${clean(v.customerName)}, we could not debit your bank account for ${v.amountLabel} because the bank debit authorization is no longer active. You can pay or authorize again here: ${v.payUrl}`,
  };
}
