import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Static guard on the migration text: RLS on, staff-only policy, idempotent statements, no DELETE grant,
// and no state is seeded with a legal conclusion.
const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20290312000000_telemarketing_registrations.sql'), 'utf8');

describe('telemarketing_registrations migration', () => {
  it('enables RLS with a staff-only policy and no anonymous access', () => {
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/is_vireek_staff\(auth\.uid\(\)\)/);
    expect(sql).toMatch(/REVOKE ALL ON public\.telemarketing_registrations FROM anon, authenticated/);
    expect(sql).not.toMatch(/GRANT[^;]*DELETE/i);
  });
  it('is idempotent', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS public\.telemarketing_registrations/);
    expect(sql).toMatch(/DROP POLICY IF EXISTS/);
    expect(sql).toMatch(/DROP TRIGGER IF EXISTS/);
    expect(sql).toMatch(/ON CONFLICT \(state_code\) DO NOTHING/);
    expect(sql).not.toMatch(/^\s*CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/m);
  });
  it('seeds only the state code, so every row keeps the "unknown / not assessed" defaults', () => {
    expect(sql).toMatch(/INSERT INTO public\.telemarketing_registrations \(state_code\)/);
    expect(sql).toMatch(/requirement\s+text NOT NULL DEFAULT 'unknown'/);
    expect(sql).toMatch(/status\s+text NOT NULL DEFAULT 'not_assessed'/);
  });
});
