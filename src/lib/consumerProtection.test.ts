import { describe, expect, it, vi } from 'vitest';
import { buildLockRows, ledgerStats, lockState, paymentCounts, startedEarly, type JobLite } from './consumerProtection';
import type { RescissionWindow } from './rescission';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

const NOW = new Date('2027-01-05T12:00:00Z');
const win = (over: Partial<RescissionWindow> = {}): RescissionWindow => ({
  id: 'w1', customer_id: null, job_id: 'j1', generated_document_id: null, jurisdiction: 'US', sale_location: 'customer_home',
  signed_at: '2027-01-04T10:00:00Z', timezone: 'America/Chicago', window_days: 3, deadline_date: '2027-01-07',
  closes_at: '2027-01-08T06:00:00Z', work_hold: true, status: 'open', notice_source: null,
  notice_delivered_at: '2027-01-04T11:00:00Z', notice_late: false, cancelled_at: null, cancellation_sent_at: null,
  cancellation_method: null, late_request_at: null, created_at: '2027-01-04T10:00:00Z', ...over,
});
const job = (started_at: string | null): JobLite => ({ id: 'j1', customer_name: 'A', service_type: null, job_status: 'scheduled', invoice_amount: 100, started_at });

describe('lockState', () => {
  it('maps the window life cycle', () => {
    expect(lockState(win(), null, NOW)).toBe('running');
    expect(lockState(win({ status: 'pending_notice' }), null, NOW)).toBe('notice_missing');
    expect(lockState(win({ status: 'pending_notice', closes_at: '2027-01-05T00:00:00Z' }), null, NOW)).toBe('notice_overdue');
    expect(lockState(win({ status: 'waived' }), null, NOW)).toBe('waived');
    expect(lockState(win({ status: 'cancelled' }), null, NOW)).toBeNull();
    expect(lockState(win({ closes_at: '2027-01-05T00:00:00Z' }), null, NOW)).toBeNull();
  });
  it('detects an early start only under a hold', () => {
    expect(startedEarly(win(), job('2027-01-05T09:00:00Z'))).toBe(true);
    expect(startedEarly(win({ work_hold: false }), job('2027-01-05T09:00:00Z'))).toBe(false);
    expect(startedEarly(win(), job('2027-01-01T09:00:00Z'))).toBe(false);
  });
  it('flags locked rows and counts time left', () => {
    const [row] = buildLockRows([win()], new Map(), new Map(), NOW);
    expect(row?.locked).toBe(true);
    expect(row?.msLeft).toBe(Date.parse('2027-01-08T06:00:00Z') - NOW.getTime());
  });
});

describe('ledgerStats', () => {
  it('never invents a ratio without data', () => {
    expect(ledgerStats([], [], [])).toMatchObject({ cancelRate: null, costPer100: null });
    expect(ledgerStats([win()], [], null).costPer100).toBeNull();
  });
  it('computes rate, cost and expired warranty claims', () => {
    const s = ledgerStats(
      [win(), win({ id: 'w2', status: 'cancelled' })],
      [{ id: 'c', status: 'approved', claim_number: null, customer_name: null, approved_amount_cents: 1, claimed_amount_cents: 1, failure_date: '2027-01-02', warranty_expires_at: '2027-01-01' }],
      [{ entry_type: 'premium_written', amount_cents: 20000 }, { entry_type: 'claim_paid', amount_cents: 500 }],
    );
    expect(s).toMatchObject({ cancelRate: 0.5, costPer100: 2.5, expiredWarranty: 1, byStatus: { approved: 1 } });
  });
});

describe('paymentCounts', () => {
  it('buckets hold states', () => {
    expect(paymentCounts(['held', 'completion_claimed', 'disputed', 'released', 'draft'])).toEqual({ held: 1, awaiting: 1, released: 1, disputed: 1 });
  });
});
