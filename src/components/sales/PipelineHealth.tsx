import { useMemo } from 'react';
import { Card } from '@/components/ui/Card';
import { pipelineHealth, STALE_DAYS } from '@/lib/pipelineHealth';
import type { PipelineDeal } from '@/lib/salesPipeline';

const COPY = {
  en: { rate: 'Closing rate', none: 'No closed deals yet', closed: 'won of closed', stale: `No update in ${STALE_DAYS}+ days`, clear: 'Every open deal was updated recently.', days: 'days' },
  fa: { rate: 'نرخ بسته‌شدن', none: 'هنوز فرصتی بسته نشده', closed: 'برده از بسته‌شده‌ها', stale: `بدون به‌روزرسانی در ${STALE_DAYS} روز یا بیشتر`, clear: 'همه‌ی فرصت‌های باز اخیراً به‌روز شده‌اند.', days: 'روز' },
};

export function PipelineHealth({ deals, language }: { deals: PipelineDeal[]; language: string }) {
  const copy = language.startsWith('fa') ? COPY.fa : COPY.en;
  const h = useMemo(() => pipelineHealth(deals, new Date()), [deals]);
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Card padding="md" interactive={false}>
        <h2 className="text-sm text-text-secondary">{copy.rate}</h2>
        <p className="mt-1 text-2xl font-semibold text-text-primary">{h.winRatePct === null ? '—' : `${h.winRatePct}%`}</p>
        <p className="mt-1 text-xs text-text-secondary">{h.winRatePct === null ? copy.none : `${h.won}/${h.won + h.lost} ${copy.closed}`}</p>
      </Card>
      <Card padding="md" interactive={false} className="sm:col-span-2">
        <h2 className="text-sm text-text-secondary">{copy.stale} ({h.stale.length})</h2>
        {h.stale.length === 0 ? (
          <p className="mt-2 text-sm text-text-primary">{copy.clear}</p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm text-text-primary">
            {h.stale.slice(0, 5).map((d) => (
              <li key={d.id} className="flex justify-between gap-3">
                <span className="truncate">{d.title}</span>
                <span className="shrink-0 text-warning">{d.days} {copy.days}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
