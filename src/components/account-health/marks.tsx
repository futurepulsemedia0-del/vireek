import { CircleAlert, CircleCheck, CircleDashed, OctagonX } from 'lucide-react';

export type MarkTone = 'ok' | 'warn' | 'bad' | 'pending';

const MARK = {
  ok: { Icon: CircleCheck, cls: 'text-success' },
  warn: { Icon: CircleAlert, cls: 'text-warning' },
  bad: { Icon: OctagonX, cls: 'text-danger' },
  pending: { Icon: CircleDashed, cls: 'text-text-muted' },
} as const;

/** State is carried by shape AND text, never by colour alone. */
export function StateMark({ tone, label }: { tone: MarkTone; label: string }) {
  const { Icon, cls } = MARK[tone];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-text-primary">
      <Icon aria-hidden="true" className={`icon-sm shrink-0 ${cls}`} />
      {label}
    </span>
  );
}

/** Sarah's mark: five static bars, the middle one in the accent colour. */
export function SarahOrb({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden="true" className="shrink-0">
      <circle cx="28" cy="28" r="27" className="fill-bg-tertiary stroke-border" />
      {[[13, 10], [20.5, 20], [28, 30], [35.5, 20], [43, 10]].map(([x, h], i) => (
        <rect key={x} x={x - 2} y={28 - h / 2} width="4" height={h} rx="2" className={i === 2 ? 'fill-cta' : 'fill-accent'} />
      ))}
    </svg>
  );
}

export function ProgressRing({ done, total, label }: { done: number; total: number; label: string }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const share = total > 0 ? done / total : 0;
  return (
    <svg width="88" height="88" viewBox="0 0 88 88" role="img" aria-label={label} className="shrink-0">
      <circle cx="44" cy="44" r={r} fill="none" strokeWidth="8" className="stroke-bg-tertiary" />
      <circle
        cx="44" cy="44" r={r} fill="none" strokeWidth="8" strokeLinecap="round" transform="rotate(-90 44 44)"
        strokeDasharray={c} strokeDashoffset={c * (1 - share)}
        className="stroke-accent motion-safe:transition-[stroke-dashoffset] motion-safe:duration-slow motion-safe:ease-out-expo"
      />
      <text x="44" y="50" textAnchor="middle" className="fill-text-primary text-base font-semibold" aria-hidden="true">
        {done}/{total}
      </text>
    </svg>
  );
}
