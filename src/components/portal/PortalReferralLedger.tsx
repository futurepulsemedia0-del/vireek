import { useEffect, useState } from 'react';
import {
  LEDGER_STATE_LABELS,
  PAYOUT_METHOD_LABELS,
  formatMoney,
  ledgerEntryReward,
  type CustomerReferralLedger,
} from '@/lib/referrals';
import { fetchCustomerReferralLedger } from '@/lib/referralsApi';

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Homeowner view of their referral rewards. Friends are masked by the database; hold reasons are never sent. */
export function PortalReferralLedger({ token }: { token: string }) {
  const [ledger, setLedger] = useState<CustomerReferralLedger | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    fetchCustomerReferralLedger(token)
      .then((l) => {
        if (cancelled) return;
        setLedger(l);
        setState('ready');
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (state === 'loading') return <p className="mt-5 text-xs text-text-secondary" role="status">Loading your rewards…</p>;
  if (state === 'error') return <p className="mt-5 text-xs text-danger" role="alert">We couldn’t load your rewards. Please try again later.</p>;
  if (!ledger || ledger.entries.length === 0) {
    return <p className="mt-5 text-sm text-text-secondary">No friends have signed up yet. Your rewards will show here.</p>;
  }

  return (
    <section aria-labelledby="portal-ref-ledger" className="mt-6 border-t border-border/60 pt-5">
      <h3 id="portal-ref-ledger" className="text-sm font-semibold text-text-primary">Your rewards</h3>
      <dl className="mt-3 grid grid-cols-3 gap-3 text-center">
        <div className="rounded-xl bg-bg-primary p-3">
          <dt className="text-xs text-text-secondary">Friends</dt>
          <dd className="mt-1 text-base font-semibold text-text-primary">{ledger.totals.friends}</dd>
        </div>
        <div className="rounded-xl bg-bg-primary p-3">
          <dt className="text-xs text-text-secondary">Earned, not yet paid</dt>
          <dd className="mt-1 text-base font-semibold text-text-primary">{formatMoney(ledger.totals.pending)}</dd>
        </div>
        <div className="rounded-xl bg-bg-primary p-3">
          <dt className="text-xs text-text-secondary">Paid</dt>
          <dd className="mt-1 text-base font-semibold text-text-primary">{formatMoney(ledger.totals.paid)}</dd>
        </div>
      </dl>
      <ul className="mt-4 divide-y divide-border/60">
        {ledger.entries.map((e) => (
          <li key={e.id} className="flex items-start justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm text-text-primary">{e.friend}</p>
              <p className="text-xs text-text-secondary">
                {LEDGER_STATE_LABELS[e.state]}
                {e.date ? ` · ${formatDate(e.date)}` : ''}
                {e.state === 'paid' && e.method ? ` · ${PAYOUT_METHOD_LABELS[e.method]}` : ''}
              </p>
            </div>
            <p className="shrink-0 text-sm font-medium text-text-primary">{e.state === 'signed_up' || e.state === 'declined' ? '' : ledgerEntryReward(e)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
