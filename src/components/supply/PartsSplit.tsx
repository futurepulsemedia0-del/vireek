import { useState } from 'react';
import type { SupplyOutlookRow } from '@/lib/supplierIntelligence';

type T = (en: string, fa: string) => string;
const usd = (c: number | null | undefined) =>
  c == null ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(c / 100);

/** Part list and detail side by side; stacked on small screens. */
export function PartsSplit({ parts, query, T, busy, onRequest }: {
  parts: SupplyOutlookRow[]; query: string; T: T; busy: boolean; onRequest: (o: SupplyOutlookRow) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [limit, setLimit] = useState(50);
  const [asking, setAsking] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const list = parts.filter((p) => `${p.partName} ${p.partNumber ?? ''}`.toLowerCase().includes(q));
  const current = list.find((p) => p.partId === selected) ?? list[0];
  const card = 'rounded-2xl border border-border bg-bg-secondary';

  if (!current) return <p className={`${card} p-6 text-center text-sm text-text-secondary`}>{T('No records found.', 'موردی پیدا نشد.')}</p>;

  return (
    <div className="grid gap-4 md:grid-cols-[5fr_7fr]" onKeyDown={(e) => e.key === 'Escape' && setAsking(null)}>
      <div className={`${card} max-h-[60vh] overflow-y-auto p-2`}>
        {list.slice(0, limit).map((p) => (
          <button key={p.partId} type="button" aria-current={p.partId === current.partId}
            onClick={() => { setSelected(p.partId); setAsking(null); }}
            className={`focus-ring block min-h-[44px] w-full rounded-xl p-3 text-start text-sm text-text-primary ${p.partId === current.partId ? 'bg-bg-tertiary' : ''}`}>
            <span className="block font-medium">{p.partName}</span>
            <span className="text-xs text-text-secondary">{[p.partNumber, p.status.replace(/_/g, ' ')].filter(Boolean).join(' · ')}</span>
          </button>
        ))}
        {list.length > limit && (
          <button type="button" onClick={() => setLimit(limit + 50)} className="focus-ring min-h-[44px] w-full text-sm underline">{T('Show more', 'نمایش بیشتر')}</button>
        )}
      </div>
      <section className={`${card} p-4 text-text-primary`} aria-live="polite">
        <h2 className="text-base font-semibold">{current.partName}</h2>
        <p className="mb-3 text-sm text-text-secondary">
          {T('Available', 'موجودی')}: {current.available} · {T('Days of stock', 'روز موجودی')}: {current.daysOfStock == null ? '—' : Math.round(current.daysOfStock)}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[360px] text-sm">
            <thead>
              <tr>{[T('Supplier', 'تأمین‌کننده'), T('Unit price', 'قیمت واحد'), T('Lead days', 'زمان تحویل (روز)')].map((h) => (
                <th key={h} scope="col" className="p-2 text-start text-xs font-medium text-text-secondary">{h}</th>
              ))}</tr>
            </thead>
            <tbody>
              {(current.sourcing?.candidates ?? []).map((c) => (
                <tr key={c.key} className="border-t border-border">
                  <td className="p-2">{c.name}{c.key === current.primary?.key ? ' ★' : ''}</td>
                  <td className="p-2">{usd(c.unitPriceCents)}</td>
                  <td className="p-2">{c.leadTimeDays ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {current.sourcing?.rationale.map((line) => <p key={line} className="mt-2 text-xs text-text-secondary">{line}</p>)}
        {current.primary && current.recommendedQty > 0 && !['request_open', 'no_demand'].includes(current.status) && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy}
              onClick={() => { if (asking === current.partId) { setAsking(null); onRequest(current); } else setAsking(current.partId); }}
              className="focus-ring min-h-[44px] rounded-xl border border-accent px-4 text-sm">
              {asking === current.partId ? T('Confirm request', 'تأیید درخواست') : `${T('Request purchase', 'درخواست خرید')} (${current.recommendedQty})`}
            </button>
            {asking === current.partId && (
              <button type="button" onClick={() => setAsking(null)} className="focus-ring min-h-[44px] px-3 text-sm underline">{T('Cancel', 'انصراف')}</button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
