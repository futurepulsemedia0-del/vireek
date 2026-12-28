/** Last 7 days against the average of the four 7-day windows before it (same weekday mix). */
export type AnomalyState = 'up' | 'down' | 'normal' | 'insufficient';
export interface Anomaly { current: number; baseline: number; pct: number | null; state: AnomalyState }

export const WEEK_MS = 7 * 86_400_000;

/** `weeks[0]` is the last 7 days, `weeks[1..4]` are older, newest first. */
export function evaluateAnomaly(weeks: readonly number[]): Anomaly {
  const current = weeks[0] ?? 0;
  const past = weeks.slice(1);
  const baseline = past.length ? past.reduce((a, b) => a + b, 0) / past.length : 0;
  // An empty oldest window usually means the account is too new to compare.
  if (past.length < 4 || past[past.length - 1] === 0 || baseline === 0) return { current, baseline, pct: null, state: 'insufficient' };
  const pct = Math.round(((current - baseline) / baseline) * 100);
  const notable = Math.abs(pct) >= 30 && Math.abs(current - baseline) >= 3;
  return { current, baseline, pct, state: notable ? (pct > 0 ? 'up' : 'down') : 'normal' };
}
