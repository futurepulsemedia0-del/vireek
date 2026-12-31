import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { BUCKETS, type Bucket } from '@/lib/moneyFront';
import { addDays, forecast, isOpen, MIN_SAMPLE, outstandingOn, sumBalance, type MoneyDeskData, type MoneyRow } from '@/lib/moneyDesk';
import type { RowActions } from './DeskView';
import { money, Panel, Table, useDesk } from './shared';

export function RadarView({ data, promises, busy, actions }: { data: MoneyDeskData; promises: Map<string, string>; busy: boolean; actions: RowActions }) {
  const { t } = useDesk();
  const [bucket, setBucket] = useState<Bucket>('d30');
  const open = data.rows.filter(isOpen);
  const total = sumBalance(open);
  const then = outstandingOn(data.rows, data.payments, data.refunds, addDays(data.today, -30));
  const estimate = forecast(data.rows, data.payments, data.today);
  const groups = BUCKETS.map((b) => ({ b, rows: open.filter((r) => r.bucket === b) }));
  const max = Math.max(1, ...groups.map((g) => sumBalance(g.rows)));
  const selected = (groups.find((g) => g.b === bucket)?.rows ?? []).sort((a, b) => b.balanceCents - a.balanceCents);
  const risk = (r: MoneyRow) => r.daysLate > 60 ? 'high' : r.daysLate > 30 ? 'medium' : 'low';
  const step = (r: MoneyRow) => promises.has(r.invoice.id) ? 'stepPromise' : r.daysLate === 0 ? 'stepWait' : r.daysLate > 60 ? 'stepCall' : 'stepRemind';
  const suggested = open.filter((r) => r.daysLate > 0 && r.daysLate <= 60 && r.invoice.customer_email && !promises.has(r.invoice.id));

  return (
    <div className="space-y-4">
      {suggested.length > 0 && <div className="flex justify-end"><Button disabled={busy} onClick={() => actions.remind(suggested)}>{t('suggested')} ({suggested.length})</Button></div>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={t('next30')} actions={<span className="rounded-chip border border-border px-2 py-0.5 text-xs text-text-secondary">{t('estimated')}</span>}>
          {estimate.coveredCents > 0 ? (
            <>
              <p className="font-display text-4xl tabular-nums text-text-primary"><bdi>{money(estimate.lowCents)} – {money(estimate.highCents)}</bdi></p>
              <div className="relative my-4 h-4 rounded-full bg-bg-tertiary" aria-hidden="true">
                <span className="absolute inset-y-0 rounded-full bg-accent/50" style={{ insetInlineStart: `${(estimate.lowCents / total) * 100}%`, width: `${Math.max(1, ((estimate.highCents - estimate.lowCents) / total) * 100)}%` }} />
              </div>
              <p className="text-xs text-text-secondary">{t('estimateNote', { n: estimate.sample })}</p>
              {estimate.uncoveredCents > 0 && <p className="mt-1 text-xs text-text-secondary">{t('estimatePartial', { amount: money(estimate.uncoveredCents) })}</p>}
            </>
          ) : <p className="text-sm text-text-secondary">{t('estimateNone', { n: MIN_SAMPLE })}</p>}
        </Panel>
        <Panel title={t('outstanding')}>
          <p className="text-2xl font-semibold tabular-nums text-text-primary">{money(total)}</p>
          <p className="mb-3 text-xs text-text-secondary">{t('change', { then: money(then), change: `${total - then >= 0 ? '+' : '−'}${money(Math.abs(total - then))}` })}</p>
          <ul className="space-y-1">
            {groups.map((g) => (
              <li key={g.b}>
                <button type="button" aria-pressed={bucket === g.b} onClick={() => setBucket(g.b)} className="focus-ring grid min-h-11 w-full grid-cols-[6.5rem_1fr_7rem] items-center gap-3 rounded-control border border-transparent px-2 text-sm aria-pressed:border-accent aria-pressed:bg-accent/10">
                  <span className="text-start text-text-primary">{t(`bucket.${g.b}`)}</span>
                  <span className="h-2.5 rounded-full bg-bg-tertiary"><span className="block h-full rounded-full bg-accent" style={{ width: `${(sumBalance(g.rows) / max) * 100}%` }} /></span>
                  <span className="text-end"><strong className="block tabular-nums text-text-primary">{money(sumBalance(g.rows))}</strong><span className="text-xs text-text-secondary">{t('invoicesN', { n: g.rows.length })}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <Panel title={t('owes', { bucket: t(`bucket.${bucket}`) })}>
        <Table empty={t('nothing')} head={[t('customer'), t('balance'), t('daysLate'), t('risk'), t('nextStep')]}
          rows={selected.slice(0, 50).map((r) => ({
            key: r.invoice.id,
            cells: [
              <button type="button" onClick={() => actions.open(r.invoice.id)} className="focus-ring min-h-11 text-start"><span className="font-semibold text-accent underline">{r.invoice.customer_name}</span><span className="block text-xs text-text-secondary"><bdi>{r.invoice.invoice_number}</bdi></span></button>,
              money(r.balanceCents), r.daysLate, t(risk(r)), t(step(r)),
            ],
          }))} />
      </Panel>
    </div>
  );
}
