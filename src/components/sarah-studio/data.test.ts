import { describe, expect, it } from 'vitest';
import { ADRS, BUNDLE_BUDGETS, DURATIONS, contrastRatio, contrastReport, maskPhone, parseAdr, runChecks, wilson } from './data';

describe('sarah studio data', () => {
  it('reads real sources', () => {
    expect(DURATIONS.map((d) => d.ms)).toEqual([120, 180, 280]);
    expect(BUNDLE_BUDGETS).toHaveLength(4);
    expect(ADRS.length).toBeGreaterThan(0);
  });
  it('computes contrast', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
    expect(contrastReport().every((r) => Number.isFinite(r.ratio))).toBe(true);
  });
  it('rejects impossible proportions', () => {
    expect(wilson(5, 0)).toBeNull();
    expect(wilson(6, 5)).toBeNull();
    const [low, high] = wilson(5, 10)!;
    expect(low).toBeLessThan(0.5);
    expect(high).toBeGreaterThan(0.5);
  });
  it('masks phone numbers', () => {
    expect(maskPhone('512 555 0142')).toBe('••• ••• •142');
    expect(maskPhone('1234')).toBe('••••');
  });
  it('parses decision records and fails a check honestly', () => {
    expect(parseAdr('x.md', '# T\n\n- **Status:** Accepted\n').status).toBe('Accepted');
    expect(parseAdr('y.md', '---\nstatus: proposed\n---\n# T\n').status).toBe('proposed');
    expect(ADRS.every((a) => a.status)).toBe(true);
    expect(runChecks({ enKeys: ['a'], faKeys: [], smallText: 0 }).find((c) => c.id === 'i18n')!.pass).toBe(false);
  });
});
