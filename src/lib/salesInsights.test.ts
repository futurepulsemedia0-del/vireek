import { describe, expect, it } from 'vitest';
import { classifyLostReason, composeLostReason, countLossReasons, daysSince, equipmentAge } from './salesInsights';

const now = new Date('2026-12-26T12:00:00Z');

describe('salesInsights', () => {
  it('round-trips a chosen reason with a note', () => {
    expect(classifyLostReason(composeLostReason('financing', 'bank said no'))).toBe('financing');
  });
  it('keeps free text as other and empty as none', () => {
    expect(classifyLostReason('moving house')).toBe('other');
    expect(classifyLostReason(null)).toBe('none');
    expect(composeLostReason(null, '  ')).toBe('');
  });
  it('never exceeds the database limit', () => {
    expect(composeLostReason('wait', 'x'.repeat(900))).toHaveLength(500);
  });
  it('counts and sorts reasons', () => {
    const rows = [{ lost_reason: 'Wants to wait' }, { lost_reason: null }, { lost_reason: 'Wants to wait — later' }];
    expect(countLossReasons(rows)).toEqual([{ id: 'wait', count: 2 }, { id: 'none', count: 1 }]);
  });
  it('computes age and days without going negative', () => {
    expect(equipmentAge('2012-12-27', now)).toBe(13);
    expect(equipmentAge(null, now)).toBeNull();
    expect(daysSince('2026-12-12T12:00:00Z', now)).toBe(14);
    expect(daysSince('2027-01-01T00:00:00Z', now)).toBe(0);
  });
});
