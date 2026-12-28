import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { fieldCls, panelCls } from '@/components/acquisitions/acquisitionUi';
import { useToast } from '@/contexts/ToastContext';
import { parseMoney, valuation, type Deal } from '@/lib/dealDesk';
import { updateDeal } from '@/lib/dealDeskApi';
import { DealPicker } from './DealPicker';
import { Panel, heroCls, money, type TabProps } from './ui';

const text = (cents: number | null) => (cents === null ? '' : String(cents / 100));

function Calculator({ deal, reload, ownerId, t, lang }: TabProps & { deal: Deal; reload: () => Promise<void> }) {
  const [ebitda, setEbitda] = useState(text(deal.ebitda_cents));
  const [adj, setAdj] = useState(text(deal.adjustments_cents));
  const [multiple, setMultiple] = useState(deal.multiple);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const e = parseMoney(ebitda);
  const a = parseMoney(adj);
  const invalid = e === undefined || a === undefined;
  const v = invalid ? null : valuation(e ?? 0, multiple, a ?? 0, deal.revenue_cents);

  const save = async () => {
    if (e === undefined || a === undefined) return;
    setBusy(true);
    try {
      await updateDeal(ownerId, deal.id, { ebitda_cents: e, adjustments_cents: a ?? 0, multiple });
      toast(t('saved'), 'success');
      await reload();
    } catch {
      toast(t('saveError'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title={t('valTitle')} sub={t('valSub')}>
      <div className="grid gap-4 md:grid-cols-3">
        <label className="text-xs font-medium text-text-secondary">{t('ebitda')}<input inputMode="decimal" value={ebitda} onChange={(ev) => setEbitda(ev.target.value)} className={fieldCls} /></label>
        <label className="text-xs font-medium text-text-secondary">{t('multiple')}: <span className="tabular-nums">{multiple.toFixed(2)}×</span>
          <input type="range" min={2} max={8} step={0.25} value={multiple} onChange={(ev) => setMultiple(Number(ev.target.value))} className="min-h-touch w-full accent-accent" />
        </label>
        <label className="text-xs font-medium text-text-secondary">{t('adjustments')}<input inputMode="decimal" value={adj} onChange={(ev) => setAdj(ev.target.value)} className={fieldCls} /></label>
      </div>
      {invalid && <p role="alert" className="mt-2 text-xs text-danger">{t('badNumber')}</p>}
      <div className="my-4" aria-live="polite">
        {v ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {([['low', money(v.low, lang)], ['base', money(v.base, lang)], ['high', money(v.high, lang)], ['revCheck', v.revenueMultiple === null ? '—' : `${v.revenueMultiple.toFixed(2)}×`]] as const).map(([k, x]) => (
              <div key={k} className={panelCls}><p className="text-xs text-text-secondary">{t(k)}</p><p className={`${heroCls} break-words !text-2xl sm:!text-3xl`}>{x}</p></div>
            ))}
          </div>
        ) : !invalid && <p className="text-sm text-text-secondary">{t('noValue')}</p>}
      </div>
      <Button onClick={() => void save()} disabled={busy || invalid}>{t('save')}</Button>
    </Panel>
  );
}

export function ValuationTab(props: TabProps) {
  return <DealPicker {...props}>{(deal, reload) => <Calculator {...props} deal={deal} reload={reload} />}</DealPicker>;
}
