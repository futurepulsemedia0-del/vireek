/**
 * After-hours check in the BUSINESS time zone (used by vapi-webhook for the after-hours fee).
 *
 * Replaces the previous UTC-based check: with `timezone` null/undefined the old UTC behaviour is kept for tenants that
 * have not set a time zone; with a valid zone the date, weekday and clock all come from that zone (DST-correct).
 * Both paths now understand shifts that run past midnight (close earlier than open), which the old check reported as
 * "always after hours".
 *
 * Semantics kept from the previous implementation: a holiday date is after hours; no hours configured means no fee
 * ("don't guess"); a missing/closed day or empty open/close is after hours; malformed times are treated as open.
 */
import { wallClockAt } from './engine.ts';

export interface DayHoursLike {
  open?: string;
  close?: string;
  closed?: boolean;
}
export type BusinessHoursLike = Partial<Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', DayHoursLike>>;
export interface HolidayLike {
  date?: string;
}

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export function isAfterHoursInZone(
  businessHours: BusinessHoursLike | null,
  holidays: HolidayLike[] | null,
  checkTime: Date,
  timezone?: string | null,
): boolean {
  const zoned = timezone ? wallClockAt(timezone, checkTime) : null;
  const dateStr = zoned ? zoned.date : checkTime.toISOString().slice(0, 10);
  if (holidays?.some((h) => h.date === dateStr)) return true;

  if (!businessHours) return false;

  const weekday = zoned ? new Date(`${zoned.date}T00:00:00Z`).getUTCDay() : checkTime.getUTCDay();
  const hours = businessHours[DAY_KEYS[weekday]];
  if (!hours || hours.closed || !hours.open || !hours.close) return true;

  const minutesNow = zoned
    ? Number(zoned.time.slice(0, 2)) * 60 + Number(zoned.time.slice(3, 5))
    : checkTime.getUTCHours() * 60 + checkTime.getUTCMinutes();
  const [openH, openM] = hours.open.split(':').map(Number);
  const [closeH, closeM] = hours.close.split(':').map(Number);
  const openAt = openH * 60 + openM;
  const closeAt = closeH * 60 + closeM;
  if (Number.isNaN(openAt) || Number.isNaN(closeAt)) return false;
  // close < open: the shift runs past midnight.
  if (closeAt < openAt) return !(minutesNow >= openAt || minutesNow < closeAt);
  return minutesNow < openAt || minutesNow >= closeAt;
}
