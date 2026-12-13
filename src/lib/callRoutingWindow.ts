/**
 * Custom after-hours windows for call-routing "hours" rules (client side).
 * Pure: no React, no network. Mirrors supabase/functions/_shared/call-routing/engine.ts (inWindow / normalizeWindow);
 * callRoutingParity.test.ts keeps the two in lock-step.
 *
 * A window limits an hours rule to given days and times. `days` name the day a window STARTS on; a window whose
 * end is earlier than its start runs past midnight and belongs to the day it started on.
 */

export type DayKey = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';
export const WINDOW_DAYS: readonly DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/** Display order for pickers (Monday first). */
export const WINDOW_DAYS_DISPLAY: readonly DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export interface AfterHoursWindow {
  days: DayKey[];
  from: string;
  to: string;
}

export type WindowIssueCode = 'noDays' | 'sameTime' | 'badTime';

/** A window that can never match. Used for malformed input so a broken rule fails closed. */
export const NEVER_WINDOW: AfterHoursWindow = { days: [], from: '00:00', to: '00:00' };

export function createDefaultWindow(): AfterHoursWindow {
  return { days: ['mon', 'tue', 'wed', 'thu', 'fri'], from: '18:00', to: '22:00' };
}

function minutes(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return null;
  return h * 60 + min;
}

export function normalizeWindow(raw: unknown): AfterHoursWindow | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) return NEVER_WINDOW;
  const r = raw as Record<string, unknown>;
  const days = Array.isArray(r.days)
    ? Array.from(new Set(r.days.filter((d): d is DayKey => typeof d === 'string' && (WINDOW_DAYS as readonly string[]).includes(d))))
    : [];
  const from = typeof r.from === 'string' ? r.from.slice(0, 5) : '';
  const to = typeof r.to === 'string' ? r.to.slice(0, 5) : '';
  const a = minutes(from);
  const b = minutes(to);
  if (days.length === 0 || a === null || b === null || a === b) return NEVER_WINDOW;
  return { days, from, to };
}

export function windowIssue(w: AfterHoursWindow): WindowIssueCode | null {
  if (w.days.length === 0) return 'noDays';
  const a = minutes(w.from);
  const b = minutes(w.to);
  if (a === null || b === null) return 'badTime';
  if (a === b) return 'sameTime';
  return null;
}

export const WINDOW_ISSUE_MESSAGE: Record<WindowIssueCode, string> = {
  noDays: 'pick at least one day for the time window.',
  sameTime: 'the time window must start and end at different times.',
  badTime: 'enter a valid start and end time for the time window.',
};

const dowOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** `at` is the wall clock in the business time zone. A null window means "no limit" and always matches. */
export function inWindowAt(w: AfterHoursWindow | null | undefined, at: { date: string; time: string }): boolean {
  if (!w) return true;
  const from = minutes(w.from);
  const to = minutes(w.to);
  const now = minutes(at.time);
  if (from === null || to === null || now === null || from === to) return false;
  const idx = dowOf(at.date);
  const today = WINDOW_DAYS[idx];
  const yesterday = WINDOW_DAYS[(idx + 6) % 7];
  if (from < to) return w.days.includes(today) && now >= from && now < to;
  return (w.days.includes(today) && now >= from) || (w.days.includes(yesterday) && now < to);
}

export function describeWindow(w: AfterHoursWindow): string {
  const days = WINDOW_DAYS_DISPLAY.filter((d) => w.days.includes(d)).map((d) => d[0].toUpperCase() + d.slice(1)).join(', ');
  return `${days || 'no days'} ${w.from}–${w.to}`;
}
