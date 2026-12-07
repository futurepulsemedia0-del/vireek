import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MODEL_VALIDATION_LABEL, STALE_AFTER_DAYS, countByBand, isStale, parseChurnRiskList, sortChurnRows } from './churnRisk';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (n: number, over: Record<string, unknown> = {}) => ({
  account_id: uuid(n), company_name: `Co ${n}`, email: `c${n}@x.co`, plan: 'pro', score: 40, band: 'medium',
  reasons: [{ code: 'support_volume_elevated', group: 'support', label: '3 tickets', points: 10 }],
  model_version: 'rules-v1', week_start: '2026-06-15', ...over,
});

describe('parseChurnRiskList', () => {
  it('parses rows and metadata', () => {
    const l = parseChurnRiskList({ ok: true, week_start: '2026-06-15', computed_at: '2026-06-15T04:00:00Z', rows: [row(1)] });
    expect(l.weekStart).toBe('2026-06-15');
    expect(l.rows[0]).toMatchObject({ accountId: uuid(1), label: 'Co 1', score: 40, band: 'medium', modelVersion: 'rules-v1' });
    expect(l.rows[0].reasons).toHaveLength(1);
  });
  it('is empty and null-safe for a first run or garbage', () => {
    expect(parseChurnRiskList({ ok: true, week_start: null, computed_at: null, rows: [] })).toEqual({ weekStart: null, computedAt: null, rows: [] });
    expect(parseChurnRiskList(null).rows).toEqual([]);
    expect(parseChurnRiskList({ rows: 'x' }).rows).toEqual([]);
  });
  it('drops rows with a bad id or unknown band', () => {
    expect(parseChurnRiskList({ rows: [row(1, { account_id: 'x' }), row(2, { band: 'scary' }), row(3)] }).rows.map((r) => r.accountId)).toEqual([uuid(3)]);
  });
  it('drops a score/band pair that contradicts itself', () => {
    const l = parseChurnRiskList({ rows: [row(1, { band: 'insufficient_data', score: 10 }), row(2, { band: 'high', score: null }), row(3, { band: 'insufficient_data', score: null })] });
    expect(l.rows.map((r) => r.accountId)).toEqual([uuid(3)]);
  });
  it('clamps the score and drops malformed reasons', () => {
    const l = parseChurnRiskList({ rows: [row(1, { score: 250, band: 'high', reasons: [{ code: 'a' }, { code: 'b', group: 'nope', label: 'x', points: 1 }, { code: 'c', group: 'usage', label: 'ok', points: 5 }] })] });
    expect(l.rows[0].score).toBe(100);
    expect(l.rows[0].reasons.map((r) => r.code)).toEqual(['c']);
  });
  it('falls back to the email, then a generic label', () => {
    expect(parseChurnRiskList({ rows: [row(1, { company_name: null })] }).rows[0].label).toBe('c1@x.co');
    expect(parseChurnRiskList({ rows: [row(1, { company_name: null, email: null })] }).rows[0].label).toBe('Account');
  });
});

describe('sortChurnRows / countByBand / isStale', () => {
  const rows = parseChurnRiskList({ rows: [row(1, { score: 10, band: 'low' }), row(2, { score: null, band: 'insufficient_data' }), row(3, { score: 80, band: 'high' }), row(4, { score: 80, band: 'high', company_name: 'Aardvark' })] }).rows;
  it('sorts highest score first, unscored last, ties by label, without mutating', () => {
    const before = rows.map((r) => r.accountId);
    expect(sortChurnRows(rows).map((r) => r.accountId)).toEqual([uuid(4), uuid(3), uuid(1), uuid(2)]);
    expect(rows.map((r) => r.accountId)).toEqual(before);
  });
  it('counts per band', () => {
    expect(countByBand(rows)).toEqual({ high: 2, medium: 0, low: 1, insufficient_data: 1 });
  });
  it('flags a snapshot as stale only after the threshold', () => {
    const now = new Date('2026-06-30T00:00:00Z');
    expect(isStale(new Date(now.getTime() - (STALE_AFTER_DAYS - 1) * 86_400_000).toISOString(), now)).toBe(false);
    expect(isStale(new Date(now.getTime() - (STALE_AFTER_DAYS + 1) * 86_400_000).toISOString(), now)).toBe(true);
    expect(isStale(null, now)).toBe(false);
    expect(isStale('nope', now)).toBe(false);
  });
});

describe('"Model not validated" label', () => {
  it('is the required wording', () => {
    expect(MODEL_VALIDATION_LABEL).toBe('Model not validated');
  });
  it('is rendered by the staff page', () => {
    const src = readFileSync(join(process.cwd(), 'src/pages/StaffChurnRiskPage.tsx'), 'utf8');
    expect(src).toMatch(/\{MODEL_VALIDATION_LABEL\}/);
  });
});

describe('migration safety', () => {
  const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20290315000100_account_churn_risk.sql'), 'utf8');
  it('keeps the table staff-only and the writers service-role only', () => {
    expect(sql).toMatch(/ALTER TABLE public\.account_churn_risk ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/REVOKE ALL ON public\.account_churn_risk FROM PUBLIC, anon, authenticated/);
    expect(sql).not.toMatch(/CREATE POLICY/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.churn_risk_collect_signals\(integer\) TO service_role/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.churn_risk_upsert\(date, jsonb\) TO service_role/);
    expect(sql).not.toMatch(/GRANT[^;]*churn_risk_(collect_signals|upsert)[^;]*TO[^;]*(authenticated|anon)/);
  });
  it('checks is_vireek_staff in the staff list', () => {
    const block = sql.slice(sql.indexOf('FUNCTION public.staff_list_churn_risk'));
    expect(block).toMatch(/is_vireek_staff\(auth\.uid\(\)\)/);
  });
  it('does not count payment failures through billing_events.user_id (the webhook never fills it)', () => {
    expect(sql).not.toMatch(/be\.user_id/);
    expect(sql).toMatch(/payload #>> '\{data,object,customer\}'/);
  });
});
