// Pure model for the lifecycle queue, rule simulator and results (no network, no UI).
import { addDays, evaluateDue, type ZonedNow } from '../../supabase/functions/_shared/lifecycle/lifecycleCore';
import { TOUCH_TYPES, deliveryState, type CalendarRow, type TouchSettings, type TouchType } from '@/lib/lifecycle';
import type { TouchStats } from '@/lib/lifecycleApi';

export type QueueStatus = 'due' | 'upcoming' | 'needs_consent' | 'touch_off' | 'sent' | 'failed' | 'pending' | 'skipped';

export interface QueueItem {
  row: CalendarRow;
  sendOn: string;
  status: QueueStatus;
}

/** Explains what the hourly sender will do with each occurrence. It never sends anything itself. */
export function buildQueue(
  rows: readonly CalendarRow[],
  settings: readonly TouchSettings[],
  activeTypes: ReadonlySet<TouchType>,
  now: ZonedNow,
): QueueItem[] {
  const out: QueueItem[] = [];
  for (const row of rows) {
    const s = settings.find((x) => x.touch_type === row.touch_type);
    if (!s) continue;
    const sendOn = addDays(row.occurrence_date, -s.lead_days);
    const state = deliveryState(row);
    let status: QueueStatus;
    if (state === 'sent' || state === 'failed' || state === 'pending' || state === 'skipped') status = state;
    else {
      const decision = evaluateDue(row.occurrence_date, s, now);
      if (!decision.due && decision.reason === 'too_late') continue;
      if (!row.opted_in || !(row.email_consent || row.sms_consent)) status = 'needs_consent';
      else if (!activeTypes.has(row.touch_type)) status = 'touch_off';
      else status = decision.due ? 'due' : 'upcoming';
    }
    out.push({ row, sendOn, status });
  }
  return out.sort((a, b) => a.sendOn.localeCompare(b.sendOn) || a.row.customer_name.localeCompare(b.row.customer_name));
}

export interface Simulation {
  total: number;
  reachable: number;
  excludedByYears: number;
  busiestDay: { date: string; count: number } | null;
}

/** Narrowing only: `rows` already come filtered by the saved year range. */
export function simulateYears(rows: readonly CalendarRow[], type: TouchType, min: number, max: number, leadDays: number): Simulation {
  const mine = rows.filter((r) => r.touch_type === type);
  const kept = mine.filter((r) => r.years_count == null || (r.years_count >= min && r.years_count <= max));
  const reachable = kept.filter((r) => r.opted_in && (r.email_consent || r.sms_consent));
  const perDay = new Map<string, number>();
  for (const r of reachable) {
    const day = addDays(r.occurrence_date, -leadDays);
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  let busiestDay: Simulation['busiestDay'] = null;
  for (const [date, count] of perDay) if (!busiestDay || count > busiestDay.count) busiestDay = { date, count };
  return { total: kept.length, reachable: reachable.length, excludedByYears: mine.length - kept.length, busiestDay };
}

export function totalStats(stats: readonly TouchStats[]) {
  const sum = (k: 'touches_sent' | 'offers_sent' | 'offers_redeemed') =>
    TOUCH_TYPES.reduce((n, t) => n + (stats.find((s) => s.touch_type === t)?.[k] ?? 0), 0);
  const sent = sum('touches_sent');
  const offers = sum('offers_sent');
  const redeemed = sum('offers_redeemed');
  return { sent, offers, redeemed, redemptionRate: offers > 0 ? Math.round((redeemed / offers) * 100) : null };
}
