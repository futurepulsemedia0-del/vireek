import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useToast } from '@/contexts/ToastContext';
import { formatDateTime } from '@/lib/format';
import { useRealtimeSubscription } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';
import { STATUS_META, formatUsd, isActive, type RrStats } from '@/lib/remoteResolution';
import { dispatchCase, fetchActiveCases, getResolveLink, submitStaffTurn } from '@/lib/remoteResolutionApi';
import { minutesOf, outcomeOf, safetyOf, suggestionOf, type Outcome } from '@/lib/resolutionConsole';

type Row = Awaited<ReturnType<typeof fetchActiveCases>>[number];
type Decision = { id: string; choice: 'remote' | 'truck'; reason: string; created_at: string };

const REASONS: Record<string, string> = {
  customer_prefers_visit: 'Customer prefers a visit',
  part_likely: 'Likely part needed',
  safety_unclear: 'Safety unclear',
  evidence_supports_remote: 'Evidence supports a remote fix',
};
const OUTCOME: Record<Outcome, string> = { resolved: '● Resolved', truck: '■ Truck', emergency: '▲ Emergency', open: '○ In progress', closed: '– Closed' };
const FILTERS = [['', 'All'], ['resolved', 'Resolved'], ['truck', 'Truck'], ['emergency', 'Emergency']] as const;
const FIELD = 'focus-ring min-h-11 rounded-xl border border-border bg-bg-primary px-3 text-sm text-text-primary';
const MUTED = 'text-xs text-text-secondary';
const Estimated = () => <span className="rounded-md border border-border px-1.5 text-xs text-text-secondary">Estimated</span>;

function Orb({ alert }: { alert: boolean }) {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true" className={alert ? 'text-danger' : 'text-accent'}>
      <circle cx="12" cy="12" r="11" fill="none" stroke="currentColor" strokeWidth={alert ? 2.5 : 1} />
      {(alert ? [16, 16, 16] : [6, 10, 6]).map((h, i) => (
        <rect key={i} x={6.5 + i * 4} y={12 - h / 2} width="3" height={h} rx="1.5" fill="currentColor" />
      ))}
    </svg>
  );
}

