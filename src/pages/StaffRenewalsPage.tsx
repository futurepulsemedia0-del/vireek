/**
 * Staff view — /staff/renewals (wrapped in <StaffRoute>). Platform staff only.
 * Upcoming renewals of Vireek's own subscriptions at 30 / 60 / 90 / 120 days, with a risk flag from the
 * call-usage trend, scheduled cancellation and payment state. Rules: src/lib/renewalForecast.ts.
 * Playbook: docs/customer-success/renewal-playbook.md.
 */
import { useMemo, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { ErrorState, Pill, SelectField, Stat, formatDate, useLoader, type Tone } from '@/components/vehicles/shared';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { fetchRenewalRows } from '@/lib/renewalForecastApi';
import {
  BUCKET_LABEL, RENEWAL_HORIZONS, USAGE_LABEL, buildForecast,
  type BucketSummary, type ForecastRow, type MoneyByCurrency, type RiskLevel,
} from '@/lib/renewalForecast';

const RISK_TONE: Record<RiskLevel, Tone> = { high: 'danger', medium: 'warning', unknown: 'neutral', low: 'success' };
const RISK_LABEL: Record<RiskLevel, string> = { high: 'High risk', medium: 'Medium risk', unknown: 'Risk unknown', low: 'Low risk' };

function money(cents: number, currency: string): string {
  const amount = cents / 100;
  if (currency === 'unknown') return `${amount.toFixed(2)} (currency unknown)`;
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency.toUpperCase() }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency.toUpperCase()}`;
  }
}

/** One line per currency; currencies are never added together. */
function moneyLines(m: MoneyByCurrency): string {
  const keys = Object.keys(m).sort();
  return keys.length === 0 ? '—' : keys.map((k) => money(m[k], k)).join(' · ');
}

const utcDay = (iso: string | null): string | null => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

function daysText(r: ForecastRow): string {
  if (r.daysUntil === null) return 'date unknown';
  if (r.daysUntil < 0) return `${-r.daysUntil} day${r.daysUntil === -1 ? '' : 's'} ago`;
  if (r.daysUntil === 0) return 'today';
  return `in ${r.daysUntil} day${r.daysUntil === 1 ? '' : 's'}`;
}

function BucketTable({ b }: { b: BucketSummary }) {
  return (
    <section aria-labelledby={`bucket-${b.bucket}`} className="rounded-2xl border border-border bg-bg-secondary p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`bucket-${b.bucket}`} className="text-base font-semibold text-text-primary">{BUCKET_LABEL[b.bucket]}</h2>
        <p className="text-xs text-text-secondary">
          {b.count} subscription{b.count === 1 ? '' : 's'} · MRR {moneyLines(b.mrrByCurrency)}
          {b.highRiskCount > 0 ? ` · high risk ${b.highRiskCount} (${moneyLines(b.highRiskMrrByCurrency)})` : ''}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <caption className="sr-only">{BUCKET_LABEL[b.bucket]}</caption>
          <thead>
            <tr className="border-b border-border text-xs text-text-secondary">
              <th scope="col" className="py-2 pr-3 font-medium">Account</th>
              <th scope="col" className="py-2 pr-3 font-medium">Plan</th>
              <th scope="col" className="py-2 pr-3 font-medium">Renews</th>
              <th scope="col" className="py-2 pr-3 font-medium">MRR</th>
              <th scope="col" className="py-2 pr-3 font-medium">Call usage</th>
              <th scope="col" className="py-2 font-medium">Risk</th>
            </tr>
          </thead>
          <tbody>
            {b.rows.map((r) => (
              <tr key={r.stripeSubscriptionId} className="border-b border-border/60 align-top last:border-0">
                <td className="py-2 pr-3">
                  <p className="break-words font-medium text-text-primary">{r.companyName ?? r.email ?? r.accountId}</p>
                  {r.companyName && r.email && <p className="break-all text-xs text-text-secondary">{r.email}</p>}
                </td>
                <td className="py-2 pr-3 text-text-secondary">{r.plan ?? '—'}{r.billingInterval ? ` · ${r.billingInterval === 'year' ? 'annual' : 'monthly'}` : ''}</td>
                <td className="py-2 pr-3">
                  <p className="text-text-primary">{formatDate(utcDay(r.currentPeriodEnd))}</p>
                  <p className="text-xs text-text-secondary">{daysText(r)}</p>
                </td>
                <td className="py-2 pr-3 text-text-primary">{r.currency ? money(r.mrrCents, r.currency) : money(r.mrrCents, 'unknown')}</td>
                <td className="py-2 pr-3">
                  <p className="text-text-primary">{USAGE_LABEL[r.risk.usage]}</p>
                  <p className="text-xs text-text-secondary">{r.calls30d} calls vs {r.callsPrev30d} before</p>
                </td>
                <td className="py-2">
                  <Pill tone={RISK_TONE[r.risk.level]}>{RISK_LABEL[r.risk.level]}</Pill>
                  {r.risk.reasons.length > 0 && (
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-text-secondary">
                      {r.risk.reasons.map((x) => <li key={x}>{x}</li>)}
                    </ul>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function StaffRenewalsPage() {
  const loader = useLoader(fetchRenewalRows, 'renewals');
  const [intervals, setIntervals] = useState<'year' | 'all'>('year');

  // `now` is fixed per data load so every bucket on screen uses the same day.
  const forecast = useMemo(
    () => (loader.data ? buildForecast(loader.data, new Date(), { intervals }) : null),
    [loader.data, intervals],
  );
  const byBucket = (k: string) => forecast?.find((b) => b.bucket === k);
  const shown = forecast?.filter((b) => b.count > 0) ?? [];

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6" aria-busy={loader.loading}>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <CalendarClock className="text-accent" size={22} aria-hidden="true" />
            <h1 className="text-2xl font-semibold text-text-primary">Renewal forecast</h1>
          </div>
          <p className="mt-1 max-w-2xl text-sm text-text-secondary">
            Platform staff only. Vireek’s own subscriptions, from the last Stripe subscription event received for each. Risk uses call usage, scheduled cancellation and payment state. See docs/customer-success/renewal-playbook.md.
          </p>
        </div>
        <div className="w-56">
          <SelectField label="Plans" value={intervals} onChange={(e) => setIntervals(e.target.value as 'year' | 'all')}>
            <option value="year">Annual plans</option>
            <option value="all">All plans (monthly too)</option>
          </SelectField>
        </div>
      </header>

      {loader.loading && !loader.data ? (
        <SkeletonCardList count={3} rows={3} />
      ) : loader.error && !loader.data ? (
        <ErrorState message={loader.error} onRetry={loader.reload} />
      ) : forecast && (
        <>
          {loader.error && <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">Couldn’t refresh: {loader.error}</p>}

          <section aria-label="Renewals by horizon" className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {RENEWAL_HORIZONS.map((h) => {
              const b = byBucket(String(h));
              return (
                <Stat
                  key={h}
                  label={BUCKET_LABEL[String(h) as '30']}
                  value={b?.count ?? 0}
                  tone={b && b.highRiskCount > 0 ? 'warning' : 'neutral'}
                  hint={`MRR ${moneyLines(b?.mrrByCurrency ?? {})}${b && b.highRiskCount > 0 ? ` · ${b.highRiskCount} high risk` : ''}`}
                />
              );
            })}
          </section>

          {byBucket('past') && byBucket('past')!.count > 0 && (
            <p role="status" className="rounded-xl border border-warning/30 bg-warning-subtle px-4 py-3 text-sm text-text-primary">
              {byBucket('past')!.count} subscription{byBucket('past')!.count === 1 ? ' has' : 's have'} a stored renewal date in the past. Either the renewal already happened and Vireek has not received the update event, or payment is overdue. Verify in Stripe before acting.
            </p>
          )}

          {shown.length === 0 ? (
            <EmptyState icon={CalendarClock} title="No renewals to show" description={intervals === 'year' ? 'No annual subscriptions found. Switch to all plans to include monthly ones.' : 'No active subscriptions found in the billing ledger.'} />
          ) : (
            <div className="space-y-4">{shown.map((b) => <BucketTable key={b.bucket} b={b} />)}</div>
          )}

          <p className="text-xs text-text-secondary">
            Trialing, canceled and incomplete subscriptions are not listed. MRR is the monthly-equivalent amount Vireek recorded, per currency; it is not the invoice amount.
          </p>
        </>
      )}
    </main>
  );
}
