import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Bell, Copy, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/contexts/ToastContext';
import { sortRows, toCsv, type MoneyRow, type MoneyStatus, type Sort, type SortKey } from '@/lib/moneyDesk';
import type { RowActions } from './DeskView';
import { chip, field, money, panel, Pill, useDesk } from './shared';

const STATUSES: MoneyStatus[] = ['draft', 'sent', 'viewed', 'partial', 'overdue', 'paid', 'refunded', 'void'];
type Column = 'due' | 'location' | 'technician' | 'email' | 'phone';
const COLUMNS: Column[] = ['location', 'due', 'technician', 'email', 'phone'];
interface View { name: string; query: string; statuses: MoneyStatus[]; sorts: Sort[]; columns: Column[] }
const OVERSCAN = 6;
const HEIGHT = 520;

function readViews(key: string): View[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(raw) ? (raw as View[]).filter((v) => v && typeof v.name === 'string' && Array.isArray(v.statuses) && Array.isArray(v.sorts) && Array.isArray(v.columns)) : [];
  } catch { return []; }
}

export function InvoicesView({ rows, ownerId, memberId, busy, actions }: { rows: MoneyRow[]; ownerId: string; memberId: string | null; busy: boolean; actions: RowActions }) {
  const { t, date } = useDesk();
  const { toast } = useToast();
  const storeKey = `vireek.moneyViews.${ownerId}`;
  const [query, setQuery] = useState('');
  const [statuses, setStatuses] = useState<MoneyStatus[]>([]);
  const [sorts, setSorts] = useState<Sort[]>([{ key: 'balance', dir: -1 }]);
  const [columns, setColumns] = useState<Column[]>(['location', 'due']);
  const [compact, setCompact] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [views, setViews] = useState(() => readViews(storeKey));
  const [viewName, setViewName] = useState('');
  const [scroll, setScroll] = useState(0);
  const [mine, setMine] = useState(false);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortRows(rows.filter((r) =>
      (!mine || r.technicianId === memberId) &&
      (!statuses.length || statuses.includes(r.status)) &&
      (!q || `${r.invoice.invoice_number} ${r.invoice.customer_name} ${r.invoice.job_id ?? ''}`.toLowerCase().includes(q))), sorts);
  }, [rows, query, statuses, sorts, mine, memberId]);

  const rowHeight = compact ? 44 : 60;
  const start = Math.max(0, Math.floor(scroll / rowHeight) - OVERSCAN);
  const visible = list.slice(start, start + Math.ceil(HEIGHT / rowHeight) + OVERSCAN * 2);
  const chosen = list.filter((r) => picked.has(r.invoice.id));
  const toggle = <T,>(items: T[], item: T) => items.includes(item) ? items.filter((x) => x !== item) : [...items, item];

  const sortBy = (key: SortKey, add: boolean) => setSorts((old) => {
    const found = old.find((s) => s.key === key);
    const next: Sort = { key, dir: found ? (found.dir === 1 ? -1 : 1) : 1 };
    return add ? [...old.filter((s) => s.key !== key), next] : [next];
  });
  const persist = (next: View[]) => {
    setViews(next);
    try { localStorage.setItem(storeKey, JSON.stringify(next)); } catch { /* storage unavailable: views last for this visit */ }
  };
  const save = () => {
    const name = viewName.trim();
    if (!name) return;
    persist([...views.filter((v) => v.name !== name), { name, query, statuses, sorts, columns }]);
    setViewName('');
    toast(t('saved'), 'success');
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(toCsv(chosen.length ? chosen : list)); toast(t('copied'), 'success'); }
    catch { toast(t('failed'), 'error'); }
  };

  const template = `2.75rem minmax(12rem,2fr) 9rem ${columns.map((c) => (c === 'email' ? 'minmax(10rem,1fr)' : '8rem')).join(' ')} 8rem`;
  const header = (key: SortKey, label: string, end = false) => {
    const s = sorts.find((x) => x.key === key);
    return (
      <div role="columnheader" aria-sort={s ? (s.dir === 1 ? 'ascending' : 'descending') : 'none'}>
        <button type="button" onClick={(e) => sortBy(key, e.shiftKey)} className={`focus-ring flex min-h-11 w-full items-center gap-1 text-xs font-medium text-text-secondary ${end ? 'justify-end' : ''}`}>
          {label}{s && (s.dir === 1 ? <ArrowUp className="icon-micro" /> : <ArrowDown className="icon-micro" />)}
        </button>
      </div>
    );
  };
  const columnLabel: Record<Column, string> = { due: t('dueCol'), location: t('location'), technician: t('technician'), email: t('email'), phone: t('phone') };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setScroll(0); }} placeholder={t('search')} aria-label={t('search')} className={`${field} min-w-0 flex-1`} />
        <span className="text-xs text-text-secondary">{t('count', { n: list.length })}</span>
        {memberId && <button type="button" aria-pressed={mine} className={chip} onClick={() => { setMine(!mine); setScroll(0); }}>{t('myJobs')}</button>}
      </div>
      <div className="flex flex-wrap gap-2">
        {STATUSES.map((s) => <button key={s} type="button" aria-pressed={statuses.includes(s)} className={chip} onClick={() => { setStatuses(toggle(statuses, s)); setScroll(0); }}>{t(`status.${s}`)}</button>)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-text-secondary">{t('savedViews')}</span>
        {views.map((v) => (
          <span key={v.name} className="inline-flex">
            <button type="button" className={chip} onClick={() => { setQuery(v.query); setStatuses(v.statuses); setSorts(v.sorts); setColumns(v.columns); }}>{v.name}</button>
            <button type="button" className={chip} aria-label={t('removeView', { name: v.name })} onClick={() => persist(views.filter((x) => x !== v))}><X className="icon-micro" /></button>
          </span>
        ))}
        <input value={viewName} onChange={(e) => setViewName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} maxLength={40} placeholder={t('viewName')} aria-label={t('viewName')} className={`${field} w-40`} />
        <button type="button" className={chip} onClick={save} disabled={!viewName.trim()}><Plus className="icon-sm" />{t('saveView')}</button>
        <button type="button" className={chip} onClick={() => void copy()}><Copy className="icon-sm" />{t('copyCsv')}</button>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('columns')}>
        <span className="text-xs text-text-secondary">{t('columns')}</span>
        {COLUMNS.map((c) => <button key={c} type="button" aria-pressed={columns.includes(c)} className={chip} onClick={() => setColumns(toggle(columns, c))}>{columnLabel[c]}</button>)}
        <span className="ms-auto flex gap-2" role="group" aria-label={t('density')}>
          <button type="button" aria-pressed={!compact} className={chip} onClick={() => setCompact(false)}>{t('comfortable')}</button>
          <button type="button" aria-pressed={compact} className={chip} onClick={() => setCompact(true)}>{t('compact')}</button>
        </span>
      </div>
      {chosen.length > 0 && (
        <div className={`${panel} flex flex-wrap items-center gap-3 p-3 text-sm text-text-primary`}>
          {t('selected', { n: chosen.length })}
          <Button size="sm" disabled={busy} onClick={() => actions.remind(chosen)}><Bell className="icon-sm" />{t('remindSelected')}</Button>
        </div>
      )}
      <div className={`${panel} overflow-x-auto`}>
        <div role="table" aria-rowcount={list.length + 1} className="min-w-[var(--money-table-min,44rem)]">
          <div role="row" className="grid items-center gap-2 border-b border-border px-3" style={{ gridTemplateColumns: template }}>
            <div role="columnheader"><input type="checkbox" aria-label={t('selectAll')} className="h-4 w-4 accent-current"
              checked={list.length > 0 && chosen.length === list.length}
              onChange={(e) => setPicked(e.target.checked ? new Set(list.map((r) => r.invoice.id)) : new Set())} /></div>
            {header('customer', t('customer'))}{header('status', t('statusCol'))}
            {columns.map((c) => c === 'due' ? <span key={c} className="contents">{header('due', t('dueCol'))}</span> : <div key={c} role="columnheader" className="text-xs font-medium text-text-secondary">{columnLabel[c]}</div>)}
            {header('balance', t('balance'), true)}
          </div>
          <div key={`${query}|${statuses.join()}`} onScroll={(e) => setScroll(e.currentTarget.scrollTop)} className="overflow-y-auto" style={{ maxHeight: HEIGHT }}>
            <div style={{ height: list.length * rowHeight, position: 'relative' }}>
              {visible.map((r, i) => (
                <div key={r.invoice.id} role="row" aria-rowindex={start + i + 2} className="absolute inset-x-0 grid items-center gap-2 border-b border-border px-3 text-sm hover:bg-bg-tertiary"
                  style={{ top: (start + i) * rowHeight, height: rowHeight, gridTemplateColumns: template }}>
                  <div role="cell"><input type="checkbox" className="h-4 w-4 accent-current" aria-label={t('selectRow', { name: r.invoice.customer_name })} checked={picked.has(r.invoice.id)}
                    onChange={() => setPicked((old) => { const next = new Set(old); if (!next.delete(r.invoice.id)) next.add(r.invoice.id); return next; })} /></div>
                  <div role="cell" className="min-w-0">
                    <button type="button" onClick={() => actions.open(r.invoice.id)} className="focus-ring block w-full truncate text-start">
                      <span className="font-semibold text-text-primary">{r.invoice.customer_name}</span>
                      <span className={compact ? 'ms-2 text-xs text-text-secondary' : 'block text-xs text-text-secondary'}><bdi>{r.invoice.invoice_number}</bdi></span>
                    </button>
                  </div>
                  <div role="cell"><Pill status={r.status} /></div>
                  {columns.map((c) => <div key={c} role="cell" className="truncate text-text-secondary">{c === 'due' ? date(r.invoice.due_date) : <bdi>{{ location: r.location, technician: r.technician, email: r.invoice.customer_email, phone: r.invoice.customer_phone }[c] ?? '—'}</bdi>}</div>)}
                  <div role="cell" className="text-end font-semibold tabular-nums text-text-primary">{money(r.balanceCents)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
        {!list.length && <p className="p-10 text-center text-sm text-text-secondary">{t('noMatch')}</p>}
      </div>
      <p className="text-xs text-text-secondary">{t('sortHint')}</p>
    </div>
  );
}
