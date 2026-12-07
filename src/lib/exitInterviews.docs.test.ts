import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');

const MIGRATION = 'supabase/migrations/20290314000001_exit_interviews.sql';
const DOC = 'docs/hr/exit-interview.md';

const sql = read(MIGRATION);
const code = sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
const doc = read(DOC);

const quoted = (s: string) => [...s.matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]);
const sorted = (a: string[]) => [...a].sort();

function sqlList(re: RegExp): string[] {
  const m = code.match(re);
  expect(m, `pattern not found: ${re}`).not.toBeNull();
  return quoted(m![1]);
}

describe('exit_interviews migration', () => {
  it('is additive: nothing destructive outside the commented rollback', () => {
    expect(code).not.toMatch(/\bdrop\s+(table|column|schema|type|function)\b/i);
    expect(code).not.toMatch(/\btruncate\b/i);
    expect(code).not.toMatch(/\bdelete\s+from\b/i);
  });

  it('is idempotent', () => {
    expect(code).toMatch(/CREATE TABLE IF NOT EXISTS public\.exit_interviews/);
    expect(code).toMatch(/CREATE INDEX IF NOT EXISTS idx_exit_interviews_period/);
    expect(code).toMatch(/ON CONFLICT \(key\) DO NOTHING/);
    expect((code.match(/CREATE (UNIQUE )?INDEX/g) ?? []).length).toBe((code.match(/CREATE (UNIQUE )?INDEX IF NOT EXISTS/g) ?? []).length);
  });

  it('seeds the flag OFF', () => {
    expect(code).toMatch(/VALUES \('hr_exit_interviews'[\s\S]*?false, 0, 'ops', 'low'\)/);
  });

  it('locks the table: RLS on, no policies, no client privileges', () => {
    expect(code).toMatch(/ALTER TABLE public\.exit_interviews ENABLE ROW LEVEL SECURITY/);
    expect(code).not.toMatch(/CREATE POLICY/i);
    expect(code).toMatch(/REVOKE ALL ON public\.exit_interviews FROM PUBLIC, anon, authenticated/);
    expect(code).not.toMatch(/GRANT (SELECT|INSERT|UPDATE|DELETE|ALL)[^;]*ON (TABLE )?public\.exit_interviews/i);
  });

  it('has no column that could identify a person or timestamp a row', () => {
    const body = code.match(/CREATE TABLE IF NOT EXISTS public\.exit_interviews \(([\s\S]*?)\n\);/)?.[1] ?? '';
    expect(body.length).toBeGreaterThan(0);
    expect(body).not.toMatch(/\b(created_at|updated_at|user_id|staff_id|account_id|email|name|notes?|comments?|quote|free_text|manager|team|location|salary)\b/i);
    const columns = [...body.matchAll(/^\s{2}([a-z_]+)\s+(?:uuid|date|text(?:\[\])?)\b/gm)].map((m) => m[1]);
    expect(sorted(columns)).toEqual(['departure_type', 'id', 'period_start', 'role_family', 'tenure_band', 'themes']);
  });

  it('every SECURITY DEFINER function pins search_path and checks staff + flag', () => {
    const fns = code.match(/CREATE OR REPLACE FUNCTION public\.staff_[\s\S]*?\n\$\$;/g) ?? [];
    expect(fns.length).toBe(2);
    for (const f of fns) {
      expect(f).toMatch(/SECURITY DEFINER/);
      expect(f).toMatch(/SET search_path = public/);
      expect(f).toMatch(/NOT public\.is_vireek_staff\(auth\.uid\(\)\)/);
      expect(f).toMatch(/f\.key = 'hr_exit_interviews'/);
      expect(f).toMatch(/'flag_off'/);
    }
  });

  it('RPCs are authenticated-only', () => {
    expect(code).toContain('REVOKE ALL ON FUNCTION public.staff_record_exit_interview(date, text, text, text, text[]) FROM PUBLIC, anon;');
    expect(code).toContain('REVOKE ALL ON FUNCTION public.staff_exit_interview_summary(integer) FROM PUBLIC, anon;');
    expect(code).toContain('GRANT EXECUTE ON FUNCTION public.staff_record_exit_interview(date, text, text, text, text[]) TO authenticated;');
    expect(code).toContain('GRANT EXECUTE ON FUNCTION public.staff_exit_interview_summary(integer) TO authenticated;');
    expect(code).not.toMatch(/GRANT EXECUTE[^;]*TO[^;]*\banon\b/i);
  });

  it('audit rows carry only the view name', () => {
    const inserts = code.match(/INSERT INTO public\.staff_audit_log[\s\S]*?;/g) ?? [];
    expect(inserts.length).toBe(2);
    for (const i of inserts) {
      expect(i).toMatch(/jsonb_build_object\('view', 'exit_interview_(record|summary)'\)\)/);
    }
  });

  it('summary uses completed quarters only and the repository minimum cohort', () => {
    const summary = code.match(/CREATE OR REPLACE FUNCTION public\.staff_exit_interview_summary[\s\S]*?\n\$\$;/)?.[0] ?? '';
    expect(summary).toMatch(/e\.period_start < v_cur/);
    expect(summary).toMatch(/IF v_n < v_min THEN/);
    expect(summary).toMatch(/HAVING count\(\*\) >= v_min/);
    expect(summary).not.toMatch(/GROUP BY[^;]*(role_family|tenure_band|departure_type)/);
    const mine = summary.match(/v_min CONSTANT integer := (\d+)/)?.[1];
    const bench = read('supabase/migrations/20260923000000_cross_tenant_benchmarking.sql').match(/v_min_cohort_size CONSTANT integer := (\d+)/)?.[1];
    expect(mine).toBeDefined();
    expect(mine).toBe(bench);
  });
});

