// supabase/functions/_shared/demo/demoPolicy.ts
//
// Pure rules for the public "Talk to Sarah" demo (typed chat + voice gate). No Deno or npm imports, so the same
// file runs in edge functions and in Vitest.
//
// Error contract (backward compatible with src/lib/aiStream.ts, which reads `error` as a string):
//   { "error": "<English text>", "code": "<DemoErrorCode>", "retry_after"?: seconds }
// The web client localizes by `code`; the English `error` text is only a fallback for older clients.

export const DEMO_MAX_MESSAGE_CHARS = 400;
export const DEMO_MAX_HISTORY_MESSAGES = 12;
export const DEMO_MAX_BODY_BYTES = 16 * 1024;

export const DEMO_LOCALES = ["en", "es", "zh", "hi", "fr", "de", "ar", "fa", "ja"] as const;
export type DemoLocale = (typeof DEMO_LOCALES)[number];

export type DemoErrorCode =
  | "bad_request"
  | "message_required"
  | "message_too_long"
  | "payload_too_large"
  | "method_not_allowed"
  | "rate_limited"
  | "daily_cap"
  | "stopped"
  | "unavailable"
  | "ai_unavailable"
  | "timeout"
  | "internal";

export const DEMO_ERROR_STATUS: Record<DemoErrorCode, number> = {
  bad_request: 400,
  message_required: 400,
  message_too_long: 400,
  payload_too_large: 413,
  method_not_allowed: 405,
  rate_limited: 429,
  daily_cap: 429,
  stopped: 503,
  unavailable: 503,
  ai_unavailable: 503,
  timeout: 504,
  internal: 500,
};

export const DEMO_ERROR_TEXT: Record<DemoErrorCode, string> = {
  bad_request: "Invalid request.",
  message_required: "Message is required.",
  message_too_long: `Message is too long (max ${DEMO_MAX_MESSAGE_CHARS} characters).`,
  payload_too_large: "Request is too large.",
  method_not_allowed: "Method not allowed",
  rate_limited:
    "You've hit the demo message limit for now — please try again in a bit, or start your free trial to keep chatting with the real thing.",
  daily_cap: "The live demo has reached its limit for today. Please try again later, or start your free trial.",
  stopped: "The live demo is paused right now. Please try again later.",
  unavailable: "The live demo is temporarily unavailable. Please try again in a moment.",
  ai_unavailable: "I'm having trouble responding right now — please try again in a moment.",
  timeout: "That took too long. Please try again.",
  internal: "Something went wrong. Please try again.",
};

/** The one line Sarah says when the provider chain produced no text at all (rare). */
export const DEMO_EMPTY_REPLY: Record<DemoLocale, string> = {
  en: "Sorry, could you say that again?",
  es: "Perdona, ¿puedes repetirlo?",
  zh: "抱歉，您能再说一遍吗？",
  hi: "माफ़ कीजिए, क्या आप फिर से कह सकते हैं?",
  fr: "Désolée, pouvez-vous répéter ?",
  de: "Entschuldigung, könnten Sie das bitte wiederholen?",
  ar: "عذرًا، هل يمكنك أن تعيد ما قلته؟",
  fa: "ببخشید، می‌شود دوباره بگویید؟",
  ja: "すみません、もう一度おっしゃっていただけますか？",
};

export function normalizeLocale(raw: unknown): DemoLocale {
  if (typeof raw !== "string") return "en";
  const base = raw.slice(0, 2).toLowerCase();
  return (DEMO_LOCALES as readonly string[]).includes(base) ? (base as DemoLocale) : "en";
}

export interface DemoTurn {
  role: "user" | "assistant";
  content: string;
}

export type ParsedDemoChat =
  | { ok: true; message: string; history: DemoTurn[]; locale: DemoLocale }
  | { ok: false; code: DemoErrorCode };

// C0/C1 controls except TAB and LF, plus explicit bidi embedding/override/isolate characters.
// ZWNJ (U+200C) and ZWJ (U+200D) are deliberately kept: Persian, Arabic and Indic scripts need them.
const STRIP = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;

export function cleanText(input: string): string {
  return input.replace(STRIP, "").trim();
}

function codePointLength(s: string): number {
  let n = 0;
  for (const _ of s) n++;
  return n;
}

function clip(s: string, max: number): string {
  if (codePointLength(s) <= max) return s;
  return Array.from(s).slice(0, max).join("");
}

/**
 * Validates and normalizes an untrusted chat request body. Never throws.
 * History entries that are not {role: "user"|"assistant", content: non-empty string} are dropped rather than
 * coerced, so a malformed or hostile client cannot smuggle other roles (e.g. "system") into the model input.
 */
export function parseDemoChatBody(raw: unknown): ParsedDemoChat {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, code: "bad_request" };
  const body = raw as Record<string, unknown>;
  if (typeof body.message !== "string") return { ok: false, code: "message_required" };
  const message = cleanText(body.message);
  if (!message) return { ok: false, code: "message_required" };
  if (codePointLength(message) > DEMO_MAX_MESSAGE_CHARS) return { ok: false, code: "message_too_long" };

  const history: DemoTurn[] = [];
  if (Array.isArray(body.history)) {
    for (const entry of body.history.slice(-DEMO_MAX_HISTORY_MESSAGES)) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as Record<string, unknown>;
      if ((e.role !== "user" && e.role !== "assistant") || typeof e.content !== "string") continue;
      const content = clip(cleanText(e.content), DEMO_MAX_MESSAGE_CHARS);
      if (content) history.push({ role: e.role, content });
    }
  }
  return { ok: true, message, history, locale: normalizeLocale(body.locale) };
}

/**
 * Reads at most `maxBytes` of the request body. Returns null when the body is larger (declared or actual).
 * Does not buffer an oversized body: it stops reading and cancels the stream.
 */
export async function readBodyCapped(req: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(merged);
}

export function demoErrorResponse(
  code: DemoErrorCode,
  cors: Record<string, string>,
  retryAfterSeconds?: number,
): Response {
  const headers: Record<string, string> = { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" };
  const payload: Record<string, unknown> = { error: DEMO_ERROR_TEXT[code], code };
  if (retryAfterSeconds && retryAfterSeconds > 0) {
    headers["Retry-After"] = String(Math.ceil(retryAfterSeconds));
    payload.retry_after = Math.ceil(retryAfterSeconds);
  }
  return new Response(JSON.stringify(payload), { status: DEMO_ERROR_STATUS[code], headers });
}
