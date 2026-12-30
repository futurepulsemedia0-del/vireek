import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActionPolicy, Decision, GovernanceApi, PendingAction } from './types';

export interface SectionState<T> {
  data: T | null;
  status: 'loading' | 'ok' | 'error';
  stale: boolean; // refresh failed but older data is shown
  reload: () => void;
  setData: (d: T) => void;
}
export function useSection<T>(load: () => Promise<T>): SectionState<T> {
  const [data, setDataState] = useState<T | null>(null);
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');
  const [stale, setStale] = useState(false);
  const dataRef = useRef<T | null>(null);
  const alive = useRef(true);
  const setData = useCallback((d: T) => { dataRef.current = d; setDataState(d); }, []);
  const reload = useCallback(() => {
    if (dataRef.current === null) setStatus('loading');
    load().then((d) => { if (!alive.current) return; setData(d); setStatus('ok'); setStale(false); })
      .catch(() => {
        if (!alive.current) return;
        if (dataRef.current !== null) { setStale(true); setStatus('ok'); } else setStatus('error');
      });
  }, [load, setData]);
  useEffect(() => { alive.current = true; reload(); return () => { alive.current = false; }; }, [reload]);
  return { data, status, stale, reload, setData };
}

export interface LastDecision { ids: string[]; d: Decision }

export function useGovernance(api: GovernanceApi) {
  const policies = useSection(useCallback(() => api.getPolicies(), [api]));
  const queue = useSection(useCallback(() => api.getQueue(), [api]));
  const budget = useSection(useCallback(() => api.getBudget(), [api]));
  const audit = useSection(useCallback(() => api.getAudit(), [api]));
  const workflows = useSection(useCallback(() => api.getWorkflows(), [api]));
  const kill = useSection(useCallback(() => api.getKill(), [api]));
  const [last, setLast] = useState<LastDecision | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const decide = useCallback(async (ids: string[], d: Decision) => {
    const prev: PendingAction[] = queue.data ?? [];
    const chosen = prev.filter((a) => ids.includes(a.id));
    queue.setData(prev.filter((a) => !ids.includes(a.id)));
    setActionError(null); setLast(null);
    try {
      const r = await api.decide(chosen, d);
      if (r.failed > 0) setActionError('decide');
      if (r.undoable.length > 0) setLast({ ids: r.undoable, d });
    } catch {
      setActionError('decide');
    }
    // The server is the source of truth, including after partial failure.
    queue.reload(); budget.reload(); audit.reload();
  }, [api, queue, budget, audit]);

  const undo = useCallback(async () => {
    if (!last) return;
    try { await api.undo(last.ids); setLast(null); }
    catch { setActionError('undo'); }
    queue.reload(); budget.reload(); audit.reload();
  }, [api, last, queue, budget, audit]);

  const setPolicy = useCallback(async (p: ActionPolicy) => {
    const prev = policies.data ?? [];
    const old = prev.find((x) => x.type === p.type);
    if (!old) return;
    policies.setData(prev.map((x) => (x.type === p.type ? p : x)));
    setActionError(null);
    try { await api.setPolicy(p, old); }
    catch { policies.setData(prev); setActionError('policy'); }
    policies.reload();
  }, [api, policies]);

  const setKill = useCallback(async (on: boolean) => {
    await api.setKill(on); // errors surface in KillSwitch
    kill.setData(on);
  }, [api, kill]);

  return { policies, queue, budget, audit, workflows, kill, last, actionError, decide, undo, setPolicy, setKill };
}
