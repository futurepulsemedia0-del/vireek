import { useCallback, useEffect, useRef, useState } from 'react';
import { InlineError } from '@/components/acquisitions/acquisitionUi';
import { SkeletonCardList } from '@/components/Skeleton';
import { useMaT } from '@/i18n/maWorkspaceNamespace';
import { formatCurrency, formatDate } from '@/lib/format';
import { captureError } from '@/lib/sentry';

export const heroCls = 'font-display text-4xl tabular-nums text-text-primary sm:text-5xl';
export const money = (cents: number | null, lng: string): string =>
  formatCurrency(cents === null ? null : cents / 100, 'USD', { maximumFractionDigits: 0 }, lng);
export const date = (iso: string, lng: string): string => formatDate(iso, 'medium', lng);

/** Load on mount/key change; late responses from a previous key are ignored. */
export function useLoad<T>(fn: () => Promise<T>, key: string) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);
  const loader = useRef(fn);
  loader.current = fn;
  const reload = useCallback(async () => {
    const mine = ++seq.current;
    setFailed(false);
    try {
      const next = await loader.current();
      if (mine === seq.current) setData(next);
    } catch (e) {
      captureError(e, { page: 'ma-workspace' });
      if (mine === seq.current) setFailed(true);
    }
  }, []);
  useEffect(() => {
    setData(null);
    void reload();
    return () => { seq.current += 1; };
  }, [key, reload]);
  return { data, failed, reload };
}

export function Pending({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  const { t } = useMaT();
  return failed
    ? <InlineError message={t('loadError')} onRetry={onRetry} />
    : <div aria-busy="true"><SkeletonCardList count={3} /></div>;
}
