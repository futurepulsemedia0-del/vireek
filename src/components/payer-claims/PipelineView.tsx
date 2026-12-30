import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Copy } from 'lucide-react';
import { DataTable, type DataTableColumn, type SortState } from '@/components/ui/DataTable';
import { Stat } from '@/components/ui/Stat';
import { Panel } from '@/components/ui/Panel';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { EmptyState } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { usePayerT } from '@/i18n/payerPipelineNamespace';
import {
  FILTERS, amountOf, daysLeft, filterClaims, isOpen, missingDocs, reasonCounts, sortClaims, stageOf, summarize,
  type PipelineClaim, type PipelineFilter, type SortKey,
} from '@/lib/payerPipeline';
import { StageBadge } from './StageBadge';

export function PipelineView({ claims, onOpen }: { claims: PipelineClaim[]; onOpen: (id: string) => void }) {
  const { t, money, num } = usePayerT();
  const { toast } = useToast();
  const [filter, setFilter] = useState<PipelineFilter>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortState>({ key: 'due', dir: 'asc' });
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const searchRef = useRef<HTMLDivElement>(null);

  // "/" focuses search unless the user is already typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key !== '/' || e.ctrlKey || e.metaKey || el.closest('input,textarea,select,[contenteditable="true"],[role="dialog"]')) return;
      e.preventDefault();
      searchRef.current?.querySelector('input')?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const sum = useMemo(() => summarize(claims), [claims]);
  const reasons = useMemo(() => reasonCounts(claims), [claims]);
  const rows = useMemo(() => {
    const list = filterClaims(claims, filter, query);
    return sort ? sortClaims(list, sort.key as SortKey, sort.dir) : list;
  }, [claims, filter, query, sort]);
  // Selection only counts rows that are visible, so a hidden row is never acted on.
  const picked = rows.filter((c) => selected.has(c.id));

  async function copyMissing() {
    const lines = picked
      .filter((c) => missingDocs(c).length)
      .map((c) => `${c.authorization_number ?? c.customer_name} — ${c.payer_name}: ${missingDocs(c).map((d) => t(`doc.${d}`)).join(', ')}`);
    if (!lines.length) return toast(t('bulk.nothing'), 'error');
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast(t('bulk.copied'), 'success');
    } catch {
      toast(t('copyFailed'), 'error');
    }
  }

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const columns: DataTableColumn<PipelineClaim>[] = [
    {
      key: 'customer', header: t('col.claim'), sortable: true,
      cell: (c) => (
        <button type="button" className="focus-ring rounded-chip text-start" onClick={() => onOpen(c.id)}>
          <span className="block font-medium text-text-primary">{c.authorization_number ?? c.customer_name}</span>
          <span className="block text-xs text-text-secondary">{[c.authorization_number ? c.customer_name : null, c.service_type].filter(Boolean).join(' · ')}</span>
        </button>
      ),
    },
    { key: 'payer', header: t('col.payer'), sortable: true, hideBelow: 'sm', cell: (c) => c.payer_name },
    { key: 'amount', header: t('col.amount'), sortable: true, numeric: true, cell: (c) => <span className="tabular-nums">{money(amountOf(c))}</span> },
    {
      key: 'due', header: t('col.due'), sortable: true, hideBelow: 'md',
      cell: (c) => {
        const d = daysLeft(c.due_date, new Date());
        if (d === null || !isOpen(c)) return <span className="text-text-muted">{d === null ? t('due.none') : '—'}</span>;
        const tone = d < 0 ? 'text-danger font-medium' : d <= 3 ? 'text-warning font-medium' : 'text-text-primary';
        return <span className={tone}>{d < 0 ? t('due.over', { count: -d }) : d === 0 ? t('due.today') : t('due.left', { count: d })}</span>;
      },
    },
    { key: 'stage', header: t('col.status'), sortable: true, cell: (c) => <StageBadge stage={stageOf(c)} /> },
  ];

  if (!claims.length) return <EmptyState icon={Building2} title={t('empty.title')} description={t('empty.body')} />;

  const maxReason = Math.max(1, ...reasons.map((r) => r.count));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t('kpi.open')} value={money(sum.openCents)}
          delta={<span className="text-text-secondary">{t('kpi.openCount', { count: sum.openCount })}{sum.openWithoutAmount ? ` · ${t('kpi.noAmount', { count: sum.openWithoutAmount })}` : ''}</span>} />
        <Stat label={t('kpi.days')} value={sum.averageDaysToPay === null ? '—' : t('kpi.daysValue', { count: sum.averageDaysToPay })} />
        <Stat label={t('kpi.denied')} value={t('kpi.of', { a: num(sum.denied), b: num(sum.total) })} />
        <Stat label={t('kpi.documented')} value={t('kpi.of', { a: num(sum.documented), b: num(sum.total) })} />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div ref={searchRef} className="w-full sm:w-72">
          <Input label={t('search')} type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <p className="pb-3 text-xs text-text-secondary" role="status">{t('results', { count: rows.length })}</p>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('filter.label')}>
        {FILTERS.map((f) => (
          <Button key={f} type="button" size="xs" variant="secondary" selected={filter === f} className={filter === f ? 'border-accent text-accent' : ''} onClick={() => setFilter(f)}>
            {t(`filter.${f}`)}
          </Button>
        ))}
      </div>

      {picked.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-inset border border-border bg-bg-tertiary px-4 py-2 text-sm">
          <span>{t('bulk.selected', { count: picked.length })}</span>
          <Button type="button" size="xs" onClick={() => void copyMissing()}><Copy size={14} aria-hidden="true" /> {t('bulk.copy')}</Button>
        </div>
      )}

      <DataTable
        caption={t('tabs.pipeline')}
        columns={columns}
        rows={rows}
        getRowId={(c) => c.id}
        sort={sort}
        onSortChange={setSort}
        onRowActivate={(c) => onOpen(c.id)}
        selectedIds={selected}
        selection={{
          header: <span className="sr-only">{t('bulk.selected', { count: picked.length })}</span>,
          cell: (c) => <input type="checkbox" className="focus-ring h-4 w-4 accent-current" aria-label={t('col.select', { name: c.customer_name })} checked={selected.has(c.id)} onChange={() => toggle(c.id)} />,
        }}
        empty={<p className="rounded-surface border border-border bg-bg-secondary p-6 text-center text-sm text-text-secondary">{t('empty.filtered')}</p>}
        minWidth={320}
      />

      <Panel title={t('reasons.title')}>
        {reasons.every((r) => !r.count) ? (
          <p className="text-sm text-text-secondary">{t('reasons.none')}</p>
        ) : (
          <ul className="space-y-2">
            {reasons.filter((r) => r.count).map((r) => (
              <li key={r.reason} className="flex items-center gap-3 text-xs">
                <span className="w-32 shrink-0 text-text-secondary">{t(`reason.${r.reason}`)}</span>
                <span className="h-2 flex-1 rounded-full bg-bg-tertiary" aria-hidden="true">
                  <span className="block h-2 rounded-full bg-accent" style={{ width: `${(r.count / maxReason) * 100}%` }} />
                </span>
                <span className="tabular-nums">{num(r.count)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
