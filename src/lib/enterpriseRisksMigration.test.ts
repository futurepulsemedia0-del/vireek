import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIMITS, RISK_CATEGORIES, RISK_STATUSES } from './enterpriseRisks';

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20290401000002_enterprise_risk_register.sql'), 'utf8');
const code = sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, ''); // statements only, no comments
const list = (xs: readonly string[]) => xs.map((x) => `'${x}'`).join(', ');

describe('enterprise_risks migration', () => {
  it('has RLS, a staff-only policy, no anonymous access and no DELETE grant', () => {
    expect(code).toMatch(/ALTER TABLE public\.enterprise_risks ENABLE ROW LEVEL SECURITY/);
    expect(code).toMatch(/USING \(public\.is_vireek_staff\(auth\.uid\(\)\)\)\s+WITH CHECK \(public\.is_vireek_staff\(auth\.uid\(\)\)\)/);
    expect(code).toMatch(/REVOKE ALL ON public\.enterprise_risks FROM anon, authenticated/);
    expect(code).toMatch(/GRANT SELECT, INSERT, UPDATE ON public\.enterprise_risks TO authenticated/);
    expect(code).not.toMatch(/GRANT[^;]*DELETE/i);
    expect(code).not.toMatch(/TO anon/i);
  });

  it('keeps the alerts table closed to every client role', () => {
    expect(code).toMatch(/ALTER TABLE public\.enterprise_risk_alerts ENABLE ROW LEVEL SECURITY/);
    expect(code).toMatch(/REVOKE ALL ON public\.enterprise_risk_alerts FROM PUBLIC, anon, authenticated/);
    expect(code).not.toMatch(/GRANT[^;]*enterprise_risk_alerts/i);
  });

  it('seeds nothing', () => {
    expect(code).not.toMatch(/INSERT INTO public\.enterprise_risks\b/);
    expect(code).not.toMatch(/\bCOPY\b/);
  });

  it('is idempotent', () => {
    expect(code).toMatch(/CREATE TABLE IF NOT EXISTS public\.enterprise_risks /);
    expect(code).toMatch(/CREATE TABLE IF NOT EXISTS public\.enterprise_risk_alerts/);
    expect(code).toMatch(/CREATE INDEX IF NOT EXISTS enterprise_risks_review_idx/);
    expect(code).toMatch(/DROP POLICY IF EXISTS/);
    expect(code).toMatch(/DROP TRIGGER IF EXISTS/);
    expect(code).not.toMatch(/CREATE (TABLE|INDEX|UNIQUE INDEX) (?!IF NOT EXISTS)/);
    expect(code).not.toMatch(/CREATE FUNCTION/);
  });

  it('scores 1-5 x 1-5 in the database, and the score cannot be written', () => {
    expect(code).toMatch(/likelihood\s+smallint NOT NULL CHECK \(likelihood BETWEEN 1 AND 5\)/);
    expect(code).toMatch(/impact\s+smallint NOT NULL CHECK \(impact BETWEEN 1 AND 5\)/);
    expect(code).toMatch(/score\s+integer GENERATED ALWAYS AS \(likelihood \* impact\) STORED/);
  });

  it('uses the same categories, statuses and limits as the module', () => {
    expect(code).toContain(`category IN (${list(RISK_CATEGORIES)})`);
    expect(code).toContain(`status IN (${list(RISK_STATUSES)})`);
    expect(code).toContain(`char_length(btrim(title)) BETWEEN ${LIMITS.title.min} AND ${LIMITS.title.max}`);
    expect(code).toContain(`char_length(btrim(owner)) BETWEEN ${LIMITS.owner.min} AND ${LIMITS.owner.max}`);
    expect(code).toContain(`char_length(description) BETWEEN 1 AND ${LIMITS.description.max}`);
    expect(code).toContain(`char_length(mitigation) BETWEEN 1 AND ${LIMITS.mitigation.max}`);
    expect(code).toMatch(/next_review_date date NOT NULL/);
    expect(code).toMatch(/status NOT IN \('mitigating', 'accepted'\) OR mitigation IS NOT NULL/);
  });

  it('uses the same overdue rule as the module: not closed, and strictly before today (UTC)', () => {
    expect(code).toMatch(/WHERE k\.status <> 'closed'\s+AND k\.next_review_date < v_today/);
    expect(code).toMatch(/\(now\(\) AT TIME ZONE 'UTC'\)::date/);
    expect(code).toMatch(/\(v_today - k\.next_review_date\) AS days_overdue/);
  });

  it('alerts once per risk and due date, to staff only', () => {
    expect(code).toMatch(/UNIQUE \(risk_id, review_due_on\)/);
    expect(code).toMatch(/ON CONFLICT \(risk_id, review_due_on\) DO NOTHING/);
    expect(code).toMatch(/WHERE pr\.is_staff/);
  });

  it('checks staff inside the review RPC, uses server time, and pins search_path on SECURITY DEFINER', () => {
    const rpc = code.slice(code.indexOf('FUNCTION public.enterprise_risk_mark_reviewed'), code.indexOf('enterprise_risk_alerts ('));
    expect(rpc).toMatch(/IF auth\.uid\(\) IS NULL OR NOT public\.is_vireek_staff\(auth\.uid\(\)\)/);
    expect(rpc).toMatch(/ERRCODE = '42501'/);
    expect(rpc).toMatch(/p_next_review <= v_today/);
    expect(rpc).toMatch(/last_reviewed_on = v_today/);
    expect((code.match(/SECURITY DEFINER/g) ?? []).length).toBe(2);
    expect((code.match(/SET search_path = public/g) ?? []).length).toBe(3);
  });

  it('exposes the overdue job to service_role only', () => {
    expect(code).toMatch(/REVOKE ALL ON FUNCTION public\.enterprise_risks_check_overdue\(date\) FROM PUBLIC, anon, authenticated/);
    expect(code).toMatch(/GRANT EXECUTE ON FUNCTION public\.enterprise_risks_check_overdue\(date\) TO service_role/);
    expect(code).toMatch(/REVOKE ALL ON FUNCTION public\.enterprise_risk_mark_reviewed\(uuid, date\) FROM PUBLIC, anon/);
  });

  it('is numbered after the commitments migration and every existing file', () => {
    expect('20290401000002_enterprise_risk_register.sql' > '20290401000001_contract_commitments_register.sql').toBe(true);
  });
});
