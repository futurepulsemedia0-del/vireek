import type { ReportRow } from '@/lib/reportBuilder';

export type MetricId = 'revenue' | 'collected' | 'avgTicket' | 'jobs' | 'reworkRate' | 'calls' | 'bookingRate' | 'emergencyShare';
export type MetricFormat = 'currency' | 'number' | 'percent';
export interface MetricData { jobs: ReportRow[]; calls: ReportRow[] }
export interface MetricDef {
  id: MetricId; format: MetricFormat; source: 'jobs' | 'calls';
  name: [string, string]; definition: [string, string]; formula: string;
  value: (d: MetricData) => number | null;
}

const amount = (r: ReportRow) => Number(r.invoice_amount) || 0;
const total = (rows: ReportRow[]) => rows.reduce((s, r) => s + amount(r), 0);
const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : null);

export const METRICS: MetricDef[] = [
  { id: 'revenue', format: 'currency', source: 'jobs', name: ['Invoiced value', 'مبلغ فاکتورشده'],
    definition: ['Sum of invoice amounts on jobs in the period.', 'جمع مبلغ فاکتور کارهای دوره.'], formula: 'sum(invoice_amount)',
    value: (d) => total(d.jobs) },
  { id: 'collected', format: 'currency', source: 'jobs', name: ['Collected', 'وصول‌شده'],
    definition: ['Invoice amounts on jobs marked paid.', 'مبلغ کارهایی که پرداخت شده‌اند.'], formula: "sum(invoice_amount where invoice_status = 'paid')",
    value: (d) => total(d.jobs.filter((r) => r.invoice_status === 'paid')) },
  { id: 'avgTicket', format: 'currency', source: 'jobs', name: ['Average ticket', 'میانگین فاکتور'],
    definition: ['Average over jobs that have an invoice amount.', 'میانگین کارهایی که مبلغ فاکتور دارند.'], formula: 'revenue / count(invoice_amount > 0)',
    value: (d) => ratio(total(d.jobs), d.jobs.filter((r) => amount(r) > 0).length) },
  { id: 'jobs', format: 'number', source: 'jobs', name: ['Jobs', 'تعداد کارها'],
    definition: ['Jobs in the period.', 'کارهای دوره.'], formula: 'count(jobs)', value: (d) => d.jobs.length },
  { id: 'reworkRate', format: 'percent', source: 'jobs', name: ['Rework rate', 'نرخ دوباره‌کاری'],
    definition: ['Share of jobs flagged as rework.', 'سهم کارهایی که دوباره‌کاری ثبت شده‌اند.'], formula: 'count(is_rework) / count(jobs)',
    value: (d) => ratio(d.jobs.filter((r) => r.is_rework === true).length, d.jobs.length) },
  { id: 'calls', format: 'number', source: 'calls', name: ['Calls', 'تماس‌ها'],
    definition: ['Calls in the period.', 'تماس‌های دوره.'], formula: 'count(calls)', value: (d) => d.calls.length },
  { id: 'bookingRate', format: 'percent', source: 'calls', name: ['Booking rate', 'نرخ رزرو'],
    definition: ['Booked calls out of calls that were booked or not booked.', 'تماس‌های رزروشده از میان رزروشده و رزرونشده.'], formula: 'booked / (booked + not_booked)',
    value: (d) => { const b = d.calls.filter((r) => r.booking_outcome === 'booked').length;
      return ratio(b, b + d.calls.filter((r) => r.booking_outcome === 'not_booked').length); } },
  { id: 'emergencyShare', format: 'percent', source: 'calls', name: ['Emergency share', 'سهم تماس اضطراری'],
    definition: ['Share of calls flagged as emergency.', 'سهم تماس‌های اضطراری.'], formula: 'count(is_emergency) / count(calls)',
    value: (d) => ratio(d.calls.filter((r) => r.is_emergency === true).length, d.calls.length) },
];

export interface WaterfallStep { key: string; from: number; to: number }

/** Revenue, minus each non-zero cost, ending in profit (may be negative). */
export function waterfallSteps(revenue: number, costs: { key: string; cents: number }[]): WaterfallStep[] {
  let run = revenue;
  const steps: WaterfallStep[] = [{ key: 'revenue', from: 0, to: revenue }];
  for (const c of costs) {
    if (c.cents <= 0) continue;
    steps.push({ key: c.key, from: run, to: run - c.cents });
    run -= c.cents;
  }
  steps.push({ key: 'profit', from: 0, to: run });
  return steps;
}
