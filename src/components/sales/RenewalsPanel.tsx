import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  daysLeftLabel,
  fetchOpenRenewalCycles,
  fetchRenewalKpis,
  formatRate,
  formatUsd,
  renewalRisk,
  type RenewalCycle,
  type RenewalKpis,
} from '@/lib/membershipRenewal';

export function RenewalsPanel() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ kpis: RenewalKpis; cycles: RenewalCycle[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setError(null);
    Promise.all([fetchRenewalKpis(90), fetchOpenRenewalCycles()])
      .then(([kpis, cycles]) => live && setData({ kpis, cycles }))
      .catch(() => live && setError('Could not load renewals.'));
    return () => {
      live = false;
    };
  }, [open]);

  const limit = Date.now() + 30 * 86400000;
  const due = data?.cycles.filter((c) => Date.parse(c.period_end) <= limit) ?? [];

  return (
    <section className="rounded-xl border border-border bg-bg-primary p-4 text-sm">
      <button type="button" aria-expanded={open} className="focus-ring rounded-xl border border-border px-3 py-1.5" onClick={() => setOpen(!open)}>
        Membership renewals
      </button>
      {open && error && <p role="alert" className="mt-3">{error}</p>}
      {open && !error && !data && <p role="status" className="mt-3">Loading…</p>}
      {open && !error && data && (
        <div className="mt-3">
          <p className="mb-3 text-text-secondary">
            {data.kpis.active_members} active members · renewal rate {formatRate(data.kpis.renewal_rate)} (last 90 days) · {formatUsd(data.kpis.at_risk_cents)} at risk
          </p>
          {!due.length && <p>No open renewals due in the next 30 days.</p>}
          <ul className="max-h-80 overflow-auto">
            {due.map((c) => {
              const risk = renewalRisk(c);
              return (
                <li key={c.id} className="flex flex-wrap justify-between gap-2 border-t border-border py-2">
                  <span>{c.memberships?.customer_name ?? '—'} · {c.membership_plans?.name ?? '—'}</span>
                  <span className="tabular-nums">{formatUsd(c.amount_cents)} · {daysLeftLabel(c.period_end)}</span>
                  <span className={`w-full text-xs ${risk.level === 'ok' ? 'text-text-secondary' : 'font-semibold'}`}>{risk.reason}</span>
                </li>
              );
            })}
          </ul>
          <Link to="/dashboard/memberships/renewals" className="mt-2 inline-block underline">Manage renewals</Link>
        </div>
      )}
    </section>
  );
}
