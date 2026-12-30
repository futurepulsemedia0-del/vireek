import { useState } from 'react';
import { Field, Pill, ProgressBar, fieldCls, panelCls } from '@/components/acquisitions/acquisitionUi';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/contexts/ToastContext';
import { useMaT } from '@/i18n/maWorkspaceNamespace';
import { captureError } from '@/lib/sentry';
import { DD_CATEGORIES, ddSummary, fromCents, riskScore, toCents, valuation, type DdStatus, type Target } from '@/lib/maWorkspace';
import { addFlag, fetchDiligence, setDdStatus, setFlagResolved, updateTarget } from '@/lib/maWorkspaceApi';
import { Pending, heroCls, money, useLoad } from './shared';

function useSave() {
  const { t } = useMaT();
  const { toast } = useToast();
  return async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      return true;
    } catch (e) {
      captureError(e, { page: 'ma-workspace' });
      toast(t('saveError'), 'error');
      return false;
    }
  };
}

export function DiligenceTab({ ownerId, target }: { ownerId: string; target: Target }) {
  const { t } = useMaT();
  const save = useSave();
  const [flag, setFlag] = useState('');
  const [busy, setBusy] = useState(false);
  const { data, failed, reload } = useLoad(() => fetchDiligence(target.id, ownerId), target.id);
  if (!data || failed) return <Pending failed={failed} onRetry={() => void reload()} />;
  const sum = ddSummary(data.items);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    const ok = await save(fn);
    await reload();
    setBusy(false);
    return ok;
  };
  return (
    <div className="space-y-4">
      <section className={`${panelCls} flex flex-wrap gap-6`}>
        <div><p className="text-xs text-text-secondary">{t('risk')} ({t('est')})</p><p className={heroCls}>{riskScore(data.items, data.flags)}</p></div>
        <div className="min-w-60 flex-1 text-sm text-text-secondary">
          <p className="font-semibold text-text-primary">{t('riskWhy')}</p>
          <p>{t('formula')}</p>
          <p className="mt-1 tabular-nums">{t('progress', { done: sum.done, total: sum.total, pct: sum.pct })}</p>
        </div>
      </section>
      <section className={panelCls}>
        <h2 className="font-semibold text-text-primary">{t('flags')}</h2>
        <ul className="mt-2 space-y-2 text-sm">
          {target.competitorOverlap && <li><Pill tone="bad">{t('overlap')}</Pill></li>}
          {data.flags.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-3">
              <span className={f.resolved ? 'text-text-secondary line-through' : 'text-text-primary'}>{f.body}</span>
              <button type="button" className="focus-ring min-h-11 rounded-control px-2 text-xs font-medium text-accent" disabled={busy}
                onClick={() => void run(() => setFlagResolved(f.id, ownerId, !f.resolved))}>{t(f.resolved ? 'reopen' : 'resolve')}</button>
            </li>
          ))}
          {!data.flags.some((f) => !f.resolved) && <li className="text-text-secondary">{t('noFlags')}</li>}
        </ul>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="min-w-60 flex-1"><Field label={t('flagPlaceholder')}><input className={fieldCls} maxLength={300} value={flag} onChange={(e) => setFlag(e.target.value)} /></Field></div>
          <Button disabled={busy || !flag.trim()} onClick={() => void run(() => addFlag(target.id, flag)).then((ok) => ok && setFlag(''))}>{t('addFlag')}</Button>
        </div>
      </section>
      <div className="grid gap-3 md:grid-cols-2">
        {DD_CATEGORIES.map((c) => {
          const items = data.items.filter((i) => i.category === c);
          const done = items.filter((i) => i.status === 'done').length;
          return (
            <section key={c} className={panelCls}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-text-primary">{t(`cat.${c}`)}</h3>
                {sum.missing.includes(c) && <Pill tone="warn">{t('missing')}</Pill>}
              </div>
              <p className="my-1 text-xs tabular-nums text-text-secondary">{done}/{items.length}</p>
              <ProgressBar pct={items.length ? (done / items.length) * 100 : 0} label={t(`cat.${c}`)} />
              <ul className="mt-3 space-y-2">
                {items.map((i) => (
                  <li key={i.itemNo} className="flex items-center justify-between gap-3 text-sm text-text-primary">
                    <span>{t(`item.${c}.${i.itemNo}`)}</span>
                    <select className={`${fieldCls} !w-36 shrink-0`} aria-label={t(`item.${c}.${i.itemNo}`)} value={i.status} disabled={busy}
                      onChange={(e) => void run(() => setDdStatus(target.id, ownerId, i, e.target.value as DdStatus))}>
                      {(['open', 'done', 'missing'] as const).map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** Parent passes key={target.id}, so inputs reset when the target changes. */
export function ValuationTab({ ownerId, target, reload }: { ownerId: string; target: Target; reload: () => Promise<void> }) {
  const { t, language } = useMaT();
  const { toast } = useToast();
  const save = useSave();
  const [ebitda, setEbitda] = useState(fromCents(target.ebitdaCents));
  const [revenue, setRevenue] = useState(fromCents(target.revenueCents));
  const [adj, setAdj] = useState(fromCents(target.adjustmentsCents));
  const [multiple, setMultiple] = useState(target.multiple);
  const [busy, setBusy] = useState(false);
  const e = toCents(ebitda), r = toCents(revenue), a = toCents(adj);
  const valid = e !== undefined && r !== undefined && a !== undefined && (r ?? 0) >= 0;
  const v = valid && e !== null ? valuation(e, multiple, a ?? 0, r) : null;

  const onSave = async () => {
    if (!valid) return;
    setBusy(true);
    if (await save(() => updateTarget(target.id, ownerId, { ebitda_cents: e, revenue_cents: r, adjustments_cents: a ?? 0, multiple }))) {
      await reload();
      toast(t('saved'), 'success');
    }
    setBusy(false);
  };

  return (
    <section className={panelCls}>
      <h2 className="flex items-center gap-2 font-semibold text-text-primary">{t('valTitle')} <Pill>{t('est')}</Pill></h2>
      <p className="text-sm text-text-secondary">{t('valSub')}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label={t('ebitda')}><input className={fieldCls} inputMode="decimal" value={ebitda} onChange={(x) => setEbitda(x.target.value)} /></Field>
        <Field label={t('revenue')}><input className={fieldCls} inputMode="decimal" value={revenue} onChange={(x) => setRevenue(x.target.value)} /></Field>
        <Field label={t('adjustments')}><input className={fieldCls} inputMode="decimal" value={adj} onChange={(x) => setAdj(x.target.value)} /></Field>
        <Field label={`${t('multiple')}: ${multiple.toFixed(2)}×`}>
          <input type="range" className="focus-ring min-h-11 w-full accent-accent" min={2} max={8} step={0.25} value={multiple} onChange={(x) => setMultiple(Number(x.target.value))} />
        </Field>
      </div>
      {!valid && <p role="alert" className="mt-2 text-sm text-danger">{t('badMoney')}</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-live="polite">
        {v ? (
          <>
            {(['low', 'base', 'high'] as const).map((k) => (
              <div key={k} className={panelCls}><p className="text-xs text-text-secondary">{t(k)}</p><p className="font-display text-3xl tabular-nums text-text-primary">{money(v[k], language)}</p></div>
            ))}
            <div className={panelCls}><p className="text-xs text-text-secondary">{t('revCheck')}</p><p className="font-display text-3xl tabular-nums text-text-primary">{v.revenueMultiple === null ? '—' : `${v.revenueMultiple}×`}</p></div>
          </>
        ) : <p className="text-sm text-text-secondary">{t('needEbitda')}</p>}
      </div>
      <div className="mt-4"><Button onClick={() => void onSave()} disabled={busy || !valid}>{t('save')}</Button></div>
    </section>
  );
}
