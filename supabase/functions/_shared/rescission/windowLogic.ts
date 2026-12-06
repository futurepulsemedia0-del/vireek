// supabase/functions/_shared/rescission/windowLogic.ts
//
// Right-to-cancel (rescission) window logic: pure TypeScript, zero dependencies. Runs unchanged in Deno
// (edge function), Node (tests) and the browser (dashboard). The deadline itself is NOT computed here: the
// regulation-as-code engine (../compliance-rules/engine.ts, kind "rescission") owns holiday and weekday maths.
// This module only decides what to do with the engine's answer.
//
// The database re-checks every rule below (supabase/migrations/20290312000000_right_to_cancel.sql).
// NOT LEGAL ADVICE. Notice wording is data supplied by counsel; nothing in this file is statutory text.

import type { Finding } from "../compliance-rules/types.ts";

export const WINDOW_STATUSES = ["pending_notice", "open", "cancelled", "closed", "waived"] as const;
export type WindowStatus = (typeof WINDOW_STATUSES)[number];

/** What the screen shows. "notice_overdue" = the deadline passed and the required notice was never recorded. */
export type DisplayState = WindowStatus | "notice_overdue";

export const NOTICE_METHODS = ["in_person_paper", "mail", "email", "customer_link", "other"] as const;
export type NoticeMethod = (typeof NOTICE_METHODS)[number];

export const CANCEL_METHODS = ["mail", "email", "customer_link", "in_person", "other"] as const;
export type CancelMethod = (typeof CANCEL_METHODS)[number];

// ---------------------------------------------------------------------------
// Notice rendering
// ---------------------------------------------------------------------------

/** The only placeholders a notice template may use. Anything else is rejected, never silently blanked. */
export const NOTICE_PLACEHOLDERS = [
  "business_name",
  "business_address",
  "business_phone",
  "business_email",
  "license_number",
  "customer_name",
  "sale_date",
  "deadline_date",
  "cancel_url",
] as const;
export type NoticePlaceholder = (typeof NOTICE_PLACEHOLDERS)[number];

export const MAX_NOTICE_CHARS = 20_000;
const MAX_VALUE_CHARS = 300;
const PLACEHOLDER_RE = /\{\{\s*([a-z_]+)\s*\}\}/g;
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u2028\u2029]/g;

export type RenderResult =
  | { ok: true; text: string; used: NoticePlaceholder[] }
  | { ok: false; reason: "TEMPLATE_EMPTY" | "TEMPLATE_TOO_LONG" | "UNKNOWN_PLACEHOLDER" | "MISSING_VALUE"; detail: string[] };

function cleanValue(v: string): string {
  return v.replace(CONTROL_RE, " ").replace(/\s+/g, " ").trim().slice(0, MAX_VALUE_CHARS);
}

/**
 * Fill a counsel-approved template. A legal notice must never go out with a blank where a name or date
 * belongs, so a missing value is a hard failure that names the placeholder.
 */
export function renderNoticeText(
  template: string,
  values: Partial<Record<NoticePlaceholder, string | null | undefined>>,
): RenderResult {
  if (typeof template !== "string" || template.trim() === "") return { ok: false, reason: "TEMPLATE_EMPTY", detail: [] };
  if (template.length > MAX_NOTICE_CHARS) return { ok: false, reason: "TEMPLATE_TOO_LONG", detail: [String(template.length)] };

  const known = new Set<string>(NOTICE_PLACEHOLDERS);
  const used = new Set<NoticePlaceholder>();
  const unknown = new Set<string>();
  for (const m of template.matchAll(PLACEHOLDER_RE)) {
    if (known.has(m[1]!)) used.add(m[1] as NoticePlaceholder);
    else unknown.add(m[1]!);
  }
  // Catch malformed braces such as "{{ deadline_date" that the strict regex would leave in the output.
  const stripped = template.replace(PLACEHOLDER_RE, "");
  if (/\{\{|\}\}/.test(stripped)) unknown.add("(malformed placeholder)");
  if (unknown.size > 0) return { ok: false, reason: "UNKNOWN_PLACEHOLDER", detail: [...unknown].sort() };

  const missing: string[] = [];
  for (const k of used) {
    const raw = values[k];
    if (typeof raw !== "string" || cleanValue(raw) === "") missing.push(k);
  }
  if (missing.length > 0) return { ok: false, reason: "MISSING_VALUE", detail: missing.sort() };

  const text = template.replace(PLACEHOLDER_RE, (_m, key: string) => cleanValue(values[key as NoticePlaceholder] as string));
  return { ok: true, text, used: [...used].sort() };
}

