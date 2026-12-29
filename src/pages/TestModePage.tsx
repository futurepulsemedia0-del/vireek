/**
 * Test mode - /dashboard/test-mode
 * Everything that is rehearsing on real events with simulated actions, what
 * changes when it goes Live, and what still blocks it. Real data only.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, FlaskConical, RefreshCw } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { SmsTestInbox } from '@/components/SmsTestInbox';
import { TestModeTools } from '@/components/TestModeTools';
import { TestModeTraining } from '@/components/TestModeTraining';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/contexts/ToastContext';
import { fetchCompiledRuns, fetchCompiledWorkflows, setCompiledWorkflowStatus } from '@/lib/workflowCompiler';
import type { CompiledRun, CompiledWorkflow } from '@/lib/workflowCompiler';

const CARD = 'rounded-2xl border border-border bg-bg-secondary p-4';
const CHANNEL = 'vireek.test-mode';

function blockers(w: CompiledWorkflow, runs: CompiledRun[]): string[] {
  const out: string[] = [];
  if (!w.report.ok) out.push('The compile report has unresolved problems.');
  if (!runs.some((r) => r.workflow_id === w.id && r.mode === 'test' && r.status === 'completed'))
    out.push('No completed test run found in recent runs.');
  return out;
}

function announce() {
  if (typeof BroadcastChannel === 'undefined') return;
  const c = new BroadcastChannel(CHANNEL);
  c.postMessage('changed');
  c.close();
}

export function TestModePage() {
  const { toast } = useToast();
  const [data, setData] = useState<{ flows: CompiledWorkflow[]; runs: CompiledRun[] } | null>(null);
  const [error, setError] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      const [flows, runs] = await Promise.all([fetchCompiledWorkflows(), fetchCompiledRuns()]);
      setData({ flows, runs });
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    void load();
    if (typeof BroadcastChannel === 'undefined') return;
    const c = new BroadcastChannel(CHANNEL);
    c.onmessage = () => {
      setConfirming(null);
      void load();
    };
    return () => c.close();
  }, [load]);

  const move = async (w: CompiledWorkflow, to: 'test' | 'live') => {
    setBusy(true);
    try {
      await setCompiledWorkflowStatus(w.id, to);
      toast(to === 'live' ? `${w.name} is now live.` : `${w.name} is back in test mode.`, 'success');
      announce();
      setConfirming(null);
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not change the status.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const testing = data?.flows.filter((w) => w.status === 'test') ?? [];
  const live = data?.flows.filter((w) => w.status === 'live') ?? [];

  return (
    <DashboardLayout activeLabel="Test mode">
      <div className="mx-auto max-w-4xl space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-semibold text-text-primary">
              <FlaskConical size={18} aria-hidden="true" /> Test mode
            </h1>
            <p className="text-sm text-text-secondary">Rehearse workflows on real events before they act for real.</p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            <RefreshCw size={14} aria-hidden="true" /> Refresh
          </Button>
        </header>

        {testing.length > 0 && (
          <div role="status" className="flex items-center gap-2 rounded-2xl border border-warning/30 bg-warning-subtle p-3 text-sm text-warning">
            <FlaskConical size={16} aria-hidden="true" /> {testing.length} in test mode. Their actions are simulated.
          </div>
        )}

        {error && (
          <div role="alert" className={`${CARD} flex flex-wrap items-center justify-between gap-2`}>
            <p className="text-sm text-danger">Test mode data could not be loaded.</p>
            <Button size="sm" onClick={() => void load()}>Retry</Button>
          </div>
        )}
        {!data && !error && <SkeletonCardList />}

        {data && testing.length === 0 && (
          <EmptyState icon={FlaskConical} title="Nothing is in test mode" description="Start a draft in test mode from the Workflow Compiler." />
        )}

        {data && <TestModeTraining flows={data.flows} runs={data.runs} />}

        <SmsTestInbox />

        {testing.map((w) => {
          const blocked = blockers(w, data?.runs ?? []);
          return (
            <section key={w.id} className={CARD} aria-labelledby={`wf-${w.id}`}>
              <h2 id={`wf-${w.id}`} className="font-semibold text-text-primary">{w.name}</h2>
              <p className="mt-1 text-sm text-text-secondary">{w.summary}</p>
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                {[
                  ['Trigger', w.trigger_event],
                  ['SLA', w.sla_minutes === null ? 'None' : `${w.sla_minutes} min`],
                  ['Customer-facing actions', w.report.customer_facing_actions],
                  ['Commitment actions', w.report.commitment_actions],
                  ['Approval steps', w.report.approvals],
                  ['Actions', 'Simulated → Real'],
                ].map(([k, v]) => (
                  <div key={String(k)} className="flex justify-between gap-3 border-b border-border pb-1">
                    <dt className="text-text-secondary">{k}</dt>
                    <dd className="text-end text-text-primary">{v}</dd>
                  </div>
                ))}
              </dl>
              {blocked.length > 0 ? (
                <ul className="mt-3 space-y-1 text-sm text-danger">
                  {blocked.map((b) => (
                    <li key={b} className="flex gap-2"><AlertTriangle size={14} aria-hidden="true" className="mt-0.5 shrink-0" />{b}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 flex items-center gap-2 text-sm text-success"><CheckCircle2 size={14} aria-hidden="true" /> Ready to go live.</p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {confirming === w.id ? (
                  <>
                    <span className="text-sm text-text-primary">Real actions will run. Continue?</span>
                    <Button size="sm" variant="danger" disabled={busy} onClick={() => void move(w, 'live')}>Yes, go live</Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(null)}>Cancel</Button>
                  </>
                ) : (
                  <Button size="sm" disabled={busy || blocked.length > 0} onClick={() => setConfirming(w.id)}>Promote to live</Button>
                )}
                <Link to="/dashboard/workflow-compiler" className="text-sm text-text-secondary underline">Run a test</Link>
              </div>
            </section>
          );
        })}

        {data && <TestModeTools flows={data.flows} runs={data.runs} onReplayed={() => void load()} />}

        {live.length > 0 && (
          <section className={CARD}>
            <h2 className="mb-2 font-semibold text-text-primary">Live now</h2>
            <ul className="divide-y divide-border">
              {live.map((w) => (
                <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm text-text-primary">
                  {w.name}
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void move(w, 'test')}>Back to test</Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </DashboardLayout>
  );
}
