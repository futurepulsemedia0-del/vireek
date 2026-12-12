// supabase/functions/_shared/call-summary-email/compose.ts
//
// Pure (no I/O, no Deno/Node APIs) engine behind the per-call summary email.
// Used by the edge function call-summary-email-sweep and unit-tested with vitest.
//
// Guarantees:
//  - Only facts stored on the calls row are used; nothing is invented.
//  - The call summary is AI-written from untrusted caller speech: control characters are dropped, URLs are removed
//    (a caller must not be able to plant a phishing link in an email to the owner) and the length is capped.
//  - No transcript and no recording URL ever enter the email; the dashboard link is the only way to them.
//  - Header injection is impossible: subject text never contains CR/LF.

import { renderEmail, resolveLocale } from "../email-kit/layout.ts";

export const SUPPORTED_EMAIL_LOCALES = ["en", "es", "zh", "hi", "fr", "de", "ar", "fa", "ja"] as const;
export type EmailLocale = (typeof SUPPORTED_EMAIL_LOCALES)[number];

export const CALL_SUMMARY_LIMITS = { summary: 1200, name: 80, phone: 32, subject: 120, status: 40 } as const;

export interface CallSummaryPrefs {
  enabled: boolean;
  include_team: boolean;
  min_duration_seconds: number;
  skip_spam: boolean;
  include_caller_phone: boolean;
}

export const DEFAULT_PREFS: CallSummaryPrefs = {
  enabled: true,
  include_team: false,
  min_duration_seconds: 10,
  skip_spam: true,
  include_caller_phone: true,
};

export interface CallSummaryCall {
  id: string;
  caller_name: string | null;
  caller_phone: string | null;
  call_datetime: string | null;
  duration_seconds: number | null;
  summary: string | null;
  status: string | null;
  is_emergency: boolean;
}

interface Strings {
  subject: string;
  unknown: string;
  noSummary: string;
  caller: string;
  phone: string;
  when: string;
  duration: string;
  outcome: string;
  emergency: string;
  open: string;
  status: Record<"new_lead" | "booked" | "missed" | "callback_requested" | "spam", string>;
}

const STRINGS: Record<EmailLocale, Strings> = {
  en: { subject: "Call summary", unknown: "Unknown caller", noSummary: "No summary was recorded for this call.", caller: "Caller", phone: "Phone", when: "When", duration: "Duration", outcome: "Outcome", emergency: "Emergency call", open: "Open calls",
    status: { new_lead: "New lead", booked: "Booked", missed: "Missed", callback_requested: "Callback requested", spam: "Spam" } },
  es: { subject: "Resumen de llamada", unknown: "Llamante desconocido", noSummary: "No se registró ningún resumen de esta llamada.", caller: "Llamante", phone: "Teléfono", when: "Cuándo", duration: "Duración", outcome: "Resultado", emergency: "Llamada de emergencia", open: "Abrir llamadas",
    status: { new_lead: "Nuevo cliente potencial", booked: "Reservada", missed: "Perdida", callback_requested: "Devolver llamada", spam: "Spam" } },
  zh: { subject: "通话摘要", unknown: "未知来电者", noSummary: "本次通话未记录摘要。", caller: "来电者", phone: "电话", when: "时间", duration: "时长", outcome: "结果", emergency: "紧急来电", open: "打开通话记录",
    status: { new_lead: "新线索", booked: "已预约", missed: "未接", callback_requested: "请求回电", spam: "垃圾来电" } },
  hi: { subject: "कॉल सारांश", unknown: "अज्ञात कॉलर", noSummary: "इस कॉल का कोई सारांश दर्ज नहीं हुआ।", caller: "कॉलर", phone: "फ़ोन", when: "समय", duration: "अवधि", outcome: "परिणाम", emergency: "आपातकालीन कॉल", open: "कॉल खोलें",
    status: { new_lead: "नया लीड", booked: "बुक हो गया", missed: "छूटी हुई कॉल", callback_requested: "कॉलबैक अनुरोध", spam: "स्पैम" } },
  fr: { subject: "Résumé d'appel", unknown: "Appelant inconnu", noSummary: "Aucun résumé n'a été enregistré pour cet appel.", caller: "Appelant", phone: "Téléphone", when: "Quand", duration: "Durée", outcome: "Résultat", emergency: "Appel d'urgence", open: "Ouvrir les appels",
    status: { new_lead: "Nouveau prospect", booked: "Rendez-vous pris", missed: "Manqué", callback_requested: "Rappel demandé", spam: "Spam" } },
  de: { subject: "Anrufzusammenfassung", unknown: "Unbekannter Anrufer", noSummary: "Für diesen Anruf wurde keine Zusammenfassung erfasst.", caller: "Anrufer", phone: "Telefon", when: "Zeitpunkt", duration: "Dauer", outcome: "Ergebnis", emergency: "Notfallanruf", open: "Anrufe öffnen",
    status: { new_lead: "Neuer Lead", booked: "Termin gebucht", missed: "Verpasst", callback_requested: "Rückruf gewünscht", spam: "Spam" } },
  ar: { subject: "ملخص المكالمة", unknown: "متصل غير معروف", noSummary: "لم يتم تسجيل ملخص لهذه المكالمة.", caller: "المتصل", phone: "الهاتف", when: "الوقت", duration: "المدة", outcome: "النتيجة", emergency: "مكالمة طارئة", open: "فتح المكالمات",
    status: { new_lead: "عميل محتمل جديد", booked: "تم الحجز", missed: "فائتة", callback_requested: "طلب معاودة اتصال", spam: "مزعجة" } },
  fa: { subject: "خلاصه تماس", unknown: "تماس‌گیرنده ناشناس", noSummary: "برای این تماس خلاصه‌ای ثبت نشده است.", caller: "تماس‌گیرنده", phone: "تلفن", when: "زمان", duration: "مدت", outcome: "نتیجه", emergency: "تماس اضطراری", open: "باز کردن تماس‌ها",
    status: { new_lead: "مشتری بالقوه جدید", booked: "رزرو شده", missed: "بی‌پاسخ", callback_requested: "درخواست تماس مجدد", spam: "هرزنامه" } },
  ja: { subject: "通話の要約", unknown: "不明な発信者", noSummary: "この通話の要約は記録されていません。", caller: "発信者", phone: "電話番号", when: "日時", duration: "通話時間", outcome: "結果", emergency: "緊急の通話", open: "通話一覧を開く",
    status: { new_lead: "新規リード", booked: "予約済み", missed: "不在着信", callback_requested: "折り返し希望", spam: "スパム" } },
};

