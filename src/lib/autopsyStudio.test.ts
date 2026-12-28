import { describe, expect, it } from 'vitest';
import { buildHypotheses, buildWaterfall, estimateRecoverable } from './autopsyStudio';
import type { JobAutopsyCase } from '@/lib/jobAutopsy';

const job = (reviewed: boolean, pct: number) =>
  ({ report: { reviewed, estimated_recoverable_cents: 1000, root_causes: [{ category: 'missing_part', pct, evidence: '' }] } }) as unknown as JobAutopsyCase;

describe('autopsyStudio', () => {
  it('needs three reviewed cases for a probable cause', () => {
    expect(buildHypotheses([job(true, 60), job(true, 60), job(false, 60)])[0].status).toBe('related');
    expect(buildHypotheses([job(true, 60), job(true, 60), job(true, 60)])[0].status).toBe('probable');
  });
  it('keeps waterfall steps equal to the total change', () => {
    const w = buildWaterfall([
      { root_cause: 'unknown', count: 2, totalCents: 0, needsReviewCount: 0, prior30Cents: 500, last30Cents: 200 },
      { root_cause: 'slow_response', count: 1, totalCents: 0, needsReviewCount: 0, prior30Cents: 0, last30Cents: 400 },
    ]);
    expect(w.steps.reduce((a, s) => a + s.delta, 0)).toBe(w.curr - w.prev);
  });
  it('clamps effectiveness', () => {
    expect(estimateRecoverable([job(true, 1)], 150)).toBe(1000);
    expect(estimateRecoverable([job(true, 1)], -5)).toBe(0);
  });
  it('handles no data', () => {
    expect(buildHypotheses([])).toEqual([]);
    expect(buildWaterfall([]).steps).toEqual([]);
  });
});
