import type { CashFlowWeekBucket } from '@/lib/supabase';

/**
 * Committed balance per week if every committed receipt arrives `delayWeeks` late.
 * Costs stay on their original dates: the work is still done and bills are still due.
 */
export function delayedBalances(startingBalance: number, weeks: readonly CashFlowWeekBucket[], delayWeeks: number): number[] {
  const delay = Math.max(0, Math.floor(delayWeeks));
  let cents = Math.round(startingBalance * 100);
  return weeks.map((w, i) => {
    const inflow = i >= delay ? weeks[i - delay].committed_inflow : 0;
    cents += Math.round(inflow * 100) - Math.round(w.fixed_outflow * 100) - Math.round(w.variable_outflow * 100);
    return cents / 100;
  });
}
