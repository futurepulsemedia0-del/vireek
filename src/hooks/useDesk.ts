import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildQueue, OUTCOME_META, type OutcomeRecord } from '@/lib/callQueue';
import { loadQueueSnapshot, type QueueSnapshot } from '@/lib/callQueueData';
import { fetchPromises, type Promise_ } from '@/lib/promises';
import { fetchAssignees, fetchTasks, type Assignee } from '@/lib/tasksApi';
import type { TaskItem } from '@/lib/tasks';
import { activeSnoozes, buildDesk, SNOOZE_MS, type DeskItem, type SnoozeMap } from '@/lib/desk';

export const UNDO_MS = 6_000;
const REFRESH_MS = 60_000;

export type DeskSource = 'queue' | 'promises' | 'tasks';

interface Data {
  snapshot: QueueSnapshot | null;
  promises: Promise_[];
  tasks: TaskItem[];
  assignees: Assignee[];
  failed: DeskSource[];
}

interface Pending { ids: string[]; timer: number; run: () => Promise<void> }

const EMPTY: Data = { snapshot: null, promises: [], tasks: [], assignees: [], failed: [] };

function readSnoozes(key: string): SnoozeMap {
  try {
    return activeSnoozes(JSON.parse(localStorage.getItem(key) ?? '{}') as SnoozeMap, Date.now());
  } catch {
    return {};
  }
}

export function useDesk(args: { userId: string; selfName: string; isManager: boolean; enabled: boolean; onError: () => void }) {
  const { userId, selfName, isManager, enabled, onError } = args;
  const storageKey = `vireek.desk.snooze.${userId}`;
  const [data, setData] = useState<Data>(EMPTY);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [now, setNow] = useState(() => Date.now());
  const [online, setOnline] = useState(() => navigator.onLine);
  const [snoozes, setSnoozes] = useState<SnoozeMap>(() => readSnoozes(storageKey));
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [undoable, setUndoable] = useState<number | null>(null);
  const pending = useRef(new Map<number, Pending>());
  const seq = useRef(0);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!enabled) return;
    const id = ++request.current;
    const [q, p, t, a] = await Promise.allSettled([
      loadQueueSnapshot(), fetchPromises(), fetchTasks(), fetchAssignees({ userId, selfName, isManager }),
    ]);
    if (id !== request.current) return;
    setNow(Date.now());
    if ([q, p, t].every((r) => r.status === 'rejected')) {
      setStatus((s) => (s === 'ready' ? s : 'error'));
      return;
    }
    // A failed source keeps its previous rows: a refresh never blanks the screen.
    setData((old) => ({
      snapshot: q.status === 'fulfilled' ? q.value : old.snapshot,
      promises: p.status === 'fulfilled' ? p.value : old.promises,
      tasks: t.status === 'fulfilled' ? t.value : old.tasks,
      assignees: a.status === 'fulfilled' ? a.value : old.assignees,
      failed: [
        ...(q.status === 'rejected' || (q.status === 'fulfilled' && q.value.failedSources.length > 0) ? (['queue'] as const) : []),
        ...(p.status === 'rejected' ? (['promises'] as const) : []),
        ...(t.status === 'rejected' ? (['tasks'] as const) : []),
      ],
    }));
    setStatus('ready');
  }, [enabled, userId, selfName, isManager]);

  useEffect(() => {
    void load();
    const poll = window.setInterval(() => void load(), REFRESH_MS);
    const sync = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine && !document.hidden) void load();
    };
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [load]);

  const finish = useCallback(async (n: number) => {
    const job = pending.current.get(n);
    if (!job) return;
    pending.current.delete(n);
    window.clearTimeout(job.timer);
    setUndoable((u) => (u === n ? null : u));
    try {
      await job.run();
    } catch {
      onError();
    } finally {
      // Reload even after a failure: a bulk action may have written some rows.
      await load();
      setHidden((h) => new Set([...h].filter((id) => !job.ids.includes(id))));
    }
  }, [load, onError]);

  /** Hides rows now and writes after UNDO_MS, so "Undo" never has to reverse a server side effect. */
  const commit = useCallback((ids: string[], run: () => Promise<void>) => {
    const n = ++seq.current;
    pending.current.set(n, { ids, run, timer: window.setTimeout(() => void finish(n), UNDO_MS) });
    setHidden((h) => new Set([...h, ...ids]));
    setUndoable(n);
  }, [finish]);

  const undo = useCallback(() => {
    const job = undoable === null ? undefined : pending.current.get(undoable);
    if (!job || undoable === null) return;
    window.clearTimeout(job.timer);
    pending.current.delete(undoable);
    setHidden((h) => new Set([...h].filter((id) => !job.ids.includes(id))));
    setUndoable(null);
  }, [undoable]);

  // Leaving the page writes what is still waiting.
  useEffect(() => {
    const jobs = pending.current;
    const flush = () => {
      jobs.forEach((job) => {
        window.clearTimeout(job.timer);
        void job.run().catch(() => undefined);
      });
      jobs.clear();
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);

  const snooze = useCallback((ids: string[]) => {
    setSnoozes((old) => {
      const next = { ...activeSnoozes(old, Date.now()) };
      for (const id of ids) next[id] = Date.now() + SNOOZE_MS;
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* snooze lasts for this visit only */ }
      return next;
    });
  }, [storageKey]);

  const items = useMemo<DeskItem[]>(() => {
    const snap = data.snapshot;
    const queue = snap ? buildQueue(snap.candidates, snap.outcomes, now) : [];
    const live = activeSnoozes(snoozes, now);
    return buildDesk(queue, data.promises, data.tasks, now).filter((i) => !hidden.has(i.id) && !live[i.id]);
  }, [data, now, snoozes, hidden]);

  const closedQueueAt = useMemo(
    () => (data.snapshot?.outcomes ?? []).filter((o: OutcomeRecord) => OUTCOME_META[o.outcome]?.terminal).map((o) => o.createdAt),
    [data.snapshot],
  );

  return { ...data, items, closedQueueAt, status, now, online, canUndo: undoable !== null, commit, undo, snooze, reload: load };
}
