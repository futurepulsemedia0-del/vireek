import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { delayedBalances } from '@/lib/cashScenario';
import { supabase, type CashFlowSnapshot } from '@/lib/supabase';

const money = (n: number) => n.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/** What-if view over the latest forecast. Nothing is saved. */
export function CashDelayScenario({ userId }: { userId: string }) {
  const [snapshot, setSnapshot] = useState<CashFlowSnapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [delay, setDelay] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void supabase
      .from('cash_flow_snapshots')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        setFailed(Boolean(error));
        setSnapshot((data as CashFlowSnapshot | null) ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (failed) return <p role="alert" className="mb-6 text-sm text-danger">Could not load the forecast for the late-payment test.</p>;
  if (!snapshot || snapshot.weeks.length === 0) return null;

  const balances = delayedBalances(Number(snapshot.starting_balance), snapshot.weeks, delay);
  const firstDeficit = balances.findIndex((b) => b < 0);
  const peak = Math.max(1, ...balances.map(Math.abs));

  return (
    <Card padding="md" interactive={false} className="mb-6">
      <h2 className="text-sm font-semibold text-text-primary">What if customers pay late?</h2>
      <label className="mt-2 block text-xs text-text-secondary">
        Receipts arrive {delay} {delay === 1 ? 'week' : 'weeks'} late
        <input type="range" min={0} max={4} value={delay} onChange={(e) => setDelay(Number(e.target.value))} className="focus-ring mt-1 block w-full max-w-xs" />
      </label>
      <p role="status" className={`mt-2 text-sm font-semibold ${firstDeficit === -1 ? 'text-success' : 'text-danger'}`}>
        {firstDeficit === -1 ? 'No week goes negative.' : `Week ${firstDeficit + 1} goes negative: ${money(balances[firstDeficit])}.`}
      </p>
      <div className="mt-3 flex h-24 items-end gap-1" dir="ltr" aria-hidden="true">
        {balances.map((b, i) => (
          <div key={i} title={`Week ${i + 1}: ${money(b)}`} className={`flex-1 rounded-chip ${b < 0 ? 'bg-danger' : 'bg-success'}`} style={{ height: `${Math.max(4, (Math.abs(b) / peak) * 100)}%` }} />
        ))}
      </div>
      <details className="mt-2 text-xs text-text-secondary">
        <summary className="focus-ring cursor-pointer">Weekly balances</summary>
        <ul className="mt-1 grid grid-cols-2 gap-x-4 sm:grid-cols-4">
          {balances.map((b, i) => (
            <li key={i}>Week {i + 1}: {money(b)}</li>
          ))}
        </ul>
      </details>
      <p className="mt-2 text-xs text-text-secondary">Confirmed receipts only, from the latest forecast. Costs stay on their original dates.</p>
    </Card>
  );
}
