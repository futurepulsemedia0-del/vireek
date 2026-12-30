import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { translate } from '@/lib/planLimitsStrings';
import { cheapest, forecastMinutes, planOptions } from '@/lib/planLimitsView';
import { Lock } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { OverageCapCard } from '@/components/usage/OverageCapCard';
import { Skeleton } from '@/components/Skeleton';
import { useFocusTrap, useEscapeToClose } from '@/lib/a11y/focusTrap';
import { supabase } from '@/lib/supabase';
import { usePlanEntitlements } from '@/hooks/usePlanEntitlements';
import { FEATURE_KEYS, FEATURE_MIN_PLAN, PLAN_LABELS, featureLabel, type FeatureKey } from '@/lib/planLimits';
import {
  findPlan, formatUsd, getBillingPeriod, getUsageSnapshot, overageRateFor, MIN_DAYS_FOR_PROJECTION,
} from '@/lib/usageLimits';

const TABS = ['features', 'usage', 'plans', 'trial'] as const;
type Tab = (typeof TABS)[number];
const TAB_LABELS: Record<Tab, string> = { features: 'Locked features', usage: 'Usage', plans: 'Plans', trial: 'Trial' };
const LIMIT_LABELS: Record<string, string> = {
  seats: 'Team seats', locations: 'Locations', phoneNumbers: 'Phone numbers', concurrentCalls: 'Concurrent calls', smsPerMonth: 'Texts this month',
};
const PLANS_ROUTE = '/dashboard/billing/plans';

/** Calls since the 1st of this month, summed to minutes per day. null = still loading. */
function useDailyMinutes(userId: string | undefined, daysElapsed: number) {
  const [daily, setDaily] = useState<number[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const now = new Date();
    void (async () => {
      const days = Array<number>(daysElapsed).fill(0);
      // Page through results: the API caps one response at 1000 rows.
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from('calls')
          .select('call_datetime,duration_seconds')
          .gte('call_datetime', new Date(now.getFullYear(), now.getMonth(), 1).toISOString())
          .order('call_datetime')
          .range(from, from + 999);
        if (cancelled) return;
        if (error || !data) return setFailed(true);
        for (const c of data) {
          const i = new Date(c.call_datetime).getDate() - 1;
          if (i >= 0 && i < daysElapsed) days[i] += (c.duration_seconds ?? 0) / 60;
        }
        if (data.length < 1000) break;
      }
      setDaily(days);
    })();
    return () => { cancelled = true; };
  }, [userId, daysElapsed]);
  return { daily, failed };
}

function useT() {
  const { i18n } = useTranslation();
  return (text: string, vars?: Record<string, string | number>) => translate(i18n.language, text, vars);
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const t = useT();
  const pct = limit === null ? 0 : limit > 0 ? (used / limit) * 100 : used > 0 ? 100 : 0;
  const tone = pct >= 90 ? 'bg-danger' : pct >= 70 ? 'bg-warning' : 'bg-accent';
  return (
    <div>
      <div className="mb-1 flex justify-between gap-3 text-sm">
        <span className="font-medium text-text-primary">{label}</span>
        <span className="tabular-nums text-text-secondary">
          {Math.round(used).toLocaleString('en-US')} / {limit === null ? t('Unlimited') : limit.toLocaleString('en-US')}
          {limit !== null && ` (${Math.round(pct)}%)`}
        </span>
      </div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(pct))} className="h-2 overflow-hidden rounded-full bg-bg-primary">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
    </div>
  );
}

