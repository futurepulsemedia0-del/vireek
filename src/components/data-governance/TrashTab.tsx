import { useCallback, useState, type KeyboardEvent } from 'react';
import { TRASH_KINDS, daysUntilPurge, fetchTrash, fetchTrashCounts, purgeRecords, restoreRecords, type TrashItem, type TrashKind } from '@/lib/trash';
import { URGENT_DAYS } from '@/lib/dataGovernanceHub';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useToast } from '@/contexts/ToastContext';
import { useDataGovernanceT } from '@/i18n/dataGovernanceNamespace';
import { Btn, Card, Chip, ConfirmBtn, Loadable, inputClass, useLoad } from './ui';

const PAGE = 50;

export function TrashTab() {
  const t = useDataGovernanceT();
  const { toast } = useToast();
  const [kind, setKind] = useState<TrashKind | ''>('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [items, counts] = await Promise.all([fetchTrash({ kind: kind || null, search, limit }), fetchTrashCounts()]);
    return { items, counts };
  }, [kind, search, limit]);
  const state = useLoad(load);
  const items = state.data?.items ?? [];
  const current = items.find((i) => i.id === selected) ?? null;

  const act = async (action: () => Promise<string>) => {
    setBusy(true);
    try {
      toast(await action(), 'success');
      setSelected(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : t('trash.unchanged'), 'error');
    } finally {
      setBusy(false);
      void state.reload();
    }
  };

  const restore = (item: TrashItem) =>
    act(async () => {
      const result = await restoreRecords(item.kind, [item.id]);
      if (result.restored) return t('trash.restored');
      throw new Error(t(result.conflicts ? 'trash.conflict' : 'trash.unchanged'));
    });

  const purge = (item: TrashItem) =>
    act(async () => {
      if (!(await purgeRecords(item.kind, [item.id]))) throw new Error(t('trash.unchanged'));
      return t('trash.purged');
    });

  const onKey = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const at = items.findIndex((i) => i.id === selected);
    const next = items[Math.max(0, Math.min(items.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (!next) return;
    setSelected(next.id);
    document.getElementById(`trash-${next.id}`)?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input type="search" aria-label={t('trash.search')} placeholder={t('trash.search')} value={search} onChange={(e) => { setSearch(e.target.value); setLimit(PAGE); }} className={`${inputClass} sm:max-w-xs`} />
        {(['', ...TRASH_KINDS] as const).map((k) => (
          <Btn key={k || 'all'} aria-pressed={kind === k} variant={kind === k ? 'primary' : 'secondary'} onClick={() => { setKind(k); setLimit(PAGE); }}>
            {k ? t(`kind.${k}`) : t('trash.all')}
            {state.data && ` · ${formatNumber(k ? state.data.counts[k] : Object.values(state.data.counts).reduce((a, b) => a + b, 0))}`}
          </Btn>
        ))}
      </div>
      <Loadable state={state}>
        {() =>
          items.length === 0 ? (
            <Card><p className="text-sm text-text-secondary">{t('trash.empty')}</p></Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-5">
              <div className="md:col-span-3">
                <ul role="listbox" tabIndex={0} aria-label={t('trash.list')} aria-activedescendant={current ? `trash-${current.id}` : undefined} onKeyDown={onKey} className="focus-ring max-h-96 overflow-auto rounded-xl border border-border bg-bg-secondary">
                  {items.map((item) => (
                    <li key={item.id} id={`trash-${item.id}`} role="option" aria-selected={selected === item.id} onClick={() => setSelected(item.id)} className={`flex min-h-touch cursor-pointer items-center gap-3 border-b border-border px-3 text-sm ${selected === item.id ? 'border-s-4 border-s-accent bg-bg-tertiary' : ''}`}>
                      <span className="min-w-0 flex-1 truncate text-text-primary">{t(`kind.${item.kind}`)} · <bdi>{item.title}</bdi></span>
                      <span className="shrink-0 text-xs text-text-secondary">{t('trash.left', { n: daysUntilPurge(item.purge_at) })}</span>
                      {daysUntilPurge(item.purge_at) <= URGENT_DAYS && <Chip tone="warn">!</Chip>}
                    </li>
                  ))}
                </ul>
                {items.length === limit && <Btn className="mt-2 w-full" onClick={() => setLimit(limit + PAGE)}>{t('common.more')}</Btn>}
              </div>
              <Card className="md:col-span-2">
                {current ? (
                  <div className="space-y-2 text-sm text-text-secondary">
                    <p className="font-semibold text-text-primary"><bdi>{current.title}</bdi></p>
                    <p><bdi>{current.subtitle}</bdi></p>
                    <p>{t('trash.by')}: <bdi>{current.deleted_by_email ?? '—'}</bdi></p>
                    <p>{t('trash.on')}: {formatDateTime(current.deleted_at)}</p>
                    <p>{t('trash.left', { n: daysUntilPurge(current.purge_at) })}</p>
                    <div className="flex flex-wrap gap-2 pt-2">
                      <Btn variant="primary" disabled={busy} onClick={() => void restore(current)}>{t('trash.restore')}</Btn>
                      <ConfirmBtn key={current.id} disabled={busy} variant="secondary" label={t('trash.purge')} confirmLabel={t('trash.purgeConfirm')} onConfirm={() => void purge(current)} />
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-text-secondary">{t('trash.select')}</p>
                )}
              </Card>
            </div>
          )
        }
      </Loadable>
    </div>
  );
}
