import type { ReactNode } from 'react';
import { useLiveOpsT } from '@/i18n/liveOpsNamespace';
import { durationParts, type OpsKind } from '@/lib/liveOps';

export type ChipTone = 'neutral' | 'danger' | 'warning' | 'success' | 'accent';

/* Each tone has its own shape, so colour is never the only signal. */
const TONE: Record<ChipTone, { box: string; mark: string }> = {
  neutral: { box: 'border-border bg-bg-tertiary text-text-secondary', mark: 'bg-text-muted rounded-full' },
  accent: { box: 'border-accent/30 bg-accent/10 text-accent', mark: 'bg-accent rounded-full' },
  danger: { box: 'border-danger/30 bg-danger-subtle text-danger', mark: 'bg-danger [clip-path:polygon(50%_0,100%_100%,0_100%)]' },
  warning: { box: 'border-warning/30 bg-warning-subtle text-warning', mark: 'bg-warning rotate-45 scale-90' },
  success: { box: 'border-success/30 bg-success-subtle text-success', mark: 'bg-success rounded-sm' },
};

export function Chip({ tone = 'neutral', children }: { tone?: ChipTone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-chip border px-2 py-0.5 text-xs font-semibold ${TONE[tone].box}`}>
      <span aria-hidden="true" className={`size-2 shrink-0 ${TONE[tone].mark}`} />
      {children}
    </span>
  );
}

export function KindChip({ kind }: { kind: OpsKind }) {
  const { t } = useLiveOpsT();
  const tone: ChipTone = kind === 'emergency' ? 'danger' : kind === 'live' ? 'warning' : 'neutral';
  return <Chip tone={tone}>{t(`kind.${kind}`)}</Chip>;
}

export function DueChip({ minutes }: { minutes: number | null }) {
  const { t } = useLiveOpsT();
  if (minutes === null) return <span className="text-text-muted">—</span>;
  const { unit, n } = durationParts(minutes);
  const time = t(`unit.${unit}`, { n });
  if (minutes < 0) return <Chip tone="danger">{t('late', { time })}</Chip>;
  return <Chip tone={minutes > 10 ? 'success' : 'warning'}>{t('dueIn', { time })}</Chip>;
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: SegmentOption<T>[]; value: T; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full flex-wrap gap-1 rounded-surface bg-bg-tertiary p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`focus-ring min-h-9 rounded-control px-3 text-sm font-medium [@media(pointer:coarse)]:min-h-11 ${value === o.value ? 'bg-bg-secondary text-text-primary shadow-card' : 'text-text-secondary hover:text-text-primary'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const panelClass = 'min-w-0 rounded-surface border border-border bg-bg-secondary p-4 shadow-card dark:shadow-card-dark';
