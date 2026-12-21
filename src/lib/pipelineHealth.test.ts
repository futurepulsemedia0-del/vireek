import { describe, expect, it } from 'vitest';
import { pipelineHealth } from '@/lib/pipelineHealth';
import type { PipelineDeal } from '@/lib/salesPipeline';

const deal = (id: string, status: PipelineDeal['status'], updated_at: string): PipelineDeal => ({
  id, title: id, status, updated_at, amount: null, currency: null, stage: null, close_date: null, discount_pct: 0,
});
const now = new Date('2026-12-21T00:00:00Z');

describe('pipelineHealth', () => {
  it('computes win rate from closed deals only', () => {
    const r = pipelineHealth([deal('a', 'won', '2026-12-01'), deal('b', 'lost', '2026-12-01'), deal('c', 'open', '2026-12-20')], now);
    expect(r.winRatePct).toBe(50);
    expect(r.stale).toEqual([]);
  });
  it('has no win rate before anything closes', () => {
    expect(pipelineHealth([], now).winRatePct).toBeNull();
  });
  it('lists open deals idle for 14 days or more, oldest first', () => {
    const r = pipelineHealth([deal('x', 'open', '2026-12-07T00:00:00Z'), deal('y', 'open', '2026-11-01'), deal('z', 'open', '2026-12-08T00:00:00Z')], now);
    expect(r.stale.map((d) => d.id)).toEqual(['y', 'x']);
  });
});
