import { describe, expect, it } from 'vitest';
import { deskRows, heatmap, minutesLeft, monthlyPulse, techStats, visibleRange, type CxCase } from './customerExperience';
import type { SurveyInvitation } from './surveys';
import type { CallbackCase } from './callbackRootCause';

const NOW = Date.parse('2026-06-15T12:00:00Z');
const kase = (p: Partial<CxCase>): CxCase => ({
  id: 'a', invitation_id: 'i', survey_type: 'nps', score: 3, customer_name: 'Ana', status: 'open', severity: 'high',
  cause: null, review_threat: false, created_at: '2026-06-15T11:00:00Z', ...p,
} as CxCase);
const inv = (p: Partial<SurveyInvitation>) => ({
  id: 'i', survey_type: 'nps', status: 'responded', score: 8, technician_id: 't1', responded_at: '2026-06-02T00:00:00Z', ...p,
} as SurveyInvitation);

describe('recovery desk', () => {
  it('counts down the 4 hour contact target and stops once contacted', () => {
    expect(minutesLeft(kase({}), NOW)).toBe(180);
    expect(minutesLeft(kase({ status: 'contacted' }), NOW)).toBeNull();
  });
  it('shows only active cases, most urgent first, and filters', () => {
    const rows = [kase({ id: 'new' }), kase({ id: 'old', created_at: '2026-06-15T01:00:00Z' }), kase({ id: 'done', status: 'resolved' })];
    expect(deskRows(rows, 'all', '', 'sla', NOW).map((c) => c.id)).toEqual(['old', 'new']);
    expect(deskRows(rows, 'overdue', '', 'sla', NOW).map((c) => c.id)).toEqual(['old']);
    expect(deskRows(rows, 'all', 'zzz', 'sla', NOW)).toEqual([]);
  });
});

describe('ratings and pulse', () => {
  it('gives no interval under 20 answers', () => {
    expect(techStats([inv({})], 'nps')[0].ci).toBeNull();
    expect(techStats(Array.from({ length: 20 }, () => inv({})), 'nps')[0].ci).toBe(0);
  });
  it('buckets six months and leaves gaps as null', () => {
    const p = monthlyPulse([inv({})], [kase({ cause: 'wait' })], 'nps', new Date(NOW));
    expect(p).toHaveLength(6);
    expect(p[5]).toMatchObject({ key: '2026-06', n: 1, mean: 8, topCause: 'wait' });
    expect(p[0].mean).toBeNull();
  });
});

describe('root causes', () => {
  it('keeps customer-caused callbacks out of technician rates', () => {
    const cb = (id: string, cat: string) => ({ callback_job_id: id, technician_id: 't', technician_name: 'T', analysis: { root_cause_category: cat, equipment_id: 'e' } }) as unknown as CallbackCase;
    const h = heatmap([cb('1', 'misdiagnosis'), cb('2', 'customer_misuse'), cb('3', 'misdiagnosis')]);
    expect(h.categories).toEqual(['misdiagnosis']);
    expect(h.excluded).toBe(1);
    expect(h.repeatUnits).toEqual([['e', 3]]);
  });
});

it('draws a small window of a long list', () => {
  const [a, b] = visibleRange(0, 400, 44, 5000);
  expect(b - a).toBeLessThan(40);
});
