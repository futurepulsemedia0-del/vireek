import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useStudioT } from '@/i18n/widgetStudioNamespace';
import type { Loadable } from './useStudioData';

export const inputCls = 'focus-ring min-h-[44px] w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary disabled:opacity-60';
export const rowCls = 'flex flex-wrap items-center justify-between gap-3 border-t border-border py-2 text-sm';

export type ChipTone = 'ok' | 'off' | 'bad' | 'live';
const TONES: Record<ChipTone, string> = {
  ok: 'border-success-subtle-border bg-success-subtle text-success-text',
  off: 'border-border bg-bg-tertiary text-text-secondary',
  bad: 'border-danger-subtle-border bg-danger-subtle text-danger-text',
  live: 'border-accent-subtle-border bg-accent-subtle text-accent-text',
};
export function Chip({ tone, children }: { tone: ChipTone; children: ReactNode }) {
  return <span className={`inline-flex min-h-[24px] items-center gap-1 rounded-md border px-2 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}

export function Panel({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <Card padding="none" className={`min-w-0 space-y-3 p-5 ${className}`}>
      <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
      {children}
    </Card>
  );
}

export function EditLink({ to, label }: { to: string; label?: string }) {
  const { t } = useStudioT();
  return (
    <Link to={to} className="focus-ring inline-flex min-h-[44px] items-center gap-1.5 rounded-lg text-sm font-medium text-accent hover:underline">
      {label ?? t('common.edit')} <ExternalLink size={14} aria-hidden="true" />
    </Link>
  );
}

/** Loading and error states for one data source; renders children only with data in hand. */
export function Gate<T>({ source, children }: { source: Loadable<T>; children: (data: T) => ReactNode }) {
  const { t } = useStudioT();
  if (source.error) {
    return (
      <div role="alert" className="space-y-3 rounded-2xl border border-dashed border-border p-6 text-sm text-text-secondary">
        <p>{t('common.error')}</p>
        <Button variant="secondary" size="sm" onClick={source.reload}>{t('common.retry')}</Button>
      </div>
    );
  }
  if (source.loading && source.data === null) {
    return (
      <div aria-busy="true" aria-label={t('common.loading')} className="space-y-3">
        {[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-bg-tertiary motion-reduce:animate-none" />)}
      </div>
    );
  }
  return <>{children(source.data as T)}</>;
}
