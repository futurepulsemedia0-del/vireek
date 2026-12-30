import { useTranslation } from 'react-i18next';
import type { Budget } from '../types';
import { budgetState, pct } from '../model';
import { card, cx, Tag, useFormat } from '../ui';

function Bar({ label, valueText, value, max }: { label: string; valueText: string; value: number; max: number | null }) {
  const p = max === null ? 0 : pct(value, max);
  return (
    <div className="py-2">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span>{label}</span><span className="tabular-nums font-medium">{valueText}</span>
      </div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p}
        className="mt-1 h-2 overflow-hidden rounded-full bg-[rgb(var(--bg-tertiary))]">
        <div className={cx('h-full rounded-full', p >= 80 ? 'bg-[rgb(var(--warning-graphic))]' : 'bg-[rgb(var(--cta-fill))]')} style={{ width: `${p}%` }} />
      </div>
    </div>
  );
}
export function BudgetMeter({ b }: { b: Budget }) {
  const { t } = useTranslation('aigov'); const f = useFormat(); const st = budgetState(b);
  return (
    <section className={card} aria-labelledby="bud-h">
      <h2 id="bud-h" className="text-base font-semibold">{t('budget.title')}</h2>
      <Bar label={t('budget.actions')} value={b.actionsUsed} max={b.actionsCap}
        valueText={b.actionsCap === null ? t('budget.noCap', { used: f.num(b.actionsUsed) }) : t('budget.of', { used: f.num(b.actionsUsed), cap: f.num(b.actionsCap) })} />
      <Bar label={t('budget.money')} value={b.centsUsed} max={b.centsCap}
        valueText={b.centsCap === null ? t('budget.noCap', { used: f.money(b.centsUsed) }) : t('budget.of', { used: f.money(b.centsUsed), cap: f.money(b.centsCap) })} />
      {st !== 'ok' && <p className="mt-2" role="status"><Tag tone={st === 'over' ? 'no' : 'wait'}>{t(`budget.${st}`)}</Tag></p>}
    </section>
  );
}
