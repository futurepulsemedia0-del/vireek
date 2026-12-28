import type { ReportRow } from '@/lib/reportBuilder';

export type RuleId = 'overdue' | 'weekend' | 'rework';
export interface Finding { id: RuleId; value: number; sample: number; open: boolean }
const DAY = 864e5;
export const MIN_SAMPLE = 10;
export const MEASURE_AFTER_DAYS = 14;

const share = (rows: ReportRow[], hit: (r: ReportRow) => boolean) => (rows.length ? rows.filter(hit).length / rows.length : 0);
const isWeekend = (timeZone: string) => {
  const day = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone });
  return (r: ReportRow) => {
    const at = new Date(String(r.call_datetime));
    return !Number.isNaN(at.getTime()) && ['Sat', 'Sun'].includes(day.format(at));
  };
};
const booked = (r: ReportRow) => r.booking_outcome === 'booked';

export function findInsights(jobs: ReportRow[], calls: ReportRow[], timeZone: string, now = Date.now()): Finding[] {
  const weekend = isWeekend(timeZone);
  const invoiced = jobs.filter((j) => j.invoice_status === 'sent' || j.invoice_status === 'paid');
  const overdue = share(invoiced, (j) => j.invoice_status === 'sent' && now - Date.parse(String(j.scheduled_datetime)) > 30 * DAY);
  const decided = calls.filter((c) => booked(c) || c.booking_outcome === 'not_booked');
  const we = decided.filter(weekend);
  const wd = decided.filter((c) => !weekend(c));
  const gap = Math.max(0, share(wd, booked) - share(we, booked));
  const rework = share(jobs, (j) => j.is_rework === true);
  const all: Finding[] = [
    { id: 'overdue', value: overdue, sample: invoiced.length, open: overdue > 0.1 },
    { id: 'weekend', value: gap, sample: Math.min(we.length, wd.length), open: gap > 0.1 },
    { id: 'rework', value: rework, sample: jobs.length, open: rework > 0.05 },
  ];
  return all.map((f) => ({ ...f, open: f.open && f.sample >= MIN_SAMPLE }));
}
