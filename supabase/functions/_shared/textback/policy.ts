// supabase/functions/_shared/textback/policy.ts
//
// Pure decision + message-composition logic for Missed-Call Text-Back.
// Runtime-agnostic (Deno + Node/Vitest): NO imports, NO I/O. The database glue lives in service.ts.
//
// Contract: decideTextBack() answers "may this missed call get an automatic text right now?" from facts the
// caller has already loaded. It never throws; every refusal carries a stable machine reason.

export const TEXT_BACK_LOCALES = ["en", "es", "fr", "de", "ar", "fa", "hi", "ja", "zh"] as const;
export type TextBackLocale = (typeof TEXT_BACK_LOCALES)[number];

export interface TextBackSettings {
  enabled: boolean;
  /** One text-back per caller number within this window (enforced atomically in the database). */
  cooldownMinutes: number;
  /** A missed call older than this is never texted (guards carrier-log reconciliation of old calls). */
  maxAgeMinutes: number;
  includeVoicemail: boolean;
  includeBookingLink: boolean;
  appendOptOut: boolean;
  callbackEnabled: boolean;
  locale: TextBackLocale;
  /** Tenant-written message; null = use the workflow step body, then the localized default. */
  body: string | null;
}

export const DEFAULT_SETTINGS: TextBackSettings = {
  enabled: true,
  cooldownMinutes: 60,
  maxAgeMinutes: 30,
  includeVoicemail: true,
  includeBookingLink: true,
  appendOptOut: true,
  callbackEnabled: true,
  locale: "en",
  body: null,
};

export const LIMITS = {
  cooldownMinutes: { min: 1, max: 1440 },
  maxAgeMinutes: { min: 5, max: 1440 },
  bodyMaxChars: 320,
  totalMaxChars: 480,
  varMaxChars: 60,
} as const;

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

/** Builds settings from an untrusted DB row (snake_case) or partial input; unknown/invalid values fall back to defaults. */
export function normalizeSettings(row: Record<string, unknown> | null | undefined): TextBackSettings {
  const r = row ?? {};
  const bool = (k: string, d: boolean) => (typeof r[k] === "boolean" ? (r[k] as boolean) : d);
  const locale = (TEXT_BACK_LOCALES as readonly string[]).includes(String(r.locale)) ? (r.locale as TextBackLocale) : DEFAULT_SETTINGS.locale;
  const rawBody = typeof r.body === "string" ? sanitizeText(r.body) : "";
  return {
    enabled: bool("enabled", DEFAULT_SETTINGS.enabled),
    cooldownMinutes: clampInt(r.cooldown_minutes, LIMITS.cooldownMinutes.min, LIMITS.cooldownMinutes.max, DEFAULT_SETTINGS.cooldownMinutes),
    maxAgeMinutes: clampInt(r.max_age_minutes, LIMITS.maxAgeMinutes.min, LIMITS.maxAgeMinutes.max, DEFAULT_SETTINGS.maxAgeMinutes),
    includeVoicemail: bool("include_voicemail", DEFAULT_SETTINGS.includeVoicemail),
    includeBookingLink: bool("include_booking_link", DEFAULT_SETTINGS.includeBookingLink),
    appendOptOut: bool("append_opt_out", DEFAULT_SETTINGS.appendOptOut),
    callbackEnabled: bool("callback_enabled", DEFAULT_SETTINGS.callbackEnabled),
    locale,
    body: rawBody.length > 0 ? rawBody.slice(0, LIMITS.bodyMaxChars) : null,
  };
}

// ---------------------------------------------------------------- phone

/** Strict E.164 shape check (after the caller's normalizePhone). */
export function isE164(phone: string | null | undefined): phone is string {
  return typeof phone === "string" && /^\+[1-9]\d{7,14}$/.test(phone);
}

// ---------------------------------------------------------------- decision

