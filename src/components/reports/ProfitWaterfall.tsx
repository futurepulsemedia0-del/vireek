import { useTranslation } from 'react-i18next';
import { buildCategoryBreakdown, COST_CATEGORY_LABELS, formatCents, type JobProfitability } from '@/lib/jobCosting';
import { waterfallSteps } from '@/lib/reportMetrics';

export function ProfitWaterfall({ rows }: { rows: JobProfitability[] }) {
  const { i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  if (rows.length === 0) return null;
  const costs = buildCategoryBreakdown(rows).map((b) => ({ key: b.category as string, cents: rows.reduce((s, r) => s + r[`${b.category}_cost_cents`], 0) }));
  // Revenue and profit both come from the same rows, so the bars always reconcile.
  const steps = waterfallSteps(rows.reduce((s, r) => s + r.revenue_cents, 0), costs);
  const min = Math.min(0, ...steps.flatMap((s) => [s.from, s.to]));
  const span = Math.max(1, ...steps.flatMap((s) => [s.from, s.to])) - min;
  const label = (k: string) => k === 'revenue' ? (fa ? 'درآمد' : 'Revenue') : k === 'profit' ? (fa ? 'سود' : 'Profit')
    : COST_CATEGORY_LABELS[k as keyof typeof COST_CATEGORY_LABELS];

  return (
    <section className="rounded-2xl border border-border bg-bg-secondary p-5 shadow-card dark:shadow-card-dark">
      <h2 className="mb-4 text-sm font-semibold text-text-primary">{fa ? 'از درآمد تا سود' : 'Revenue to profit'}</h2>
      <ul className="space-y-2">
        {steps.map((s) => {
          const total = s.key === 'revenue' || s.key === 'profit';
          return (
            <li key={s.key} className="grid grid-cols-[7rem_1fr_auto] items-center gap-3 text-xs">
              <span className="text-text-secondary">{label(s.key)}</span>
              <span className="relative h-3" aria-hidden="true">
                <span className={`absolute inset-y-0 rounded-sm ${total ? 'bg-accent' : 'bg-text-muted'}`}
                  style={{ insetInlineStart: `${((Math.min(s.from, s.to) - min) / span) * 100}%`, width: `${(Math.abs(s.to - s.from) / span) * 100}%` }} />
              </span>
              <span className="tabular-nums text-text-primary" dir="ltr">{formatCents(total ? s.to : s.to - s.from)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
