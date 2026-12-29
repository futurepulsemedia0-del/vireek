import { describe, expect, it } from 'vitest';
import { rankLocations, wilson, type CompareInput } from './franchiseNetwork';

const NOW = Date.parse('2026-12-27T00:00:00Z');
const row = (id: string, booked: number, decided: number, extra: Partial<CompareInput> = {}): CompareInput => ({
  location_id: id, label: id, joined_at: '2026-01-01T00:00:00Z', calls: 200, answered: 180, booked, decided, ...extra,
});

describe('franchiseNetwork model', () => {
  it('handles an empty sample', () => {
    expect(wilson(0, 0)).toEqual([0, 0]);
    expect(rankLocations([], NOW)).toEqual({ rows: [], networkRate: null });
    expect(rankLocations([row('a', 0, 0, { calls: 0, answered: 0 })], NOW).rows[0]).toMatchObject({ rank: null, rate: null, answerRate: null });
  });
  it('ranks the weakest first and shrinks toward the network rate', () => {
    const { rows, networkRate } = rankLocations([row('good', 60, 100), row('weak', 20, 100), row('tiny', 0, 2)], NOW);
    expect(rows[0]).toMatchObject({ location_id: 'weak', rank: 1 });
    const tiny = rows.find((r) => r.location_id === 'tiny')!;
    expect(tiny.rate!).toBeGreaterThan(0);
    expect(tiny.rate!).toBeLessThan(networkRate!);
  });
  it('does not rank a ramping location or let it move the network rate', () => {
    const { rows, networkRate } = rankLocations([row('old', 50, 100), row('new', 1, 100, { joined_at: '2026-12-20T00:00:00Z' })], NOW);
    expect(networkRate).toBe(0.5);
    expect(rows.find((r) => r.location_id === 'new')).toMatchObject({ rank: null, ramping: true });
  });
});
