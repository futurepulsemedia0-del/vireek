// supabase/functions/_shared/ethics/ethicsReport.ts
//
// Pure helpers for the public speak-up intake (edge function `ethics-report`, page /speak-up):
// request schemas, limits, access-code generation and hashing. No Deno or network calls, so Vitest runs it.
//
// Privacy rules encoded here
//   * An anonymous report may not carry a name or contact (rejected, not silently dropped, so nobody believes
//     they left a way to be reached when they did not).
//   * The access code is the reporter's only credential. It is shown once; only SHA-256(code) is stored.
//   * Nothing in this module reads or stores an IP address.

import { strictObject, z } from "../http/zod.ts";

export const ETHICS_CATEGORIES = [
  "data_misuse", "security_bypass", "fraud", "harassment", "retaliation", "safety", "legal_breach", "other",
] as const;
export const ETHICS_RELATIONSHIPS = ["employee", "contractor", "partner", "customer", "other"] as const;
export type EthicsCategory = (typeof ETHICS_CATEGORIES)[number];
export type EthicsRelationship = (typeof ETHICS_RELATIONSHIPS)[number];

/** Must match the CHECK constraints in 20290315000000_ethics_reports.sql. */
export const ETHICS_LIMITS = {
  descriptionMin: 20,
  descriptionMax: 8000,
  peopleMax: 1000,
  whenMax: 200,
  nameMax: 120,
  contactMin: 3,
  contactMax: 254,
} as const;

export const CASE_REF_RE = /^SU-[0-9A-F]{8}$/;
const ACCESS_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 symbols, no 0/O/1/I
const ACCESS_LENGTH = 20; // 20 x 5 bits = 100 bits
const ACCESS_NORMALIZED_RE = /^[A-HJ-NP-Z2-9]{20}$/;

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[\d\s().-]{6,30}$/;

export const isReachable = (contact: string): boolean => EMAIL_RE.test(contact) || PHONE_RE.test(contact);

const text = (max: number, min = 1) => z.string().trim().min(min).max(max);

const submitSchema = strictObject({
  action: z.literal("submit"),
  category: z.enum(ETHICS_CATEGORIES),
  description: text(ETHICS_LIMITS.descriptionMax, ETHICS_LIMITS.descriptionMin),
  peopleInvolved: text(ETHICS_LIMITS.peopleMax).optional(),
  occurredWhen: text(ETHICS_LIMITS.whenMax).optional(),
  relationship: z.enum(ETHICS_RELATIONSHIPS).optional(),
  anonymous: z.boolean(),
  name: text(ETHICS_LIMITS.nameMax).optional(),
  contact: text(ETHICS_LIMITS.contactMax, ETHICS_LIMITS.contactMin).optional(),
  /** Honeypot: real people never fill it. */
  website: z.string().max(200).optional(),
}).superRefine((v, ctx) => {
  if (v.anonymous) {
    if (v.name !== undefined) ctx.addIssue({ code: "custom", path: ["name"], message: "An anonymous report cannot include a name." });
    if (v.contact !== undefined) ctx.addIssue({ code: "custom", path: ["contact"], message: "An anonymous report cannot include contact details." });
  } else if (v.contact === undefined) {
    ctx.addIssue({ code: "custom", path: ["contact"], message: "Contact details are required when the report is not anonymous." });
  } else if (!isReachable(v.contact)) {
    ctx.addIssue({ code: "custom", path: ["contact"], message: "Enter an email address or a phone number." });
  }
});

const statusSchema = strictObject({
  action: z.literal("status"),
  caseRef: z.string().trim().toUpperCase().regex(CASE_REF_RE, "Invalid case reference."),
  accessCode: z.string().max(64),
});

const availabilitySchema = strictObject({ action: z.literal("availability") });

/** The three request shapes. `submit` carries a refinement, so it is parsed on its own. */
export const ethicsSubmitSchema = submitSchema;
export const ethicsStatusSchema = statusSchema;
export const ethicsAvailabilitySchema = availabilitySchema;

/** One schema for the whole body: picks the right branch by `action`, rejects everything else. */
export const ethicsBodySchema = z.object({ action: z.string() }).passthrough().transform((raw, ctx) => {
  const pick = raw.action === "submit" ? submitSchema : raw.action === "status" ? statusSchema : raw.action === "availability" ? availabilitySchema : null;
  if (!pick) {
    ctx.addIssue({ code: "custom", path: ["action"], message: "Unknown action." });
    return z.NEVER;
  }
  const r = pick.safeParse(raw);
  if (!r.success) {
    for (const i of r.error.issues) ctx.addIssue({ ...i });
    return z.NEVER;
  }
  return r.data;
});
export type EthicsBody = z.output<typeof ethicsBodySchema>;

// ------------------------------------------------------------------ access code
/** "ABCD-EFGH-JKLM-NPQR-STUV". 100 bits from crypto.getRandomValues (256 % 32 = 0, so no modulo bias). */
export function generateAccessCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const bytes = random(ACCESS_LENGTH);
  let out = "";
  for (let i = 0; i < ACCESS_LENGTH; i++) {
    out += ACCESS_ALPHABET[bytes[i] % ACCESS_ALPHABET.length];
    if (i % 4 === 3 && i < ACCESS_LENGTH - 1) out += "-";
  }
  return out;
}

/** Accepts what people actually type: lower case, spaces, dashes. Returns null when it cannot be a code. */
export function normalizeAccessCode(input: string): string | null {
  const n = input.toUpperCase().replace(/[\s-]/g, "");
  return ACCESS_NORMALIZED_RE.test(n) ? n : null;
}

export async function hashAccessCode(normalized: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`vireek-speak-up|${normalized}`));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

// ------------------------------------------------------------------ generic handler notice (no report content)
export function handlerNoticeEmail(caseRef: string): { subject: string; html: string; text: string } {
  const subject = "A new speak-up report is waiting";
  const text = `A new report (${caseRef}) was received through the speak-up form. Open it with the case-handler access you were given for this channel. ` +
    "This notice contains no report content on purpose. Do not forward it.";
  const html = `<p>A new report (<strong>${caseRef}</strong>) was received through the speak-up form.</p>` +
    "<p>Open it with the case-handler access you were given for this channel. This notice contains no report content on purpose. Do not forward it.</p>";
  return { subject, html, text };
}
