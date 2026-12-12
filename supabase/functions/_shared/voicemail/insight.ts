// supabase/functions/_shared/voicemail/insight.ts
//
// Pure helpers for voicemail AI triage (no Deno / no network): prompt framing, untrusted-output normalisation,
// retry policy. The model only ever produces DISPLAY metadata (summary, urgency, intent, callback flag). Nothing
// here, or downstream, sends a message, dispatches, books or writes to a customer record.

export const URGENCIES = ["emergency", "urgent", "normal", "low"] as const;
export type Urgency = (typeof URGENCIES)[number];

export const INTENTS = [
  "service_request", "quote_request", "scheduling", "billing", "complaint", "follow_up", "spam_sales", "other",
] as const;
export type Intent = (typeof INTENTS)[number];

export interface VoicemailInsight {
  summary: string;
  urgency: Urgency;
  intent: Intent;
  callbackRequested: boolean;
  language: string | null;
}

export const MIN_TRANSCRIPT_CHARS = 20;
export const MAX_PROMPT_CHARS = 6000;
export const SUMMARY_MAX_CHARS = 400;
export const MAX_ATTEMPTS = 5;

const SEALED_PREFIX = "sealed://";
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u2028\u2029]/g;
const LANG_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;

const URGENCY_SET: ReadonlySet<string> = new Set(URGENCIES);
const INTENT_SET: ReadonlySet<string> = new Set(INTENTS);

/** A transcript worth sending to a model: present, not a sealed marker, long enough to judge. */
export function isUsableTranscript(t: string | null | undefined): t is string {
  if (typeof t !== "string") return false;
  if (t.startsWith(SEALED_PREFIX)) return false;
  return t.trim().length >= MIN_TRANSCRIPT_CHARS;
}

export function isSealedTranscript(t: string | null | undefined): boolean {
  return typeof t === "string" && t.startsWith(SEALED_PREFIX);
}

/**
 * User-message framing. The transcript is untrusted caller speech: it is fenced, any fence tokens inside it are
 * neutralised, and the task instruction (registered with the AI Router) tells the model to treat it as data.
 */
export function buildTriageMessage(transcript: string): string {
  const clean = transcript
    .replace(CONTROL, " ")
    .replace(/<\/?\s*voicemail\s*>/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_PROMPT_CHARS);
  return `<voicemail>\n${clean}\n</voicemail>`;
}

/** Model text -> object. Accepts plain JSON or JSON wrapped in prose / code fences. null when unparseable. */
export function parseModelJson(text: unknown): Record<string, unknown> | null {
  if (typeof text !== "string") return null;
  const tryParse = (s: string): Record<string, unknown> | null => {
    try {
      const v: unknown = JSON.parse(s);
      return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  const direct = tryParse(text.trim());
  if (direct) return direct;
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  return a >= 0 && b > a ? tryParse(text.slice(a, b + 1)) : null;
}

function cleanSummary(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(CONTROL, " ").replace(/\s+/g, " ").trim();
  if (!s) return null;
  return s.length > SUMMARY_MAX_CHARS ? `${s.slice(0, SUMMARY_MAX_CHARS - 1).trimEnd()}…` : s;
}

/**
 * Untrusted model output -> a validated insight, or null (caller records a retryable failure).
 * `emergencyFlag` is calls.is_emergency from the existing pipeline: it is a FLOOR, the model can raise urgency but never lower it.
 */
export function normalizeInsight(raw: unknown, ctx: { emergencyFlag: boolean }): VoicemailInsight | null {
  const obj = typeof raw === "string" ? parseModelJson(raw) : raw !== null && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!obj) return null;
  const summary = cleanSummary(obj.summary);
  if (!summary) return null;

  const u = typeof obj.urgency === "string" ? obj.urgency.trim().toLowerCase() : "";
  const modelUrgency: Urgency = URGENCY_SET.has(u) ? (u as Urgency) : "normal";
  const i = typeof obj.intent === "string" ? obj.intent.trim().toLowerCase() : "";
  const intent: Intent = INTENT_SET.has(i) ? (i as Intent) : "other";
  const lang = typeof obj.language === "string" ? obj.language.trim() : "";

  return {
    summary,
    urgency: ctx.emergencyFlag ? "emergency" : modelUrgency,
    intent,
    callbackRequested: obj.callback_requested === true,
    language: LANG_RE.test(lang.toLowerCase()) ? lang.toLowerCase() : null,
  };
}

/** Backoff after a failed attempt (seconds). attempt is the number of attempts already made (1-based). */
export function retryDelaySeconds(attempt: number): number {
  const table = [60, 120, 300, 900, 3600];
  const idx = Math.min(Math.max(Math.floor(attempt) - 1, 0), table.length - 1);
  return table[idx];
}

/** Error CLASS for the queue row (<= 120 chars, never message content: provider errors can echo prompts). */
export function errorClass(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  if (/timeout|timed out|abort/i.test(msg)) return "ai_timeout";
  if (/rate|429|quota/i.test(msg)) return "ai_rate_limited";
  if (/budget|paused/i.test(msg)) return "ai_budget";
  if (/json|parse/i.test(msg)) return "ai_parse";
  return "ai_error";
}
