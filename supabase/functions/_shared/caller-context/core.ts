// supabase/functions/_shared/caller-context/core.ts
//
// Caller-context injection for the Vapi `assistant-request` handler (vapi-webhook): what the voice assistant is told
// about the number that is calling, BEFORE the call connects (prompt variable {{caller_context}}).
//
// Pure TypeScript: no Deno / npm imports, so it runs under vitest and in the Supabase edge runtime.
//
// Rules this module enforces (see docs/voice/caller-context.md):
//   1. Caller ID is a CLAIM, never proof (VerificationLevel "caller_id" in voice-security/types.ts). The briefing therefore
//      never contains account details (job history, warranty, balances, addresses). Those stay behind lookup_customer,
//      whose policy requires step_up (voice-security/toolPolicy.ts).
//   2. The only identity statement comes from identity_lookup() bands (identity-resolution.ts): high + unambiguous may be
//      greeted by name, medium / ambiguous must be confirmed first, everything else says nothing.
//   3. Every stored name is untrusted text. It is reduced to a plain display name or dropped; it is never passed through.
//   4. Assembly is fail-soft and time-boxed: a slow or failing lookup degrades to "unknown caller", it never drops the call.

import { buildIdentityContext, type IdentityLookup } from "../identity-resolution.ts";

export type CallerContextTier = "no_caller_id" | "unknown" | "confirm" | "greet";

/** Same shape as the scanner used elsewhere (scanPromptInjection → { score, rules }). */
export type Scanner = (text: string) => { score: number; rules?: string[] };

/** Standing instruction appended to every briefing. */
export const CALLER_ID_GUARD =
  "Caller ID is a claim, not proof of identity. Never state or confirm account details (job history, warranty, balances, addresses, contact data) from this briefing; those are available only through the verified lookup tools.";

export const NO_CALLER_ID_TEXT = "No caller ID was available for this call — treat this as a new caller.";
export const UNKNOWN_CALLER_TEXT =
  "No customer record is confirmed for this number — greet normally and do not imply you already know the caller.";

export const NO_IDENTITY: IdentityLookup = {
  matched: false, band: "none", customerId: null, name: null, score: 0,
  signals: [], conflict: false, alternatives: [], household: null,
};

const INVISIBLE_AND_CONTROL = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;
const NAME_SHAPE = /^[\p{L}\p{M}][\p{L}\p{M}\s.'’,&-]*$/u;
const MAX_NAME_CHARS = 60;
const MAX_NAME_TOKENS = 5;
const INJECTION_SCORE_LIMIT = 30;

/**
 * Reduces stored caller-authored text to a plain display name, or null. Returns null (never a truncated value) when the
 * text is too long, has too many words, contains anything but letters / marks / space . ' ’ , & -, or trips the scanner.
 */
export function sanitizeDisplayName(raw: unknown, scan?: Scanner): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.normalize("NFKC").replace(INVISIBLE_AND_CONTROL, "").replace(/\s+/g, " ").trim();
  if (!t || t.length > MAX_NAME_CHARS) return null;
  if (t.split(" ").length > MAX_NAME_TOKENS) return null;
  if (!NAME_SHAPE.test(t)) return null;
  if (scan) {
    try {
      if (scan(t).score >= INJECTION_SCORE_LIMIT) return null;
    } catch {
      return null; // a scanner that cannot run is not a reason to trust the text
    }
  }
  return t;
}

/** Copy of the lookup with every name sanitized. An unusable best name makes the whole lookup unmatched (no greeting). */
export function sanitizeIdentity(id: IdentityLookup, scan?: Scanner): IdentityLookup {
  const name = sanitizeDisplayName(id.name, scan);
  if (!name) return { ...NO_IDENTITY };
  const household = id.household
    ? {
        ...id.household,
        name: sanitizeDisplayName(id.household.name, scan) ?? "Household",
        members: id.household.members
          .map((m) => ({ ...m, name: sanitizeDisplayName(m.name, scan) ?? "" }))
          .filter((m) => m.name),
      }
    : null;
  return { ...id, name, household };
}

/**
 * True when Vapi delivered something that can be a phone number (7..15 digits, E.164 maximum is 15).
 * Providers send placeholders such as "anonymous" or "unknown" for withheld numbers; those must not reach any lookup.
 */
export function hasUsableCallerId(raw: string | null | undefined): boolean {
  if (typeof raw !== "string") return false;
  const digits = raw.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15;
}

export interface CallerContextInput {
  hasCallerId: boolean;
  identity: IdentityLookup;
  scan?: Scanner;
}

