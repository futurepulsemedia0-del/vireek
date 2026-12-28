import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { Job, TeamMember } from '@/lib/supabase';
import { useJobsText } from '@/components/jobs/useJobsText';

type Key = 'customer_name' | 'job_status' | 'scheduled_datetime' | 'invoice_amount';
const VIEWS = {
  all: { label: 'All', test: () => true },
  today: { label: 'Today', test: (j: Job) => !!j.scheduled_datetime && new Date(j.scheduled_datetime).toDateString() === new Date().toDateString() },
  unassigned: { label: 'Unassigned', test: (j: Job) => !j.assigned_technician_id },
  unpaid: { label: 'Unpaid', test: (j: Job) => j.invoice_status !== 'paid' && (j.invoice_amount ?? 0) > 0 },
};
// Shape plus text, so status never depends on colour alone.
const ICONS: Record<string, string> = { scheduled: '○', en_route: '➜', in_progress: '◐', completed: '✓', cancelled: '✕', on_hold: '‖', no_show: '!' };
const COLS: [Key, string][] = [['customer_name', 'Customer'], ['job_status', 'Status'], ['scheduled_datetime', 'Scheduled'], ['invoice_amount', 'Amount']];

const when = (v: string | null, locale?: string) => v ? new Date(v).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const money = (n: number | null, c: string | null) => n == null ? '—' : new Intl.NumberFormat(undefined, { style: 'currency', currency: c || 'USD' }).format(n);
const csv = (v: unknown) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };

