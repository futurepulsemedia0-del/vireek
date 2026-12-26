// supabase/functions/_shared/call-scoring/normalize.ts
//
// Pure helpers (no Deno / network) for call scoring: transcript preparation, untrusted-model-output
// normalization and retry backoff. Shared by callIntelligence.ts (webhook, inline) and
// call-score-backfill (cron). Everything the model returns is treated as untrusted.

export const CALL_SCORING_VERSION = 1;
export const MAX_TRANSCRIPT_CHARS = 8000;
export const MAX_SCORE_ATTEMPTS = 5;
export const SEALED_PREFIX = "sealed://";

export type Sentiment = "positive" | "neutral" | "negative";
export type BookingOutcome = "booked" | "not_booked" | "already_scheduled" | "not_applicable";

export interface CallIntelligence {
  call_score: number;
  sentiment: Sentiment;
  lead_score: number;
  intent: string;
  booking_outcome: BookingOutcome;
  missed_opportunity_reason: string | null;
  recommended_follow_up: string | null;
  objections_raised: string[];
  objections_resolved: boolean | null;
  upsell_opportunities: string[];
  coaching_tip: string | null;
  memory_facts: string[];
}

const SENTIMENTS = new Set<string>(["positive", "neutral", "negative"]);
const OUTCOMES = new Set<string>(["booked", "not_booked", "already_scheduled", "not_applicable"]);
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export const isSealedTranscript = (t: unknown): boolean => typeof t === "string" && t.startsWith(SEALED_PREFIX);

/** Keeps the opening (greeting, intent) and the closing (outcome) of a long call instead of silently cutting the end. */
export function prepareTranscript(transcript: string, max = MAX_TRANSCRIPT_CHARS): string {
  const t = transcript.replace(/\r\n?/g, "\n").trim();
  if (t.length <= max) return t;
  const marker = (omitted: number) => `\n[... ${omitted} characters omitted ...]\n`;
  const reserve = marker(t.length).length;
  const head = Math.floor((max - reserve) * 0.6);
  const tail = max - reserve - head;
  return `${t.slice(0, head)}${marker(t.length - head - tail)}${t.slice(t.length - tail)}`;
}

/** Parses the first JSON object in a model reply (tolerates code fences and surrounding prose). */
export function extractJsonObject(text: string): Record<string, unknown> | null {
  const stripped = String(text ?? "").replace(/```(?:json)?/gi, "").trim();
  const tryParse = (s: string): Record<string, unknown> | null => {
    try {
      const v = JSON.parse(s);
      return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  const direct = tryParse(stripped);
  if (direct) return direct;
  const a = stripped.indexOf("{");
  const b = stripped.lastIndexOf("}");
  return a >= 0 && b > a ? tryParse(stripped.slice(a, b + 1)) : null;
}

/** 0-100 integer, or null when the value is missing, non-numeric or on an ambiguous 0-1 scale. */
export function toScore(v: unknown): number | null {
  let n: number;
  if (typeof v === "number") n = v;
  else if (typeof v === "string" && v.trim() !== "") n = Number(v);
  else return null;
  if (!Number.isFinite(n)) return null;
  if (n > 0 && n < 1) return null; // 0.85 could mean 85 or 0.85/10: never guess
  return Math.max(0, Math.min(100, Math.round(n)));
}

const clean = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};

const cleanList = (v: unknown, maxItems: number, maxLen: number, minLen = 1): string[] => {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of v) {
    const s = clean(item, maxLen);
    if (!s || s.length < minLen || seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase());
    out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
};

/** Validates the model reply. Returns null when a required score is missing/invalid (never fabricates a neutral 50). */
export function normalizeIntelligence(text: string): CallIntelligence | null {
  const raw = extractJsonObject(text);
  if (!raw) return null;
  const callScore = toScore(raw.call_score);
  const leadScore = toScore(raw.lead_score);
  if (callScore === null || leadScore === null) return null;

  const objections = cleanList(raw.objections_raised, 10, 120);
  const intent = (clean(raw.intent, 100) ?? "").toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");

  return {
    call_score: callScore,
    sentiment: SENTIMENTS.has(String(raw.sentiment)) ? (raw.sentiment as Sentiment) : "neutral",
    lead_score: leadScore,
    intent: intent || "unknown",
    booking_outcome: OUTCOMES.has(String(raw.booking_outcome)) ? (raw.booking_outcome as BookingOutcome) : "not_applicable",
    missed_opportunity_reason: clean(raw.missed_opportunity_reason, 500),
    recommended_follow_up: clean(raw.recommended_follow_up, 500),
    objections_raised: objections,
    objections_resolved: objections.length > 0 && typeof raw.objections_resolved === "boolean" ? raw.objections_resolved : null,
    upsell_opportunities: cleanList(raw.upsell_opportunities, 5, 120),
    coaching_tip: clean(raw.coaching_tip, 300),
    memory_facts: cleanList(raw.memory_facts, 5, 200, 3),
  };
}

/** Minutes to wait before retry number `attempts` (1-based): 5, 10, 20, 40 ... capped at 6 h. */
export function backoffMinutes(attempts: number): number {
  const n = Math.max(1, Math.floor(attempts));
  return Math.min(360, 5 * 2 ** (n - 1));
}
