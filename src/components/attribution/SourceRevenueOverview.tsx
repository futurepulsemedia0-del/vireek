import { useMemo } from 'react';
import type { ClickToCashResult } from '@/lib/clickToCashAttribution';
import { buildSourceRevenue, type SourceSlice } from '@/lib/sourceRevenue';

const money = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

const W = 640;
const LEFT = 170;
const RIGHT = 480;
const NODE = 10;
const GAP = 8;
const ROW = 26;

function ribbon(y0: number, y1: number, h: number) {
  const mid = (LEFT + RIGHT) / 2;
  return `M${LEFT},${y0} C${mid},${y0} ${mid},${y1} ${RIGHT},${y1} L${RIGHT},${y1 + h} C${mid},${y1 + h} ${mid},${y0 + h} ${LEFT},${y0 + h}Z`;
}

function JobFlow({ slices }: { slices: SourceSlice[] }) {
  const paid = slices.reduce((n, s) => n + s.paid, 0);
  const unpaid = slices.reduce((n, s) => n + s.unpaid, 0);
  const unit = (slices.length * ROW) / (paid + unpaid);
  const paidY = 0;
  const unpaidY = paid * unit + GAP;
  let left = 0;
  let toPaid = paidY;
  let toUnpaid = unpaidY;

  const rows = slices.map((s) => {
    const y = left;
    const height = (s.paid + s.unpaid) * unit;
    const paidAt = toPaid;
    const unpaidAt = toUnpaid;
    toPaid += s.paid * unit;
    toUnpaid += s.unpaid * unit;
    left += Math.max(height, 14) + GAP;
    return { s, y, height, paidAt, unpaidAt };
  });
  const height = Math.max(left, unpaidY + unpaid * unit) + GAP;

  return (
    <svg
      viewBox={`0 0 ${W} ${height}`}
      className="w-full min-w-[520px]"
      role="img"
      aria-label={`Booked jobs by source: ${paid} paid, ${unpaid} not yet paid. ${slices
        .map((s) => `${s.channel}: ${s.paid} paid, ${s.unpaid} unpaid`)
        .join('; ')}`}
    >
      {rows.map(({ s, y, height: h, paidAt, unpaidAt }) => (
        <g key={s.channel}>
          {s.paid > 0 && <path d={ribbon(y, paidAt, s.paid * unit)} className="fill-accent opacity-50" />}
          {s.unpaid > 0 && (
            <path d={ribbon(y + s.paid * unit, unpaidAt, s.unpaid * unit)} className="fill-text-secondary opacity-20" />
          )}
          <rect x={LEFT - NODE} y={y} width={NODE} height={Math.max(h, 1)} className="fill-accent" />
          <text x={LEFT - NODE - 6} y={y + Math.max(h, 10) / 2 + 4} textAnchor="end" className="fill-text-secondary text-xs capitalize">
            {s.channel.length > 22 ? `${s.channel.slice(0, 21)}…` : s.channel}
          </text>
        </g>
      ))}
      {[
        { label: 'Paid', value: paid, y: paidY },
        { label: 'Not paid yet', value: unpaid, y: unpaidY },
      ]
        .filter((o) => o.value > 0)
        .map((o) => (
          <g key={o.label}>
            <rect x={RIGHT} y={o.y} width={NODE} height={o.value * unit} className="fill-text-primary" />
            <text x={RIGHT + NODE + 6} y={o.y + (o.value * unit) / 2 + 4} className="fill-text-secondary text-xs">
              {o.label} {o.value}
            </text>
          </g>
        ))}
    </svg>
  );
}

export function SourceRevenueOverview({ result }: { result: ClickToCashResult }) {
  const data = useMemo(() => buildSourceRevenue(result), [result]);
  if (data.totalCents === 0 && data.slices.length === 0) return null;

  return (
    <div className="mb-6 space-y-4">
      <section className="rounded-2xl border border-border bg-bg-secondary p-6" aria-labelledby="source-revenue-title">
        <h2 id="source-revenue-title" className="text-sm text-text-secondary">
          Paid revenue from jobs scheduled in this period
        </h2>
        <p className="mt-1 text-4xl font-bold tabular-nums text-text-primary">{money(data.totalCents)}</p>
        {data.totalCents > 0 && (
          <>
            <p className="mt-2 max-w-prose text-base text-text-primary">
              {data.knownPct}% has a recorded source and {data.unknownPct}% has none.
            </p>
            <div className="mt-3 flex h-3.5 overflow-hidden rounded-md border border-border bg-bg-tertiary" aria-hidden="true">
              <div className="bg-accent" style={{ width: `${data.knownPct}%` }} />
            </div>
            <dl className="mt-3 flex flex-wrap gap-4 text-sm">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-accent" aria-hidden="true" />
                <dt className="text-text-secondary">Recorded source</dt>
                <dd className="font-semibold text-text-primary">{money(data.knownCents)}</dd>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full border-2 border-dashed border-text-secondary" aria-hidden="true" />
                <dt className="text-text-secondary">Unknown</dt>
                <dd className="font-semibold text-text-primary">{money(data.unknownCents)}</dd>
              </div>
            </dl>
          </>
        )}
      </section>

      {data.slices.length > 0 && (
        <section className="overflow-x-auto rounded-2xl border border-border bg-bg-secondary p-6">
          <h2 className="mb-3 text-base font-semibold text-text-primary">Booked jobs by source</h2>
          <JobFlow slices={data.slices} />
        </section>
      )}
    </div>
  );
}
