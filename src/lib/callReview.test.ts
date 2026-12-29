import { describe, it, expect } from 'vitest';
import { formatLength, insights, needsReview, reviewReasons, type ReviewCall } from './callReview';

const call = (p: Partial<ReviewCall> = {}): ReviewCall => ({
  id: '1', caller_name: null, caller_phone: null, call_datetime: '2026-01-01T00:00:00Z', duration_seconds: 65, summary: null,
  status: 'booked', sentiment: 'neutral', is_emergency: false, price_accuracy_status: null, objections_resolved: null,
  call_score: null, missed_opportunity_reason: null, recommended_follow_up: null, coaching_tip: null, booking_outcome: null, reviewed: false, ...p,
});

describe('call review rules', () => {
  it('ignores a clean call', () => expect(needsReview(call())).toBe(false));
  it('queues emergencies and price mismatches', () =>
    expect(reviewReasons(call({ is_emergency: true, price_accuracy_status: 'mismatch' }))).toEqual(['Emergency', 'Price mismatch']));
  it('drops reviewed and spam calls', () => {
    expect(needsReview(call({ is_emergency: true, reviewed: true }))).toBe(false);
    expect(needsReview(call({ is_emergency: true, status: 'spam' }))).toBe(false);
  });
  it('formats length', () => expect([formatLength(65), formatLength(null)]).toEqual(['1:05', '—']));
});

describe('insights', () => {
  it('returns no figures without data', () => expect(insights([call()])).toMatchObject({ average: null, rate: null, reasons: [] }));
  it('averages scores and counts lost reasons', () =>
    expect(insights([call({ call_score: 60, booking_outcome: 'booked' }), call({ call_score: 81, booking_outcome: 'not_booked', missed_opportunity_reason: 'Price' })]))
      .toMatchObject({ average: 71, rate: 50, reasons: [['Price', 1]] }));
});
