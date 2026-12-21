import { describe, expect, it } from 'vitest';
import { delayedBalances } from '@/lib/cashScenario';
import type { CashFlowWeekBucket } from '@/lib/supabase';

const week = (committed_inflow: number, fixed_outflow: number): CashFlowWeekBucket => ({
  week_index: 0, week_start: '', week_end: '', committed_inflow, pipeline_inflow: 0, fixed_outflow,
  variable_outflow: 0, net_committed: 0, projected_balance_committed: 0, projected_balance_optimistic: 0,
});
const weeks = [week(100, 80), week(100, 80), week(100, 80)];

describe('delayedBalances', () => {
  it('matches the forecast with no delay', () => {
    expect(delayedBalances(10, weeks, 0)).toEqual([30, 50, 70]);
  });
  it('shifts receipts but not costs', () => {
    expect(delayedBalances(10, weeks, 1)).toEqual([-70, -50, -30]);
  });
});
