import type { TerritoryView } from '@/lib/planningBoard/model';

export interface BandPoint { label: string; low: number; mid: number; high: number; capacity?: number }

interface BandChartProps {
  points: BandPoint[];
  rtl: boolean;
  ariaLabel: string;
  format: (n: number) => string;
}

/** Line with a low–high band, plus an optional dashed capacity line. Mirrors in RTL. */
export function BandChart({ points, rtl, ariaLabel, format }: BandChartProps) {
  if (points.length < 2) return null;
  const W = 640, H = 240, L = 56, R = 16, T = 16, B = 28;
  const hi = Math.max(1, ...points.map((p) => Math.max(p.high, p.capacity ?? 0))) * 1.1;
  const lo = Math.min(0, ...points.map((p) => p.low));
  const n = points.length - 1;
  const x = (i: number) => (rtl ? W - (L + (i * (W - L - R)) / n) : L + (i * (W - L - R)) / n);
  const y = (v: number) => H - B - ((v - lo) / (hi - lo)) * (H - T - B);
  const line = (get: (p: BandPoint) => number) => points.map((p, i) => `${x(i)},${y(get(p))}`).join(' ');
  const band = `${line((p) => p.high)} ${points.map((p, i) => `${x(i)},${y(p.low)}`).reverse().join(' ')}`;
  const every = points.length > 9 ? points.length - 1 : 1;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={ariaLabel}>
      {[lo, (lo + hi / 1.1) / 2, hi / 1.1].map((v, i) => (
        <g key={i}>
          <line x1={rtl ? R : L} x2={rtl ? W - L : W - R} y1={y(v)} y2={y(v)} className="stroke-border" strokeDasharray="3 4" />
          <text x={rtl ? W - L + 6 : L - 6} y={y(v) + 4} textAnchor={rtl ? 'start' : 'end'} direction="ltr" className="fill-text-secondary text-[11px]">
            {format(v)}
          </text>
        </g>
      ))}
      <polygon points={band} className="fill-accent/15" />
      <polyline points={line((p) => p.mid)} fill="none" className="stroke-accent" strokeWidth={2} />
      {points[0].capacity !== undefined && (
        <polyline points={line((p) => p.capacity ?? 0)} fill="none" className="stroke-text-primary" strokeWidth={2} strokeDasharray="6 4" />
      )}
      {points.map((p, i) =>
        i % every === 0 ? (
          <text key={p.label} x={x(i)} y={H - 8} textAnchor="middle" className="fill-text-secondary text-[11px]">{p.label}</text>
        ) : null,
      )}
    </svg>
  );
}

interface MapProps {
  territories: TerritoryView[];
  selected: string;
  onSelect: (id: string) => void;
  ariaLabel: string;
  format: (n: number) => string;
}

/** Circle size = weekly demand; red ▲ = over capacity, green ● = covered; dashed = little history. */
export function TerritoryMap({ territories, selected, onSelect, ariaLabel, format }: MapProps) {
  const max = Math.max(1, ...territories.map((t) => t.demand));
  return (
    <svg viewBox="0 0 360 280" className="h-auto w-full rounded-inset bg-bg-tertiary" role="img" aria-label={ariaLabel}>
      {territories.map((t) => {
        const over = t.demand > t.capacity;
        return (
          // Pointer shortcut only; the buttons under the map are the keyboard path.
          <g key={t.id} onClick={() => onSelect(t.id)} className="cursor-pointer">
            <circle
              cx={t.x}
              cy={t.y}
              r={14 + (t.demand / max) * 22}
              className={over ? 'fill-danger/15 stroke-danger' : 'fill-success/15 stroke-success'}
              strokeWidth={t.id === selected ? 3 : 1.5}
              strokeDasharray={t.hasHistory ? undefined : '4 3'}
            />
            <text x={t.x} y={t.y + 4} textAnchor="middle" className="fill-text-primary text-[11px]">
              {over ? '▲' : '●'} {format(Math.abs(t.demand - t.capacity))}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
