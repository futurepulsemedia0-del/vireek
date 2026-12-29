import type { Call } from '@/lib/supabase';

export type ReviewCall = Pick<Call, 'id' | 'caller_name' | 'caller_phone' | 'call_datetime' | 'duration_seconds' | 'summary' |
  'status' | 'sentiment' | 'is_emergency' | 'price_accuracy_status' | 'objections_resolved' | 'call_score' |
  'missed_opportunity_reason' | 'recommended_follow_up' | 'coaching_tip' | 'booking_outcome'> & { reviewed: boolean };

export function reviewReasons(c: ReviewCall): string[] {
  const out: string[] = [];
  if (c.is_emergency) out.push('Emergency');
  if (c.status === 'missed') out.push('Missed');
  if (c.status === 'callback_requested') out.push('Callback');
  if (c.sentiment === 'negative') out.push('Negative');
  if (c.price_accuracy_status === 'mismatch') out.push('Price mismatch');
  if (c.objections_resolved === false) out.push('Open objection');
  return out;
}

export const needsReview = (c: ReviewCall) => !c.reviewed && c.status !== 'spam' && reviewReasons(c).length > 0;

export const formatLength = (s: number | null) =>
  s == null ? '—' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** QA and booking figures from stored values only; nothing is estimated. */
export function insights(calls: ReviewCall[]) {
  const scored = calls.filter((c) => c.call_score != null);
  const bookable = calls.filter((c) => c.booking_outcome === 'booked' || c.booking_outcome === 'not_booked');
  const booked = bookable.filter((c) => c.booking_outcome === 'booked').length;
  const reasons = new Map<string, number>();
  for (const c of calls) {
    const r = c.booking_outcome === 'not_booked' ? c.missed_opportunity_reason?.trim() : '';
    if (r) reasons.set(r, (reasons.get(r) ?? 0) + 1);
  }
  return {
    scored: scored.length,
    average: scored.length ? Math.round(scored.reduce((n, c) => n + (c.call_score ?? 0), 0) / scored.length) : null,
    lowest: [...scored].sort((a, b) => (a.call_score ?? 0) - (b.call_score ?? 0)).slice(0, 10),
    booked,
    notBooked: bookable.length - booked,
    rate: bookable.length ? Math.round((booked / bookable.length) * 100) : null,
    reasons: [...reasons].sort((a, b) => b[1] - a[1]).slice(0, 8),
  };
}
