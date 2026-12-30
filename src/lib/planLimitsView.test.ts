import { describe, expect, it } from 'vitest';
import { cheapest, forecastMinutes, planOptions } from './planLimitsView';

describe('forecastMinutes', () => {
  it('projects the month-to-date pace and brackets it with the last 7 days', () => {
    const f = forecastMinutes(100, 10, 20, [0, 0, 0, 20, 20, 20, 20, 20, 0, 0]);
    expect(f.mid).toBe(300);
    expect(f.low).toBeLessThanOrEqual(f.mid);
    expect(f.high).toBeGreaterThanOrEqual(f.mid);
  });
  it('does not project from too little data', () => {
    expect(forecastMinutes(50, 1, 29, [50]).expected).toBe(50);
  });
});

describe('planOptions', () => {
  it('marks a plan without metered overage as too small once minutes run out', () => {
    const free = planOptions(100_000, {}).find((o) => o.plan.id === 'free');
    expect(free?.fits).toBe(false);
  });
  it('rejects plans with fewer seats than are in use', () => {
    const starter = planOptions(0, { seats: { used: 4 } }).find((o) => o.plan.id === 'starter');
    expect(starter?.fits).toBe(false);
  });
  it('picks the lowest total among plans that fit', () => {
    const options = planOptions(1500, {});
    const best = cheapest(options);
    expect(options.filter((o) => o.fits).every((o) => o.total >= best.total)).toBe(true);
  });
});