// ---------------------------------------------------------------------------
// Choosing which engine finding governs the window
// ---------------------------------------------------------------------------

/**
 * The engine reports ONE deadline (the latest among applicable rescission rules). Pick the finding that
 * produced it. The engine's message embeds the deadline, so a finding governs only if it names that date.
 * Returns null when nothing matches: the caller must fail closed rather than guess a rule.
 */
export function pickGoverningRescission(findings: readonly Finding[], deadline: string | null): Finding | null {
  if (!deadline || !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return null;
  const candidates = findings.filter(
    (f) => f.kind === "rescission" && (f.status === "action" || f.status === "info") && f.message.includes(deadline),
  );
  if (candidates.length === 0) return null;
  // Prefer the most specific jurisdiction (a state rule over the federal one).
  return [...candidates].sort((a, b) => b.jurisdiction.length - a.jurisdiction.length || a.jurisdiction.localeCompare(b.jurisdiction))[0]!;
}

// ---------------------------------------------------------------------------
// State, timeliness, work hold
// ---------------------------------------------------------------------------

export interface WindowLike {
  status: WindowStatus;
  /** Instant the window closes (start of the day AFTER the deadline date, in the sale's timezone). */
  closesAt: string;
  noticeDeliveredAt: string | null;
  workHold: boolean;
}

function ms(iso: string | Date): number {
  return typeof iso === "string" ? Date.parse(iso) : iso.getTime();
}

export function displayState(w: Pick<WindowLike, "status" | "closesAt">, now: Date = new Date()): DisplayState {
  const closes = ms(w.closesAt);
  if (w.status === "pending_notice" && Number.isFinite(closes) && now.getTime() >= closes) return "notice_overdue";
  if (w.status === "open" && Number.isFinite(closes) && now.getTime() >= closes) return "closed";
  return w.status;
}

/** True when the notice was recorded only after the window had already closed. */
export function noticeWasLate(w: Pick<WindowLike, "closesAt" | "noticeDeliveredAt">): boolean {
  if (!w.noticeDeliveredAt) return false;
  return ms(w.noticeDeliveredAt) >= ms(w.closesAt);
}

/**
 * Was a cancellation sent in time? Mirrors rescission_is_timely() in SQL.
 * Customer-protective by design: if the required notice had not been delivered by the time the window
 * closed, a cancellation is treated as timely. TODO(counsel): confirm the rule per jurisdiction.
 */
export function isCancellationTimely(
  sentAt: string | Date,
  w: Pick<WindowLike, "closesAt" | "noticeDeliveredAt">,
): boolean {
  const sent = ms(sentAt);
  const closes = ms(w.closesAt);
  if (!Number.isFinite(sent) || !Number.isFinite(closes)) return false;
  if (sent < closes) return true;
  return noticeWasLate(w) || w.noticeDeliveredAt === null;
}

/** Work may not start while a window with a work hold is waiting for notice or still running. */
export function isWorkBlocked(w: WindowLike, now: Date = new Date()): boolean {
  if (!w.workHold) return false;
  if (w.status === "pending_notice") return true;
  if (w.status === "open") return now.getTime() < ms(w.closesAt);
  return false;
}

export function noticeComplete(copiesGiven: number, copiesRequired: number): boolean {
  return Number.isInteger(copiesGiven) && Number.isInteger(copiesRequired) && copiesRequired >= 1 && copiesGiven >= copiesRequired;
}

/** Whole hours left (rounded down, never negative); null once closed. */
export function hoursRemaining(closesAt: string, now: Date = new Date()): number | null {
  const left = ms(closesAt) - now.getTime();
  if (!Number.isFinite(left) || left <= 0) return null;
  return Math.floor(left / 3_600_000);
}

// ---------------------------------------------------------------------------
// Customer link token
// ---------------------------------------------------------------------------

const TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;
export function isWellFormedToken(t: unknown): t is string {
  return typeof t === "string" && TOKEN_RE.test(t);
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** 192 bits of CSPRNG output, base64url. Only its SHA-256 is ever stored. */
export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
