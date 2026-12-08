// Static guards for the user-research programme. They do NOT execute SQL (that is
// supabase/tests/database/research_insights.test.sql, which needs a database). They keep the migration, the SQL test and
// docs/research/user-research-program.md in step and stop the doc from inventing facts or leaking personal data.
// Run: node --test scripts/product/user-research-program.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');
const MIG = 'supabase/migrations/20290312000102_research_insights.sql';
const SQLTEST = 'supabase/tests/database/research_insights.test.sql';
const DOC = 'docs/research/user-research-program.md';
const mig = read(MIG);
const sqltest = read(SQLTEST);
const doc = read(DOC);
const code = mig.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--.*$/gm, '');
const TABLES = ['research_insights', 'research_recruit_consents', 'research_audit'];

test('required files exist and the doc is linked from the research README', () => {
  for (const p of [MIG, SQLTEST, DOC]) assert.ok(existsSync(resolve(ROOT, p)), `missing ${p}`);
  assert.ok(read('docs/research/README.md').includes('user-research-program.md'));
});

test('migration version is unique in the directory', () => {
  const v = MIG.split('/').pop().split('_')[0];
  const same = readdirSync(resolve(ROOT, 'supabase/migrations')).filter((n) => n.startsWith(`${v}_`));
  assert.equal(same.length, 1, `version ${v} used by ${same.join(', ')}`);
});