export function pickLocale(raw: string | null | undefined): EmailLocale {
  return resolveLocale(raw, SUPPORTED_EMAIL_LOCALES) as EmailLocale;
}

/** Plain text only: control chars out, URLs out, whitespace collapsed, hard length cap. Never throws. */
export function cleanText(input: unknown, max: number): string {
  if (typeof input !== "string") return "";
  const noCtl = input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, "");
  const noUrl = noCtl.replace(/\b(?:https?:\/\/|ftp:\/\/|www\.)\S+/gi, "").replace(/\b[a-z0-9.-]+\.(?:com|net|org|io|co|info|biz|xyz|ru|cn|top|click|link)\/\S*/gi, "");
  const lines = noUrl.split(/\r?\n/).map((l) => l.replace(/[ \t]+/g, " ").trim());
  const joined = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (joined.length <= max) return joined;
  const cut = joined.slice(0, max - 1);
  return `${cut.replace(/\s+\S*$/, "") || cut}…`;
}

export function maskPhone(phone: string | null | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 4 ? `••••${digits.slice(-4)}` : "";
}

export function formatDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return "";
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function formatWhen(iso: string | null | undefined, locale: EmailLocale, timeZone = "UTC"): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const tz = (() => {
    try {
      new Intl.DateTimeFormat("en", { timeZone });
      return timeZone;
    } catch {
      return "UTC";
    }
  })();
  const text = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(new Date(t));
  return tz === "UTC" ? `${text} UTC` : text;
}

export type SendDecision = { send: true } | { send: false; reason: "disabled" | "too_short" | "spam" | "no_data" };
/** pbx-voice mirrors its calls into `calls` with this fixed line; it is not a real summary, so it is not shown as one. */
const GENERIC_PBX_SUMMARY = /^Phone system (?:inbound|outbound|internal) call$/i;

export function decideSend(call: CallSummaryCall, prefsIn: Partial<CallSummaryPrefs> | null): SendDecision {
  const prefs = { ...DEFAULT_PREFS, ...(prefsIn ?? {}) };
  if (!prefs.enabled) return { send: false, reason: "disabled" };
  if (call.duration_seconds == null) return { send: false, reason: "no_data" };
  if (prefs.skip_spam && call.status === "spam") return { send: false, reason: "spam" };
  // An emergency call is never dropped for being short.
  if (!call.is_emergency && call.duration_seconds < prefs.min_duration_seconds) return { send: false, reason: "too_short" };
  return { send: true };
}