export function ResolutionConsole({ stats, isOwner, threshold, costCents, onChanged }: {
  stats: RrStats | null; isOwner: boolean; threshold: number; costCents: number | null; onChanged: () => void;
}) {
  const { toast } = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [state, setState] = useState<'loading' | 'error' | 'ready'>('loading');
  const [selected, setSelected] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [log, setLog] = useState<Decision[]>([]);
  const [reason, setReason] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');
  const [more, setMore] = useState(25);

  const load = useCallback(async () => {
    try {
      setRows(await fetchActiveCases(200));
      setState('ready');
    } catch {
      setState('error');
    }
  }, []);
  useEffect(() => void load(), [load]);
  useRealtimeSubscription<Record<string, unknown>>({
    channelName: 'rr-console', table: 'remote_resolution_cases', event: '*', enabled: true,
    onChange: () => { void load(); onChanged(); },
  });

  const current = rows.find((r) => r.id === selected) ?? rows.find((r) => isActive(r.status)) ?? null;
  const currentId = current?.id;

  const loadLog = useCallback(async () => {
    if (!currentId) return setLog([]);
    const { data, error } = await supabase.from('rr_decisions').select('id, choice, reason, created_at')
      .eq('case_id', currentId).order('created_at', { ascending: false }).limit(10);
    setLog(error ? [] : (data as Decision[]));
  }, [currentId]);
  useEffect(() => { setReason(''); setAnswer(''); void loadLog(); }, [loadLog]);

  const act = async (fn: () => Promise<void>, ok: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      toast(ok, 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Something went wrong.', 'error');
    } finally {
      await Promise.all([load(), loadLog()]);
      onChanged();
      setBusy(false);
    }
  };

  // Fetched ahead of the click: Safari rejects clipboard writes that follow a network wait.
  const currentJob = current?.job_id;
  useEffect(() => {
    let live = true;
    setLink(null);
    if (currentJob) {
      void supabase.from('jobs').select('reschedule_token').eq('id', currentJob).single().then(({ data }) => {
        const token = (data as { reschedule_token?: string } | null)?.reschedule_token;
        if (live && token) setLink(getResolveLink(token));
      });
    }
    return () => { live = false; };
  }, [currentJob]);

  const copyLink = async () => {
    if (!link) throw new Error('Could not get the customer link.');
    await navigator.clipboard.writeText(link);
  };

  const decide = (c: Row, choice: 'remote' | 'truck') =>
    act(async () => {
      if (choice === 'truck') await dispatchCase(c.id);
      else await copyLink();
      const { error } = await supabase.from('rr_decisions').insert({ case_id: c.id, choice, reason, suggested: suggestionOf(c, threshold) });
      if (error) throw new Error(choice === 'truck' ? 'Truck dispatched, but the decision was not logged.' : 'Link copied, but the decision was not logged.');
      setReason('');
    }, choice === 'truck' ? 'Marked for dispatch.' : 'Customer link copied.');

  const reply = (c: Row, value: string) =>
    act(async () => {
      await submitStaffTurn(c.id, { answers: [{ question_id: c.next_question!.id, value }] });
      setAnswer('');
    }, 'Answer recorded.');

  const tiles: [string, ReactNode][] = stats ? [
    ['Sessions', stats.cases],
    ['Resolved remotely', stats.resolved_remotely + stats.pending_verification],
    ['Came back', stats.reopened],
    ['Trips avoided (verified)', stats.resolved_remotely],
    ['Saved', isOwner ? <>{formatUsd(stats.avoided_cost_cents)} <Estimated /></> : <span className={MUTED}>Owner only</span>],
  ] : [];

  const shown = rows.filter((r) =>
    (!filter || outcomeOf(r) === filter) &&
    `${r.id} ${r.job?.customer_name ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()));

  const q = current?.next_question;
  const open = !!current && isActive(current.status);
  const safety = current ? safetyOf(current) : 'unknown';
  const suggestion = current ? suggestionOf(current, threshold) : null;
  const top = current ? [...current.hypotheses].sort((a, b) => b.likelihood - a.likelihood)[0] : undefined;

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-xl bg-bg-tertiary p-3">
            <dt className={MUTED}>{label}</dt>
            <dd className="text-xl font-bold tabular-nums text-text-primary">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="min-w-0 space-y-3 p-5">
          {!current ? (
            <p className="text-sm text-text-secondary">{state === 'loading' ? 'Loading...' : <>No open case. <Link to="/dashboard/jobs" className="focus-ring text-accent underline">Start one from a job</Link>.</>}</p>
          ) : (
            <>
              <div className="flex items-center gap-2"><Orb alert={current.safety_hold} /><span className={MUTED}>{current.job?.customer_name ?? 'Customer'}: {current.symptom}</span></div>
              {current.safety_hold ? (
                <div role="alert" className="rounded-lg border-l-4 border-danger bg-danger/5 p-3 text-sm text-danger">
                  <h2 className="font-bold">Safety stop</h2>
                  <p>{current.safety_reasons.map((r) => r.replace(/_/g, ' ')).join(', ')}. Tell the customer to get to safety and dispatch now.</p>
                </div>
              ) : q && open ? (
                <div className="space-y-2">
                  <p aria-live="polite" className="text-lg font-semibold text-text-primary">{q.text}</p>
                  {q.type === 'choice' || q.type === 'yes_no' ? (
                    <div className="grid gap-2">
                      {(q.type === 'yes_no' ? ['yes', 'no', 'not sure'] : q.options).map((o) => (
                        <Button key={o} variant="secondary" disabled={busy} onClick={() => reply(current, o)}>{o}</Button>
                      ))}
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={q.type === 'number' ? 14 : 500} aria-label="Customer's answer" className={`${FIELD} w-full`} />
                      <Button size="sm" disabled={busy || !answer.trim()} onClick={() => reply(current, answer.trim())}>Save</Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="border-l-4 border-accent pl-3">
                  <h2 className="font-bold text-text-primary">{top ? `Likely: ${top.cause}` : STATUS_META[current.status].label}</h2>
                  {current.factors.length > 0 && <p className={MUTED}>Why: {current.factors.map((f) => f.detail).join(' ')}</p>}
                </div>
              )}
              {open && !current.safety_hold && (
                <Button size="sm" variant="ghost" disabled={busy || !link} onClick={() => act(copyLink, 'Customer link copied.')}>Copy customer link</Button>
              )}
              <p className={MUTED}>Vireek can make mistakes. Check important items.</p>
            </>
          )}
        </Card>

        <Card className="min-w-0 space-y-3 p-5">
          <h2 className="text-base font-bold text-text-primary">Send a truck?</h2>
          <dl className="divide-y divide-border text-sm text-text-primary">
            {([
              ['Trip cost', isOwner && costCents != null ? <>{formatUsd(costCents)} <Estimated /></> : '—'],
              ['Chance to solve remotely', current?.probability != null ? <>{current.probability}% <Estimated /></> : '—'],
              ['Safety risk', !current ? '—' : safety === 'high' ? 'High: hazard reported' : safety === 'clear' ? 'No hazard reported so far' : 'Not assessed yet'],
            ] as [string, ReactNode][]).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 py-2"><dt className="font-semibold">{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
          <p className="text-sm text-text-secondary">{suggestion ? `Vireek suggests: ${suggestion === 'remote' ? 'Try remote first' : 'Send truck'}` : 'Vireek has no suggestion yet.'}</p>
          <label className={`block ${MUTED}`}>Reason (required)
            <select value={reason} onChange={(e) => setReason(e.target.value)} disabled={!open} className={`${FIELD} mt-1 w-full`}>
              <option value="">—</option>
              {Object.entries(REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy || !open || !link || !reason || safety !== 'clear'} onClick={() => current && decide(current, 'remote')}>Try remote first</Button>
            <Button size="sm" variant="secondary" disabled={busy || !open || !reason} onClick={() => current && decide(current, 'truck')}>Send truck</Button>
          </div>
          <p className={MUTED}>Safety always beats savings. Try remote stays locked until safety is checked and clear.</p>
          <h3 className="text-sm font-bold text-text-primary">Activity</h3>
          {log.length === 0 ? <p className={MUTED}>No decisions yet.</p> : (
            <ul className="space-y-1 text-xs text-text-primary">
              {log.map((d) => <li key={d.id}>{d.choice === 'remote' ? 'Try remote first' : 'Send truck'}: {REASONS[d.reason]} ({formatDateTime(d.created_at)})</li>)}
            </ul>
          )}
        </Card>
      </div>

      <Card className="min-w-0 space-y-3 p-5">
        <h2 className="text-base font-bold text-text-primary">Sessions</h2>
        {state === 'loading' ? (
          <div role="status" aria-label="Loading sessions" className="space-y-2">{[1, 2, 3].map((i) => <div key={i} className="h-4 animate-pulse rounded bg-bg-tertiary" />)}</div>
        ) : state === 'error' ? (
          <div role="alert" className="space-y-2 text-sm text-danger"><p>Sessions did not load. Your filters are kept.</p><Button size="sm" variant="secondary" onClick={() => void load()}>Retry</Button></div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-text-secondary">No sessions yet. Start the first one from a job.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search ID or customer" aria-label="Search ID or customer" className={FIELD} />
              {FILTERS.map(([k, v]) => <Button key={k} size="sm" variant={filter === k ? 'primary' : 'secondary'} aria-pressed={filter === k} onClick={() => { setFilter(k); setMore(25); }}>{v}</Button>)}
              <span role="status" className={MUTED}>{shown.length} results</span>
            </div>
            {shown.length === 0 ? <p className="text-sm text-text-secondary">No sessions match. Clear the filter to see all.</p> : (
              <div className="max-h-96 overflow-auto">
                <table className="w-full text-left text-sm text-text-primary">
                  <thead className="sticky top-0 bg-bg-secondary"><tr>{['ID', 'Customer', 'Outcome', 'Minutes', 'Flags'].map((h) => <th key={h} scope="col" className="p-2">{h}</th>)}</tr></thead>
                  <tbody>
                    {shown.slice(0, more).map((r) => (
                      <tr key={r.id} className={`border-t border-border ${r.id === currentId ? 'bg-bg-tertiary' : ''}`}>
                        <td className="p-2"><button type="button" onClick={() => setSelected(r.id)} className="focus-ring min-h-11 font-mono text-accent underline">{r.id.slice(0, 8)}</button></td>
                        <td className="p-2">{r.job?.customer_name ?? '—'}</td>
                        <td className="p-2">{OUTCOME[outcomeOf(r)]}</td>
                        <td className="p-2 tabular-nums">{minutesOf(r) ?? '—'}</td>
                        <td className="p-2">{r.reopened_at ? 'Came back' : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {shown.length > more && <Button size="sm" variant="secondary" onClick={() => setMore(more + 25)}>Show 25 more</Button>}
          </>
        )}
      </Card>
    </div>
  );
}
