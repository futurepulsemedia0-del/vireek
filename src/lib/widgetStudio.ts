// Pure logic behind /dashboard/settings/widget-studio. No Supabase import, so it is unit-testable.
import { isSlotFree, type BusyInterval, type HoursMap } from '@/lib/bookingPolicy';

export const STUDIO_TABS = ['install', 'chat', 'rules', 'flow', 'google', 'leads', 'trust', 'stats'] as const;
export type StudioTab = (typeof STUDIO_TABS)[number];

export function tabFromHash(hash: string): StudioTab {
  const h = hash.replace(/^#/, '');
  return (STUDIO_TABS as readonly string[]).includes(h) ? (h as StudioTab) : 'install';
}

export type SlotStatus = 'open' | 'booked' | 'buffer' | 'notice';
export interface DaySlot { start: Date; status: SlotStatus }
export interface DayPolicy {
  hours: HoursMap;
  holidays: string[];
  durationMinutes: number;
  leadTimeHours: number;
  windowDays: number;
  bufferBefore: number;
  bufferAfter: number;
}

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
const MIN = 60_000;

const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function atTime(day: Date, hhmm: string): Date | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  if (!m) return null;
  const d = new Date(day);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return d;
}

/** Every grid slot of one day with the reason it is hidden. Same grid and overlap rule as generateSlots(). */
export function daySlots(policy: DayPolicy, busy: BusyInterval[], day: Date, now: Date): DaySlot[] {
  const win = policy.hours[DAY_KEYS[day.getDay()]];
  if (!win || policy.holidays.includes(dateKey(day))) return [];
  const open = atTime(day, win.open);
  const close = atTime(day, win.close);
  if (!open || !close) return [];
  const duration = policy.durationMinutes > 0 ? policy.durationMinutes : 60;
  const earliest = now.getTime() + policy.leadTimeHours * 60 * MIN;
  const latest = now.getTime() + policy.windowDays * 24 * 60 * MIN;
  const out: DaySlot[] = [];
  for (let t = open.getTime(); t + duration * MIN <= close.getTime(); t += duration * MIN) {
    const start = new Date(t);
    let status: SlotStatus = 'open';
    if (!isSlotFree(start, { durationMinutes: duration, bufferBefore: 0, bufferAfter: 0 }, busy)) status = 'booked';
    else if (!isSlotFree(start, { ...policy, durationMinutes: duration }, busy)) status = 'buffer';
    else if (t < earliest || t > latest) status = 'notice';
    out.push({ start, status });
  }
  return out;
}

/** First day inside the booking window that has at least one slot on the grid. */
export function firstBookableDay(policy: DayPolicy, busy: BusyInterval[], now: Date): Date | null {
  for (let i = 0; i <= policy.windowDays; i++) {
    const day = new Date(now);
    day.setDate(day.getDate() + i);
    if (daySlots(policy, busy, day, now).some((s) => s.status === 'open')) return day;
  }
  return null;
}

export interface FunnelStep { value: number; dropPercent: number | null }

/** Views → opens → conversions, clamped so a later step never exceeds an earlier one. */
export function funnel(views: number, opens: number, conversions: number): FunnelStep[] {
  const a = Math.max(0, views);
  const b = Math.min(a, Math.max(0, opens));
  const c = Math.min(b, Math.max(0, conversions));
  return [a, b, c].map((value, i, all) => ({
    value,
    dropPercent: i === 0 || all[i - 1] === 0 ? null : Math.round((1 - value / all[i - 1]) * 100),
  }));
}

export interface HistoryRow {
  id: string;
  customer_name: string | null;
  service_type: string | null;
  scheduled_datetime: string | null;
  job_status: string | null;
  booking_channel: string | null;
}

export function countByChannel(rows: HistoryRow[]): { channel: string; count: number }[] {
  const map = new Map<string, number>();
  for (const r of rows) {
    const k = r.booking_channel?.trim() || 'unknown';
    map.set(k, (map.get(k) ?? 0) + 1);
  }
  return [...map].map(([channel, count]) => ({ channel, count })).sort((a, b) => b.count - a.count);
}

export function searchHistory(rows: HistoryRow[], query: string): HistoryRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((r) =>
    [r.customer_name, r.service_type, r.job_status, r.booking_channel].some((v) => v?.toLowerCase().includes(q)),
  );
}
