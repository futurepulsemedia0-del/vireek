import { PRICING_PLANS } from '@/lib/pricing';
import { PLAN_LIMITS } from '@/lib/planLimits';
import { MIN_DAYS_FOR_PROJECTION, overageRateFor, parseLimit, planMonthlyPrice } from '@/lib/usageLimits';

/** Month-end minutes from the month-to-date pace, bracketed by the last-7-days pace. */
export function forecastMinutes(used: number, daysElapsed: number, daysLeft: number, daily: readonly number[]) {
  const avg = daysElapsed > 0 ? used / daysElapsed : 0;
  const recent = daily.slice(-7);
  const avg7 = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : avg;
  const project = (rate: number) => Math.round(used + rate * daysLeft);
  const enough = daysElapsed >= MIN_DAYS_FOR_PROJECTION;
  return {
    enough,
    mid: project(avg),
    low: project(Math.min(avg, avg7)),
    high: project(Math.max(avg, avg7)),
    /** What plan costs are computed on: no projection when there is too little data. */
    expected: enough ? project(avg) : Math.round(used),
  };
}

export function planOptions(expected: number, inUse: Record<string, { used: number | null } | undefined>) {
  return PRICING_PLANS.filter((p) => p.id !== 'enterprise').map((plan) => {
    const price = planMonthlyPrice(plan) ?? 0;
    const extra = Math.max(0, expected - (parseLimit(plan.minutes) ?? 0));
    const rate = overageRateFor(plan);
    const overLimit = (['seats', 'locations', 'phoneNumbers', 'smsPerMonth'] as const).some((k) => {
      const max = PLAN_LIMITS[plan.id][k];
      return max !== null && (inUse[k]?.used ?? 0) > max;
    });
    return { plan, price, total: price + extra * (rate ?? 0), fits: !overLimit && (extra === 0 || rate !== null) };
  });
}

export function cheapest(options: ReturnType<typeof planOptions>) {
  return options.filter((o) => o.fits).sort((a, b) => a.total - b.total)[0];
}
