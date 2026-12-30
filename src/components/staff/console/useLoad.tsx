import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/Skeleton';
import { useConsoleStrings } from './strings';

/** Loads once per `load` identity; late responses from an older request are ignored. */
export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data?: T; error: boolean }>({ error: false });
  const request = useRef(0);
  const reload = useCallback(async () => {
    const id = ++request.current;
    setState((s) => ({ data: s.data, error: false }));
    try {
      const data = await load();
      if (id === request.current) setState({ data, error: false });
    } catch {
      if (id === request.current) setState({ error: true });
    }
  }, [load]);
  useEffect(() => {
    setState({ error: false });
    void reload();
  }, [reload]);
  return { ...state, reload };
}

export function Loaded<T>({ result, children }: { result: { data?: T; error: boolean; reload: () => void }; children: (data: T) => ReactNode }) {
  const s = useConsoleStrings();
  if (result.error) {
    return (
      <div role="alert" className="space-y-2 rounded-control border border-border p-3 text-sm">
        <p>{s.error}</p>
        <Button type="button" size="xs" variant="secondary" onClick={() => void result.reload()}>{s.retry}</Button>
      </div>
    );
  }
  if (result.data === undefined) return <div aria-busy="true" aria-label={s.load}><Skeleton className="h-24 w-full" /></div>;
  return <>{children(result.data)}</>;
}
