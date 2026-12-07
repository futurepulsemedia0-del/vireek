import { describe, expect, it } from 'vitest';
import { buildForecast } from './salesPipeline';
import { STAFF_DEAL_LIMIT, ownerLabel, parseStaffPipeline } from './salesPipelineStaff';

const stage = (o: Record<string, unknown> = {}) => ({
  id: 's1', stage_key: 'qualified', label: 'Qualified', position: 10, win_probability_pct: 10, forecast_category: 'pipeline', match_names: ['qualified'], ...o,
});
const deal = (o: Record<string, unknown> = {}) => ({
  id: 'd1', title: 'Alpha', amount: 1000, currency: 'USD', status: 'open', stage: 'Qualified', close_date: '2026-06-30', discount_pct: 0,
  updated_at: '2026-05-01T10:00:00Z', source: 'inbound', owner_user_id: 'u1', owner_name: 'Mia', ...o,
});

describe('parseStaffPipeline', () => {
  it('returns an empty snapshot for anything that is not an object', () => {
    for (const raw of [null, undefined, 'x', 7, [], [1]]) {
      expect(parseStaffPipeline(raw)).toEqual({ accounts: [], account: null, stages: [], deals: [], truncated: false, dropped: 0 });
    }
  });

  it('parses a complete result', () => {
    const snap = parseStaffPipeline({ accounts: [{ id: 'a1', label: 'Vireek' }], account: 'a1', stages: [stage()], deals: [deal()] });
    expect(snap.account).toBe('a1');
    expect(snap.accounts).toEqual([{ id: 'a1', label: 'Vireek' }]);
    expect(snap.stages.length).toBe(1);
    expect(snap.deals[0]).toMatchObject({ title: 'Alpha', amount: 1000, source: 'inbound', owner_name: 'Mia', status: 'open' });
    expect(snap.dropped).toBe(0);
    expect(snap.truncated).toBe(false);
  });

  it('turns numeric strings into numbers and unknown sources into null', () => {
    const snap = parseStaffPipeline({ stages: [], deals: [deal({ amount: '2500.50', source: 'spam', discount_pct: '12.5' })] });
    expect(snap.deals[0].amount).toBe(2500.5);
    expect(snap.deals[0].source).toBe(null);
    expect(snap.deals[0].discount_pct).toBe(12.5);
  });

  it('counts rows it cannot read instead of silently dropping them', () => {
    const snap = parseStaffPipeline({
      accounts: [{ id: 'a1' }],
      stages: [stage({ forecast_category: 'nope' }), stage({ id: null }), stage()],
      deals: [deal({ status: 'maybe' }), deal({ title: '' }), 'junk', deal()],
    });
    expect(snap.stages.length).toBe(1);
    expect(snap.deals.length).toBe(1);
    expect(snap.dropped).toBe(6);
  });

  it('keeps null amounts and dates as null', () => {
    const snap = parseStaffPipeline({ stages: [], deals: [deal({ amount: null, close_date: null, owner_user_id: null, owner_name: null })] });
    expect(snap.deals[0]).toMatchObject({ amount: null, close_date: null, owner_user_id: null, owner_name: null });
  });

  it('truncates at the limit and flags it', () => {
    const many = Array.from({ length: STAFF_DEAL_LIMIT + 1 }, (_, i) => deal({ id: `d${i}`, title: `Deal ${i}` }));
    const snap = parseStaffPipeline({ stages: [], deals: many });
    expect(snap.deals.length).toBe(STAFF_DEAL_LIMIT);
    expect(snap.truncated).toBe(true);
  });
});

describe('ownerLabel', () => {
  it('prefers the name, falls back to a short id, and is null when unassigned', () => {
    expect(ownerLabel({ owner_user_id: 'abcdef123456', owner_name: 'Mia' })).toBe('Mia');
    expect(ownerLabel({ owner_user_id: 'abcdef123456', owner_name: null })).toBe('abcdef12');
    expect(ownerLabel({ owner_user_id: null, owner_name: null })).toBe(null);
  });
});

describe('weighted forecast on parsed staff data (hand-checked)', () => {
  it('weights each open deal by its stage probability and ignores closed deals', () => {
    const snap = parseStaffPipeline({
      stages: [stage(), stage({ id: 's2', stage_key: 'proposal', label: 'Proposal', position: 30, win_probability_pct: 50, forecast_category: 'best_case', match_names: [] })],
      deals: [
        deal({ id: 'a', amount: 1000, stage: 'Qualified' }),                       // 1000 * 10% = 100.00
        deal({ id: 'b', amount: 2000, stage: 'Proposal', close_date: '2026-07-15' }), // 2000 * 50% = 1000.00
        deal({ id: 'c', amount: 9999, stage: 'Proposal', status: 'won' }),         // closed: ignored
      ],
    });
    const f = buildForecast(snap.deals, snap.stages, { now: new Date('2026-06-01T00:00:00Z') });
    expect(f.open.count).toBe(2);
    expect(f.open.amountCents).toBe(300000);
    expect(f.open.weightedCents).toBe(110000);
    expect(f.byCategory.pipeline.weightedCents).toBe(10000);
    expect(f.byCategory.best_case.weightedCents).toBe(100000);
  });
});
