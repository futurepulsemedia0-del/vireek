// Pure date logic for the "pilot is about to end" reminder on /staff/pilots. No React, no network.
//
// Only OPEN pilots (onboarding / active) that have a planned end date can need a reminder. A closed pilot
// never does. All dates are UTC calendar dates (YYYY-MM-DD), the same basis the pilot SQL uses for its
// week buckets, so a reminder never flips depending on the staff member's time zone.

export type PilotEndState = 'none' | 'closed' | 'upcoming' | 'due_soon' | 'ends_today' | 'overdue';

/** Reminder window in days. TODO(owner): confirm. 14 is a starting point, not a validated value. */
export const PILOT_END_REMINDER_DAYS = 14;

const DAY_MS = 86_400_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface PilotEndInput {
  status: string;
  planned_end_on: string | null;
}

export interface PilotEndReminder {
  state: PilotEndState;
  /** Whole calendar days from today to the planned end. Negative = past. null when there is no date. */
  days: number | null;
  /** Short staff-facing text, or null when nothing needs to be shown. */
  label: string | null;
}

/** Parses a strict YYYY-MM-DD into a UTC day number; null when it is not a real calendar date. */
function dayNumber(iso: string): number | null {
  if (!DATE_RE.test(iso)) return null;
  const t = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(t)) return null;
  // Date.parse rolls 2027-02-30 over to March; reject anything that does not round-trip.
  if (new Date(t).toISOString().slice(0, 10) !== iso) return null;
  return t / DAY_MS;
}

/** The UTC calendar date of `now` as YYYY-MM-DD. */
export function utcDate(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** Whole UTC calendar days from `fromIso` to `toIso` (negative when `toIso` is earlier). null on invalid input. */
export function daysBetween(fromIso: string, toIso: string): number | null {
  const a = dayNumber(fromIso);
  const b = dayNumber(toIso);
  return a === null || b === null ? null : b - a;
}

export function pilotEndReminder(
  pilot: PilotEndInput,
  now: Date = new Date(),
  windowDays: number = PILOT_END_REMINDER_DAYS,
): PilotEndReminder {
  if (pilot.status !== 'onboarding' && pilot.status !== 'active') return { state: 'closed', days: null, label: null };
  if (!pilot.planned_end_on) return { state: 'none', days: null, label: null };

  const days = daysBetween(utcDate(now), pilot.planned_end_on);
  if (days === null) return { state: 'none', days: null, label: null };

  if (days < 0) {
    const n = -days;
    return { state: 'overdue', days, label: `Planned end passed ${n} day${n === 1 ? '' : 's'} ago` };
  }
  if (days === 0) return { state: 'ends_today', days, label: 'Planned end is today' };
  if (days <= windowDays) return { state: 'due_soon', days, label: `Ends in ${days} day${days === 1 ? '' : 's'}` };
  return { state: 'upcoming', days, label: null };
}

const ORDER: Record<PilotEndState, number> = { overdue: 0, ends_today: 1, due_soon: 2, upcoming: 3, none: 4, closed: 5 };

/** Open pilots that need attention (overdue, ends today, due soon), most urgent first; ties by company name. */
export function pilotsNeedingAttention<T extends PilotEndInput & { company_name?: string | null; tenant_email?: string | null }>(
  pilots: readonly T[],
  now: Date = new Date(),
  windowDays: number = PILOT_END_REMINDER_DAYS,
): Array<{ pilot: T; reminder: PilotEndReminder }> {
  return pilots
    .map((pilot) => ({ pilot, reminder: pilotEndReminder(pilot, now, windowDays) }))
    .filter(({ reminder }) => reminder.state === 'overdue' || reminder.state === 'ends_today' || reminder.state === 'due_soon')
    .sort((a, b) => {
      const o = ORDER[a.reminder.state] - ORDER[b.reminder.state];
      if (o !== 0) return o;
      const d = (a.reminder.days ?? 0) - (b.reminder.days ?? 0);
      if (d !== 0) return d;
      const an = a.pilot.company_name ?? a.pilot.tenant_email ?? '';
      const bn = b.pilot.company_name ?? b.pilot.tenant_email ?? '';
      return an.localeCompare(bn);
    });
}
