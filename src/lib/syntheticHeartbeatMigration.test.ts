import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20290411000000_synthetic_probe_heartbeats.sql'), 'utf8');

describe('synthetic probe heartbeat migration', () => {
  it('registers four monitor-only jobs and never an edge job (which would dispatch a call)', () => {
    for (const j of ['synthetic-probe-dispatch', 'synthetic-probe-verify', 'slo-evaluate', 'synthetic-probe-health']) {
      expect(sql).toMatch(new RegExp(`\\('${j}',\\s+'sql'`));
    }
    expect(sql).not.toMatch(/VALUES[\s\S]*'edge'/);
  });

  it('locks the health function to the service role with a pinned search_path', () => {
    expect(sql).toMatch(/SECURITY DEFINER\s+SET search_path = pg_catalog, public/);
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.synthetic_probe_health() FROM PUBLIC, anon, authenticated');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.synthetic_probe_health() TO service_role');
  });

  it('adds no tables or policies and upserts configuration only', () => {
    expect(sql).not.toMatch(/CREATE TABLE/);
    expect(sql).not.toMatch(/CREATE POLICY/);
    expect(sql).toMatch(/ON CONFLICT \(job_name\) DO UPDATE SET/);
    expect(sql).not.toMatch(/DO UPDATE SET[\s\S]*(last_success_at|consecutive_failures|enabled)\s*=/);
  });

  it('only considers active targets and only passed/failed runs as probe verdicts', () => {
    expect(sql).toMatch(/WHERE t\.active/);
    expect(sql).toMatch(/r\.status IN \('passed', 'failed'\)/);
  });
});
