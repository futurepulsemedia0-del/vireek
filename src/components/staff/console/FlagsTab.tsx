import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { listFlags, updateFlag } from '@/lib/featureFlagsApi';
import { describeFlag, type FeatureFlag } from '@/lib/featureFlags';
import { canDecide, describeRequest, type FlagImpact } from '@/lib/releaseSafety';
import {
  decideRequest, listChangeRequests, listKillSwitches, previewFlagImpact,
  requestFlagChange, requestKillSwitchResume, setKillSwitch,
} from '@/lib/releaseSafetyApi';
import { Loaded, useLoad } from './useLoad';
import { useConsoleStrings } from './strings';

type Target = { enabled: boolean; rollout_pct: number };
type Pending =
  | { type: 'flag'; flag: FeatureFlag; next: Target; impact: FlagImpact }
  | { type: 'stop' | 'resume'; key: string };

const MIN_REASON = 10;
const loadSafety = async () => {
  const [switches, requests] = await Promise.all([listKillSwitches(), listChangeRequests()]);
  return { switches, requests: requests.filter((r) => r.status === 'pending' && r.kind !== 'app_policy') };
};

export function FlagsTab() {
  const s = useConsoleStrings();
  const { user } = useAuth();
  const flags = useLoad(listFlags);
  const safety = useLoad(loadSafety);
  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [undo, setUndo] = useState<{ flag: FeatureFlag; previous: Target; reason: string } | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
    try {
      await work();
      setPending(null);
      setReason('');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : s.error);
    } finally {
      setBusy(false);
      void flags.reload();
      void safety.reload();
    }
  };

  /** Applies directly; the database refuses risky increases, which then go to two-person approval. */
  const change = async (flag: FeatureFlag, next: Target, why: string): Promise<boolean> => {
    try {
      await updateFlag(flag.id, next);
      setMessage(s.applied);
      return true;
    } catch (e) {
      if (!(e instanceof Error && e.message.includes('second approver'))) throw e;
      await requestFlagChange(flag.key, next.enabled, next.rollout_pct, why);
      setMessage(s.requested);
      return false;
    }
  };

  const preview = async (flag: FeatureFlag) => {
    setBusy(true);
    setMessage('');
    setReason('');
    try {
      const next = { enabled: !flag.enabled, rollout_pct: flag.rollout_pct };
      setPending({ type: 'flag', flag, next, impact: await previewFlagImpact(flag.key, next.enabled, next.rollout_pct) });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : s.error);
    } finally {
      setBusy(false);
    }
  };

  const confirm = () =>
    run(async () => {
      if (!pending) return;
      const why = reason.trim();
      setUndo(null);
      if (pending.type === 'flag') {
        const previous = { enabled: pending.flag.enabled, rollout_pct: pending.flag.rollout_pct };
        if (await change(pending.flag, pending.next, why)) setUndo({ flag: pending.flag, previous, reason: why });
        return;
      }
      if (pending.type === 'stop') await setKillSwitch(pending.key, null, true, why);
      else await requestKillSwitchResume(pending.key, why);
      setMessage(s.done);
    });

  return (
    <div className="space-y-5">
      <p role="status" className="text-sm empty:hidden">{message}</p>
      {undo && (
        <Button type="button" size="xs" variant="secondary" disabled={busy} onClick={() => void run(async () => { await change(undo.flag, undo.previous, `Undo: ${undo.reason}`.slice(0, 500)); setUndo(null); })}>
          {s.undo}: <bdi>{undo.flag.key}</bdi>
        </Button>
      )}
      <Loaded result={flags}>
        {(list) =>
          list.length === 0 ? <p className="text-sm text-text-secondary">{s.noFlags}</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-text-secondary">
                  <tr><th scope="col" className="p-2 text-start">{s.flag}</th><th scope="col" className="p-2 text-start">{s.state}</th><th scope="col" className="p-2 text-start">{s.reach}</th><td /></tr>
                </thead>
                <tbody>
                  {list.map((f) => (
                    <tr key={f.id} className="border-t border-border">
                      <th scope="row" className="p-2 text-start font-mono font-medium" dir="ltr">{f.key}</th>
                      <td className="p-2">{describeFlag(f).label}</td>
                      <td className="p-2 tabular-nums">{f.reach_tenants}/{f.total_tenants}</td>
                      <td className="p-2 text-end">
                        <Button type="button" size="xs" variant="secondary" disabled={busy} onClick={() => void preview(f)}>{f.enabled ? s.disable : s.enable}</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </Loaded>
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">{s.kill}</h3>
        <Loaded result={safety}>
          {({ switches, requests }) => (
            <>
              <ul className="divide-y divide-border text-sm">
                {switches.map((k) => (
                  <li key={k.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>{k.label} · <span className={k.stopped ? 'font-semibold text-danger' : 'text-text-secondary'}>{k.stopped ? s.stopped : s.running}</span></span>
                    {k.pending_resume ? <span className="text-xs text-text-secondary">{s.pending}</span> : (
                      <Button type="button" size="xs" variant={k.stopped ? 'secondary' : 'danger'} disabled={busy} onClick={() => { setReason(''); setPending({ type: k.stopped ? 'resume' : 'stop', key: k.key }); }}>
                        {k.stopped ? s.resume : s.stop}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              {requests.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-control border border-border p-2 text-sm">
                  <span className="min-w-0 flex-1"><bdi>{describeRequest(r)}</bdi> · <bdi>{r.reason}</bdi></span>
                  {canDecide(r, user?.id) ? (
                    <>
                      <Button type="button" size="xs" disabled={busy} onClick={() => void run(async () => { await decideRequest(r.kind, r.id, true); setMessage(s.done); })}>{s.approve}</Button>
                      <Button type="button" size="xs" variant="secondary" disabled={busy} onClick={() => void run(async () => { await decideRequest(r.kind, r.id, false); setMessage(s.done); })}>{s.reject}</Button>
                    </>
                  ) : <span className="text-xs text-text-secondary">{s.pending}</span>}
                </div>
              ))}
            </>
          )}
        </Loaded>
      </section>
      {pending && (
        <div className="space-y-2 rounded-control border border-border bg-bg-tertiary p-3 text-sm">
          <h3 className="font-semibold">{pending.type === 'flag' ? s.impact : pending.type === 'stop' ? s.stop : s.resume} · <bdi>{pending.type === 'flag' ? pending.flag.key : pending.key}</bdi></h3>
          {pending.type === 'flag' && (
            <p>{s.impactLine.replace('{a}', String(pending.impact.current_tenants)).replace('{b}', String(pending.impact.next_tenants)).replace('{c}', String(pending.impact.newly_exposed)).replace('{d}', String(pending.impact.total_tenants))}</p>
          )}
          <label className="block">
            <span className="text-xs text-text-secondary">{s.reason}</span>
            <textarea autoFocus maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className="focus-ring mt-1 w-full rounded-control border border-border bg-bg-primary p-2" />
          </label>
          <div className="flex gap-2">
            <Button type="button" size="sm" loading={busy} disabled={reason.trim().length < MIN_REASON} onClick={() => void confirm()}>{s.apply}</Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => setPending(null)}>{s.cancel}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
