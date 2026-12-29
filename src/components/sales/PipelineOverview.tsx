import { useEffect, useMemo, useState } from 'react';
import { SellerInsights } from '@/components/sales/SellerInsights';
import { pipelineHealth, STALE_DAYS } from '@/lib/pipelineHealth';
import type { PipelineDeal, PipelineStage } from '@/lib/salesPipeline';
import { daysSince } from '@/lib/salesInsights';
import { fetchSellerNames } from '@/lib/salesExtrasApi';
import { useSalesCopy } from './salesCopy';

const PREVIEW = 4;
const card = 'rounded-surface border border-border bg-bg-secondary p-4';

interface Props {
  deals: PipelineDeal[];
  stages: PipelineStage[];
  dealsByStage: Map<string, PipelineDeal[]>;
  /** Commit-to-best-case text for the given deals, or null when it cannot be computed. */
  forecastText: (deals: PipelineDeal[]) => string | null;
  money: (cents: number, currency: string | null) => string;
}

export function PipelineOverview({ deals: allDeals, stages, dealsByStage, forecastText, money }: Props) {
  const { copy } = useSalesCopy();
  const [seller, setSeller] = useState('');
  const [names, setNames] = useState<Map<string, string>>(new Map());
  useEffect(() => { void fetchSellerNames().then(setNames).catch(() => undefined); }, []);
  const owners = [...new Set(allDeals.flatMap((d) => (d.owner_user_id ? [d.owner_user_id] : [])))];
  const mine = (d: PipelineDeal) => !seller || d.owner_user_id === seller;
  const deals = useMemo(() => allDeals.filter((d) => !seller || d.owner_user_id === seller), [allDeals, seller]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const health = useMemo(() => pipelineHealth(deals, new Date()), [deals]);
  const open = deals.filter((d) => d.status === 'open').length;
  const now = new Date();
  const range = forecastText(deals);
  const toggle = (id: string) => setExpanded((all) => {
    const next = new Set(all);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const stat = (title: string, value: string, hint: string) => (
    <div className={card}>
      <p className="text-xs text-text-secondary">{title}</p>
      <p className="mt-1 font-display text-3xl tabular-nums text-text-primary">{value}</p>
      <p className="mt-1 text-xs text-text-secondary">{hint}</p>
    </div>
  );

  return (
    <div className="space-y-4">
      {owners.length > 1 && (
        <label className="block max-w-xs text-sm text-text-secondary">
          {copy.seller}
          <select value={seller} onChange={(e) => setSeller(e.target.value)} className="focus-ring mt-1 block min-h-[44px] w-full rounded-lg border border-border bg-bg-secondary px-3 text-text-primary">
            <option value="">{copy.allSellers}</option>
            {owners.map((id) => <option key={id} value={id}>{names.get(id) ?? id.slice(0, 8)}</option>)}
          </select>
        </label>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        {stat(copy.closingRate, health.winRatePct === null ? '—' : `${health.winRatePct}%`, health.winRatePct === null ? copy.noClosed : `${health.won}/${health.won + health.lost} ${copy.wonOf}`)}
        {stat(copy.openDeals, String(open), `${copy.idle}: ${health.stale.length}`)}
        {stat(copy.forecastRange, range ?? '—', range ? '' : copy.noForecast)}
      </div>

      {stages.length > 0 && (
        <div role="region" aria-label={copy.board} tabIndex={0} className="focus-ring grid snap-x auto-cols-[minmax(220px,1fr)] grid-flow-col gap-3 overflow-x-auto pb-2">
          {[...stages].sort((a, b) => a.position - b.position).map((stage) => {
            const list = (dealsByStage.get(stage.id) ?? []).filter(mine);
            const shown = expanded.has(stage.id) ? list : list.slice(0, PREVIEW);
            const totals = new Map<string, number>();
            for (const d of list) {
              if (d.amount !== null && d.currency) totals.set(d.currency, (totals.get(d.currency) ?? 0) + Math.round(d.amount * 100));
            }
            return (
              <section key={stage.id} className="min-w-0 snap-start rounded-surface bg-bg-tertiary p-3">
                <h3 className="text-sm font-semibold text-text-primary">{stage.label}</h3>
                <p className="text-xs text-text-secondary">
                  {list.length}, {stage.win_probability_pct}%{[...totals].map(([currency, cents]) => `, ${money(cents, currency)}`).join('')}
                </p>
                {list.length === 0 && <p className="mt-3 text-xs text-text-secondary">{copy.emptyStage}</p>}
                <ul>
                  {shown.map((d) => {
                    const age = daysSince(d.updated_at, now);
                    return (
                      <li key={d.id} className="mt-2 rounded-lg border border-border bg-bg-secondary px-3 py-2 text-sm">
                        <p className="font-semibold tabular-nums text-text-primary">{d.amount === null ? copy.untitledAmount : money(Math.round(d.amount * 100), d.currency)}</p>
                        <p className="truncate text-text-primary" title={d.title}>{d.title}</p>
                        <p className={`text-xs ${age >= STALE_DAYS ? 'text-warning' : 'text-text-secondary'}`}>{age} {copy.daysShort}</p>
                      </li>
                    );
                  })}
                </ul>
                {list.length > PREVIEW && (
                  <button type="button" onClick={() => toggle(stage.id)} aria-expanded={expanded.has(stage.id)} className="focus-ring mt-2 min-h-[44px] text-xs font-semibold text-accent">
                    {expanded.has(stage.id) ? copy.showLess : `${copy.showAll} (${list.length})`}
                  </button>
                )}
              </section>
            );
          })}
        </div>
      )}
      <SellerInsights />
    </div>
  );
}
