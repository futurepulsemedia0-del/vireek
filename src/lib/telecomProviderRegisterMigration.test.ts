import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20290312000100_telecom_provider_register.sql'), 'utf8');

describe('telecom_provider_register migration', () => {
  it('has RLS, a staff-only policy, no anonymous access and no DELETE grant', () => {
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/is_vireek_staff\(auth\.uid\(\)\)/);
    expect(sql).toMatch(/REVOKE ALL ON public\.telecom_provider_register FROM anon, authenticated/);
    expect(sql).not.toMatch(/GRANT[^;]*DELETE/i);
  });
  it('is idempotent', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS public\.telecom_provider_register/);
    expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS/);
    expect(sql).toMatch(/DROP POLICY IF EXISTS/);
    expect(sql).toMatch(/DROP TRIGGER IF EXISTS/);
    expect(sql).toMatch(/ON CONFLICT \(lower\(btrim\(provider_name\)\)\) DO NOTHING/);
  });
  it('makes "listed" and "not applicable" claims carry proof, and seeds no RMD facts', () => {
    expect(sql).toMatch(/telecom_provider_register_listed_needs_proof/);
    expect(sql).toMatch(/telecom_provider_register_na_needs_reason/);
    expect(sql).toMatch(/INSERT INTO public\.telecom_provider_register \(provider_name, used_for\)/);
  });
});
