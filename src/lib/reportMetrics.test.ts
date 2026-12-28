import { describe, expect, it } from 'vitest';
import { METRICS, waterfallSteps } from './reportMetrics';

const value = (id: string, jobs: object[] = [], calls: object[] = []) =>
  METRICS.find((m) => m.id === id)!.value({ jobs, calls } as never);

describe('reportMetrics', () => {
  it('returns null instead of dividing by zero', () => {
    for (const id of ['avgTicket', 'reworkRate', 'bookingRate', 'emergencyShare']) expect(value(id)).toBeNull();
  });
  it('computes money and booking metrics', () => {
    const jobs = [{ invoice_amount: 100, invoice_status: 'paid' }, { invoice_amount: '300' }, { invoice_amount: null }];
    expect(value('revenue', jobs)).toBe(400);
    expect(value('collected', jobs)).toBe(100);
    expect(value('avgTicket', jobs)).toBe(200);
    expect(value('bookingRate', [], [{ booking_outcome: 'booked' }, { booking_outcome: 'not_booked' }, { booking_outcome: 'not_applicable' }])).toBe(0.5);
  });
  it('waterfall ends at revenue minus costs, including losses', () => {
    const steps = waterfallSteps(100, [{ key: 'labor', cents: 150 }, { key: 'other', cents: 0 }]);
    expect(steps.map((s) => s.key)).toEqual(['revenue', 'labor', 'profit']);
    expect(steps.at(-1)!.to).toBe(-50);
  });
});
