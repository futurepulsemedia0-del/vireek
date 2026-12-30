import type { ReactNode } from 'react';
import { Card } from '@/components/ui/Card';
import type { CommerceData } from '@/lib/agentCommerceApi';

export interface TabProps {
  data: CommerceData;
  /** Governance and phone-agent writes are keyed to the owner's own user id on the server. */
  isOwner: boolean;
  lang: string;
  /** Runs a write, reports the result, then reloads. Resolves true on success. */
  act: (work: () => Promise<unknown>, okKey: string) => Promise<boolean>;
  busy: boolean;
}

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
const TONES: Record<Tone, string> = {
  success: 'bg-success-subtle text-success-text',
  warning: 'bg-warning-subtle text-warning-text',
  danger: 'bg-danger-subtle text-danger-text',
  info: 'bg-info-subtle text-info-text',
  neutral: 'bg-bg-tertiary text-text-secondary',
};
// Shape differs per tone so status never depends on color alone.
const SHAPES: Record<Tone, string> = { success: 'rounded-full', warning: '[clip-path:polygon(50%_0,100%_100%,0_100%)]', danger: '', info: 'rotate-45 scale-75', neutral: 'rounded-full' };

export function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      <span aria-hidden="true" className={`h-2 w-2 bg-current ${SHAPES[tone]}`} />
      {children}
    </span>
  );
}

export function statusTone(status: string): Tone {
  if (['ok', 'executed', 'approved', 'auto_approved', 'confirmed', 'known'].includes(status)) return 'success';
  if (['pending_approval', 'held', 'unverified'].includes(status)) return 'warning';
  if (['failed', 'error', 'rejected', 'suspicious'].includes(status)) return 'danger';
  if (['received', 'executing'].includes(status)) return 'info';
  return 'neutral';
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <Card padding="sm" interactive={false} className={className}>{children}</Card>;
}

export function DataRows({ label, head, children }: { label: string; head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto" role="region" aria-label={label} tabIndex={0}>
      <table className="w-full border-collapse text-sm text-text-primary">
        <thead>
          <tr>{head.map((h, i) => <th key={i} scope="col" className="border-b border-border px-3 py-2.5 text-start text-xs font-medium text-text-secondary">{h}</th>)}</tr>
        </thead>
        <tbody className="[&_td]:border-b [&_td]:border-border [&_td]:px-3 [&_td]:py-2.5 tabular-nums">{children}</tbody>
      </table>
    </div>
  );
}

export const Note = ({ children }: { children: ReactNode }) => <p className="text-sm text-text-secondary">{children}</p>;
export const Heading = ({ children }: { children: ReactNode }) => <h2 className="mb-3 text-base font-semibold text-text-primary">{children}</h2>;
export const Blank = ({ children }: { children: ReactNode }) => <div className="rounded-xl border border-dashed border-border-strong px-4 py-8 text-center text-sm text-text-secondary">{children}</div>;

/** The assistant mark: five equalizer bars in brand colors. Decorative. */
export function Orb({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="18" fill="none" strokeWidth="1.5" className="stroke-border-strong" />
      {[16, 10, 4, 10, 16].map((h, i) => <rect key={i} x={7 + i * 6} y={20 - h / 2} width="3" height={h} rx="1.5" className={i === 2 ? 'fill-accent' : 'fill-cta'} />)}
    </svg>
  );
}