export type SkipReason =
  | "disabled"
  | "no_phone"
  | "invalid_phone"
  | "own_number"
  | "ai_agent_caller"
  | "spam"
  | "stale_call"
  | "voicemail_excluded"
  | "caller_reached"
  | "already_booked";

export interface TextBackCall {
  status: string | null;
  isVoicemail: boolean;
  callerKind: string | null;
  callDatetime: string | null;
  bookingOutcome: string | null;
}

export interface TextBackFacts {
  settings: TextBackSettings;
  now: Date;
  /** Already passed through normalizePhone(); null when the run has no phone. */
  phone: string | null;
  /** The tenant's own numbers, already normalized. */
  ownNumbers: readonly string[];
  call: TextBackCall;
  /** A later, non-missed, non-voicemail call from the same number exists. */
  laterContact: boolean;
  /** The linked lead has moved past stage 'new'. */
  leadProgressed: boolean;
}

export type TextBackDecision = { send: true } | { send: false; reason: SkipReason };

export function decideTextBack(f: TextBackFacts): TextBackDecision {
  const deny = (reason: SkipReason): TextBackDecision => ({ send: false, reason });
  if (!f.settings.enabled) return deny("disabled");
  if (!f.phone) return deny("no_phone");
  if (!isE164(f.phone)) return deny("invalid_phone");
  if (f.ownNumbers.includes(f.phone)) return deny("own_number");
  if (f.call.callerKind === "ai_agent") return deny("ai_agent_caller");
  if (f.call.status === "spam") return deny("spam");
  const t = f.call.callDatetime ? Date.parse(f.call.callDatetime) : NaN;
  // An unparseable time is treated as stale: texting on unknown timing is worse than not texting.
  if (!Number.isFinite(t) || f.now.getTime() - t > f.settings.maxAgeMinutes * 60_000) return deny("stale_call");
  if (f.call.isVoicemail && !f.settings.includeVoicemail) return deny("voicemail_excluded");
  if (f.laterContact) return deny("caller_reached");
  if (f.call.bookingOutcome === "booked" || f.call.status === "booked" || f.leadProgressed) return deny("already_booked");
  return { send: true };
}

/** Same eligibility, but for the 10-minute callback step: it must not depend on the call being fresh. */
export function callbackStillNeeded(f: Omit<TextBackFacts, "now"> & { now?: Date }): TextBackDecision {
  const deny = (reason: SkipReason): TextBackDecision => ({ send: false, reason });
  if (!f.settings.enabled || !f.settings.callbackEnabled) return deny("disabled");
  if (!f.phone) return deny("no_phone");
  if (!isE164(f.phone)) return deny("invalid_phone");
  if (f.ownNumbers.includes(f.phone)) return deny("own_number");
  if (f.call.callerKind === "ai_agent") return deny("ai_agent_caller");
  if (f.call.status === "spam") return deny("spam");
  if (f.laterContact) return deny("caller_reached");
  if (f.call.bookingOutcome === "booked" || f.call.status === "booked" || f.leadProgressed) return deny("already_booked");
  return { send: true };
}

// ---------------------------------------------------------------- message

/** Defaults are written for a customer reading a text from a business that missed their call. */
export const DEFAULT_BODIES: Record<TextBackLocale, string> = {
  en: "Sorry we missed your call at {{business_name}}. Reply here or call us back and we'll get you taken care of.",
  es: "Lamentamos no haber podido atender tu llamada en {{business_name}}. Responde a este mensaje o vuelve a llamarnos y te ayudamos enseguida.",
  fr: "Désolé, nous n'avons pas pu prendre votre appel chez {{business_name}}. Répondez ici ou rappelez-nous, nous nous occupons de vous.",
  de: "Entschuldigung, wir haben Ihren Anruf bei {{business_name}} verpasst. Antworten Sie hier oder rufen Sie uns zurück, wir kümmern uns darum.",
  ar: "عذرًا، فاتتنا مكالمتك إلى {{business_name}}. ردّ على هذه الرسالة أو اتصل بنا مجددًا وسنهتم بطلبك.",
  fa: "ببخشید، تماس شما با {{business_name}} را از دست دادیم. به همین پیام پاسخ دهید یا دوباره تماس بگیرید تا رسیدگی کنیم.",
  hi: "क्षमा करें, हम {{business_name}} पर आपकी कॉल नहीं ले सके। इस संदेश का जवाब दें या हमें दोबारा कॉल करें, हम आपकी मदद करेंगे।",
  ja: "{{business_name}}です。お電話に出られず申し訳ありません。このメッセージへの返信、またはお電話をいただければ対応いたします。",
  zh: "抱歉，我们错过了您打给{{business_name}}的电话。请直接回复本消息或回拨，我们会尽快为您处理。",
};

