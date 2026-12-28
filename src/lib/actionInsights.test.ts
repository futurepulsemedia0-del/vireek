import { describe, expect, it } from 'vitest';
import { findInsights } from './actionInsights';

const now = Date.parse('2026-12-28T12:00:00Z');
const job = (status: string) => ({ invoice_status: status, scheduled_datetime: '2026-10-01T12:00:00Z' });

describe('findInsights', () => {
  it('stays quiet on a small sample', () => {
    expect(findInsights([job('sent')] as never, [], 'UTC', now).some((f) => f.open)).toBe(false);
  });
  it('decides the weekend in the business time zone', () => {
    // Saturday 02:00 UTC is still Friday evening in Chicago.
    const call = (at: string, outcome: string) => ({ call_datetime: at, booking_outcome: outcome });
    const calls = [...Array(10).fill(call('2026-12-19T02:00:00Z', 'booked')), ...Array(10).fill(call('2026-12-19T18:00:00Z', 'not_booked'))];
    expect(findInsights([], calls as never, 'America/Chicago', now)[1]).toMatchObject({ value: 1, sample: 10 });
    expect(findInsights([], calls as never, 'UTC', now)[1].sample).toBe(0);
  });
  it('flags old unpaid invoices', () => {
    const jobs = [...Array(8).fill(job('paid')), ...Array(2).fill(job('sent'))];
    expect(findInsights(jobs as never, [], 'UTC', now)[0]).toMatchObject({ value: 0.2, open: true });
  });
});