describe('docs/hr/exit-interview.md', () => {
  it('theme codes match the database constraint exactly', () => {
    const dbThemes = sqlList(/themes <@ ARRAY\[([\s\S]*?)\]::text\[\]/);
    const section = doc.split('## 5. Theme coding')[1]?.split('## 6.')[0] ?? '';
    const docThemes = [...section.matchAll(/^\| `([a-z_]+)` \|/gm)].map((m) => m[1]);
    expect(docThemes.length).toBeGreaterThan(0);
    expect(sorted(docThemes)).toEqual(sorted(dbThemes));
  });

  it('role families, tenure bands and departure types match the database', () => {
    const para = doc.split('\n').find((l) => l.startsWith('Role family (one of):')) ?? '';
    const [rolePart, rest = ''] = para.split('Tenure band:');
    const [tenurePart, depPart = ''] = rest.split('Departure type:');
    const ticks = (l: string) => [...l.matchAll(/`([a-z0-9_]+)`/g)].map((m) => m[1]);
    expect(sorted(ticks(rolePart))).toEqual(sorted(sqlList(/role_family IN \(([^)]*)\)/)));
    expect(sorted(ticks(tenurePart))).toEqual(sorted(sqlList(/tenure_band IN \(([^)]*)\)/)));
    expect(sorted(ticks(depPart))).toEqual(sorted(sqlList(/departure_type IN \(([^)]*)\)/)));
  });

  it('uses placeholders for company and legal facts', () => {
    expect(doc).toContain('TODO(owner)');
    expect(doc).toContain('TODO(counsel)');
  });

  it('every relative markdown link resolves', () => {
    const links = [...doc.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]).filter((l) => !/^(https?:|mailto:|#)/.test(l));
    const refs = [...doc.matchAll(/`((?:\.\.\/|\.\/)[^`\s]+\.md)`/g)].map((m) => m[1]);
    for (const l of [...links, ...refs]) {
      expect(existsSync(join(root, normalize(join(dirname(DOC), l.split('#')[0])))), l).toBe(true);
    }
  });
});

describe('registries', () => {
  it('the flag is registered for lifecycle lint', () => {
    expect(read('config/flags.registry.json')).toMatch(/"key":\s*"hr_exit_interviews"/);
  });

  it('the table has a reviewed ownership-register entry', () => {
    expect(read('docs/data/ownership-register.data.json')).toMatch(/"exit_interviews":\s*\{/);
  });
});
