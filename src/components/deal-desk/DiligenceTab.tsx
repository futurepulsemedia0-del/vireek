import { useState, type FormEvent } from 'react';
import { Pill, ProgressBar, fieldCls, panelCls } from '@/components/acquisitions/acquisitionUi';
import { useToast } from '@/contexts/ToastContext';
import { CATEGORIES, ddProgress, riskScore, type Category, type DdItem, type Deal, type ItemStatus } from '@/lib/dealDesk';
import { addItem, fetchItems, updateDeal, updateItem } from '@/lib/dealDeskApi';
import { DealPicker } from './DealPicker';
import { Loadable, Panel, heroCls, useLoad, type TabProps } from './ui';

function Checklist({ deal, reloadDeals, ownerId, t, lang }: TabProps & { deal: Deal; reloadDeals: () => Promise<void> }) {
  const load = useLoad(() => fetchItems(ownerId, deal.id), deal.id);
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (op: () => Promise<void>, after = load.reload) => {
    setBusy(true);
    try {
      await op();
    } catch {
      toast(t('saveError'), 'error');
    } finally {
      await after();
      setBusy(false);
    }
  };
  const name = (i: DdItem) => i.title ?? t(`i_${i.template_key}`);
  const add = (category: Category) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const title = String(new FormData(form).get('title') ?? '').trim();
    if (title) void run(async () => { await addItem(ownerId, deal.id, category, title); form.reset(); });
  };

  return (
    <Loadable load={load} t={t}>
      {(items) => {
        const flags = items.filter((i) => i.red_flag);
        const all = ddProgress(items);
        return (
          <>
            <Panel>
              <div className="flex flex-wrap items-center gap-6">
                <div><p className="text-xs text-text-secondary">{t('risk')}</p><p className={heroCls}>{riskScore(items)?.toLocaleString(lang) ?? '—'}</p></div>
                <div className="min-w-[15rem] flex-1 text-sm text-text-secondary">
                  <p className="font-semibold text-text-primary">{t('riskWhy')}</p>
                  <p>{t('riskFormula')}</p>
                  <p className="tabular-nums">{t('progress', { done: all.done, total: all.total })} ({all.pct}%) · {t('flags')}: {flags.length}</p>
                </div>
              </div>
            </Panel>
            <Panel title={t('flags')}>
              <label className="my-2 flex min-h-touch items-center gap-2 text-sm text-text-primary">
                <input type="checkbox" checked={deal.competitor_conflict} disabled={busy}
                  onChange={(e) => void run(() => updateDeal(ownerId, deal.id, { competitor_conflict: e.target.checked }), reloadDeals)} />
                {t('conflictToggle')}
              </label>
              {flags.length || deal.competitor_conflict ? (
                <ul className="list-inside list-disc text-sm text-danger">
                  {flags.map((i) => <li key={i.id}>{name(i)}</li>)}
                  {deal.competitor_conflict && <li>{t('conflictToggle')}</li>}
                </ul>
              ) : <p className="text-sm text-text-secondary">{t('noFlags')}</p>}
            </Panel>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {CATEGORIES.map((c) => {
                const list = items.filter((i) => i.category === c);
                const p = ddProgress(list);
                return (
                  <section key={c} className={panelCls}>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-text-primary">{t(`cat_${c}`)}</h3>
                      {list.some((i) => i.status === 'missing') && <Pill tone="warn">{t('missing')}</Pill>}
                    </div>
                    <p className="mb-1 text-xs tabular-nums text-text-secondary">{t('progress', { done: p.done, total: p.total })}</p>
                    <ProgressBar pct={p.pct} label={t(`cat_${c}`)} />
                    <ul className="mt-3 space-y-3">
                      {list.map((i) => (
                        <li key={i.id} className="text-sm text-text-primary">
                          <p>{name(i)}</p>
                          <div className="mt-1 flex items-center gap-2">
                            <select aria-label={name(i)} value={i.status} disabled={busy} className={fieldCls}
                              onChange={(e) => void run(() => updateItem(ownerId, i.id, { status: e.target.value as ItemStatus }))}>
                              {(['open', 'done', 'missing'] as const).map((s) => <option key={s} value={s}>{t(s)}</option>)}
                            </select>
                            <label className="flex min-h-touch shrink-0 items-center gap-1 text-xs text-text-secondary">
                              <input type="checkbox" checked={i.red_flag} disabled={busy} aria-label={`${t('flag')}: ${name(i)}`}
                                onChange={(e) => void run(() => updateItem(ownerId, i.id, { red_flag: e.target.checked }))} />
                              {t('flag')}
                            </label>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <form onSubmit={add(c)} className="mt-3">
                      <input name="title" maxLength={200} aria-label={`${t('addItem')}: ${t(`cat_${c}`)}`} placeholder={`${t('addItem')} ↵`} className={fieldCls} />
                    </form>
                  </section>
                );
              })}
            </div>
          </>
        );
      }}
    </Loadable>
  );
}

export function DiligenceTab(props: TabProps) {
  return <DealPicker {...props}>{(deal, reload) => <Checklist {...props} deal={deal} reloadDeals={reload} />}</DealPicker>;
}
