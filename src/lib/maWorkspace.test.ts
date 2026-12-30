import { describe, expect, it } from 'vitest';
import en from '@/locales/maWorkspace/en.json';
import fa from '@/locales/maWorkspace/fa.json';
import { DD_CATEGORIES, DD_TEMPLATE, ddSummary, riskScore, toCents, valuation, type DdItem } from './maWorkspace';

const items: DdItem[] = DD_CATEGORIES.flatMap((category) =>
  Array.from({ length: DD_TEMPLATE[category] }, (_, i) => ({ category, itemNo: i + 1, status: 'open' as const })));
const keys = (o: object, p = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`]));

describe('maWorkspace', () => {
  it('scores risk from progress, red flags and missing data', () => {
    expect(riskScore(items, [])).toBe(80);
    const done = items.map((i) => ({ ...i, status: 'done' as const }));
    expect(riskScore(done, [])).toBe(0);
    expect(riskScore(done, [{ id: '1', body: 'x', resolved: false }, { id: '2', body: 'y', resolved: true }])).toBe(8);
    expect(ddSummary([{ category: 'cmp', itemNo: 1, status: 'missing' }]).missing).toEqual(['cmp']);
  });
  it('values a target with a ±15% range', () => {
    expect(valuation(40_000_000, 4, 0, 200_000_000)).toEqual({ low: 136_000_000, base: 160_000_000, high: 184_000_000, revenueMultiple: 0.8 });
    expect(valuation(0, 4, 0, null).revenueMultiple).toBeNull();
  });
  it('parses money safely', () => {
    expect(toCents('$1,200.50')).toBe(120_050);
    expect(toCents('-300')).toBe(-30_000);
    expect(toCents('')).toBeNull();
    expect(toCents('12abc')).toBeUndefined();
  });
  it('has a label for every checklist item in both languages', () => {
    expect(keys(fa).sort()).toEqual(keys(en).sort());
    for (const c of DD_CATEGORIES) expect(Object.keys(en.item[c])).toHaveLength(DD_TEMPLATE[c]);
  });
});
