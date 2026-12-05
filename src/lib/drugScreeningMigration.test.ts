// @vitest-environment node
// Static guarantees for the drug-screening migration (no database needed).
// Behaviour is covered by supabase/tests/database/talent_drug_screening.test.sql (pgTAP).
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const dir = new URL('../../supabase/migrations/', import.meta.url);
const file = readdirSync(dir).find((f) => /^\d{14}_talent_drug_screening\.sql$/.test(f));
const raw = readFileSync(new URL(file ?? 'missing_talent_drug_screening.sql', dir), 'utf8');
const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');

describe('talent_drug_screening migration', () => {
  it('exists and is idempotent', () => {
    expect(file).toBeTruthy();
    expect(code).not.toMatch(/CREATE TABLE (?!IF NOT EXISTS)/);
    expect(code).not.toMatch(/CREATE (?:UNIQUE )?INDEX (?!IF NOT EXISTS)/);
    for (const [, name, table] of code.matchAll(/CREATE POLICY "([^"]+)" ON (\w+)/g)) expect(code).toContain(`DROP POLICY IF EXISTS "${name}" ON ${table}`);
    for (const [, name] of code.matchAll(/CREATE TRIGGER (\w+) /g)) expect(code).toMatch(new RegExp(`DROP TRIGGER IF EXISTS ${name} ON`));
  });

  it('enables RLS, owner-only select, no client writes, nothing for anon', () => {
    for (const t of ['talent_drug_screenings', 'talent_drug_screening_events']) expect(code).toContain(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`);
    expect(code).toMatch(/account_owner_id = auth\.uid\(\) AND public\.hr_is_owner\(\)/);
    expect(code).toMatch(/REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON talent_drug_screenings, talent_drug_screening_events FROM authenticated/);
    expect(code).not.toMatch(/GRANT[^;]*(INSERT|UPDATE|DELETE)[^;]*ON talent_drug_screening/);
    expect(code).not.toMatch(/TO[^;]*\banon\b/);
  });

  it('pins search_path and checks the owner inside every SECURITY DEFINER function', () => {
    const defs = code.split(/CREATE OR REPLACE FUNCTION/).slice(1).filter((b) => /SECURITY DEFINER/.test(b.split(/\$\$/)[0]));
    expect(defs.length).toBe(2);
    for (const d of defs) {
      expect(d.split(/\$\$/)[0]).toMatch(/SET search_path = public/);
      expect(d).toContain('public.hr_is_owner()');
    }
  });

  it('stores only status and consent: no result, substance, vendor, specimen, report or note columns', () => {
    const tables = code.match(/CREATE TABLE IF NOT EXISTS talent_drug_screenings \([\s\S]*?\n\);/)?.[0] ?? '';
    expect(tables).toBeTruthy();
    expect(tables).not.toMatch(/\b(result|substance|panel|lab|vendor|provider|specimen|report|notes?|document|score)\w*\s+(text|jsonb|integer|boolean)/i);
    expect(code).toContain("CONSTRAINT tds_consent_before_screening CHECK (status = 'not_required' OR consent_on IS NOT NULL)");
  });

  it('leaves the hire gate and applicant views untouched', () => {
    expect(code).not.toMatch(/FUNCTION public\.(talent_compute_compliance|talent_hire_applicant|talent_get_applicant)\b/);
    expect(code).not.toMatch(/talent_application_events/);
  });

  it('keeps the rollback comment in step with the real signatures', () => {
    expect(raw).toContain('DROP FUNCTION IF EXISTS public.talent_set_drug_screening(uuid, text, date, text);');
    expect(raw).toContain('DROP FUNCTION IF EXISTS public.talent_get_drug_screening(uuid);');
  });
});
