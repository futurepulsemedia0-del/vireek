import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Static guard on the migration text (nothing here runs SQL): RLS on, staff-only, private bucket, evidence is immutable,
// idempotent statements, no DELETE on contracts or versions, no invented company data.
const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20290402000000_vireek_contracts.sql'), 'utf8');

describe('vireek_contracts migration', () => {
  it('enables RLS on every table and gives anon nothing', () => {
    for (const t of ['vireek_contracts', 'vireek_contract_versions', 'vireek_contract_commitment_links', 'vireek_contract_reminder_log']) {
      expect(sql).toMatch(new RegExp(`ALTER TABLE public\\.${t} ENABLE ROW LEVEL SECURITY`));
    }
    expect(sql).toMatch(/REVOKE ALL ON public\.vireek_contracts, public\.vireek_contract_versions,[\s\S]*FROM anon, authenticated/);
    expect((sql.match(/is_vireek_staff\(\(SELECT auth\.uid\(\)\)\)/g) ?? []).length).toBeGreaterThanOrEqual(8);
  });
  it('has no DELETE grant on contracts or versions, and versions are immutable', () => {
    expect(sql).not.toMatch(/GRANT[^;]*DELETE[^;]*ON public\.vireek_contracts\b/i);
    expect(sql).not.toMatch(/GRANT[^;]*DELETE[^;]*ON public\.vireek_contract_versions/i);
    expect(sql).toMatch(/BEFORE UPDATE OR DELETE ON public\.vireek_contract_versions/);
    expect(sql).toMatch(/GRANT SELECT ON public\.vireek_contract_versions TO authenticated;/);
  });
  it('uses a private, PDF-only bucket with staff-only object policies and no UPDATE policy', () => {
    expect(sql).toMatch(/'vireek-contracts', 'vireek-contracts', false, 26214400, ARRAY\['application\/pdf'\]/);
    expect(sql).toMatch(/public = false/);
    expect(sql).not.toMatch(/ON storage\.objects\s+FOR (UPDATE|ALL)/);
    expect(sql).toMatch(/NOT EXISTS \(SELECT 1 FROM public\.vireek_contract_versions v WHERE v\.storage_path = name\)/);
  });
  it('writes versions only through the staff-checked, locking, idempotent RPC', () => {
    expect(sql).not.toMatch(/GRANT[^;]*INSERT[^;]*ON public\.vireek_contract_versions/i);
    expect(sql).toMatch(/FOR UPDATE;/);
    expect(sql).toMatch(/sha256 = lower\(p_sha256\)/);
    expect(sql).toMatch(/NOT public\.is_vireek_staff\(auth\.uid\(\)\)/);
  });
  it('keeps the reminder claim functions service-role only', () => {
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.vireek_contract_claim_reminders\(date\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.vireek_contract_claim_reminders\(date\) TO service_role/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.vireek_contract_release_reminders\(uuid\[\]\) TO service_role/);
  });
  it('is idempotent', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS public\.vireek_contracts/);
    expect(sql).toMatch(/ON CONFLICT \(id\) DO UPDATE/);
    expect(sql).toMatch(/DROP POLICY IF EXISTS/);
    expect(sql).toMatch(/DROP TRIGGER IF EXISTS/);
    expect(sql).not.toMatch(/^\s*CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/m);
    expect(sql).not.toMatch(/^\s*CREATE TABLE (?!IF NOT EXISTS)/m);
  });
  it('seeds no contract, party or legal text', () => {
    expect(sql).not.toMatch(/INSERT INTO public\.vireek_contracts/);
  });
  it('keeps the term logic in step with src/lib/vireekContracts.ts', () => {
    for (const s of ['no_term_end', 'needs_notice', 'term_stale', 'expired', 'notice_passed', 'notice_soon', 'expiring_soon', "'ok'", "'inactive'"]) {
      expect(sql).toContain(s);
    }
  });
});