function LockedDialog({ feature, isOwner, onClose }: { feature: FeatureKey; isOwner: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const t = useT();
  const ref = useFocusTrap(true);
  useEscapeToClose(true, onClose);
  const plan = PLAN_LABELS[FEATURE_MIN_PLAN[feature]];
  const ask = async () => {
    try {
      await navigator.clipboard.writeText(t('Hi, I need {feature}. It is included in the {plan} plan. Could you upgrade our account?', { feature: featureLabel(feature), plan }));
      toast(t('Message copied. Send it to your account owner.'), 'success');
    } catch {
      toast(t('Could not copy. Please ask your account owner directly.'), 'error');
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="locked-title" className="w-full max-w-md rounded-2xl border border-border bg-bg-secondary p-6">
        <h2 id="locked-title" className="text-lg font-bold text-text-primary">{featureLabel(feature)}</h2>
        <p className="mt-2 text-sm text-text-secondary">{t('This feature is available on the {plan} plan and above.', { plan })}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t('Not now')}</Button>
          {isOwner
            ? <Button onClick={() => navigate(PLANS_ROUTE)}>{t('Upgrade to {plan}', { plan })}</Button>
            : <Button onClick={ask}>{t('Ask the owner')}</Button>}
        </div>
      </div>
    </div>
  );
}

export function PlanLimitsPage() {
  const navigate = useNavigate();
  const t = useT();
  const { user, profile, isOwner, permissions, profileLoading } = useAuth();
  const state = usePlanEntitlements();
  const [tab, setTab] = useState<Tab>('features');
  const [locked, setLocked] = useState<FeatureKey | null>(null);
  const [now] = useState(() => new Date());
  const period = getBillingPeriod(now);
  const { daily, failed } = useDailyMinutes(user?.id, period.daysElapsed);

  const snap = getUsageSnapshot({
    minutesUsed: profile?.minutes_used_this_month,
    minutesIncluded: profile?.minutes_included,
    bonusMinutes: profile?.bonus_minutes,
  });
  const current = findPlan(profile?.plan);
  const limits = state.status === 'ready' ? state.plan.limits : {};

  const forecast = forecastMinutes(snap.used, period.daysElapsed, period.daysLeft, daily ?? []);
  const options = planOptions(forecast.expected, limits);
  const best = state.status === 'ready' ? cheapest(options) : undefined;

  const lockedList = state.status === 'ready' ? FEATURE_KEYS.filter((k) => state.plan.features[k] === false) : [];
  const trialEnd = profile?.trial_ends_at ? new Date(profile.trial_ends_at) : null;
  const trialDaysLeft = trialEnd ? Math.max(0, Math.ceil((trialEnd.getTime() - now.getTime()) / 86_400_000)) : 0;
  const peak = Math.max(1, ...(daily ?? []));

  let body;
  if (profileLoading || state.status === 'loading') {
    body = <Skeleton className="h-64 w-full" />;
  } else if (!isOwner && !permissions.can_view_billing && tab !== 'features') {
    body = <Card><p className="text-sm text-text-secondary">{t('Ask your account owner for the “View billing” permission.')}</p></Card>;
  } else if (state.status === 'error') {
    body = <Card><p role="alert" className="text-sm text-danger">{t('Could not load your plan. Refresh to try again.')}</p></Card>;
  } else if (tab === 'features') {
    body = (
      <Card>
        <h2 className="text-base font-semibold text-text-primary">{t('Features not in your plan')}</h2>
        <p className="mt-1 text-sm text-text-secondary">{t('Your open work keeps working. Select a feature to see which plan includes it.')}</p>
        {lockedList.length === 0 ? (
          <p className="mt-4 text-sm text-text-primary">{t('Every feature is included in your plan.')}</p>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            {lockedList.map((k) => (
              <button key={k} type="button" onClick={() => setLocked(k)} className="focus-ring flex min-h-[44px] items-center gap-2 rounded-lg border border-dashed border-border bg-bg-primary px-3 text-sm font-medium text-text-primary">
                <Lock size={14} aria-hidden="true" /> {featureLabel(k)} · {PLAN_LABELS[FEATURE_MIN_PLAN[k]]}
              </button>
            ))}
          </div>
        )}
      </Card>
    );
  } else if (tab === 'usage') {
    body = (
      <div className="grid gap-4 lg:grid-cols-2">
        <OverageCapCard rate={overageRateFor(current)} />
        <Card>
          <div className="space-y-4">
            <Meter label={t('Call minutes')} used={snap.used} limit={snap.unlimited ? null : snap.capacity} />
            {Object.entries(LIMIT_LABELS).map(([k, label]) =>
              limits[k] && limits[k].used !== null ? <Meter key={k} label={t(label)} used={limits[k].used ?? 0} limit={limits[k].limit} /> : null,
            )}
          </div>
        </Card>
        <Card>
          <h2 className="text-base font-semibold text-text-primary">{t('Minutes forecast')}</h2>
          <p className="mt-1 text-sm text-text-secondary">
            {forecast.enough
              ? t('About {mid} by month end (range {low}–{high}). Estimated from your daily pace.', { mid: forecast.mid, low: forecast.low, high: forecast.high })
              : t('A forecast appears after {n} days of data.', { n: MIN_DAYS_FOR_PROJECTION })}
          </p>
          {failed ? (
            <p role="alert" className="mt-4 text-sm text-danger">{t('Could not load daily calls.')}</p>
          ) : !daily ? (
            <Skeleton className="mt-4 h-32 w-full" />
          ) : (
            <div role="img" aria-label={`${t('Daily call minutes this month')}: ${Math.round(peak)}`} className="mt-4 flex h-32 items-end gap-0.5">
              {daily.map((m, i) => <div key={i} title={`Day ${i + 1}: ${Math.round(m)} min`} className="flex-1 rounded-t bg-accent" style={{ height: `${(m / peak) * 100}%` }} />)}
            </div>
          )}
        </Card>
      </div>
    );
  } else if (tab === 'plans') {
    body = (
      <>
        {best && (
          <p role="status" className="mb-4 rounded-2xl border border-accent/30 bg-accent/10 p-4 text-sm text-text-primary">
            {t('For your expected usage, {plan} costs the least: {total} this month, before tax.', { plan: best.plan.name, total: formatUsd(best.total) })}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {options.map((o) => (
            <Card key={o.plan.id}>
              <h2 className="text-base font-semibold text-text-primary">{o.plan.name}{o.plan.id === current?.id && ` ${t('(current)')}`}</h2>
              <p className="mt-1 text-2xl font-bold tabular-nums text-text-primary">{formatUsd(o.price)}<span className="text-sm font-normal text-text-secondary">{t('/mo')}</span></p>
              <ul className="mt-3 space-y-1 text-sm text-text-secondary">
                <li>{o.plan.minutes}</li><li>{o.plan.seats}</li><li>{o.plan.locations}</li>
              </ul>
              <p className={`mt-3 text-sm font-medium ${o.fits ? 'text-text-primary' : 'text-warning'}`}>
                {o.fits ? t('Forecast total {total}', { total: formatUsd(o.total) }) : t('Too small for your usage')}
              </p>
            </Card>
          ))}
        </div>
        {isOwner && <Button className="mt-4" onClick={() => navigate(PLANS_ROUTE)}>{t('Review plan change')}</Button>}
      </>
    );
  } else {
    body = (
      <Card>
        {profile?.trial_state === 'trialing' && trialEnd ? (
          <>
            <h2 className="text-base font-semibold text-text-primary">{t('{n} days left in your trial', { n: trialDaysLeft })}</h2>
            <p className="mt-1 text-sm text-text-secondary">{t('Ends {date}.', { date: trialEnd.toLocaleDateString(undefined, { dateStyle: 'long' }) })}</p>
          </>
        ) : (
          <p className="text-sm text-text-secondary">{t(profile?.trial_state === 'ended' ? 'Your trial has ended.' : 'You do not have an active trial.')}</p>
        )}
        {isOwner && <Button className="mt-4" onClick={() => navigate(PLANS_ROUTE)}>{t('See plans')}</Button>}
      </Card>
    );
  }

  return (
    <DashboardLayout activeLabel="Plan Limits">
      <h1 className="text-2xl font-bold tracking-tight text-text-primary md:text-3xl">{t('Plan limits & upgrade')}</h1>
      <p className="mt-1 text-sm text-text-secondary">{t('Your plan: {plan}', { plan: current?.name ?? 'Free' })}</p>
      <nav aria-label={t('Plan sections')} className="my-5 flex flex-wrap gap-1">
        {TABS.map((id) => (
          <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}
            className={`focus-ring min-h-[44px] rounded-lg px-3 text-sm font-medium ${tab === id ? 'border border-accent/30 bg-accent/10 text-accent' : 'text-text-secondary'}`}>
            {t(TAB_LABELS[id])}
          </button>
        ))}
      </nav>
      {body}
      {locked && <LockedDialog feature={locked} isOwner={isOwner} onClose={() => setLocked(null)} />}
    </DashboardLayout>
  );
}
