// supabase/functions/_shared/on-call-transfer/plan.ts
//
// Pure logic (no I/O, no Deno APIs) for transferring a live call to the person who is on call.
// Used by vapi-webhook `transfer-destination-request`. Unit-tested in plan.test.ts.
//
// Rules:
//  - Candidates are ordered, validated (E.164), de-duplicated. Nothing is ever guessed.
//  - Emergency calls: on-call rotation -> legacy jsonb schedule -> emergency rule -> human_request rule
//    (only when the caller asked for a human) -> forwarding number. This keeps today's order
//    (legacy schedule, emergency rule, human_request rule, forwarding) and puts the rotation first.
//  - Non-emergency calls never go to the on-call person: human_request rule (only when asked) -> forwarding number.
//  - The legacy schedule is evaluated in the business time zone (it used UTC before).
//  - The spoken briefing is sanitized and length-capped; caller-supplied text is untrusted.

export const E164_RE = /^\+[1-9]\d{6,14}$/;
export const isE164 = (v: unknown): v is string => typeof v === "string" && E164_RE.test(v);

export type TransferSource =
  | "on_call_rotation"
  | "legacy_schedule"
  | "emergency_rule"
  | "human_request_rule"
  | "profile_escalation"
  | "forwarding_number";

export interface LegacyOnCallRule {
  type: "weekday" | "even_odd" | "date_range";
  days?: number[];
  parity?: "even" | "odd";
  start?: string;
  end?: string;
}
export interface LegacyOnCallEntry {
  id?: string;
  label?: string;
  phone?: string;
  rule?: LegacyOnCallRule;
}

export interface Candidate {
  source: TransferSource;
  phone: string;
  memberId: string | null;
}

export interface CandidateInput {
  isEmergency: boolean;
  humanRequested: boolean;
  rotation?: { memberId: string | null; phone: string | null | undefined } | null;
  legacySchedule?: LegacyOnCallEntry[] | null;
  emergencyRule?: string | null;
  humanRequestRule?: string | null;
  profileEscalation?: string | null;
  forwardingNumber?: string | null;
  now: Date;
  timeZone?: string | null;
}

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Calendar fields of `now` in `timeZone`; an invalid or empty zone falls back to UTC. */
export function localParts(now: Date, timeZone?: string | null): { weekday: number; day: number; ymd: string } {
  const zones = [timeZone && timeZone.trim() ? timeZone.trim() : "UTC", "UTC"];
  for (const tz of zones) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: tz, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit",
      }).formatToParts(now);
      const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
      const weekday = WEEKDAY_INDEX[get("weekday")];
      if (weekday === undefined) continue;
      return { weekday, day: Number(get("day")), ymd: `${get("year")}-${get("month")}-${get("day")}` };
    } catch {
      /* invalid zone: try the next one */
    }
  }
  return { weekday: now.getUTCDay(), day: now.getUTCDate(), ymd: now.toISOString().slice(0, 10) };
}

/** First legacy entry (top to bottom) whose rule matches `now` in the business time zone. */
export function resolveLegacyScheduleTarget(
  schedule: LegacyOnCallEntry[] | null | undefined,
  now: Date,
  timeZone?: string | null,
): string | null {
  if (!Array.isArray(schedule) || schedule.length === 0) return null;
  const { weekday, day, ymd } = localParts(now, timeZone);
  for (const entry of schedule) {
    if (!entry || !isE164(entry.phone)) continue;
    const rule = entry.rule;
    if (!rule) continue;
    if (rule.type === "weekday" && Array.isArray(rule.days) && rule.days.includes(weekday)) return entry.phone;
    if (rule.type === "even_odd" && (rule.parity === "even" || rule.parity === "odd")) {
      if ((rule.parity === "even") === (day % 2 === 0)) return entry.phone;
    }
    if (rule.type === "date_range" && typeof rule.start === "string" && typeof rule.end === "string") {
      if (ymd >= rule.start && ymd <= rule.end) return entry.phone;
    }
  }
  return null;
}