export function JobsLedger({ jobs, technicians, onOpen, canSeeBilling }: { jobs: Job[]; technicians: TeamMember[]; onOpen: (job: Job) => void; canSeeBilling: boolean }) {
  const { tr, locale, dir } = useJobsText();
  const [view, setView] = useState<keyof typeof VIEWS>('all');
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: 'scheduled_datetime', dir: -1 });
  const [active, setActive] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [peek, setPeek] = useState(false);
  const [dense, setDense] = useState(true);
  const body = useRef<HTMLTableSectionElement>(null);

  const rows = useMemo(() => jobs.filter(VIEWS[view].test).sort((a, b) => {
    const x = a[sort.key] ?? '', y = b[sort.key] ?? '';
    return sort.dir * (typeof x === 'number' || typeof y === 'number' ? Number(x) - Number(y) : String(x).localeCompare(String(y)));
  }), [jobs, view, sort]);
  const index = Math.min(active, Math.max(rows.length - 1, 0));
  const current = rows[index];
  const chosen = rows.filter((j) => picked.has(j.id));
  const tech = (id: string | null) => technicians.find((t) => t.id === id)?.member_name ?? tr('Unassigned');

  const go = (i: number) => {
    const next = Math.max(0, Math.min(rows.length - 1, i));
    setActive(next);
    (body.current?.children[next] as HTMLElement | undefined)?.focus();
  };
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (!n.delete(id)) n.add(id); return n; });
  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || !current || (e.target as HTMLElement).tagName !== 'TR') return;
    const actions: Record<string, () => void> = {
      j: () => go(index + 1), ArrowDown: () => go(index + 1), k: () => go(index - 1), ArrowUp: () => go(index - 1),
      x: () => toggle(current.id), ' ': () => setPeek((v) => !v), Enter: () => onOpen(current),
    };
    if (e.key === 'Escape' && peek) actions.Escape = () => setPeek(false);
    const run = actions[e.key];
    if (run) { e.preventDefault(); e.stopPropagation(); run(); }
  };
  const exportCsv = () => {
    const lines = [['Customer', 'Phone', 'Service', 'Status', 'Scheduled', 'Technician', ...(canSeeBilling ? ['Amount', 'Currency'] : [])],
      ...chosen.map((j) => [j.customer_name, j.customer_phone, j.service_type, j.job_status, j.scheduled_datetime, tech(j.assigned_technician_id), ...(canSeeBilling ? [j.invoice_amount, j.invoice_currency || 'USD'] : [])])];
    const url = URL.createObjectURL(new Blob(['\uFEFF' + lines.map((l) => l.map(csv).join(',')).join('\r\n')], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: url, download: 'jobs.csv' }).click();
    URL.revokeObjectURL(url);
  };
  const chip = (on: boolean) => `focus-ring rounded-lg px-3 py-1.5 text-sm ${on ? 'bg-accent text-on-accent' : 'text-text-secondary hover:bg-bg-tertiary'}`;
  const cell = `px-3 ${dense ? 'py-1.5' : 'py-3'}`;

  return (
    <section dir={dir} aria-label="Jobs ledger" className="space-y-3">
      <div className="flex flex-wrap items-center gap-1">
        {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).filter((v) => canSeeBilling || v !== 'unpaid').map((v) => (
          <button key={v} type="button" aria-pressed={view === v} className={chip(view === v)} onClick={() => { setView(v); setActive(0); setPicked(new Set()); }}>
            {tr(VIEWS[v].label)} <span className="tabular-nums">{jobs.filter(VIEWS[v].test).length}</span>
          </button>
        ))}
        <button type="button" aria-pressed={dense} className={`${chip(false)} ms-auto`} onClick={() => setDense(!dense)}>{tr(dense ? 'Comfortable' : 'Compact')}</button>
        {chosen.length > 0 && <button type="button" className={chip(true)} onClick={exportCsv}>{tr('Export')} {chosen.length}</button>}
      </div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start" onKeyDown={onKey}>
        <div className="max-h-[70vh] min-w-0 flex-1 overflow-auto rounded-xl border border-border bg-bg-secondary">
          <table className="w-full min-w-[640px] text-sm text-text-primary">
            <thead className="sticky top-0 z-10 border-b border-border bg-bg-secondary text-text-secondary">
              <tr>
                <th className="w-10"><span className="sr-only">{tr('Select')}</span></th>
                {COLS.filter(([key]) => canSeeBilling || key !== 'invoice_amount').map(([key, label]) => (
                  <th key={key} className="px-3 py-2 text-start" aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" className="focus-ring text-xs font-semibold" onClick={() => setSort({ key, dir: sort.key === key && sort.dir === 1 ? -1 : 1 })}>
                      {tr(label)} {sort.key === key && (sort.dir === 1 ? '↑' : '↓')}
                    </button>
                  </th>
                ))}
                <th className="px-3 py-2 text-start text-xs font-semibold">{tr('Technician')}</th>
              </tr>
            </thead>
            <tbody ref={body}>
              {rows.map((j, i) => (
                <tr key={j.id} tabIndex={i === index ? 0 : -1} onFocus={() => setActive(i)} onClick={() => { go(i); setPeek(true); }} onDoubleClick={() => onOpen(j)}
                  className={`focus-ring cursor-pointer border-b border-border ${i === index ? 'bg-bg-tertiary' : ''}`}>
                  <td className={cell}><input type="checkbox" aria-label={`Select ${j.customer_name}`} checked={picked.has(j.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(j.id)} /></td>
                  <td className={cell}><span className="font-medium">{j.customer_name}</span><span className="block text-xs text-text-muted">{j.service_type}</span></td>
                  <td className={cell}>
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-bg-primary px-2.5 py-0.5 text-xs font-medium capitalize">
                      <span aria-hidden="true">{ICONS[j.job_status] ?? '•'}</span>
                      {tr(j.job_status.replace(/_/g, ' '))}
                    </span>
                  </td>
                  <td className={`${cell} tabular-nums`}>{when(j.scheduled_datetime, locale)}</td>
                  {canSeeBilling && <td className={`${cell} tabular-nums`}>{money(j.invoice_amount, j.invoice_currency)}</td>}
                  <td className={cell}>{tech(j.assigned_technician_id)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="p-6 text-center text-sm text-text-muted">{tr('No jobs in this view.')}</p>}
        </div>
        {peek && current && (
          <aside aria-label="Job preview" className="rounded-xl border border-border bg-bg-secondary p-4 text-sm lg:w-72">
            <h2 className="font-semibold text-text-primary">{current.customer_name}</h2>
            <dl className="mt-2 space-y-2 text-text-secondary">
              {[['Service', current.service_type], ['Phone', current.customer_phone], ['Address', current.address], ['Scheduled', when(current.scheduled_datetime, locale)], ...(canSeeBilling ? [['Invoice', tr(current.invoice_status.replace(/_/g, ' '))]] : [])].map(([k, v]) => (
                <div key={k}><dt className="text-xs text-text-muted">{tr(k as string)}</dt><dd>{v || '—'}</dd></div>
              ))}
            </dl>
            <div className="mt-3 flex gap-2">
              <button type="button" className={chip(true)} onClick={() => onOpen(current)}>{tr('Open job')}</button>
              <button type="button" className={chip(false)} onClick={() => setPeek(false)}>{tr('Close')}</button>
            </div>
          </aside>
        )}
      </div>
      <p className="text-xs text-text-muted">{tr('J / K move · X select · Space preview · Enter open')}</p>
    </section>
  );
}
