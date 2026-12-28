import { useState } from 'react';
import type { Job, TeamMember } from '@/lib/supabase';
import { useJobsText } from '@/components/jobs/useJobsText';

interface Props { jobs: Job[]; technicians: TeamMember[]; canSeeBilling: boolean }
type Row = { label: string; value: number; text: string };

const RANGES = [['30', '30 days'], ['90', '90 days'], ['all', 'All time']] as const;

function Bars({ title, rows }: { title: string; rows: Row[] }) {
  const { tr } = useJobsText();
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <figure className="rounded-xl border border-border bg-bg-secondary p-4">
      <figcaption className="mb-3 text-sm font-semibold text-text-primary">{tr(title.split(' (')[0])}{title.includes(' (') && ` (${title.split(' (')[1]}`}</figcaption>
      {rows.length === 0 && <p className="text-sm text-text-muted">{tr('No data in this period.')}</p>}
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.label} className="text-xs text-text-secondary">
            <div className="flex justify-between gap-2">
              <span className="truncate capitalize">{tr(r.label)}</span>
              <span className="tabular-nums">{r.text}</span>
            </div>
            <div aria-hidden="true" className="mt-1 h-2 rounded-full bg-bg-tertiary">
              <div className="h-2 rounded-full bg-accent" style={{ width: `${(r.value / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function group(jobs: Job[], key: (j: Job) => string, amount: (j: Job) => number = () => 1) {
  const totals = new Map<string, number>();
  jobs.forEach((j) => totals.set(key(j), (totals.get(key(j)) ?? 0) + amount(j)));
  return [...totals.entries()];
}

const counts = (entries: [string, number][]): Row[] =>
  entries.sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, value]) => ({ label, value, text: String(value) }));

export function JobsReport({ jobs, technicians, canSeeBilling }: Props) {
  const { tr, locale, dir } = useJobsText();
  const [range, setRange] = useState<(typeof RANGES)[number][0]>('90');
  const now = Date.now();
  const scoped = range === 'all' ? jobs : jobs.filter((j) => {
    const at = j.scheduled_datetime ? Date.parse(j.scheduled_datetime) : NaN;
    return at <= now && at >= now - Number(range) * 86_400_000;
  });
  const done = scoped.filter((j) => j.job_status === 'completed').length;
  const names = new Map(technicians.map((t) => [t.id, t.member_name || t.member_email]));

  // Never add different currencies together: one set of money figures per currency.
  const currencies = canSeeBilling ? [...new Set(scoped.filter((j) => j.invoice_amount).map((j) => j.invoice_currency || 'USD'))] : [];
  const money = (n: number, currency: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(n);

  return (
    <section dir={dir} aria-label="Jobs report" className="space-y-4">
      <div className="flex gap-1">
        {RANGES.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={range === id} onClick={() => setRange(id)}
            className={`focus-ring rounded-lg px-3 py-1.5 text-sm ${range === id ? 'bg-accent text-on-accent' : 'text-text-secondary hover:bg-bg-tertiary'}`}>
            {tr(label)}
          </button>
        ))}
      </div>
      <p className="text-sm text-text-secondary">
        <span className="text-2xl font-bold tabular-nums text-text-primary">{scoped.length}</span> {tr('jobs')} · {done} {tr('completed')}
        {scoped.length > 0 && ` (${Math.round((done / scoped.length) * 100)}%)`}
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <Bars title="By status" rows={counts(group(scoped, (j) => j.job_status.replace(/_/g, ' ')))} />
        <Bars title="By technician" rows={counts(group(scoped, (j) => names.get(j.assigned_technician_id ?? '') ?? 'Unassigned'))} />
        <Bars title="Top services" rows={counts(group(scoped, (j) => j.service_type || 'Not specified'))} />
        {currencies.map((currency) => (
          <Bars key={currency} title={`Invoice amounts (${currency})`}
            rows={group(scoped.filter((j) => (j.invoice_currency || 'USD') === currency), (j) => j.invoice_status.replace(/_/g, ' '), (j) => j.invoice_amount ?? 0)
              .map(([label, value]) => ({ label, value, text: money(value, currency) }))} />
        ))}
      </div>
    </section>
  );
}