/** Ordered, validated, de-duplicated transfer candidates. Empty when nothing valid exists. */
export function buildTransferCandidates(input: CandidateInput): Candidate[] {
  const out: Candidate[] = [];
  const seen = new Set<string>();
  const push = (source: TransferSource, phone: string | null | undefined, memberId: string | null = null) => {
    if (!isE164(phone) || seen.has(phone)) return;
    seen.add(phone);
    out.push({ source, phone, memberId });
  };

  if (input.isEmergency) {
    push("on_call_rotation", input.rotation?.phone, input.rotation?.memberId ?? null);
    push("legacy_schedule", resolveLegacyScheduleTarget(input.legacySchedule, input.now, input.timeZone));
    push("emergency_rule", input.emergencyRule);
  }
  if (input.humanRequested) push("human_request_rule", input.humanRequestRule);
  if (input.isEmergency || input.humanRequested) push("profile_escalation", input.profileEscalation);
  push("forwarding_number", input.forwardingNumber);
  return out;
}

// ---------------------------------------------------------------- briefing --

export const BRIEFING_MAX_CHARS = 280;

/** Plain speakable text only: letters, digits, space and . , ' - : ; everything else becomes a space. */
export function sanitizeSpeech(text: unknown, max: number): string {
  if (typeof text !== "string") return "";
  const cleaned = text
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N} .,'\-:]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= max) return cleaned;
  const cut = cleaned.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim();
}

export interface BriefingContext {
  isEmergency: boolean;
  callerName?: string | null;
  issue?: string | null;
  address?: string | null;
  language?: string | null;
}

/** Short spoken introduction for the person receiving the call. Empty string when there is nothing useful to say. */
export function buildBriefing(ctx: BriefingContext, max = BRIEFING_MAX_CHARS): string {
  const name = sanitizeSpeech(ctx.callerName, 40);
  const issue = sanitizeSpeech(ctx.issue, 140);
  const address = sanitizeSpeech(ctx.address, 70);
  const language = sanitizeSpeech(ctx.language, 20);
  if (!name && !issue && !address) return "";
  const parts = [ctx.isEmergency ? "Vireek emergency call." : "Vireek call transfer."];
  if (name) parts.push(`Caller: ${name}.`);
  if (issue) parts.push(`Issue: ${issue}.`);
  if (address) parts.push(`Address: ${address}.`);
  if (language) parts.push(`Language: ${language}.`);
  parts.push("Connecting the caller now.");
  return sanitizeSpeech(parts.join(" "), max);
}

// ----------------------------------------------------------------- output --

export type TransferMode = "cold" | "warm_message";

/** Warm only when the plan allows it, the feature is on, and there is something to say; otherwise cold (today's behaviour). */
export function chooseTransferMode(a: { warmEntitled: boolean; featureOn: boolean; briefing: string }): TransferMode {
  return a.warmEntitled && a.featureOn && a.briefing.length > 0 ? "warm_message" : "cold";
}

export interface VapiNumberDestination {
  type: "number";
  number: string;
  message: string;
  transferPlan?: { mode: "warm-transfer-say-message"; message: string };
}

/**
 * Shape returned to Vapi for `transfer-destination-request`.
 * `type`, `number`, `message` are what the repo already returns. `transferPlan` follows Vapi's published
 * TransferPlan (mode "warm-transfer-say-message" + message; Twilio-only per Vapi docs). That Vapi honours
 * transferPlan inside this specific webhook response is NOT live-verified: keep it behind the feature flag.
 */
export function buildDestination(a: {
  candidate: Candidate;
  mode: TransferMode;
  briefing: string;
  callerMessage: string;
}): VapiNumberDestination {
  const base: VapiNumberDestination = { type: "number", number: a.candidate.phone, message: a.callerMessage };
  if (a.mode === "warm_message" && a.briefing) {
    base.transferPlan = { mode: "warm-transfer-say-message", message: a.briefing };
  }
  return base;
}

/** Last four digits only, for the attempt ledger. Never the full number. */
export const last4 = (phone: string): string => phone.replace(/\D/g, "").slice(-4);
