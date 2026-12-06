import { describe, expect, it } from 'vitest';
import { PILOT_END_REMINDER_DAYS, daysBetween, pilotEndReminder, pilotsNeedingAttention, utcDate } from './pilotEndReminder';

const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
const open = (planned_end_on: string | null, status = 'active') => ({ status, planned_end_on });

describe('daysBetween', () => {
  it('counts whole UTC calendar days', () => {
    expect(daysBetween('2027-06-01', '2027-06-01')).toBe(0);
    expect(daysBetween('2027-06-01', '2027-06-15')).toBe(14);
    expect(daysBetween('2027-06-15', '2027-06-01')).toBe(-14);
  });
  it('crosses month, year and leap-day boundaries', () => {
    expect(daysBetween('2027-12-31', '2028-01-01')).toBe(1);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2); // 2028 is a leap year
    expect(daysBetween('2027-02-28', '2027-03-01')).toBe(1);
  });
  it('is not affected by daylight-saving changes', () => {
    expect(daysBetween('2027-03-13', '2027-03-15')).toBe(2);
    expect(daysBetween('2027-10-30', '2027-11-02')).toBe(3);
  });
  it('rejects anything that is not a real calendar date', () => {
    expect(daysBetween('2027-02-30', '2027-03-01')).toBeNull();
    expect(daysBetween('2027-13-01', '2027-03-01')).toBeNull();
    expect(daysBetween('2027-6-1', '2027-06-02')).toBeNull();
    expect(daysBetween('', '2027-06-02')).toBeNull();
    expect(daysBetween('2027-06-01T00:00:00Z', '2027-06-02')).toBeNull();
  });
});

describe('utcDate', () => {
  it('uses the UTC day, not the local day', () => {
    expect(utcDate(new Date('2027-06-01T23:59:59Z'))).toBe('2027-06-01');
    expect(utcDate(new Date('2027-06-02T00:00:00Z'))).toBe('2027-06-02');
  });
});

describe('pilotEndReminder', () => {
  const now = at('2027-06-10');

  it('never reminds for closed pilots, even with a past date', () => {
    for (const status of ['completed', 'churned']) {
      expect(pilotEndReminder(open('2027-06-01', status), now)).toEqual({ state: 'closed', days: null, label: null });
    }
  });
  it('has nothing to say without a planned end', () => {
    expect(pilotEndReminder(open(null), now)).toEqual({ state: 'none', days: null, label: null });
    expect(pilotEndReminder(open(null, 'onboarding'), now).state).toBe('none');
  });
  it('ignores an unreadable date instead of guessing', () => {
    expect(pilotEndReminder(open('not-a-date'), now).state).toBe('none');
  });
  it('flags overdue pilots with the day count', () => {
    expect(pilotEndReminder(open('2027-06-09'), now)).toEqual({ state: 'overdue', days: -1, label: 'Planned end passed 1 day ago' });
    expect(pilotEndReminder(open('2027-06-01'), now)).toEqual({ state: 'overdue', days: -9, label: 'Planned end passed 9 days ago' });
  });
  it('flags the end day itself', () => {
    expect(pilotEndReminder(open('2027-06-10'), now)).toEqual({ state: 'ends_today', days: 0, label: 'Planned end is today' });
  });
  it('uses an inclusive window boundary', () => {
    const edge = pilotEndReminder(open('2027-06-24'), now); // exactly 14 days ahead
    expect(edge).toEqual({ state: 'due_soon', days: 14, label: 'Ends in 14 days' });
    expect(pilotEndReminder(open('2027-06-25'), now)).toEqual({ state: 'upcoming', days: 15, label: null });
    expect(pilotEndReminder(open('2027-06-11'), now).label).toBe('Ends in 1 day');
  });
  it('honours a custom window', () => {
    expect(pilotEndReminder(open('2027-06-15'), now, 3).state).toBe('upcoming');
    expect(pilotEndReminder(open('2027-06-13'), now, 3).state).toBe('due_soon');
  });
  it('switches on the UTC midnight, not the local one', () => {
    const p = open('2027-06-10');
    expect(pilotEndReminder(p, new Date('2027-06-10T23:59:59Z')).state).toBe('ends_today');
    expect(pilotEndReminder(p, new Date('2027-06-11T00:00:00Z')).state).toBe('overdue');
  });
  it('defaults the window to the exported constant', () => {
    expect(PILOT_END_REMINDER_DAYS).toBe(14);
  });
});

describe('pilotsNeedingAttention', () => {
  const now = at('2027-06-10');
  const list = [
    { id: 'a', company_name: 'Zed Plumbing', status: 'active', planned_end_on: '2027-06-12' },
    { id: 'b', company_name: 'Acme HVAC', status: 'active', planned_end_on: '2027-06-01' },
    { id: 'c', company_name: 'Beta', status: 'completed', planned_end_on: '2027-06-01' },
    { id: 'd', company_name: 'Gamma', status: 'onboarding', planned_end_on: '2027-09-01' },
    { id: 'e', company_name: 'Delta', status: 'active', planned_end_on: null },
    { id: 'f', company_name: 'Alpha', status: 'active', planned_end_on: '2027-06-12' },
    { id: 'g', company_name: 'Today Co', status: 'onboarding', planned_end_on: '2027-06-10' },
  ];
  it('keeps only open pilots that are overdue, ending today or due soon', () => {
    expect(pilotsNeedingAttention(list, now).map((x) => x.pilot.id)).toEqual(['b', 'g', 'f', 'a']);
  });
  it('orders overdue first, then today, then soonest, ties by name', () => {
    const ids = pilotsNeedingAttention(list, now).map((x) => x.reminder.state);
    expect(ids).toEqual(['overdue', 'ends_today', 'due_soon', 'due_soon']);
  });
  it('does not mutate its input', () => {
    const copy = JSON.stringify(list);
    pilotsNeedingAttention(list, now);
    expect(JSON.stringify(list)).toBe(copy);
  });
  it('returns an empty list when nothing needs attention', () => {
    expect(pilotsNeedingAttention([], now)).toEqual([]);
  });
});
