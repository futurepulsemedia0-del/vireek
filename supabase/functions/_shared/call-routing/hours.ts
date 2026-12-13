// Time-zone-correct helpers for code that still thinks in "UTC Date getters" (vapi-webhook fee disclosure, on-call schedule).
import { isOpenAt, wallClockAt, type BusinessHours } from "./engine.ts";

/**
 * Returns a Date whose UTC fields equal the wall-clock fields of `instant` in `timezone`.
 * Existing code that reads getUTCDay()/getUTCDate()/toISOString() then sees the business's local day and date.
 * An invalid or empty zone returns `instant` unchanged (the legacy UTC behaviour).
 */
export function wallClockAsUtc(timezone: string, instant: Date): Date {
  const w = wallClockAt(timezone, instant);
  if (w.tzFallback) return instant;
  const [y, mo, d] = w.date.split("-").map(Number);
  const [h, mi] = w.time.split(":").map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h, mi));
}

/**
 * True when `instant` falls outside the configured hours in `timezone`.
 * Holiday => true. No hours configured (null or empty object) => false ("don't guess a fee applies").
 * Overnight shifts keep the early morning of the next day open.
 */
export function isAfterHoursInZone(
  businessHours: BusinessHours | null | undefined,
  holidays: { date?: string }[] | null | undefined,
  instant: Date,
  timezone: string,
): boolean {
  const wall = wallClockAt(timezone, instant);
  if (holidays?.some((h) => h.date === wall.date)) return true;
  if (!businessHours || Object.keys(businessHours).length === 0) return false;
  return !isOpenAt(businessHours, wall).open;
}
