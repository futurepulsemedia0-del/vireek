// Time-zone-correct building blocks for the voice booking tools (book_appointment / check_availability).
// Pure functions + three tiny DB helpers. Reuses the capacity engine's zone maths; no second implementation.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";
import { formatSlotLocal, localDateKey, safeTimezone, zonedToUtc } from "./capacityEngine.ts";
import { hasExplicitOffset, hasTimeOfDay, looksZoned, parseIsoWallClock, type WallClock } from "./datetimeOffset.ts";

const pad = (n: number) => String(n).padStart(2, "0");

function localHm(ms: number, tz: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("hour")}:${get("minute")}`;
}

/** Wall clock in `tz` -> epoch ms. null for impossible dates (Feb 30) and for times skipped by a DST jump. */
export function wallClockToUtc(w: WallClock, tz: string): number | null {
  const zone = safeTimezone(tz);
  if (w.m < 1 || w.m > 12 || w.d < 1 || w.h > 23 || w.mi > 59 || w.s > 59) return null;
  const cal = new Date(Date.UTC(w.y, w.m - 1, w.d));
  if (cal.getUTCFullYear() !== w.y || cal.getUTCMonth() !== w.m - 1 || cal.getUTCDate() !== w.d) return null;
  const ms = zonedToUtc(w.y, w.m, w.d, w.h * 60 + w.mi, zone) + w.s * 1000;
  if (localDateKey(ms, zone) !== `${w.y}-${pad(w.m)}-${pad(w.d)}` || localHm(ms, zone) !== `${pad(w.h)}:${pad(w.mi)}`) return null;
  return ms;
}

/**
 * What the caller said -> an instant. Strings with an explicit offset are taken as given; wall-clock strings
 * ("2026-12-10T14:00") are the business's local time, not the server's. Bare dates, junk and impossible times -> null.
 */
export function parseCallerDatetime(raw: unknown, tz: string): number | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s || s.length > 40) return null;
  if (hasExplicitOffset(s)) {
    const ms = Date.parse(s);
    return Number.isFinite(ms) ? ms : null;
  }
  const iso = parseIsoWallClock(s);
  if (iso) return wallClockToUtc(iso, tz);
  if (!hasTimeOfDay(s)) return null;
  const abs = Date.parse(s);
  if (!Number.isFinite(abs)) return null;
  if (looksZoned(s)) return abs;
  // Non-ISO text without a zone: the engine read it as the server's wall clock; re-read those same fields in the business zone.
  const d = new Date(abs);
  return wallClockToUtc({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), s: d.getSeconds() }, tz);
}

/** [start, end) of the business-local calendar day containing `ms`, as UTC instants. 23/25-hour DST days come out right. */
export function localDayBoundsUtc(ms: number, tz: string): { startMs: number; endMs: number } {
  const zone = safeTimezone(tz);
  const [y, m, d] = localDateKey(ms, zone).split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return {
    startMs: zonedToUtc(y, m, d, 0, zone),
    endMs: zonedToUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 0, zone),
  };
}

/** Same wording the availability answers use, so the caller hears one consistent way of saying a time. */
export function formatBookedTime(ms: number, tz: string): string {
  return formatSlotLocal(ms, tz);
}

/** The one place the success sentence is built. Must keep the "Booked for " prefix: observability classifies on it. */
export function bookedMessage(customerName: string, scheduledIso: string | null | undefined, tz: string): string {
  const ms = scheduledIso ? Date.parse(scheduledIso) : NaN;
  return Number.isFinite(ms)
    ? `Booked for ${customerName} on ${formatBookedTime(ms, tz)}.`
    : `Booked for ${customerName}. Exact time still needs to be confirmed.`;
}

/** business_profile.timezone, validated; "UTC" (legacy behaviour) if it cannot be read. */
export async function loadTenantTimezone(admin: SupabaseClient, userId: string): Promise<string> {
  try {
    const { data, error } = await admin.from("business_profile").select("timezone").eq("user_id", userId).maybeSingle();
    if (error) throw new Error(error.message);
    return safeTimezone((data as { timezone?: string | null } | null)?.timezone ?? null);
  } catch (e) {
    console.error(JSON.stringify({ event: "voice_tenant_timezone_unavailable", error: e instanceof Error ? e.message : String(e) }));
    return "UTC";
  }
}

/** The job a previous delivery of the same voice tool call created (unique index uq_jobs_voice_idempotency), if any. */
export async function findVoiceBookedJob(admin: SupabaseClient, userId: string, key: string): Promise<{ id: string; scheduled_datetime: string | null } | null> {
  const { data, error } = await admin.from("jobs").select("id, scheduled_datetime").eq("user_id", userId).eq("voice_idempotency_key", key).maybeSingle();
  if (error || !data) return null;
  return data as { id: string; scheduled_datetime: string | null };
}

/** After an exception post-insert: if the job is there the caller IS booked, so say so instead of "system error". Never throws. */
export async function recoverBookedAfterFailure(admin: SupabaseClient, userId: string, p: { key: string; customerName: string }): Promise<string | null> {
  try {
    const job = await findVoiceBookedJob(admin, userId, p.key);
    if (!job) return null;
    return bookedMessage(p.customerName, job.scheduled_datetime, await loadTenantTimezone(admin, userId));
  } catch {
    return null;
  }
}
