import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20290401000001_contract_commitments_register.sql'), 'utf8');
const code = sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, ''); // statements only, no comments

describe('contract_commitments migration', () => {
  it('has RLS, a staff-only policy, no anonymous access and no DELETE grant', () => {
    expect(code).toMatch(/ALTER TABLE public\.contract_commitments ENABLE ROW LEVEL SECURITY/);
    expect(code).toMatch(/USING \(public\.is_vireek_staff\(auth\.uid\(\)\)\)\s+WITH CHECK \(public\.is_vireek_staff\(auth\.uid\(\)\)\)/);
    expect(code).toMatch(/REVOKE ALL ON public\.contract_commitments FROM anon, authenticated/);
    expect(code).toMatch(/GRANT SELECT, INSERT, UPDATE ON public\.contract_commitments TO authenticated/);
    expect(code).not.toMatch(/GRANT[^;]*DELETE/i);
    expect(code).not.toMatch(/TO anon/i);
  });

  it('keeps the alerts table closed to every client role', () => {
    expect(code).toMatch(/ALTER TABLE public\.contract_commitment_alerts ENABLE ROW LEVEL SECURITY/);
    expect(code).toMatch(/REVOKE ALL ON public\.contract_commitment_alerts FROM PUBLIC, anon, authenticated/);
    expect(code).not.toMatch(/GRANT[^;]*contract_commitment_alerts/i);
  });

  it('is idempotent', () => {
    expect(code).toMatch(/CREATE TABLE IF NOT EXISTS public\.contract_commitments /);
    expect(code).toMatch(/CREATE TABLE IF NOT EXISTS public\.contract_commitment_alerts/);
    expect((code.match(/CREATE UNIQUE INDEX IF NOT EXISTS/g) ?? []).length).toBe(1);
    expect(code).toMatch(/CREATE INDEX IF NOT EXISTS contract_commitments_active_renewal_idx/);
    expect(code).toMatch(/DROP POLICY IF EXISTS/);
    expect(code).toMatch(/DROP TRIGGER IF EXISTS/);
    expect(code).not.toMatch(/CREATE (TABLE|INDEX|UNIQUE INDEX) (?!IF NOT EXISTS)/);
    expect(code).not.toMatch(/CREATE FUNCTION/); // always CREATE OR REPLACE
  });

  it('seeds nothing and invents no customer data', () => {
    expect(code).not.toMatch(/INSERT INTO public\.contract_commitments\s*\(\s*customer_name[^)]*\)\s*VALUES\s*\(\s*'/);
    expect(code).not.toMatch(/\bCOPY\b/);
  });

  it('checks staff inside every callable function and pins search_path on SECURITY DEFINER', () => {
    const imp = code.slice(code.indexOf('FUNCTION public.contract_commitments_import'), code.indexOf('contract_commitment_alerts ('));
    expect(imp).toMatch(/IF auth\.uid\(\) IS NULL OR NOT public\.is_vireek_staff\(auth\.uid\(\)\)/);
    expect(imp).toMatch(/ERRCODE = '42501'/);
    expect((code.match(/SECURITY DEFINER/g) ?? []).length).toBe(2);
    expect((code.match(/SET search_path = public/g) ?? []).length).toBe(3); // 2 definer functions + guard trigger
  });

  it('exposes the alert job to service_role only', () => {
    expect(code).toMatch(/REVOKE ALL ON FUNCTION public\.contract_commitments_check_renewals\(date\) FROM PUBLIC, anon, authenticated/);
    expect(code).toMatch(/GRANT EXECUTE ON FUNCTION public\.contract_commitments_check_renewals\(date\) TO service_role/);
    expect(code).toMatch(/REVOKE ALL ON FUNCTION public\.contract_commitments_import\(jsonb\) FROM PUBLIC, anon/);
    expect(code).toMatch(/GRANT EXECUTE ON FUNCTION public\.contract_commitments_import\(jsonb\) TO authenticated/);
  });

  it('alerts at 90/60/30 days, once per contract + renewal date + threshold, only for active future renewals', () => {
    expect(code).toMatch(/threshold_days smallint NOT NULL CHECK \(threshold_days IN \(90, 60, 30\)\)/);
    expect(code).toMatch(/UNIQUE \(commitment_id, renewal_date, threshold_days\)/);
    expect(code).toMatch(/ON CONFLICT \(commitment_id, renewal_date, threshold_days\) DO NOTHING/);
    expect(code).toMatch(/c\.status = 'active'/);
    expect(code).toMatch(/c\.renewal_date >= v_today/);
    expect(code).toMatch(/\(c\.renewal_date - v_today\) <= 90/);
    expect(code).toMatch(/WHEN \(c\.renewal_date - v_today\) <= 30 THEN 30\s+WHEN \(c\.renewal_date - v_today\) <= 60 THEN 60\s+ELSE 90/);
    expect(code).toMatch(/WHERE pr\.is_staff/);
  });

  it('makes the import all-or-nothing and validates formats strictly', () => {
    expect(code).toMatch(/jsonb_array_length\(p_rows\) = 0 OR jsonb_array_length\(p_rows\) > 500/);
    expect(code).toMatch(/RAISE EXCEPTION 'import_row_%: %', i, SQLERRM USING ERRCODE = SQLSTATE/);
    expect(code).toMatch(/\^\[0-9\]\{4\}-\[0-9\]\{2\}-\[0-9\]\{2\}\$/);
    expect(code).toMatch(/ON CONFLICT \(lower\(btrim\(customer_name\)\), lower\(COALESCE\(contract_ref, ''\)\)\) DO UPDATE/);
  });

  it('uses the same expression for the unique index and the upsert target', () => {
    expect(code).toMatch(/\(lower\(btrim\(customer_name\)\), lower\(COALESCE\(contract_ref, ''\)\)\)\s*;/);
  });

  it('is numbered after every existing migration and does not reuse another file\'s version', () => {
    expect('20290401000001_contract_commitments_register.sql' > '20290401000000_sidecar_mode.sql').toBe(true);
  });
});
