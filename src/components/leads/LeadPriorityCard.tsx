import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { fetchPriorityScore, scoreLeads, type PriorityScore } from '@/lib/leadScoringApi';

const GRADE_CLS = { hot: 'bg-success/10 text-success', warm: 'bg-warning-subtle text-warning', cold: 'bg-bg-tertiary text-text-secondary' } as const;

/** Explainable priority score for one lead. Scores on first view when the viewer is allowed to. */
export function LeadPriorityCard({ leadId, canManage }: { leadId: string; canManage: boolean }) {
  const [score, setScore] = useState<PriorityScore | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'busy' | 'error'>('loading');

  const rescore = useCallback(async () => {
    setState('busy');
    try {
      await scoreLeads([leadId]);
      setScore(await fetchPriorityScore(leadId));
      setState('ready');
    } catch {
      setState('error');
    }
  }, [leadId]);

  useEffect(() => {
    let alive = true;
    setState('loading');
    fetchPriorityScore(leadId).then((s) => {
      if (!alive) return;
      setScore(s);
      if (!s && canManage) void rescore();
      else setState('ready');
    });
    return () => { alive = false; };
  }, [leadId, canManage, rescore]);

  return (
    <Card className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-text-primary">Priority score</h2>
        {canManage && (
          <div className="flex items-center gap-2">
            <Link to="/dashboard/lead-scoring" className="focus-ring rounded text-xs font-medium text-accent">Weights &amp; backtest</Link>
            <Button type="button" size="sm" variant="secondary" disabled={state === 'busy' || state === 'loading'} onClick={rescore}>
              {state === 'busy' ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />} Rescore
            </Button>
          </div>
        )}
      </div>

      {state === 'loading' && <p className="text-sm text-text-secondary" role="status">Loading…</p>}
      {state === 'error' && <p className="text-sm text-danger" role="alert">Couldn’t score this lead. Try again.</p>}
      {state !== 'loading' && !score && state !== 'error' && <p className="text-sm text-text-secondary">Not scored yet.</p>}

      {score && (
        <>
          <div className="flex items-center gap-3">
            <span className="text-3xl font-semibold tabular-nums text-text-primary">{score.score}</span>
            <span className="text-sm text-text-secondary">/ 100</span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${GRADE_CLS[score.grade]}`}>{score.grade}</span>
          </div>
          <ul className="space-y-3 border-t border-border pt-4">
            {score.reasons.map((r) => (
              <li key={r.factor}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium text-text-primary">{r.label}</span>
                  <span className="tabular-nums text-text-secondary">{r.points} / {r.maxPoints}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-bg-tertiary" aria-hidden="true">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${r.maxPoints ? Math.min(100, (r.points / r.maxPoints) * 100) : 0}%` }} />
                </div>
                <p className="mt-1 text-xs text-text-secondary">{r.detail}{r.known ? '' : ' (no data)'}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
