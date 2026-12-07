import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Circle, Layers, Loader2 } from 'lucide-react';
import { PartnerPortalLayout } from '@/components/partner-portal/PartnerPortalLayout';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { useSEO } from '@/lib/seo';
import {
  NO_TIER_SCOPE,
  REQUEST_STATUS_LABEL,
  TIER_REASON_MAX,
  canRequestTier,
  describeCheck,
  reasonProblem,
  requirementsSummary,
  type MyTier,
  type TierEvaluation,
} from '@/lib/partnerTiers';
import { cancelTierChange, fetchMyTier, requestTierChange } from '@/lib/partnerTiersApi';

function SEO() {
  useSEO({
    title: 'Partner tier — Vireek Partner Portal',
    description: 'Your Vireek partner tier, what each tier requires, and your tier change requests.',
    canonical: 'https://vireek.com/partner-portal/tier',
  });
  return null;
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');
const tierLabel = (slug: string, my: MyTier) => my.available.find((a) => a.tier === slug)?.label ?? (my.current?.slug === slug ? my.current.label : slug);

export function PartnerPortalTierPage() {
  const { toast } = useToast();
  const [my, setMy] = useState<MyTier | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    try {
      setError(null);
      setMy(await fetchMyTier());
    } catch (e) {
      setError(errMsg(e));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const submit = async (e: TierEvaluation) => {
    const problem = reasonProblem(reason);
    if (problem) { toast(problem, 'error'); return; }
    setBusy(true);
    try {
      await requestTierChange(e.tier, reason.trim());
      toast('Request sent. Our team will review it.', 'success');
      setOpen(null);
      setReason('');
      await load();
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (id: string) => {
    setBusy(true);
    try {
      await cancelTierChange(id);
      toast('Request cancelled.', 'success');
      await load();
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <PartnerPortalLayout>
        <SEO />
        <EmptyState variant="load-failed" title="Could not load your tier" description={error} onRetry={() => void load()} />
      </PartnerPortalLayout>
    );
  }
  if (!my) {
    return (
      <PartnerPortalLayout>
        <SEO />
        <div className="flex justify-center py-24" role="status" aria-label="Loading">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-accent" />
        </div>
      </PartnerPortalLayout>
    );
  }
  if (!my.hasScope || my === NO_TIER_SCOPE) {
    return (
      <PartnerPortalLayout>
        <SEO />
        <EmptyState variant="no-permission" title="Tiers open once you are approved" description="Your application is still under review, so there is no tier to show yet." />
      </PartnerPortalLayout>
    );
  }

  const m = my.metrics;
  return (
    <PartnerPortalLayout>
      <SEO />
      <div className="flex items-center gap-2">
        <Layers size={22} className="text-accent" aria-hidden="true" />
        <h1 className="text-2xl font-bold tracking-tight text-text-primary">Partner tier</h1>
      </div>

      <Card className="mt-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-text-secondary">Your current tier</p>
        <p className="mt-1 text-xl font-bold text-text-primary">{my.current?.label ?? '—'}</p>
        {!my.current?.configured && (
          <p className="mt-1 text-sm text-text-secondary">Tier requirements have not been published yet.</p>
        )}
        {m && (
          <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div><dt className="text-xs text-text-secondary">Active referrals</dt><dd className="text-lg font-semibold text-text-primary">{m.activeReferrals}</dd></div>
            {m.activeMrrCents !== null && (
              <div><dt className="text-xs text-text-secondary">Active recurring revenue</dt><dd className="text-lg font-semibold text-text-primary">${(m.activeMrrCents / 100).toLocaleString('en-US')}</dd></div>
            )}
            <div><dt className="text-xs text-text-secondary">Days as an approved partner</dt><dd className="text-lg font-semibold text-text-primary">{m.tenureDays}</dd></div>
            <div><dt className="text-xs text-text-secondary">Certified</dt><dd className="text-lg font-semibold text-text-primary">{m.certified ? 'Yes' : 'Not yet'}</dd></div>
          </dl>
        )}
        <p className="mt-4 text-xs text-text-secondary">
          Your commission terms come from your partner agreement. Changing tier does not change them on its own.
        </p>
      </Card>

      {my.pending && (
        <Card className="mt-6 border-accent/30 bg-accent/5">
          <p className="text-sm font-semibold text-text-primary">
            Request to move to {tierLabel(my.pending.toTier, my)} — {REQUEST_STATUS_LABEL.pending.toLowerCase()}
          </p>
          {my.pending.reason && <p className="mt-1 text-sm text-text-secondary">{my.pending.reason}</p>}
          {my.isOwner && my.pending.initiatedBy === 'partner' && (
            <div className="mt-3">
              <Button size="sm" variant="secondary" loading={busy} onClick={() => void cancel(my.pending!.id)}>Cancel request</Button>
            </div>
          )}
        </Card>
      )}

      <h2 className="mt-8 text-lg font-semibold text-text-primary">Other tiers</h2>
      {my.available.length === 0 ? (
        <Card className="mt-3"><p className="text-sm text-text-secondary">No other tiers are open for requests right now.</p></Card>
      ) : (
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          {my.available.map((e) => (
            <Card key={e.tier}>
              <p className="text-base font-semibold text-text-primary">{e.label}</p>
              <p className="mt-1 text-sm text-text-secondary">{requirementsSummary(e)}</p>
              {e.checks.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {e.checks.map((c) => (
                    <li key={c.key} className="flex items-start gap-2 text-sm text-text-secondary">
                      {c.met
                        ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" aria-label="Met" />
                        : <Circle size={16} className="mt-0.5 shrink-0 text-text-tertiary" aria-label="Not met" />}
                      <span>{describeCheck(c)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {my.isOwner && (
                open === e.tier ? (
                  <div className="mt-4">
                    <label htmlFor={`why-${e.tier}`} className="text-xs font-medium text-text-secondary">Why now? (shown to our team)</label>
                    <textarea
                      id={`why-${e.tier}`}
                      value={reason}
                      onChange={(ev) => setReason(ev.target.value)}
                      maxLength={TIER_REASON_MAX}
                      rows={3}
                      className="focus-ring mt-1 w-full rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary"
                    />
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" loading={busy} onClick={() => void submit(e)}>Send request</Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setOpen(null); setReason(''); }}>Close</Button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!canRequestTier(my, e)}
                      disabledReason={
                        my.pending ? 'You already have a request waiting for review.'
                          : !e.configured ? 'Requirements for this tier are not published yet.'
                          : 'You do not meet every requirement yet.'
                      }
                      onClick={() => setOpen(e.tier)}
                    >
                      Request this tier
                    </Button>
                  </div>
                )
              )}
            </Card>
          ))}
        </div>
      )}

      <h2 className="mt-8 text-lg font-semibold text-text-primary">History</h2>
      {my.history.length === 0 ? (
        <Card className="mt-3"><p className="text-sm text-text-secondary">No tier changes yet.</p></Card>
      ) : (
        <Card className="mt-3 p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-bg-tertiary/50 text-xs font-semibold uppercase tracking-wide text-text-secondary">
                <tr><th className="px-5 py-3">Date</th><th className="px-5 py-3">Change</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Note</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {my.history.map((h) => (
                  <tr key={h.id}>
                    <td className="px-5 py-3 text-text-secondary">{new Date(h.createdAt).toLocaleDateString()}</td>
                    <td className="px-5 py-3 text-text-primary">{tierLabel(h.fromTier, my)} → {tierLabel(h.toTier, my)}</td>
                    <td className="px-5 py-3 text-text-secondary">{REQUEST_STATUS_LABEL[h.status]}</td>
                    <td className="px-5 py-3 text-text-secondary">{h.decisionReason ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {busy && <Loader2 className="sr-only animate-spin" aria-hidden="true" />}
    </PartnerPortalLayout>
  );
}
