import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '@/components/brand/Logo';
import { ModuleArt } from '@/components/home/ModuleArt';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { formatCents } from '@/lib/revenueRecovery';

const PAGE = 1000;

/** Sum of revenue marked recovered in the last 7 days. null = nothing recorded yet. */
async function fetchWonBack(): Promise<number | null> {
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  let total = 0;
  let count = 0;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('revenue_recovery_events')
      .select('id, recovered_amount_cents')
      .eq('status', 'recovered')
      .gte('resolved_at', since)
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const row of data ?? []) total += row.recovered_amount_cents ?? 0;
    count += data?.length ?? 0;
    if (!data || data.length < PAGE) break;
  }
  return count ? total : null;
}

type State = { status: 'loading' | 'error' } | { status: 'ready'; cents: number | null };

export function WonBackCard() {
  const userId = useAuth().user?.id;
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    fetchWonBack().then(
      (cents) => live && setState({ status: 'ready', cents }),
      () => live && setState({ status: 'error' }),
    );
    return () => {
      live = false;
    };
  }, [userId]);

  const value = state.status === 'ready' && state.cents !== null ? formatCents(state.cents) : '—';
  const note =
    state.status === 'error'
      ? 'Could not load this figure. Refresh to try again.'
      : state.status === 'ready' && state.cents === null
        ? 'Your recovered revenue will appear here once there is real activity.'
        : null;

  return (
    <section
      aria-labelledby="won-back-title"
      className="mx-auto w-full max-w-md rounded-3xl border border-border p-6 sm:p-8"
      style={{ background: 'rgb(var(--bg-primary))', color: 'rgb(var(--text-primary))' }}
    >
      <Logo />
      <ModuleArt className="mt-6" />
      <h2 id="won-back-title" className="mt-8 font-sans text-3xl font-semibold leading-tight tracking-tight">
        Never lose a job to a missed call.
      </h2>
      <div className="mt-6 flex items-center justify-between gap-4 border-y py-4" style={{ borderColor: 'currentColor' }}>
        <span className="text-sm">Won back this week</span>
        <span className="text-4xl font-semibold tabular-nums" dir="ltr" aria-busy={state.status === 'loading'}>
          {value}
        </span>
      </div>
      {note && <p className="mt-2 text-sm text-text-secondary">{note}</p>}
      <Link
        to="/dashboard/recovery"
        className="focus-ring mt-6 flex min-h-[56px] items-center justify-center font-semibold"
        style={{ background: 'rgb(var(--accent-text))', color: 'rgb(var(--bg-primary))' }}
      >
        See what you’re missing
      </Link>
    </section>
  );
}
