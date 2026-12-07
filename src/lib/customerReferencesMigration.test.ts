import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTACT_ROLES, LIMITS, SCOPES, STATUSES } from '@/lib/customerReferences';

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20290315000000_customer_references.sql'), 'utf8');
const code = sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
const list = (re: RegExp): string[] => {
  const m = code.match(re);
  if (!m) throw new Error(`pattern not found: ${re}`);
  return [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
};

describe('customer_references migration', () => {
  it('is additive and idempotent', () => {
    expect(code).not.toMatch(/\bdrop\s+(table|column|schema|type|function)\b/i);
    expect(code).not.toMatch(/\btruncate\b/i);
    expect(code).not.toMatch(/\bdelete\s+from\b/i);
    expect(code).toMatch(/CREATE TABLE IF NOT EXISTS public\.customer_references/);
    expect((code.match(/CREATE (UNIQUE )?INDEX/g) ?? []).length).toBe((code.match(/CREATE (UNIQUE )?INDEX IF NOT EXISTS/g) ?? []).length);
    expect((code.match(/CREATE POLICY/g) ?? []).length).toBe((code.match(/DROP POLICY IF EXISTS/g) ?? []).length);
    expect(code).toMatch(/DROP TRIGGER IF EXISTS trg_customer_references_before_write/);
    expect(code).toMatch(/CREATE OR REPLACE FUNCTION public\.customer_references_before_write/);
  });

  it('RLS is on, anon has nothing, every policy is staff-only', () => {
    expect(code).toMatch(/ALTER TABLE public\.customer_references ENABLE ROW LEVEL SECURITY/);
    expect(code).toMatch(/REVOKE ALL ON TABLE public\.customer_references FROM PUBLIC, anon, authenticated/);
    expect(code).not.toMatch(/GRANT[^;]*\bTO\s+(anon|public)\b/i);
    const policies = code.match(/CREATE POLICY[\s\S]*?;\n/g) ?? [];
    expect(policies).toHaveLength(4);
    for (const p of policies) expect(p).toMatch(/is_vireek_staff\(\(select auth\.uid\(\)\)\)/);
    expect(code).not.toMatch(/USING\s*\(\s*true\s*\)|WITH CHECK\s*\(\s*true\s*\)/i);
  });

  it('inserts must be attributed to the caller; granted and revoked rows cannot be deleted', () => {
    expect(code).toMatch(/created_by IS NOT DISTINCT FROM \(select auth\.uid\(\)\)/);
    const del = code.match(/CREATE POLICY customer_references_staff_delete[\s\S]*?;\n/)![0];
    expect(del).toMatch(/status IN \('requested', 'declined'\)/);
  });

  it('the trigger function is SECURITY DEFINER with a pinned search_path and no client execute', () => {
    const fn = code.match(/CREATE OR REPLACE FUNCTION public\.customer_references_before_write[\s\S]*?\n\$\$;/)![0];
    expect(fn).toMatch(/SECURITY DEFINER/);
    expect(fn).toMatch(/SET search_path = public/);
    expect(code).toContain('REVOKE ALL ON FUNCTION public.customer_references_before_write() FROM PUBLIC, anon, authenticated;');
  });

  it('enforces the evidence, immutability and lock rules', () => {
    for (const s of ['consent_on IS NOT NULL', "consent_evidence_ref, '')), '') IS NOT NULL", "approved_by, '')), '') IS NOT NULL", 'cardinality(scopes) >= 1', 'expires_on > consent_on', 'revoked_on IS NULL']) {
      expect(code).toContain(s);
    }
    for (const s of ['account_immutable', 'invalid_account', 'consent_in_future', 'revocation_in_future', 'revoked_is_final', 'granted_terms_locked', 'granted_can_only_be_revoked']) {
      expect(code).toContain(`'${s}'`);
    }
    expect(code).toMatch(/p\.role = 'owner'/);
    expect(code).toMatch(/account_owner_id uuid NOT NULL REFERENCES public\.profiles\(id\) ON DELETE CASCADE/);
  });

  it('SQL vocabularies and limits match src/lib/customerReferences.ts', () => {
    expect(list(/contact_role IN \(([^)]*)\)/)).toEqual([...CONTACT_ROLES]);
    expect(list(/status IN \(('requested'[^)]*)\)\)/)).toEqual([...STATUSES]);
    expect(list(/scopes <@ ARRAY\[([^\]]*)\]/)).toEqual([...SCOPES]);
    expect(code).toContain(`BETWEEN 1 AND ${LIMITS.publicName})`);
    expect(code).toContain(`BETWEEN 1 AND ${LIMITS.contactName})`);
    expect(code).toContain(`char_length(contact_email) <= ${LIMITS.contactEmail}`);
    expect(code).toContain(`char_length(consent_evidence_ref) <= ${LIMITS.evidenceRef}`);
    expect(code).toContain(`char_length(approved_by) <= ${LIMITS.approvedBy}`);
    expect(code).toContain(`char_length(notes) <= ${LIMITS.notes}`);
    expect(code).toContain(`char_length(case_study_slug) <= ${LIMITS.slug}`);
    expect(code).toContain(`cardinality(scopes) <= ${LIMITS.maxScopes}`);
  });
});
