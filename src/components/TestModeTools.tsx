/** Test mode tools: replay past events, simulated output and status history. Real data only. */
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { startTestRun } from '@/lib/workflowCompiler';
import type { CompiledRun, CompiledWorkflow } from '@/lib/workflowCompiler';

type PastEvent = { id: number; event_data: Record<string, unknown>; occurred_at: string };
type Change = { id: number; workflow_id: string; from_status: string; to_status: string; created_at: string };
type Simulated = { key: string; flow: string; step: string; text: string; at: string };

const CARD = 'rounded-2xl border border-border bg-bg-secondary p-4';
const when = (iso: string) => new Date(iso).toLocaleString();

function simulatedOutput(runs: CompiledRun[], flows: CompiledWorkflow[]): Simulated[] {
  const out: Simulated[] = [];
  for (const run of runs) {
    if (run.mode !== 'test') continue;
    for (const [step, value] of Object.entries(run.state ?? {})) {
      const v = value as Record<string, unknown> | null;
      if (step === 'trigger' || !v || typeof v !== 'object' || v.simulated !== true) continue;
      out.push({
        key: `${run.id}:${step}`,
        flow: flows.find((f) => f.id === run.workflow_id)?.name ?? 'Workflow',
        step,
        text: typeof v.body === 'string' ? v.body : typeof v.title === 'string' ? v.title : 'Action simulated',
        at: run.started_at,
      });
    }
  }
  return out.slice(0, 50);
}

export function TestModeTools({ flows, runs, onReplayed }: { flows: CompiledWorkflow[]; runs: CompiledRun[]; onReplayed: () => void }) {
  const { toast } = useToast();
  const testing = flows.filter((f) => f.status === 'test');
  const [selected, setSelected] = useState('');
  const [events, setEvents] = useState<PastEvent[]>([]);
  const [changes, setChanges] = useState<Change[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const flow = testing.find((f) => f.id === selected) ?? testing[0];
  const trigger = flow?.trigger_event;

  const load = useCallback(async (isStale: () => boolean) => {
    setFailed(false);
    setEvents([]);
    const [history, past] = await Promise.all([
      supabase.from('compiled_workflow_status_log').select('id, workflow_id, from_status, to_status, created_at').order('created_at', { ascending: false }).limit(20),
      trigger
        ? supabase.from('business_activity_events').select('id, event_data, occurred_at').eq('event_type', trigger).order('occurred_at', { ascending: false }).limit(5)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (isStale()) return;
    setFailed(Boolean(history.error || past.error));
    setChanges((history.data as Change[] | null) ?? []);
    setEvents((past.data as PastEvent[] | null) ?? []);
  }, [trigger]);

  useEffect(() => {
    let stale = false;
    void load(() => stale);
    return () => { stale = true; };
  }, [load, flows]);

  const replay = async (event: PastEvent) => {
    if (!flow) return;
    setBusy(event.id);
    try {
      const name = event.event_data.caller_name ?? event.event_data.customer_name;
      await startTestRun(flow.id, event.event_data, typeof name === 'string' ? name : '', '');
      toast('Test run started. Actions are simulated; lookups and AI reasoning are real.', 'success');
      onReplayed();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not replay this event.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const output = simulatedOutput(runs, flows);

  return (
    <>
      {failed && <p role="alert" className="text-sm text-danger">Some history could not be loaded. Use Refresh to try again.</p>}

      {flow && (
        <section className={CARD}>
          <h2 className="font-semibold text-text-primary">Replay a past event</h2>
          <label className="mt-2 block text-sm text-text-secondary">
            Workflow
            <select value={flow.id} onChange={(e) => setSelected(e.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-bg-secondary p-2 text-text-primary">
              {testing.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
          {events.length === 0 && <p className="mt-2 text-sm text-text-secondary">No past “{trigger}” events found.</p>}
          <ul className="divide-y divide-border">
            {events.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 py-2 text-sm text-text-primary">
                <span>{when(e.occurred_at)}</span>
                <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void replay(e)}>Replay in test</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={CARD}>
        <h2 className="font-semibold text-text-primary">Simulated output (not sent)</h2>
        {output.length === 0 && <p className="mt-2 text-sm text-text-secondary">No simulated actions in recent test runs.</p>}
        <ul className="divide-y divide-border">
          {output.map((o) => (
            <li key={o.key} className="py-2 text-sm">
              <p className="text-text-secondary">{o.flow} · {o.step} · {when(o.at)}</p>
              <p dir="auto" className="break-words text-text-primary">{o.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className={CARD}>
        <h2 className="font-semibold text-text-primary">Status history</h2>
        {changes.length === 0 && <p className="mt-2 text-sm text-text-secondary">No status changes recorded yet.</p>}
        <ul className="divide-y divide-border">
          {changes.map((c) => (
            <li key={c.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm text-text-primary">
              <span>{flows.find((f) => f.id === c.workflow_id)?.name ?? 'Archived workflow'}: {c.from_status} → {c.to_status}</span>
              <span className="text-text-secondary">{when(c.created_at)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
