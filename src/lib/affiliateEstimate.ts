import { AFFILIATE_MAX_COMMISSION_PCT, AFFILIATE_MAX_MONTHS, commissionCents } from '@/lib/affiliateCommission';

export interface AffiliateEstimateInput {
  referrals: number;
  planUsd: number;
  ratePct: number;
  months: number;
}

const clamp = (n: number, min: number, max: number) => (Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min);

/** Illustrative only. Uses the same per-payment rounding and hard caps as real commissions. */
export function estimateAffiliateEarnings(input: AffiliateEstimateInput) {
  const referrals = Math.floor(clamp(input.referrals, 0, 1000));
  const months = Math.floor(clamp(input.months, 1, AFFILIATE_MAX_MONTHS));
  const ratePct = clamp(input.ratePct, 0, AFFILIATE_MAX_COMMISSION_PCT);
  const planCents = Math.round(clamp(input.planUsd, 0, 100_000) * 100);
  const monthlyCents = commissionCents(planCents, ratePct) * referrals;
  return { monthlyCents, totalCents: monthlyCents * months, months };
}
