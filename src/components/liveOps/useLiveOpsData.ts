import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchLiveCalls, removeById, upsertById, type LiveCallRow } from '@/lib/liveCalls';
import { loadOpsSnapshot, type OpsSnapshot } from '@/lib/liveOpsApi';
import { useRealtimeSubscription } from '@/lib/realtime';

const REFRESH_MS = 60_000;
const DEBOUNCE_MS = 800;
const EMPTY: OpsSnapshot = { queue: [], businessName: '', conversations: [], messages: [], voicemails: [], triage: [], failed: [] };

/** Live calls stream in real time; the other sources reload on new messages, on focus and every minute. */
export function useLiveOpsData(accountOwnerId: string | undefined, canSeeCalls: boolean) {
  const [snapshot, setSnapshot] = useState<OpsSnapshot>(EMPTY);
  const [calls, setCalls] = useState<LiveCallRow[]>([]);
  const [callsFailed, setCallsFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const sequence = useRef(0);
  const debounce = useRef<number>();

  const loadCalls = useCallback(async () => {
    if (!canSeeCalls) return;
    try {
      setCalls(await fetchLiveCalls());
      setCallsFailed(false);
    } catch {
      setCallsFailed(true);
    }
  }, [canSeeCalls]);

  const loadRest = useCallback(async () => {
    const mine = ++sequence.current;
    const next = await loadOpsSnapshot();
    // A slower, older load must never overwrite a newer one.
    if (mine !== sequence.current) return;
    setSnapshot(next);
    setLoading(false);
  }, []);

  const reload = useCallback(() => {
    void loadCalls();
    void loadRest();
  }, [loadCalls, loadRest]);

  const reloadSoon = useCallback(() => {
    window.clearTimeout(debounce.current);
    debounce.current = window.setTimeout(() => void loadRest(), DEBOUNCE_MS);
  }, [loadRest]);

  useEffect(() => {
    reload();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') reload();
    }, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(debounce.current);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [reload]);

  const status = useRealtimeSubscription<LiveCallRow>({
    channelName: `live-ops-calls-${accountOwnerId ?? 'anon'}`,
    table: 'live_calls',
    event: '*',
    filter: accountOwnerId ? `user_id=eq.${accountOwnerId}` : undefined,
    enabled: !!accountOwnerId && canSeeCalls,
    onChange: (payload) => {
      if (payload.eventType === 'DELETE') {
        const id = (payload.old as Partial<LiveCallRow>).id;
        if (id) setCalls((prev) => removeById(prev, id));
      } else {
        setCalls((prev) => upsertById(prev, payload.new as LiveCallRow));
      }
    },
  });

  useRealtimeSubscription({ channelName: 'live-ops-sms', table: 'sms_messages', event: 'INSERT', onChange: reloadSoon });
  useRealtimeSubscription({ channelName: 'live-ops-email', table: 'email_messages', event: 'INSERT', onChange: reloadSoon });
  useRealtimeSubscription({ channelName: 'live-ops-dm', table: 'dm_messages', event: 'INSERT', onChange: reloadSoon });
  useRealtimeSubscription({ channelName: 'live-ops-chat', table: 'support_messages', event: 'INSERT', onChange: reloadSoon });
  useRealtimeSubscription({ channelName: 'live-ops-rich', table: 'rich_messages', event: 'INSERT', onChange: reloadSoon });

  // Rows missed while the socket was down are re-read once it is back.
  const previous = useRef(status);
  useEffect(() => {
    if (previous.current === 'reconnecting' && status === 'live') void loadCalls();
    previous.current = status;
  }, [status, loadCalls]);

  return { snapshot, calls, callsFailed, loading, offline: canSeeCalls && status === 'reconnecting', reload };
}