const RTL = new Set<EmailLocale>(["ar", "fa"]);

/**
 * email-kit/layout.ts only ships localized chrome for en and fa (a pinned behaviour, see emailKit.test.ts), so for the
 * other locales it emits lang="en" dir="ltr". Our own copy is localized, so the document shell must match it:
 * correct lang, and dir="rtl" with right-aligned text for Arabic. Footer chrome stays English until layout.ts gains
 * those translations.
 */
export function applyLocaleShell(html: string, locale: EmailLocale): string {
  if (html.startsWith(`<!doctype html><html lang="${locale}"`)) return html;
  const rtl = RTL.has(locale);
  const out = html.replace('<html lang="en" dir="ltr"', `<html lang="${locale}" dir="${rtl ? "rtl" : "ltr"}"`);
  return rtl ? out.replace(/text-align:left/g, "text-align:right") : out;
}

export interface BuildInput {
  locale: string | null | undefined;
  call: CallSummaryCall;
  prefs: Partial<CallSummaryPrefs> | null;
  siteUrl: string;
  businessName?: string | null;
  timeZone?: string | null;
}

export interface BuiltEmail {
  subject: string;
  html: string;
  text: string;
}

export function buildCallSummaryEmail(i: BuildInput): BuiltEmail {
  const prefs = { ...DEFAULT_PREFS, ...(i.prefs ?? {}) };
  const locale = pickLocale(i.locale);
  const t = STRINGS[locale];
  const c = i.call;

  const name = cleanText(c.caller_name, CALL_SUMMARY_LIMITS.name);
  const phoneRaw = cleanText(c.caller_phone, CALL_SUMMARY_LIMITS.phone);
  const phone = prefs.include_caller_phone ? phoneRaw : maskPhone(phoneRaw);
  const who = name || phone || t.unknown;
  const duration = formatDuration(c.duration_seconds);
  const when = formatWhen(c.call_datetime, locale, i.timeZone ?? "UTC");
  const cleanedSummary = cleanText(c.summary, CALL_SUMMARY_LIMITS.summary);
  const body = !cleanedSummary || GENERIC_PBX_SUMMARY.test(cleanedSummary) ? t.noSummary : cleanedSummary;
  const statusKey = (c.status ?? "") as keyof Strings["status"];
  const outcome = t.status[statusKey] ?? "";

  const facts: Array<[string, string]> = [];
  if (name) facts.push([t.caller, name]);
  if (phone) facts.push([t.phone, phone]);
  if (when) facts.push([t.when, when]);
  if (duration) facts.push([t.duration, duration]);
  if (outcome) facts.push([t.outcome, outcome]);
  if (c.is_emergency) facts.push([t.emergency, "!"]);

  const site = i.siteUrl.replace(/\/$/, "");
  const subject = `${c.is_emergency ? "⚠ " : ""}${t.subject}: ${who}`.replace(/[\r\n]+/g, " ").slice(0, CALL_SUMMARY_LIMITS.subject);
  const preheader = [who, duration].filter(Boolean).join(" · ");

  const rendered = renderEmail({
    locale,
    subject,
    preheader,
    title: `${t.subject}`,
    body,
    severity: c.is_emergency ? "high" : "info",
    facts,
    action: { label: t.open, url: `${site}/dashboard/calls` },
    siteUrl: site,
    preferencesUrl: `${site}/dashboard/settings`,
    brandName: i.businessName ? cleanText(i.businessName, CALL_SUMMARY_LIMITS.name) || undefined : undefined,
  });
  return { subject: rendered.subject, html: applyLocaleShell(rendered.html, locale), text: rendered.text };
}

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

/** Owner first, then team members; lower-cased, validated, de-duplicated, capped. */
export function resolveRecipients(owner: string | null | undefined, team: Array<string | null | undefined>, includeTeam: boolean, cap = 10): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of [owner, ...(includeTeam ? team : [])]) {
    const e = (raw ?? "").trim().toLowerCase();
    if (!e || e.length > 254 || !EMAIL_RE.test(e) || seen.has(e)) continue;
    seen.add(e);
    out.push(e);
    if (out.length >= cap) break;
  }
  return out;
}

/** Retry delay in seconds after the Nth failed attempt: 4, 8, 16, 32 min …, capped at 60 min. */
export function backoffSeconds(attempts: number): number {
  const n = Math.max(1, Math.min(10, Math.floor(attempts)));
  return Math.min(60 * 60, 2 ** n * 120);
}
