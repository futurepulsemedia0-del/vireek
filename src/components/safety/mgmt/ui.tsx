// Small shared UI helpers for the safety management screens (same tokens/classes as SiteSafetyPage).
import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '@/contexts/ToastContext';

export const card = 'rounded-2xl border border-border bg-bg-secondary p-4 sm:p-5';
export const field = 'focus-ring min-h-[44px] w-full rounded-lg border border-border bg-bg-primary px-3 text-sm text-text-primary';
export const lab = 'mb-1 block text-xs font-semibold text-text-secondary';
const btn = 'focus-ring min-h-[44px] rounded-lg px-4 text-sm font-semibold disabled:opacity-50';
export const primary = `${btn} bg-accent text-on-accent`;
export const ghost = `${btn} border border-border text-text-primary`;

/** Loads data; ignores stale responses (fast tab/page changes). */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++seq.current;
    setError('');
    try {
      const r = await fn();
      if (mine === seq.current) setData(r);
    } catch (e) {
      if (mine === seq.current) setError(e instanceof Error && e.message ? e.message : 'Could not load.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    void reload();
    return () => { seq.current++; };
  }, [reload]);
  return { data, error, reload };
}

/** Runs one action at a time (double-tap safe), shows a toast, then refreshes. */
export function useAct(after: () => Promise<void> | void) {
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const lock = useRef(false);
  const act = useCallback(async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(key);
    try {
      await fn();
      if (ok) toast(ok, 'success');
      await after();
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : 'Action failed.', 'error');
    } finally {
      lock.current = false;
      setBusy(null);
    }
  }, [after, toast]);
  return { busy, act };
}

export function ErrorLine({ message, onRetry }: { message: string; onRetry: () => void }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">
      {message} <button type="button" onClick={onRetry} className="focus-ring font-semibold underline">Try again</button>
    </div>
  );
}

export const fmtDate = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
};
