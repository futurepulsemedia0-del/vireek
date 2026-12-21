import { describe, expect, it } from 'vitest';
import { createStarterConfig, defaultTarget, type RoutingContext, type SimulationInput } from '@/lib/callRouting';
import { diffRouting, hourlyRoutes } from '@/lib/callRoutingInsights';

const day = { open: '08:00', close: '18:00' };
const ctx: RoutingContext = {
  assistantName: 'Sarah',
  businessHours: { sun: day, mon: day, tue: day, wed: day, thu: day, fri: day, sat: day },
  holidays: [],
  members: [],
};
const input: SimulationInput = { at: { date: '2026-12-21', time: '10:00' }, language: '', departmentId: null, emergency: false, ringOutcome: 'answered' };

describe('callRoutingInsights', () => {
  it('marks open hours across the day', () => {
    const rows = hourlyRoutes(createStarterConfig('UTC'), ctx, input);
    expect(rows).toHaveLength(24);
    expect(rows.filter((r) => r.open).map((r) => r.hour)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
  });
  it('reports no differences for an identical flow', () => {
    const c = createStarterConfig('UTC');
    expect(diffRouting(c, c, ctx)).toEqual([]);
  });
  it('reports destination changes and removals', () => {
    const a = createStarterConfig('UTC');
    const [first, second] = a.rules;
    const b = { ...a, rules: [{ ...first, target: defaultTarget('voicemail') }, second] };
    const out = diffRouting(a, b, ctx);
    expect(out).toHaveLength(2);
    expect(out[0]).toContain('now goes to Voicemail');
    expect(out[1]).toContain('Removed');
  });
});
