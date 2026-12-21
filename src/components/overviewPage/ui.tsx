import type { CSSProperties, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

type IconC = LucideIcon;
/** Lucide icon at the design's 1.5 stroke; `sm` = 16px. */
export function I({ as: C, sm, flip, className = '' }: { as: IconC; sm?: boolean; flip?: boolean; className?: string }) {
  return <C aria-hidden="true" strokeWidth={1.5} className={`ov-icon${sm ? ' ov-icon--sm' : ''}${flip ? ' ov-flip' : ''} ${className}`.trim()} />;
}

export type MarkKind = 'live' | 'emergency' | 'warning' | 'ok' | 'neutral' | 'info';
export function Mark({ k, label }: { k: MarkKind; label?: string }) {
  return <span className={`ov-mark ov-mark--${k}`} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} />;
}

export function Spinner() { return <span className="ov-spinner" aria-hidden="true" />; }

export function CardHead({ id, title, sub, right }: { id?: string; title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="ov-card__head">
      <div style={{ minWidth: 0 }}>
        <h2 className="ov-card__title" id={id}>{title}</h2>
        {sub ? <p className="ov-note ov-card__sub">{sub}</p> : null}
      </div>
      {right}
    </div>
  );
}

export function Chip({ kind, pill, children, className = '' }: { kind?: 'success' | 'warning' | 'danger' | 'accent' | 'info'; pill?: boolean; children: ReactNode; className?: string }) {
  return <span className={`ov-chip${kind ? ` ov-chip--${kind}` : ''}${pill ? ' ov-chip--pill' : ''} ${className}`.trim()}>{children}</span>;
}

export function Delta({ d, fmt, vs, neutral }: { d: number; fmt: (n: number) => string; vs: string; neutral?: boolean }) {
  if (d === 0) return <span className="ov-delta"><span className="ov-num">0</span><span className="ov-secondary" style={{ fontWeight: 400 }}>{vs}</span></span>;
  return (
    <span className={`ov-delta ${neutral ? '' : d > 0 ? 'ov-delta--up' : 'ov-delta--down'}`}>
      <svg viewBox="0 0 10 10" aria-hidden="true" style={d < 0 ? { transform: 'rotate(180deg)' } : undefined}><path d="M5 1l4 7H1z" fill="currentColor" /></svg>
      <span className="ov-num">{d > 0 ? '+' : '−'}{fmt(Math.abs(d))}</span>
      <span className="ov-secondary" style={{ fontWeight: 400 }}>{vs}</span>
    </span>
  );
}

/* ---- Sarah orb: 7 states, <=24px renders 3 bars without the ring ---- */
export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'handoff' | 'emergency' | 'offline';
const ORB7: Record<OrbState, number[]> = {
  idle: [.18, .3, .42, .5, .42, .3, .18], listening: [.7, .55, .35, .18, .35, .55, .7], thinking: [.2, .32, .44, .56, .68, .8, .92],
  speaking: [.3, .5, .7, .85, .7, .5, .3], handoff: [.92, .8, .68, .56, .44, .32, .2], emergency: [.8, .8, .8, .8, .8, .8, .8], offline: [.06, .06, .06, .06, .06, .06, .06],
};
const ORB3: Record<OrbState, number[]> = {
  idle: [.3, .5, .3], listening: [.7, .2, .7], thinking: [.3, .6, .9], speaking: [.5, .85, .5], handoff: [.9, .6, .3], emergency: [.8, .8, .8], offline: [.06, .06, .06],
};
export function Orb({ state = 'idle', size = 24, label }: { state?: OrbState; size?: number; label?: string }) {
  const small = size <= 24, hs = (small ? ORB3 : ORB7)[state], n = hs.length;
  const pitch = small ? 8 : 4, w = small ? 5 : 2.6, max = small ? 30 : 26;
  return (
    <svg className={`ov-orb ov-orb--${state}`} width={size} height={size} viewBox="0 0 40 40" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      {small ? null : <circle className="ov-orb__disc" cx="20" cy="20" r={state === 'emergency' ? 17.6 : 18.5} />}
      {!small && state === 'emergency' ? <circle className="ov-orb__pulse" cx="20" cy="20" r="18" /> : null}
      {hs.map((f, i) => {
        const h = Math.max(2.4, f * max), x = 20 + (i - (n - 1) / 2) * pitch - w / 2;
        return <rect key={i} className={`ov-orb__bar${i === (n - 1) / 2 ? ' ov-orb__bar--mid' : ''}`} style={{ ['--i' as string]: i } as CSSProperties} x={x} y={20 - h / 2} width={w} height={h} rx={w / 2} />;
      })}
      {state === 'offline' ? <><path className="ov-orb__slash-halo" d="M9 31L31 9" /><path className="ov-orb__slash" d="M9 31L31 9" /></> : null}
    </svg>
  );
}

export function Spark({ vals, color = 'viz-2' }: { vals: number[]; color?: string }) {
  const w = 80, h = 24, p = 4, n = vals.length, max = Math.max(...vals), min = Math.min(...vals);
  const x = (i: number) => p + (i * (w - 2 * p)) / Math.max(1, n - 1);
  const y = (v: number) => h - p - (max === min ? 0.5 : (v - min) / (max - min)) * (h - 2 * p);
  const c = `rgb(var(--${color}))`;
  return (
    <svg className="ov-spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline points={vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(n - 1).toFixed(1)} cy={y(vals[n - 1]).toFixed(1)} r="3" fill={c} stroke="rgb(var(--bg-secondary))" strokeWidth="2" />
    </svg>
  );
}

export function Ring({ p, size = 72, text, label }: { p: number; size?: number; text: string; label: string }) {
  const r = size / 2 - 5, c = 2 * Math.PI * r;
  return (
    <svg className="ov-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--bg-tertiary))" strokeWidth="5" />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--viz-2))" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${((c * Math.max(0, Math.min(100, p))) / 100).toFixed(1)} ${c.toFixed(1)}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" fill="rgb(var(--text-primary))" fontFamily="var(--font-sans)" fontWeight="600" fontSize={size >= 56 ? 14 : 12}>{text}</text>
    </svg>
  );
}

export function DeltaBars({ rows }: { rows: { label: string; kind: 'before' | 'after'; value: number; text: string }[] }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="ov-dbars">
      {rows.map((r) => (
        <div className="ov-dbars__row" key={r.label}>
          <span className="ov-dbars__label">{r.label}</span>
          <span className="ov-dbars__track"><span className={`ov-dbars__fill ov-dbars__fill--${r.kind}`} style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} /></span>
          <span className="ov-dbars__val ov-num">{r.text}</span>
        </div>
      ))}
    </div>
  );
}
