import { describe, expect, it } from 'vitest';
import type { Call } from '@/lib/supabase';
import { buildDays, buildModel, buildQueue, buildRows, callOutcome, isOpenAt, nextSorts, niceMax, rangeBounds, TODAY, REVIEWED_TAG } from './model';

const NOW = new Date(2026, 11, 21, 14, 30); // Mon 21 Dec 2026, 14:30 local
const call = (o: Partial<Call>): Call => ({ id: 'c' + Math.random(), status: 'new_lead', call_datetime: NOW.toISOString(), duration_seconds: 60, tags: [], is_emergency: false, ...o }) as Call;

describe('callOutcome', () => {
  it('prioritises emergency > spam > booked > transferred > missed > message > lead', () => {
    expect(callOutcome(call({ is_emergency: true, status: 'booked' }))).toBe('emergency');
    expect(callOutcome(call({ status: 'spam' }))).toBe('spam');
    expect(callOutcome(call({ status: 'booked' }))).toBe('booked');
    expect(callOutcome(call({ escalated_to: '+15550001111' }))).toBe('transferred');
    expect(callOutcome(call({ status: 'missed' }))).toBe('missed');
    expect(callOutcome(call({ status: 'callback_requested' }))).toBe('message');
    expect(callOutcome(call({ status: 'missed', is_voicemail: true }))).toBe('message');
    expect(callOutcome(call({ status: 'new_lead', intent: 'general question about hours' }))).toBe('info');
    expect(callOutcome(call({ status: 'new_lead' }))).toBe('quote');
  });
});

describe('isOpenAt', () => {
  it('uses the default window when hours are not configured', () => {
    expect(isOpenAt(new Date(2026, 11, 21, 9), null)).toBe(true);
    expect(isOpenAt(new Date(2026, 11, 21, 18), {})).toBe(false);
    expect(isOpenAt(new Date(2026, 11, 19, 10), null)).toBe(true); // Sat morning
    expect(isOpenAt(new Date(2026, 11, 19, 13), null)).toBe(false);
    expect(isOpenAt(new Date(2026, 11, 19, 10), undefined)).toBe(true);
  });
  it('respects configured hours and treats missing days as closed', () => {
    const h = { mon: { open: '10:00', close: '12:00' } };
    expect(isOpenAt(new Date(2026, 11, 21, 11), h)).toBe(true);
    expect(isOpenAt(new Date(2026, 11, 21, 12), h)).toBe(false);
    expect(isOpenAt(new Date(2026, 11, 22, 11), h)).toBe(false);
  });
});

describe('model', () => {
  const day = (back: number, h = 10) => new Date(2026, 11, 21 - back, h).toISOString();
  const calls = [
    call({ id: 'a', status: 'booked', call_datetime: day(0, 9) }),
    call({ id: 'b', status: 'missed', call_datetime: day(0, 20) }),
    call({ id: 'c', is_emergency: true, call_datetime: day(0, 11) }),
    call({ id: 'd', status: 'booked', call_datetime: day(1, 22) }),
    call({ id: 'e', status: 'callback_requested', call_datetime: day(2), tags: [REVIEWED_TAG] }),
    call({ id: 'old', status: 'booked', call_datetime: day(90) }),
  ];
  const rows = buildRows(calls, [{ call_id: 'd', invoice_amount: 400, service_type: 'Drain' }], [], null, NOW);
  const days = buildDays(rows, 250);

  it('drops rows outside the 60-day window and maps values', () => {
    expect(rows.map((r) => r.id).sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(rows.find((r) => r.id === 'd')).toMatchObject({ value: 400, topic: 'Drain', after: true });
  });
  it('counts answered vs missed and recovered revenue', () => {
    expect(days[TODAY]).toMatchObject({ total: 3, answered: 2 });
    expect(days[TODAY - 1].recovered).toBe(400);
    const M = buildModel({ kind: 'today' }, rows, days, NOW, 250);
    expect(M.kpi.answered).toMatchObject({ v: 2, d: 1 });
    expect(M.kpi.emergencies.v).toBe(1);
    expect(M.kpi.recovered.v).toBe(400);
    expect(M.cur[15]).toBeNull(); // future hours are blank
    expect(M.total).toBe(3);
  });
  it('queues unreviewed follow-ups, emergencies first', () => {
    const q = buildQueue(rows, new Set());
    expect(q.map((x) => x.id)).toEqual(['c', 'b']);
    expect(q[0].kind).toBe('emergency');
  });
  it('range bounds and sort cycling behave', () => {
    expect(rangeBounds({ kind: '7d' })).toEqual({ a: TODAY - 6, b: TODAY });
    expect(rangeBounds({ kind: 'custom', a: 50, b: 20 })).toEqual({ a: 50, b: 50 });
    const one = nextSorts([{ k: 'time', dir: 'desc' }], 'time', false);
    expect(one).toEqual([{ k: 'time', dir: 'asc' }]);
    expect(nextSorts(one, 'time', false)).toEqual([{ k: 'time', dir: 'desc' }]);
    expect(nextSorts([{ k: 'time', dir: 'desc' }], 'dur', true)).toHaveLength(2);
  });
  it('niceMax rounds up to a clean axis', () => {
    expect(niceMax(0)).toEqual({ step: 1, max: 1 });
    expect(niceMax(37).max % niceMax(37).step).toBe(0);
  });
});
