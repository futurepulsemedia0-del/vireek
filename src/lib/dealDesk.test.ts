import { describe, expect, it } from 'vitest';
import { ddProgress, parseMoney, riskScore, valuation, type DdItem } from './dealDesk';

const item = (o: Partial<DdItem>): DdItem => ({ id: 'i', deal_id: 'd', category: 'fin', template_key: null, title: 't', status: 'open', red_flag: false, ...o });

describe('dealDesk', () => {
  it('computes progress and risk', () => {
    const items = [item({ status: 'done' }), item({ red_flag: true }), item({ category: 'cmp', status: 'missing' }), item({ status: 'done' })];
    expect(ddProgress(items)).toEqual({ done: 2, total: 4, pct: 50 });
    expect(riskScore(items)).toBe(52);
    expect(riskScore([])).toBeNull();
    expect(riskScore(Array.from({ length: 9 }, () => item({ red_flag: true })))).toBe(100);
  });
  it('values a deal as a ±15% range', () => {
    expect(valuation(40_000_000, 4, -3_000_000, 200_000_000)).toEqual({ low: 133_450_000, base: 157_000_000, high: 180_550_000, revenueMultiple: 0.785 });
    expect(valuation(0, 4, 0, null)).toBeNull();
  });
  it('parses money in both digit systems', () => {
    expect(parseMoney('$1,250.5')).toBe(125_050);
    expect(parseMoney('۱۲۰۰')).toBe(120_000);
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('12abc')).toBeUndefined();
  });
});