/** The keyword stays the English "STOP" in every locale: carriers and the opt-out handler match that word. */
export const OPT_OUT_LINES: Record<TextBackLocale, string> = {
  en: "Reply STOP to opt out.",
  es: "Responde STOP para no recibir más mensajes.",
  fr: "Répondez STOP pour vous désinscrire.",
  de: "STOP antworten, um keine Nachrichten mehr zu erhalten.",
  ar: "أرسل STOP لإلغاء الاشتراك.",
  fa: "برای لغو دریافت پیام، STOP را ارسال کنید.",
  hi: "बंद करने के लिए STOP लिखकर भेजें।",
  ja: "配信停止はSTOPと返信してください。",
  zh: "回复STOP可退订。",
};

/** Strips control characters and collapses whitespace. Used on every string that ends up in an SMS. */
export function sanitizeText(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/ {2,}/g, " ")
    .trim();
}

/** Template variables come from call data (untrusted). Letters, digits, space and light punctuation only; no links. */
export function sanitizeVar(v: unknown): string {
  if (v === null || v === undefined) return "";
  return sanitizeText(String(v))
    .replace(/[^\p{L}\p{N} .,'’&-]/gu, "")
    .slice(0, LIMITS.varMaxChars)
    .trim();
}

const ALLOWED_VARS = new Set(["business_name", "customer_name"]);

/** Replaces {{business_name}} / {{customer_name}} only; any other placeholder is removed, never echoed. */
export function renderTextBackTemplate(template: string, vars: Record<string, unknown>): string {
  const out = template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, key: string) => (ALLOWED_VARS.has(key) ? sanitizeVar(vars[key]) : ""));
  return sanitizeText(out);
}

export interface ComposeInput {
  settings: TextBackSettings;
  /** The workflow step's own body (used when the tenant has not written one). */
  stepBody: string | null;
  vars: { business_name: string; customer_name?: string | null };
  /** Tracked booking link already built and validated by buildTrackedBookingLink; null = none. */
  bookingLink: string | null;
}

/** Precedence: tenant body > workflow step body > localized default. The opt-out line is always last and never truncated. */
export function composeTextBackBody(i: ComposeInput): string {
  const locale = i.settings.locale;
  const template = i.settings.body ?? (i.stepBody && sanitizeText(i.stepBody).length > 0 ? sanitizeText(i.stepBody) : DEFAULT_BODIES[locale]);
  const vars = { business_name: i.vars.business_name || "our team", customer_name: i.vars.customer_name ?? "" };
  let main = renderTextBackTemplate(template, vars).slice(0, LIMITS.bodyMaxChars);
  const link = i.settings.includeBookingLink && i.bookingLink ? `${locale === "en" ? "Book online" : ""}${locale === "en" ? ": " : ""}${i.bookingLink}` : "";
  const optOut = i.settings.appendOptOut ? OPT_OUT_LINES[locale] : "";
  const tail = [link, optOut].filter(Boolean).join(" ");
  const budget = LIMITS.totalMaxChars - (tail ? tail.length + 1 : 0);
  if (main.length > budget) main = main.slice(0, Math.max(0, budget)).replace(/\s+\S*$/, "").trim();
  return [main, tail].filter(Boolean).join(" ");
}
