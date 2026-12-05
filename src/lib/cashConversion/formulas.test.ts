import { describe, expect, it } from 'vitest';
import { addDays, ageDays, agingSummary, balanceAsOf, bucketOf, daysBetween, dso, expectedPayDate, localDate, nextBestAction, payerStats, percentile, rankQueue, weeklyDigestKey } from './formulas';
import { buildBaselineSnapshot, canonicalJson, verifyBaseline } from './baseline';
import type { InvoiceFact } from './types';

const TZ = 'Europe/Berlin';
const ASOF = '2026-11-23T12:00:00Z';

const inv = (o: Partial<InvoiceFact> & { id: string }): InvoiceFact => ({
  status: 'sent', sentAt: null, dueDate: null, totalCents: 0, payments: [], refunds: [],
  apState: null, rejectionReason: null, fixedSinceRejection: false, payerKey: null, ...o,
});

// Hand-computed golden fixture (as-of 2026-11-23)
const A = inv({ id: 'A', sentAt: '2026-11-13T10:00:00Z', totalCents: 100_000 }); // age 10, bal 100000
const B = inv({ id: 'B', sentAt: '2026-10-20T10:00:00Z', totalCents: 50_000, payments: [{ paidAt: '2026-11-01T10:00:00Z', amountCents: 20_000 }] }); // age 34, bal 30000
const C = inv({ id: 'C', sentAt: '2026-09-01T10:00:00Z', totalCents: 80_000 }); // age 83
const D = inv({ id: 'D', sentAt: '2026-07-01T10:00:00Z', totalCents: 10_000 }); // age 145
const E = inv({ id: 'E', status: 'draft', totalCents: 999_999 });
const F = inv({ id: 'F', status: 'void', sentAt: '2026-11-01T10:00:00Z', totalCents: 999_999 });
const G = inv({ id: 'G', status: 'paid', sentAt: '2026-11-01T10:00:00Z', totalCents: 20_000, payments: [{ paidAt: '2026-11-10T10:00:00Z', amountCents: 20_000 }] });
const ALL = [A, B, C, D, E, F, G];

describe('aging and cash at risk', () => {
  it('matches hand-computed buckets', () => {
    const s = agingSummary(ALL, ASOF, TZ);
    expect(s.buckets['0-15']).toEqual({ count: 1, balanceCents: 100_000 });
    expect(s.buckets['31-45']).toEqual({ count: 1, balanceCents: 30_000 });
    expect(s.buckets['61-90']).toEqual({ count: 1, balanceCents: 80_000 });
    expect(s.buckets['90+']).toEqual({ count: 1, balanceCents: 10_000 });
    expect(s.openBalanceCents).toBe(220_000);
    expect(s.cashAtRiskCents).toBe(120_000);
  });
  it('bucket edges', () => {
    expect([15, 16, 30, 31, 45, 46, 60, 61, 90, 91].map(bucketOf)).toEqual(['0-15', '16-30', '16-30', '31-45', '31-45', '46-60', '46-60', '61-90', '61-90', '90+']);
  });
  it('empty tenant', () => {
    const s = agingSummary([], ASOF, TZ);
    expect(s.openBalanceCents).toBe(0);
    expect(dso([], ASOF, TZ)).toBeNull();
  });
});

describe('DSO', () => {
  it('= AR / invoiced-in-window * 90 (220000/250000*90 = 79.2)', () => {
    expect(dso(ALL, ASOF, TZ, 90)).toBeCloseTo(79.2, 10);
  });
});

