import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20290411000100_synthetic_target_staff_rpcs.sql'), 'utf8');

describe('synthetic target staff RPC migration', () => {
  it('gates both RPCs on the operator check before touching data', () => {
    expect((sql.match(/IF NOT public\.synthetic_is_operator\(\) THEN/g) ?? []).length).toBe(2);
    expect((sql.match(/SECURITY DEFINER\s+SET search_path = public/g) ?? []).length).toBe(2);
  });

  it('revokes anon/public execute and grants only authenticated + service_role', () => {
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.staff_synthetic_target_set_active(uuid, boolean) FROM PUBLIC, anon');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.staff_synthetic_target_set_interval(uuid, integer) FROM PUBLIC, anon');
    expect(sql).not.toMatch(/GRANT EXECUTE[^;]*\bTO\b[^;]*\banon\b/);
  });

  it('audits every real change through log_audit_event and mirrors the 5..1440 interval check', () => {
    expect((sql.match(/PERFORM public\.log_audit_event\(/g) ?? []).length).toBe(2);
    expect(sql).toContain('NOT BETWEEN 5 AND 1440');
    expect(sql).not.toMatch(/INSERT INTO public\.audit_log/);
  });

  it('never exposes or rotates the sink token', () => {
    expect(sql).not.toMatch(/sink_token/);
  });
});
