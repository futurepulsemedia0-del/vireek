import { describe, expect, it } from 'vitest';
import { buildQueue, simulateYears, totalStats } from '@/lib/lifecycleQueue';
import type { CalendarRow, TouchSettings, TouchType } from '@/lib/lifecycle';

const row = (p: Partial<CalendarRow>): CalendarRow => ({
  touch_type: 'first_service_anniversary', customer_id: 'c', customer_name: 'A', equipment_id: null, equipment_label: null,
  occurrence_date: '2027-01-10', occurrence_year: 2027, years_count: 2, opted_in: true, email_consent: true, sms_consent: false, delivery: {}, ...p,
});
const settings = [{ touch_type: 'first_service_anniversary', lead_days: 3, send_hour: 9 }] as TouchSettings[];
const on = new Set<TouchType>(['first_service_anniversary']);
const now = { date: '2027-01-08', hour: 12, minute: 0 };
const statusOf = (r: CalendarRow, active = on) => buildQueue([r], settings, active, now)[0]?.status;

describe('buildQueue', () => {
  it('classifies each occurrence', () => {
    expect(statusOf(row({}))).toBe('due');
    expect(statusOf(row({ occurrence_date: '2027-02-10' }))).toBe('upcoming');
    expect(statusOf(row({ opted_in: false }))).toBe('needs_consent');
    expect(statusOf(row({ email_consent: false }))).toBe('needs_consent');
    expect(statusOf(row({}), new Set())).toBe('touch_off');
    expect(statusOf(row({ delivery: { email: { status: 'sent', reason: null } } }))).toBe('sent');
  });
  it('drops occurrences the sender considers too late', () => {
    expect(statusOf(row({ occurrence_date: '2026-10-01' }))).toBeUndefined();
  });
});

describe('simulateYears / totalStats', () => {
  it('counts only consented customers inside the range', () => {
    const rows = [row({}), row({ years_count: 9 }), row({ opted_in: false })];
    expect(simulateYears(rows, 'first_service_anniversary', 1, 5, 3)).toEqual({
      total: 2, reachable: 1, excludedByYears: 1, busiestDay: { date: '2027-01-07', count: 1 },
    });
  });
  it('has no redemption rate without offers', () => {
    expect(totalStats([]).redemptionRate).toBeNull();
  });
});
