import { describe, expect, it } from 'vitest';
import { costPerHireCents, parseAmountCents } from '@/lib/workforceCost';

describe('hiring cost', () => {
  it('parses money without float drift and rejects junk', () => {
    expect(parseAmountCents('19.99')).toBe(1999);
    for (const bad of ['', '0', '-5', '1,000', '1e3', 'abc', '1.999']) expect(parseAmountCents(bad)).toBeNull();
  });
  it('has no cost per hire without hires or costs', () => {
    expect(costPerHireCents(30000, 3)).toBe(10000);
    expect(costPerHireCents(30000, 0)).toBeNull();
    expect(costPerHireCents(0, 2)).toBeNull();
  });
});
