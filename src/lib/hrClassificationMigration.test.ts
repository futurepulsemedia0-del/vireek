// @vitest-environment node
// Static guarantees for the HR worker-classification migration (no database needed).
// The behavioural checks live in supabase/tests/database/hr_worker_classification.test.sql (pgTAP).
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALL_FACTOR_KEYS } from '@/lib/hrClassification';

const dir = new URL('../../supabase/migrations/', import.meta.url);
const file = readdirSync(dir).find((f) => /^\d{14}_hr_worker_classification_reviews\.sql$/.test(f));
const raw = readFileSync(new URL(file ?? 'missing_hr_worker_classification_reviews.sql', dir), 'utf8');
const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');

describe('hr_worker_classification_reviews migration', () => {
  it('exists', () => {
    expect(file).toBeTruthy();
  });

  it('is idempotent: IF NOT EXISTS / OR REPLACE / DROP IF EXISTS everywhere', () => {
    expect(code).not.toMatch(/CREATE TABLE (?!IF NOT EXISTS)/);
    expect(code).not.toMatch(/CREATE (?:UNIQUE )?INDEX (?!IF NOT EXISTS)/);
    expect(code).not.toMatch(/CREATE FUNCTION/);
    const policies = [...code.matchAll(/CREATE POLICY "([^"]+)" ON (\w+)/g)];
    expect(policies.length).toBeGreaterThan(0);
    for (const [, name, table] of policies) expect(code).toContain(`DROP POLICY IF EXISTS "${name}" ON ${table}`);
    const triggers = [...code.matchAll(/CREATE TRIGGER (\w+) /g)];
    for (const [, name] of triggers) expect(code).toMatch(new RegExp(`DROP TRIGGER IF EXISTS ${name} ON`));
  });

  it('enables RLS and keeps the table owner-only and read-only for clients', () => {
    expect(code).toContain('ALTER TABLE hr_classification_reviews ENABLE ROW LEVEL SECURITY');
    expect(code).toMatch(/USING \(user_id = auth\.uid\(\) AND public\.hr_is_owner\(\)\)/);
    expect(code).toMatch(/REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON hr_classification_reviews FROM authenticated/);
    expect(code).toMatch(/GRANT SELECT ON hr_classification_reviews TO authenticated/);
    expect(code).not.toMatch(/GRANT[^;]*(INSERT|UPDATE|DELETE)[^;]*ON hr_classification_reviews/);
    expect(code).not.toMatch(/TO[^;]*\banon\b/);
  });

  it('pins search_path on every SECURITY DEFINER function and checks the owner inside', () => {
    const defs = code.split(/CREATE OR REPLACE FUNCTION/).slice(1).filter((b) => /SECURITY DEFINER/.test(b.split(/\$\$/)[0]));
    expect(defs.length).toBe(2);
    for (const d of defs) {
      expect(d.split(/\$\$/)[0]).toMatch(/SET search_path = public/);
      expect(d).toContain('public.hr_is_owner()');
    }
  });

  it('revokes function execution from PUBLIC and anon', () => {
    for (const fn of ['hr_record_classification_review\\(uuid, text, text, jsonb, date, date, text\\)', 'hr_notify_due_classification_reviews\\(\\)']) {
      expect(code).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn} FROM PUBLIC, anon`));
    }
  });

  it('never stores or computes a score, weight or determination', () => {
    expect(code).not.toMatch(/\b(score|weight|points|determination|verdict)\b/i);
    expect(code).not.toMatch(/\bsum\(|\bcount\(\*\) FILTER/i);
  });

  it('keeps the rollback comment in step with the real function signatures', () => {
    expect(raw).toContain('DROP FUNCTION IF EXISTS public.hr_record_classification_review(uuid, text, text, jsonb, date, date, text);');
    expect(raw).toContain('DROP FUNCTION IF EXISTS public.hr_notify_due_classification_reviews();');
  });

  it('accepts every factor key used by the app (database validates shape only)', () => {
    for (const k of ALL_FACTOR_KEYS) expect(/^[a-z][a-z0-9_]{1,49}$/.test(k)).toBe(true);
    expect(code).toContain("e.key !~ '^[a-z][a-z0-9_]{1,49}$'");
  });
});
