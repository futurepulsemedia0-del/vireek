import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Pill, fieldCls, panelCls } from '@/components/acquisitions/acquisitionUi';
import { useToast } from '@/contexts/ToastContext';
import { DD_STAGE, SOURCES, STAGES, parseMoney, type Deal, type Source } from '@/lib/dealDesk';
import { createDeal, deleteDeal, fetchDeals, updateDeal } from '@/lib/dealDeskApi';
import { Loadable, Panel, heroCls, money, tdCls, thCls, useLoad, type TabProps } from './ui';

const MONEY = [['ask', 'ask_cents'], ['ebitda', 'ebitda_cents'], ['revenue', 'revenue_cents']] as const;

export function PipelineTab({ ownerId, t, lang }: TabProps) {
  const load = useLoad(() => fetchDeals(ownerId), ownerId);
  const { toast } = useToast();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey) return;
      if ((e.target as HTMLElement).closest('input,select,textarea,[contenteditable="true"]')) return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const run = async (op: () => Promise<void>) => {
    setBusy(true);
    try {
      await op();
      toast(t('saved'), 'success');
      return true;
    } catch {
      toast(t('saveError'), 'error');
      return false;
    } finally {
      await load.reload();
      setBusy(false);
    }
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? '').trim();
    const [ask_cents, ebitda_cents, revenue_cents] = MONEY.map(([k]) => parseMoney(text(k)));
    if (!text('name')) return setError(t('required'));
    if (ask_cents === undefined || ebitda_cents === undefined || revenue_cents === undefined || (ask_cents ?? 0) < 0 || (revenue_cents ?? 0) < 0) return setError(t('badNumber'));
    setError('');
    const done = await run(() => createDeal(ownerId, { name: text('name'), source: text('source') as Source, owner_label: text('owner') || null, ask_cents, ebitda_cents, revenue_cents }));
    if (done) setAdding(false);
  };

  const remove = (d: Deal) => {
    if (window.confirm(t('confirmDelete', { name: d.name }))) void run(() => deleteDeal(ownerId, d.id));
  };

  return (
    <Loadable load={load} t={t}>
      {(deals) => {
        const rows = deals.filter((d) => d.name.toLowerCase().includes(q.trim().toLowerCase()));
        return (
          <>
            <Panel title={t('pipeline')}>
              <div className="my-3 flex flex-wrap items-end justify-between gap-3">
                <label className="min-w-0 flex-1 text-xs font-medium text-text-secondary">
                  {t('search')}
                  <input ref={search} type="search" value={q} onChange={(e) => setQ(e.target.value)} className={`${fieldCls} mt-1`} />
                </label>
                <Button onClick={() => setAdding((v) => !v)} aria-expanded={adding}>{adding ? t('cancel') : t('add')}</Button>
              </div>
              {adding && (
                <form onSubmit={(e) => void submit(e)} noValidate className="mb-4 grid gap-3 sm:grid-cols-3">
                  <label className="text-xs text-text-secondary">{t('target')}<input name="name" maxLength={120} required autoFocus className={fieldCls} /></label>
                  <label className="text-xs text-text-secondary">{t('owner')}<input name="owner" maxLength={80} className={fieldCls} /></label>
                  <label className="text-xs text-text-secondary">{t('source')}
                    <select name="source" defaultValue="direct" className={fieldCls}>{SOURCES.map((s) => <option key={s} value={s}>{t(`src_${s}`)}</option>)}</select>
                  </label>
                  {MONEY.map(([k]) => <label key={k} className="text-xs text-text-secondary">{t(k)}<input name={k} inputMode="decimal" className={fieldCls} /></label>)}
                  {error && <p role="alert" className="text-xs text-danger sm:col-span-3">{error}</p>}
                  <Button type="submit" disabled={busy}>{t('save')}</Button>
                </form>
              )}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[40rem] border-collapse text-sm">
                  <caption className="sr-only">{t('pipeline')}</caption>
                  <thead><tr>{[t('target'), t('owner'), t('stage'), t('ask')].map((h) => <th key={h} scope="col" className={thCls}>{h}</th>)}<th className={thCls} /></tr></thead>
                  <tbody>
                    {rows.map((d) => (
                      <tr key={d.id}>
                        <td className={tdCls}><b className="text-text-primary">{d.name}</b><div className="text-xs text-text-secondary">{t(`src_${d.source}`)}</div></td>
                        <td className={tdCls}>{d.owner_label ?? '—'}</td>
                        <td className={tdCls}>
                          <select aria-label={`${t('stage')}: ${d.name}`} value={d.stage} disabled={busy} className={fieldCls}
                            onChange={(e) => void run(() => updateDeal(ownerId, d.id, { stage: Number(e.target.value) }))}>
                            {STAGES.map((s) => <option key={s} value={s}>{t(`stage${s}`)}</option>)}
                          </select>
                        </td>
                        <td className={`${tdCls} tabular-nums`}>{money(d.ask_cents, lang)}</td>
                        <td className={tdCls}>
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {d.stage === DD_STAGE && <Pill tone="warn">{t('dd')}</Pill>}
                            {d.competitor_conflict && <Pill tone="bad">{t('conflict')}</Pill>}
                            <button type="button" disabled={busy} onClick={() => remove(d)} aria-label={`${t('delete')}: ${d.name}`}
                              className="focus-ring inline-flex min-h-touch min-w-touch items-center justify-center rounded-lg text-text-secondary hover:text-danger">
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!rows.length && <tr><td colSpan={5} className={`${tdCls} text-text-secondary`}>{deals.length ? t('noResult') : t('emptyDeals')}</td></tr>}
                  </tbody>
                </table>
              </div>
            </Panel>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
              {STAGES.map((s) => (
                <div key={s} className={panelCls}>
                  <p className="text-xs text-text-secondary">{t(`stage${s}`)}</p>
                  <p className={heroCls}>{deals.filter((d) => d.stage === s).length.toLocaleString(lang)}</p>
                </div>
              ))}
            </div>
          </>
        );
      }}
    </Loadable>
  );
}
