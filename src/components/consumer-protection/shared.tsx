import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useConsumerProtectionT } from '@/i18n/consumerProtectionNamespace';
import { SkeletonCardList } from '@/components/Skeleton';

export const CARD = 'rounded-surface border border-border bg-bg-secondary p-4';
export const BUTTON = 'focus-ring min-h-11 rounded-control border border-border px-4 text-sm text-text-primary';

export type Tone = 'success' | 'warning' | 'danger' | 'accent';
const TONES: Record<Tone, string> = {
  success: 'bg-success-subtle text-success', warning: 'bg-warning-subtle text-warning',
  danger: 'bg-danger/10 text-danger', accent: 'bg-accent/10 text-accent',
};
export function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-chip px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}

/** Loads one section independently, so a failure or a permission gap never blanks the whole page. */
export function useLoad<T>(load: () => Promise<T>, enabled = true) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let stale = false;
    setFailed(false);
    load().then((d) => { if (!stale) setData(d); }, () => { if (!stale) setFailed(true); });
    return () => { stale = true; };
  }, [load, enabled, nonce]);
  return { data, failed, reload: useCallback(() => setNonce((n) => n + 1), []) };
}

export function Pending({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  const { t } = useConsumerProtectionT();
  if (!failed) return <div role="status" aria-label={t('common.loading')}><SkeletonCardList /></div>;
  return (
    <div role="alert" className="rounded-inset bg-danger/10 p-3 text-sm text-danger">
      <p>{t('common.error')}</p>
      <button type="button" className={`${BUTTON} mt-2`} onClick={onRetry}>{t('common.retry')}</button>
    </div>
  );
}
