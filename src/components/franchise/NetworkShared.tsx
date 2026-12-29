import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useFranchiseNetworkT } from '@/i18n/franchiseNetworkNamespace';

export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data?: T; error: boolean; loading: boolean }>({ error: false, loading: true });
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const id = ++seq.current;
    setState((s) => ({ ...s, error: false, loading: true }));
    try {
      const data = await load();
      if (id === seq.current) setState({ data, error: false, loading: false });
    } catch {
      if (id === seq.current) setState((s) => ({ ...s, error: true, loading: false }));
    }
  }, [load]);
  useEffect(() => { void reload(); }, [reload]);
  return { ...state, reload };
}

export function Section({ id, title, loading, error, onRetry, children }: {
  id: string; title: string; loading?: boolean; error?: boolean; onRetry?: () => void; children: ReactNode;
}) {
  const { t } = useFranchiseNetworkT();
  return (
    <section aria-labelledby={`net-${id}`} aria-busy={loading || undefined}>
      <Card padding="sm">
        <h2 id={`net-${id}`} className="mb-3 text-base font-semibold text-text-primary">{title}</h2>
        {error ? (
          <div role="alert" className="rounded-xl border border-danger/30 bg-danger-subtle p-3">
            <p className="mb-2 text-sm text-text-primary">{t('error')}</p>
            <Button variant="secondary" size="sm" onClick={onRetry}>{t('retry')}</Button>
          </div>
        ) : children}
      </Card>
    </section>
  );
}

export const Skeleton = () => {
  const { t } = useFranchiseNetworkT();
  return (
    <div role="status" aria-label={t('loading')} className="space-y-2">
      {[0, 1, 2, 3].map((i) => <div key={i} className="h-9 animate-pulse rounded-lg bg-bg-tertiary motion-reduce:animate-none" />)}
    </div>
  );
};

export const Note = ({ children }: { children: ReactNode }) => <p className="text-xs text-text-secondary">{children}</p>;
export const TH = 'whitespace-nowrap border-b border-border px-3 py-2 text-start text-xs font-semibold text-text-secondary';
export const TD = 'whitespace-nowrap border-b border-border px-3 py-2 text-sm text-text-primary';

export const makeFormat = (language: string) => ({
  num: (n: number) => new Intl.NumberFormat(language).format(n),
  pct: (n: number | null) => (n === null ? '—' : new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 }).format(n)),
  money: (cents: number) => new Intl.NumberFormat(language, { style: 'currency', currency: 'USD' }).format(cents / 100),
  date: (iso: string) => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: iso.length === 10 ? 'UTC' : undefined }).format(new Date(iso)),
});