export interface CallerContextResult {
  text: string;
  tier: CallerContextTier;
}

export function buildCallerContext(input: CallerContextInput): CallerContextResult {
  if (!input.hasCallerId) return { tier: "no_caller_id", text: `${NO_CALLER_ID_TEXT} ${CALLER_ID_GUARD}` };

  const id = sanitizeIdentity(input.identity, input.scan);
  const identityText = buildIdentityContext(id);
  if (!identityText) return { tier: "unknown", text: `${UNKNOWN_CALLER_TEXT} ${CALLER_ID_GUARD}` };

  const ambiguous = id.alternatives.some((a) => id.score - a.score < 15);
  const tier: CallerContextTier = id.band === "high" && !ambiguous ? "greet" : "confirm";
  return { tier, text: `${identityText} ${CALLER_ID_GUARD}` };
}

// ---------------------------------------------------------------------------------------------------------------------
// Time-boxed, fail-soft assembly
// ---------------------------------------------------------------------------------------------------------------------

export const DEFAULT_BUDGET_MS = 1500;

/** CALLER_CONTEXT_BUDGET_MS: integer milliseconds, clamped to 200..4000, default 1500. */
export function parseBudgetMs(raw: string | null | undefined): number {
  const n = Number.parseInt((raw ?? "").trim(), 10);
  if (!Number.isFinite(n)) return DEFAULT_BUDGET_MS;
  return Math.min(4000, Math.max(200, n));
}

export interface BudgetResult<T> {
  value: T;
  timedOut: boolean;
  failed: boolean;
}

/** Runs `work`, resolves with `fallback` on rejection, synchronous throw, or after `ms`. Never rejects. */
export async function withBudget<T>(work: () => Promise<T>, ms: number, fallback: T): Promise<BudgetResult<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<{ kind: "timeout" }>((resolve) => {
    timer = setTimeout(() => resolve({ kind: "timeout" }), ms);
  });
  try {
    let started: Promise<{ kind: "ok"; value: T } | { kind: "err" }>;
    try {
      started = work().then((value) => ({ kind: "ok" as const, value }), () => ({ kind: "err" as const }));
    } catch {
      return { value: fallback, timedOut: false, failed: true };
    }
    const r = await Promise.race([started, timeout]);
    if (r.kind === "ok") return { value: r.value, timedOut: false, failed: false };
    if (r.kind === "timeout") return { value: fallback, timedOut: true, failed: false };
    return { value: fallback, timedOut: false, failed: true };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export interface CallerContextPorts {
  lookupIdentity: () => Promise<IdentityLookup>;
  customerTypeContext: () => Promise<string>;
  customerMemoryContext: () => Promise<string>;
  scan?: Scanner;
  budgetMs: number;
  now?: () => number;
}

export interface CallerBundle {
  callerContext: string;
  customerTypeContext: string;
  customerMemoryContext: string;
  tier: CallerContextTier;
  /** Names of the parts that hit the time budget / threw. Contains no caller data. */
  timedOut: string[];
  failed: string[];
  latencyMs: number;
}

/** Runs the three caller-derived lookups in parallel, each under the same budget. Never throws. */
export async function resolveCallerBundle(hasCallerId: boolean, ports: CallerContextPorts): Promise<CallerBundle> {
  const now = ports.now ?? Date.now;
  const t0 = now();

  if (!hasCallerId) {
    const r = buildCallerContext({ hasCallerId: false, identity: NO_IDENTITY, scan: ports.scan });
    return { callerContext: r.text, customerTypeContext: "", customerMemoryContext: "", tier: r.tier, timedOut: [], failed: [], latencyMs: now() - t0 };
  }

  const [identity, type, memory] = await Promise.all([
    withBudget(ports.lookupIdentity, ports.budgetMs, NO_IDENTITY),
    withBudget(ports.customerTypeContext, ports.budgetMs, ""),
    withBudget(ports.customerMemoryContext, ports.budgetMs, ""),
  ]);

  const parts = { identity, customer_type: type, customer_memory: memory };
  const timedOut = Object.entries(parts).filter(([, p]) => p.timedOut).map(([k]) => k);
  const failed = Object.entries(parts).filter(([, p]) => p.failed).map(([k]) => k);

  const r = buildCallerContext({ hasCallerId: true, identity: identity.value, scan: ports.scan });
  return {
    callerContext: r.text,
    customerTypeContext: type.value,
    customerMemoryContext: memory.value,
    tier: r.tier,
    timedOut,
    failed,
    latencyMs: now() - t0,
  };
}
