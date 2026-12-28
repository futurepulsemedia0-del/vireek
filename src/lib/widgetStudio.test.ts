import { describe, expect, it } from 'vitest';
import { countByChannel, daySlots, firstBookableDay, funnel, searchHistory, tabFromHash, type DayPolicy, type HistoryRow } from './widgetStudio';

const day = new Date(2027, 0, 4); // Monday, local time
const at = (h: number) => new Date(2027, 0, 4, h);
const policy: DayPolicy = {
  hours: { mon: { open: '09:00', close: '15:00' } }, holidays: [], durationMinutes: 60,
  leadTimeHours: 2, windowDays: 14, bufferBefore: 30, bufferAfter: 30,
};

describe('widget studio logic', () => {
  it('explains why each slot is hidden', () => {
    const slots = daySlots(policy, [{ start: at(12), durationMinutes: 60 }], day, at(8));
    expect(slots.map((s) => s.status)).toEqual(['notice', 'open', 'buffer', 'booked', 'buffer', 'open']);
  });
  it('returns nothing on closed days and holidays', () => {
    expect(daySlots(policy, [], new Date(2027, 0, 5), at(8))).toEqual([]);
    expect(daySlots({ ...policy, holidays: ['2027-01-04'] }, [], day, at(8))).toEqual([]);
  });
  it('skips to the next day with an open slot', () => {
    expect(firstBookableDay(policy, [], at(20))?.getDate()).toBe(11);
    expect(firstBookableDay({ ...policy, hours: {} }, [], at(8))).toBeNull();
  });
  it('keeps the funnel non-increasing', () => {
    expect(funnel(10, 20, 30).map((s) => s.value)).toEqual([10, 10, 10]);
    expect(funnel(0, 0, 0)[1].dropPercent).toBeNull();
    expect(funnel(100, 50, 5).map((s) => s.dropPercent)).toEqual([null, 50, 90]);
  });
  it('groups and searches history', () => {
    const rows = [
      { id: '1', customer_name: 'Ana', service_type: 'Repair', scheduled_datetime: null, job_status: 'scheduled', booking_channel: 'website' },
      { id: '2', customer_name: null, service_type: 'Install', scheduled_datetime: null, job_status: 'cancelled', booking_channel: null },
    ] as HistoryRow[];
    expect(countByChannel(rows)).toEqual([{ channel: 'website', count: 1 }, { channel: 'unknown', count: 1 }]);
    expect(searchHistory(rows, ' CANCEL ').map((r) => r.id)).toEqual(['2']);
  });
  it('falls back to the install tab', () => {
    expect(tabFromHash('#stats')).toBe('stats');
    expect(tabFromHash('#nope')).toBe('install');
  });
});