test('every table: RLS on, staff-only policies, no anon access, no policy open to everyone', () => {
  for (const t of TABLES) {
    assert.match(code, new RegExp(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`), `${t}: RLS not enabled`);
    assert.match(code, new RegExp(`CREATE POLICY "[a-z_]+" ON ${t} FOR (ALL|SELECT) TO authenticated`), `${t}: no policy`);
  }
  assert.match(code, /REVOKE ALL ON research_insights, research_recruit_consents, research_audit FROM anon/);
  assert.match(code, /REVOKE INSERT, UPDATE, DELETE ON research_audit FROM authenticated/);
  assert.doesNotMatch(code, /USING\s*\(\s*true\s*\)/i);
  assert.doesNotMatch(code, /CREATE POLICY[^;]*TO (anon|public)\b/i);
  const policies = [...code.matchAll(/CREATE POLICY[\s\S]*?;/g)];
  assert.equal(policies.length, 3);
  for (const m of policies) assert.match(m[0], /is_vireek_staff\(/);
});

test('no tenant-facing grant exists on any object', () => {
  const grants = [...code.matchAll(/GRANT [^;]*;/g)].map((m) => m[0]);
  assert.deepEqual(grants, ['GRANT EXECUTE ON FUNCTION public.staff_list_research_recruitable(text) TO authenticated;']);
});

test('the recruiting RPC is staff-checked, SECURITY DEFINER, pins search_path and validates scope', () => {
  const m = code.match(/CREATE OR REPLACE FUNCTION public\.staff_list_research_recruitable\([\s\S]*?\n\$\$;/);
  assert.ok(m);
  assert.match(m[0], /SECURITY DEFINER/);
  assert.match(m[0], /SET search_path = public/);
  assert.match(m[0], /is_vireek_staff\(auth\.uid\(\)\)/);
  assert.match(m[0], /status = 'granted'/);
  assert.match(m[0], /p_scope = ANY \(c\.scope\)/);
  assert.match(code, /REVOKE ALL ON FUNCTION public\.staff_list_research_recruitable\(text\) FROM PUBLIC, anon/);
});

test('every SECURITY DEFINER function pins search_path; internal trigger helpers are not executable by clients', () => {
  for (const m of code.matchAll(/CREATE OR REPLACE FUNCTION public\.([a-z_]+)\([^)]*\)[\s\S]*?\n\$\$;/g)) {
    if (/SECURITY DEFINER/.test(m[0])) assert.match(m[0], /SET search_path = public/, `${m[1]}: definer without search_path`);
  }
  for (const f of ['research_recruit_consents_before_write()', 'research_audit_trigger()']) {
    assert.ok(code.includes(`REVOKE ALL ON FUNCTION public.${f} FROM PUBLIC, anon, authenticated`), `${f} still executable`);
  }
});

test('data rules are enforced in SQL, not only in the doc', () => {
  assert.match(code, /CHECK \(quote IS NULL OR participant_consent_recorded\)/, 'quote/consent rule');
  assert.match(code, /participant_ref ~ '\^P\[0-9\]\{2,4\}\$'/, 'pseudonym rule');
  assert.match(code, /kind <> 'finding' OR char_length\(btrim\(COALESCE\(source_ref, ''\)\)\) > 0/, 'finding needs source');
  assert.match(code, /evidence_type <> 'self_reported' OR confidence <> 'high'/, 'self-reported cannot be high confidence');
  assert.match(code, /decision IS DISTINCT FROM 'wont_do' OR char_length\(btrim\(COALESCE\(decision_reason/, "won't do needs reason");
  assert.match(code, /status <> 'granted'\s*OR \(cardinality\(scope\) > 0 AND char_length\(btrim\(COALESCE\(evidence, ''\)\)\) > 0\)/, 'granted needs scope+evidence');
  assert.match(code, /scope <@ ARRAY\['interview', 'usability_session', 'survey'\]::text\[\]/);
  assert.match(code, /@\[A-Za-z0-9-\]\+/, 'email guard missing');
  assert.match(code, /NEW\.granted_at := CASE WHEN NEW\.status = 'granted' THEN now\(\) END/, 'server-set consent time');
  assert.match(code, /tenant_id uuid NOT NULL UNIQUE REFERENCES profiles\(id\) ON DELETE CASCADE/, 'one consent row per account, erased with the account');
});

test('the audit trigger never copies free text and never plans a field that is missing on one table', () => {
  const fn = code.match(/CREATE OR REPLACE FUNCTION public\.research_audit_trigger\(\)[\s\S]*?\n\$\$;/)[0];
  for (const k of ['title', 'summary', 'evidence', 'quote', 'decision_reason', 'notes', 'source_ref']) assert.ok(fn.includes(`'${k}'`) || fn.includes(`{${k}}`), `audit does not redact ${k}`);
  assert.doesNotMatch(fn, /CASE v_entity[\s\S]*?OLD\.kind/, 'OLD.kind inside a CASE is planned for both tables and fails');
  assert.match(fn, /IF v_entity = 'insight' THEN/);
});

test('migration is idempotent: no bare CREATE TABLE/INDEX, every policy and trigger is dropped first', () => {
  assert.equal([...code.matchAll(/CREATE TABLE (?!IF NOT EXISTS)/g)].length, 0);
  assert.equal([...code.matchAll(/CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/g)].length, 0);
  for (const m of code.matchAll(/CREATE POLICY "([a-z_]+)" ON (\w+)/g)) assert.ok(code.includes(`DROP POLICY IF EXISTS "${m[1]}" ON ${m[2]}`), m[1]);
  for (const m of code.matchAll(/CREATE TRIGGER (\w+)\s+\w+ [\s\S]*? ON (\w+)/g)) assert.ok(code.includes(`DROP TRIGGER IF EXISTS ${m[1]} ON ${m[2]}`), m[1]);
});

test('slug helper is identical in both migrations (so either can be applied first)', () => {
  const body = (s) => s.match(/CREATE OR REPLACE FUNCTION public\.slug_array_ok[\s\S]*?\n\$\$;/)[0];
  assert.equal(body(mig), body(read('supabase/migrations/20290312000101_design_partners.sql')));
});

test('the severity, confidence and status lists match the findings template and the doc', () => {
  const tpl = read('docs/research/FINDINGS_REPOSITORY_TEMPLATE.md');
  for (const s of ['S0 Blocker', 'S1 Major', 'S2 Minor', 'S3 Cosmetic']) assert.ok(tpl.includes(s));
  assert.match(code, /severity IN \('S0', 'S1', 'S2', 'S3'\)/);
  assert.match(code, /confidence IN \('high', 'medium', 'low'\)/);
  const st = code.match(/status IN \('new', 'triaged', 'planned', 'in_progress', 'shipped', 'verified', 'wont_fix'\)/);
  assert.ok(st);
  assert.ok(doc.includes('new → triaged → planned → in_progress → shipped → verified'));
  for (const f of ['kind', 'source_ref', 'evidence_type', 'observed_in', 'of_sessions', 'severity', 'confidence', 'participant_consent_recorded', 'tags', 'feature_areas', 'decision_reason', 'hypothesis_outcome', 'last_contacted_on']) {
    assert.ok(mig.includes(f) && doc.includes(f), `${f} not in both migration and doc`);
  }
});

test('the doc names only things that exist', () => {
  assert.ok(doc.includes('staff_list_research_recruitable') && code.includes('FUNCTION public.staff_list_research_recruitable('));
  for (const rel of ['RESEARCH_PROTOCOL.md', 'CONSENT_FORM_TEMPLATE.md', 'FINDINGS_REPOSITORY_TEMPLATE.md', '../product/design-partners.md']) {
    assert.ok(existsSync(resolve(ROOT, 'docs/research', rel)), `broken link ${rel}`);
  }
  for (const rel of ['supabase/tests/database/research_insights.test.sql', 'scripts/product/user-research-program.test.mjs', MIG]) assert.ok(doc.includes(rel.split('/').pop()), `doc does not mention ${rel}`);
});

test('the doc invents nothing: no money, counts-as-commitments, vendors or legal regimes; owner/counsel gaps are marked', () => {
  assert.doesNotMatch(doc, /(\$|USD|EUR|€|£)\s?\d/);
  assert.doesNotMatch(doc, /\b(GDPR|CCPA|HIPAA|UserTesting|Dovetail|Calendly|Zoom|Typeform|Notion|Airtable|Respondent)\b/i);
  assert.doesNotMatch(doc, /\b\d+\s?(participants|interviews|sessions)\s+(per|a|each)\b/i, 'invented cadence');
  assert.match(doc, /TODO\(owner\)/);
  assert.match(doc, /TODO\(counsel\)/);
  assert.match(doc, /no research has been run, no participant recruited/);
});

test('the doc keeps the privacy promises it makes', () => {
  for (const t of ['No names, emails, phone numbers', 'staff only', 'Minors are never recruited', 'employer never learns', 'never copies free text']) assert.ok(doc.includes(t), `missing: ${t}`);
});

test('SQL test covers the rules and its plan matches its assertion count', () => {
  const asserts = [...sqltest.matchAll(/^select (ok|is|lives_ok|throws_ok)\(/gm)].length;
  assert.equal(Number(sqltest.match(/select plan\((\d+)\)/)?.[1]), asserts);
  for (const t of [
    'a finding must name its source', 'a verbatim quote needs recorded participant consent', 'participants must be pseudonyms',
    'an email address in the title is rejected', 'the email guard also applies to updates', 'a plain @ is not mistaken',
    'granted needs evidence', 'forged granted_at', 'revoking consent removes the account from the recruiting list at once',
    'a customer sees no insights', 'a customer cannot see its own', 'a customer cannot grant itself into the recruiting list',
    'a customer cannot call the recruiting RPC', 'a customer cannot forge audit rows', 'anon has no table access',
    'the create audit row holds no free text', 'a deleted insight leaves an audit row without its content', 'filter by tag', 'filter by linked feature areas',
  ]) assert.ok(sqltest.includes(t), `SQL test lacks: ${t}`);
});
