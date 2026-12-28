import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';

interface Check {
  id: string;
  margin_pct: number | null;
  margin_floor_pct: number;
  verdict: 'within_floor' | 'blocked' | 'overridden';
  created_at: string;
  quotes: { customer_name: string } | null;
}

const VERDICT = { within_floor: 'Within floor', blocked: 'Blocked', overridden: 'Overridden' } as const;

export function MarginRulesPanel({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ floor: number | null; checks: Check[] } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setFailed(false);
    void Promise.all([
      supabase.from('business_profile').select('margin_floor_pct').eq('user_id', userId).maybeSingle(),
      supabase
        .from('margin_guardrail_checks')
        .select('id, margin_pct, margin_floor_pct, verdict, created_at, quotes:quote_id (customer_name)')
        .order('created_at', { ascending: false })
        .limit(10),
    ]).then(([profile, checks]) => {
      if (!live) return;
      if (profile.error || checks.error) setFailed(true);
      else setData({ floor: profile.data?.margin_floor_pct ?? null, checks: (checks.data ?? []) as unknown as Check[] });
    });
    return () => {
      live = false;
    };
  }, [open, userId]);

  return (
    <section className="rounded-xl border border-border bg-bg-primary p-4 text-sm">
      <button type="button" aria-expanded={open} className="focus-ring rounded-xl border border-border px-3 py-1.5" onClick={() => setOpen(!open)}>
        Margin rules
      </button>
      {open && failed && <p role="alert" className="mt-3">Could not load margin rules.</p>}
      {open && !failed && !data && <p role="status" className="mt-3">Loading…</p>}
      {open && !failed && data && (
        <div className="mt-3">
          <p className="mb-2 font-semibold">Margin floor: {data.floor === null ? 'not set' : `${data.floor}%`}</p>
          {!data.checks.length && <p>No margin checks yet.</p>}
          <ul>
            {data.checks.map((c) => (
              <li key={c.id} className="flex flex-wrap justify-between gap-2 border-t border-border py-2">
                <span>{c.quotes?.customer_name ?? '—'} · {new Date(c.created_at).toLocaleDateString()}</span>
                <span className="tabular-nums">{c.margin_pct ?? '—'}% of {c.margin_floor_pct}% · {VERDICT[c.verdict]}</span>
              </li>
            ))}
          </ul>
          <Link to="/dashboard/margin-guardrails" className="mt-2 inline-block underline">Change rules</Link>
        </div>
      )}
    </section>
  );
}
