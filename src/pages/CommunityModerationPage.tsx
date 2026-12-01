/**
 * Community moderation queue — /staff/community-moderation (StaffRoute).
 * Open reports, oldest first. Hiding is reversible (unhide from the thread). Access is enforced
 * server-side by the staff-only RPCs; the route guard is only the first gate.
 */

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useToast } from '@/contexts/ToastContext';
import { DashboardLayout } from '@/components/DashboardNav';
import {
  fetchModerationMetrics,
  fetchModerationQueue,
  resolveCommunityReport,
  type ModerationMetrics,
  type ModerationQueueItem,
} from '@/lib/communityModerationApi';
import { MAX_MODERATOR_NOTE, formatHours, reportReasonLabel } from '@/lib/communityModeration';

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; items: ModerationQueueItem[]; metrics: ModerationMetrics | null };

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-bg-secondary px-3 py-2.5">
      <p className="text-[11px] text-text-secondary">{label}</p>
      <p className="mt-0.5 text-lg font-bold text-text-primary">{value}</p>
    </div>
  );
}

function ReportCard({
  item,
  busy,
  onResolve,
}: {
  item: ModerationQueueItem;
  busy: boolean;
  onResolve: (item: ModerationQueueItem, resolution: 'actioned' | 'dismissed', hide: boolean, note: string) => void;
}) {
  const [note, setNote] = useState('');
  const noteId = `mod-note-${item.id}`;
  return (
    <article aria-label={`Report: ${reportReasonLabel(item.reason)}`} className="rounded-2xl border border-border bg-bg-secondary p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-text-primary">{reportReasonLabel(item.reason)}</span>
        <span className="text-[11px] text-text-secondary">{item.target_type === 'thread' ? 'Question' : 'Reply'}</span>
        {item.open_reports_on_target > 1 && (
          <span className="rounded-full bg-warning-subtle px-2 py-0.5 text-[11px] font-semibold text-warning">{item.open_reports_on_target} open reports on this item</span>
        )}
        {item.is_hidden && <span className="rounded-full bg-bg-tertiary px-2 py-0.5 text-[11px] font-semibold text-text-secondary">Already hidden</span>}
      </div>
      {item.thread_title && <p className="mt-2 text-sm font-semibold text-text-primary">{item.thread_title}</p>}
      <p className="mt-1 text-xs text-text-secondary">By {item.author_name ?? 'Unknown'} · reported {new Date(item.created_at).toLocaleString()}</p>
      {item.excerpt && <p className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-bg-primary px-3 py-2 text-sm text-text-primary">{item.excerpt}</p>}
      {item.details && <p className="mt-2 text-xs text-text-secondary"><span className="font-semibold">Reporter says:</span> {item.details}</p>}
      <Link to={`/dashboard/community/${item.thread_id}`} className="focus-ring mt-2 inline-block text-xs font-medium text-accent underline">View in thread</Link>

      <label htmlFor={noteId} className="mt-3 block text-xs font-medium text-text-secondary">Moderator note (optional)</label>
      <textarea
        id={noteId}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={MAX_MODERATOR_NOTE}
        rows={2}
        className="focus-ring mt-1 w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary"
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => onResolve(item, 'actioned', true, note)} className="focus-ring min-h-[40px] rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-on-accent disabled:opacity-40">Hide content</button>
        <button type="button" disabled={busy} onClick={() => onResolve(item, 'actioned', false, note)} className="focus-ring min-h-[40px] rounded-xl border border-border px-3 py-2 text-sm font-medium text-text-primary disabled:opacity-40">Mark handled (keep visible)</button>
        <button type="button" disabled={busy} onClick={() => onResolve(item, 'dismissed', false, note)} className="focus-ring min-h-[40px] rounded-xl border border-border px-3 py-2 text-sm font-medium text-text-secondary disabled:opacity-40">Dismiss report</button>
      </div>
    </article>
  );
}

export function CommunityModerationPage() {
  const { toast } = useToast();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ status: 'loading' });
    const [queue, metrics] = await Promise.allSettled([fetchModerationQueue('open', 50), fetchModerationMetrics(30)]);
    if (queue.status === 'rejected') {
      setState({ status: 'error' });
      return;
    }
    setState({ status: 'ready', items: queue.value, metrics: metrics.status === 'fulfilled' ? metrics.value : null });
  }, []);

  useEffect(() => { void load(); }, [load]);

  const resolve = async (item: ModerationQueueItem, resolution: 'actioned' | 'dismissed', hide: boolean, note: string) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      await resolveCommunityReport({ reportId: item.id, resolution, hide, note });
      setState((s) =>
        s.status === 'ready'
          ? {
              ...s,
              // hiding resolves every open report on the same item on the server too
              items: s.items.filter((i) => (hide ? !(i.target_type === item.target_type && i.target_id === item.target_id) : i.id !== item.id)),
            }
          : s,
      );
      toast(hide ? 'Content hidden and reports resolved' : resolution === 'dismissed' ? 'Report dismissed' : 'Report marked as handled', 'success');
      void fetchModerationMetrics(30).then((m) => setState((s) => (s.status === 'ready' ? { ...s, metrics: m } : s))).catch(() => undefined);
    } catch {
      toast('Could not update this report. It may already be resolved — refresh the queue.', 'error');
    }
    setBusyId(null);
  };

  return (
    <DashboardLayout activeLabel="Community">
      <div className="mx-auto max-w-3xl">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-text-primary">
          <ShieldCheck size={22} className="text-accent" aria-hidden="true" /> Community moderation
        </h1>
        <p className="mt-1 text-sm text-text-secondary">Open reports, oldest first. Hidden content stays visible to its author and to staff.</p>

        {state.status === 'loading' && (
          <div role="status" aria-label="Loading reports" className="mt-6 space-y-3">
            <div className="h-16 animate-pulse rounded-2xl bg-bg-tertiary" />
            <div className="h-40 animate-pulse rounded-2xl bg-bg-tertiary" />
          </div>
        )}

        {state.status === 'error' && (
          <div role="alert" className="mt-6 rounded-2xl border border-border bg-bg-secondary p-5 text-center">
            <p className="text-sm text-text-primary">Couldn't load the moderation queue.</p>
            <button type="button" onClick={() => void load()} className="focus-ring mt-3 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent">Try again</button>
          </div>
        )}

        {state.status === 'ready' && (
          <>
            {state.metrics && (
              <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="Open reports" value={String(state.metrics.open_reports)} />
                <Stat label="Oldest open" value={formatHours(state.metrics.oldest_open_hours)} />
                <Stat label={`Median time to resolve (${state.metrics.days}d)`} value={formatHours(state.metrics.median_hours_to_resolve)} />
                <Stat label="Hidden items" value={String(state.metrics.hidden_items)} />
              </div>
            )}
            {state.items.length === 0 ? (
              <div className="mt-6 rounded-2xl border border-dashed border-border py-12 text-center">
                <p className="text-sm text-text-secondary">The queue is clear. New reports will show up here.</p>
              </div>
            ) : (
              <ul className="mt-5 space-y-3">
                {state.items.map((item) => (
                  <li key={item.id}><ReportCard item={item} busy={busyId === item.id} onResolve={resolve} /></li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
