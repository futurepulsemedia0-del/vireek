import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { InlineError, panelCls } from '@/components/acquisitions/acquisitionUi';
import { SkeletonCardList } from '@/components/Skeleton';
import type { useDealsT } from '@/i18n/dealDeskNamespace';

export type T = ReturnType<typeof useDealsT>['t'];
export interface TabProps { ownerId: string; t: T; lang: string }

export const thCls = 'border-b border-border px-3 py-2 text-start text-xs font-medium text-text-secondary';
export const tdCls = 'border-b border-border px-3 py-2.5 align-middle';
export const heroCls = 'font-display text-4xl tabular-nums text-text-primary sm:text-5xl';

export const money = (cents: number | null, lang: string) =>
  cents === null ? '—' : new Intl.NumberFormat(lang.startsWith('fa') ? 'fa-IR' : 'en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(cents / 100);
export const day = (iso: string, lang: string) =>
  new Intl.DateTimeFormat(lang.startsWith('fa') ? 'fa-IR' : 'en-US', { dateStyle: 'medium' }).format(new Date(iso));

/** Loads data, ignores stale responses, and keeps the last result on screen while reloading. */
export function useLoad<D>(fn: () => Promise<D>, key: string) {
  const [state, setState] = useState<{ key: string; data?: D; failed: boolean }>({ key, failed: false });
  const seq = useRef(0);
  const latest = useRef(fn);
  latest.current = fn;
  const reload = useCallback(async () => {
    const n = ++seq.current;
    try {
      const data = await latest.current();
      if (n === seq.current) setState({ key, data, failed: false });
    } catch {
      if (n === seq.current) setState((s) => ({ key, data: s.key === key ? s.data : undefined, failed: true }));
    }
  }, [key]);
  useEffect(() => { void reload(); return () => { seq.current += 1; }; }, [reload]);
  const fresh = state.key === key;
  return { data: fresh ? state.data : undefined, failed: fresh && state.failed, reload };
}

export function Loadable<D>({ load, t, children }: { load: ReturnType<typeof useLoad<D>>; t: T; children: (data: D) => ReactNode }) {
  return (
    <div className="space-y-5">
      {load.failed && <InlineError message={t('loadError')} onRetry={() => void load.reload()} />}
      {load.data !== undefined ? children(load.data) : !load.failed && <div aria-busy="true"><SkeletonCardList count={3} /></div>}
    </div>
  );
}

export function Panel({ title, sub, children }: { title?: string; sub?: string; children?: ReactNode }) {
  return (
    <section className={`${panelCls} min-w-0`}>
      {title && <h2 className="text-base font-semibold text-text-primary">{title}</h2>}
      {sub && <p className="mb-4 text-xs text-text-secondary">{sub}</p>}
      {children}
    </section>
  );
}