describe('time zones and month boundaries', () => {
  it('uses the business-local date, not UTC', () => {
    const late = inv({ id: 'T', sentAt: '2026-11-22T23:30:00Z', totalCents: 100 });
    expect(localDate('2026-11-22T23:30:00Z', TZ)).toBe('2026-11-23');
    expect(ageDays(late, ASOF, TZ)).toBe(0);
    expect(ageDays(late, ASOF, 'UTC')).toBe(1);
  });
  it('month boundaries and leap day', () => {
    expect(daysBetween('2026-01-31', '2026-03-01')).toBe(29);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('payments, refunds, rounding', () => {
  it('partial payment and refund; future events ignored', () => {
    const x = inv({ id: 'X', sentAt: '2026-11-01T10:00:00Z', totalCents: 10_000,
      payments: [{ paidAt: '2026-11-05T10:00:00Z', amountCents: 10_000 }],
      refunds: [{ refundedAt: '2026-11-06T10:00:00Z', amountCents: 3_000 }, { refundedAt: '2026-12-01T10:00:00Z', amountCents: 9_000 }] });
    expect(balanceAsOf(x, ASOF)).toBe(3_000);
  });
  it('rejects non-integer money', () => {
    expect(() => balanceAsOf(inv({ id: 'Y', totalCents: 10.5 }), ASOF)).toThrow(RangeError);
  });
});

describe('percentiles and payer stats', () => {
  it('interpolates', () => {
    const v = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(percentile(v, 0.5)).toBe(5.5);
    expect(percentile(v, 0.8)).toBeCloseTo(8.2, 10);
  });
  const paid = (d: number): InvoiceFact => inv({ id: `P${d}`, status: 'paid', sentAt: '2026-01-01T10:00:00Z', totalCents: 100,
    payments: [{ paidAt: new Date(Date.UTC(2026, 0, 1 + d, 10)).toISOString(), amountCents: 100 }] });
  it('hides below threshold and says why', () => {
    const s = payerStats([10, 20, 30, 40].map(paid), TZ);
    expect(s).toMatchObject({ medianDays: null, hiddenReason: 'insufficient_sample', confidence: null, sample: 4 });
  });
  it('n=5 gives low confidence, median 30, p80 42', () => {
    const s = payerStats([10, 20, 30, 40, 50].map(paid), TZ);
    expect(s).toMatchObject({ sample: 5, medianDays: 30, confidence: 'low' });
    expect(s.p80Days).toBeCloseTo(42, 10);
    expect(expectedPayDate(inv({ id: 'Z', sentAt: '2026-11-20T10:00:00Z' }), s, TZ)).toBe('2026-12-20');
  });
});

describe('next best action rules', () => {
  it('rejected beats everything; fixed becomes resubmit', () => {
    const r = inv({ id: 'R', sentAt: '2026-11-13T10:00:00Z', totalCents: 100, apState: 'rejected', rejectionReason: 'PO missing' });
    expect(nextBestAction(r, ASOF, TZ)?.action).toBe('fix_rejection');
    expect(nextBestAction({ ...r, fixedSinceRejection: true }, ASOF, TZ)?.action).toBe('resubmit');
  });
  it('age ladder and human-review wording', () => {
    expect(nextBestAction(D, ASOF, TZ)?.action).toBe('draft_demand_letter_for_review');
    expect(nextBestAction(C, ASOF, TZ)?.action).toBe('escalate');
    expect(nextBestAction(A, ASOF, TZ)).toBeNull();
    expect(nextBestAction(G, ASOF, TZ)).toBeNull();
  });
  it('queue is deterministic and ranked', () => {
    const q = rankQueue(ALL, ASOF, TZ).map((s) => s.invoiceId);
    expect(q).toEqual(['D', 'C', 'B'].filter((id) => q.includes(id)));
    expect(rankQueue([...ALL].reverse(), ASOF, TZ)).toEqual(rankQueue(ALL, ASOF, TZ));
  });
});

describe('digest idempotency key', () => {
  it('same ISO week gives same key; next Monday differs', () => {
    const k = (d: string) => weeklyDigestKey('t1', 'A@x.com', d, TZ);
    expect(k('2026-11-23T08:00:00Z')).toBe(k('2026-11-29T12:00:00Z'));
    expect(k('2026-11-23T08:00:00Z')).not.toBe(k('2026-11-30T08:00:00Z'));
    expect(k('2026-11-23T08:00:00Z')).toBe('t1:a@x.com:2026-W48');
    expect(k('2027-01-01T08:00:00Z')).toBe('t1:a@x.com:2026-W53');
  });
});

describe('baseline immutability', () => {
  const payload = { version: 1, windowStart: '2026-08-25', windowEnd: '2026-11-23', metrics: { dso: 79.2, cashAtRisk: 120000 } };
  it('is frozen, order-independent and tamper-evident', async () => {
    const s = await buildBaselineSnapshot(payload);
    expect(Object.isFrozen(s)).toBe(true);
    expect(Object.isFrozen(s.metrics)).toBe(true);
    expect(() => { (s.metrics as Record<string, number | null>).dso = 1; }).toThrow(TypeError);
    expect(canonicalJson({ b: 1, a: 2 })).toBe(canonicalJson({ a: 2, b: 1 }));
    expect(await verifyBaseline(s)).toBe(true);
    expect(await verifyBaseline({ ...s, metrics: { ...s.metrics, dso: 1 } })).toBe(false);
  });
});

describe('huge tenant', () => {
  it('50k invoices aggregate quickly', () => {
    const big = Array.from({ length: 50_000 }, (_, i) => inv({ id: `i${i}`, sentAt: addDays('2026-06-01', i % 150) + 'T10:00:00Z', totalCents: 1000 + (i % 7) }));
    const t0 = performance.now();
    const s = agingSummary(big, ASOF, TZ);
    dso(big, ASOF, TZ);
    expect(s.openCount).toBe(50_000);
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});
