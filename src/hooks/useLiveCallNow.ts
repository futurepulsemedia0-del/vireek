import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { fetchLiveCalls, type LiveCallRow } from '@/lib/liveCalls';
import { useRealtimeSubscription } from '@/lib/realtime';

/** The longest-running call in progress, for the sidebar. Same access rule as the Live Calls page. */
export function useLiveCallNow(): LiveCallRow | null {
  const { profile, teamMember, isOwner, permissions } = useAuth();
  const ownerId = isOwner ? profile?.id : teamMember?.account_owner_id;
  const enabled = !!ownerId && (isOwner || !!permissions.can_manage_numbers);
  const [rows, setRows] = useState<LiveCallRow[]>([]);

  const load = useCallback(() => {
    // A failed read only hides the shortcut; the Live Calls page reports errors itself.
    fetchLiveCalls().then(setRows).catch(() => setRows([]));
  }, []);

  const status = useRealtimeSubscription<LiveCallRow>({
    channelName: `sidebar-live-calls-${ownerId ?? 'anon'}`,
    table: 'live_calls',
    event: '*',
    filter: ownerId ? `user_id=eq.${ownerId}` : undefined,
    enabled,
    onChange: (payload) => {
      const id = ((payload.eventType === 'DELETE' ? payload.old : payload.new) as Partial<LiveCallRow>).id;
      if (!id) return;
      setRows((prev) => {
        const rest = prev.filter((r) => r.id !== id);
        return payload.eventType === 'DELETE' ? rest : [...rest, payload.new as LiveCallRow];
      });
    },
  });

  // Read on mount, and again once the socket is (back) up so nothing is missed.
  useEffect(() => {
    if (enabled) load();
    else setRows([]);
  }, [enabled, ownerId, status === 'live', load]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!enabled) return null;
  const active = rows.filter((r) => r.status === 'in_progress');
  return active.sort((a, b) => a.started_at.localeCompare(b.started_at))[0] ?? null;
}
