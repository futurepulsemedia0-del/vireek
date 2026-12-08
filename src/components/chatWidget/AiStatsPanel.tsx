import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { fetchAiStats, selfServePercent, type AiStats } from '@/lib/chatWidgetAi';

function Stat({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-bg-primary p-3" title={hint}>
      <div className="text-lg font-semibold text-text-primary">{value}</div>
      <div className="text-xs text-text-secondary">{label}</div>
    </div>
  );
}

export function AiStatsPanel({ showReview }: { showReview: boolean }) {
  const [stats, setStats] = useState<AiStats | null>(null);
  const [failed, setFailed] = useState(false);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    try {
      const s = await fetchAiStats(30);
      if (!mounted.current) return;
      setStats(s);
      setFailed(false);
    } catch {
      if (mounted.current) setFailed(true);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  const pct = stats ? selfServePercent(stats) : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">Last 30 days</h3>
        <button type="button" onClick={() => void load()} className="focus-ring inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-text-secondary hover:text-text-primary">
          <RefreshCw size={12} /> Refresh
        </button>
      </div>
      {failed && <p role="alert" className="text-xs text-danger">Couldn’t load statistics.</p>}
      {stats && stats.total === 0 && <p className="text-xs text-text-secondary">No chat conversations yet.</p>}
      {stats && stats.total > 0 && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Messages" value={stats.total} />
            <Stat label="Answered without a person" value={pct === null ? '–' : `${pct}%`} hint="Rules, knowledge base, AI brief and safety messages" />
            <Stat label="Passed to your team" value={stats.handoff} />
            <Stat label="Safety messages" value={stats.emergency} />
            <Stat label="From rules" value={stats.rule} />
            <Stat label="From knowledge base" value={stats.kb} />
            <Stat label="From AI brief" value={stats.llm} />
            <Stat label="AI answers not backed by sources" value={stats.ungrounded_model} hint="Check these for accuracy" />
          </div>
          {showReview && (
            <p className="text-xs text-text-secondary">
              Reviewed drafts: {stats.approved} sent as written, {stats.edited} edited, {stats.rejected} rejected, {stats.pending} waiting.
            </p>
          )}
        </>
      )}
    </div>
  );
}
