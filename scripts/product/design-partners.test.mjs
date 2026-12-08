// Static guards for the design-partner programme. They do NOT execute SQL (that is
// supabase/tests/database/design_partners.test.sql, which needs a database). They keep the migration, the SQL test,
// docs/product/design-partners.md and docs/FEATURE_FLAGS.md in step and stop the policy page from inventing facts.
// Run: node --test scripts/product/design-partners.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');
const MIG = 'supabase/migrations/20290312000101_design_partners.sql';
const SQLTEST = 'supabase/tests/database/design_partners.test.sql';
const DOC = 'docs/product/design-partners.md';
const FLAGS = 'docs/FEATURE_FLAGS.md';
const mig = read(MIG);
const sqltest = read(SQLTEST);
const doc = read(DOC);
const flags = read(FLAGS);

const stripComments = (sql) => sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--.*$/gm, '');
const code = stripComments(mig);

test('required files exist', () => {
  for (const p of [MIG, SQLTEST, DOC, FLAGS]) assert.ok(existsSync(resolve(ROOT, p)), `missing ${p}`);
});

test('every table has RLS enabled and a staff-only policy; none is open to anon or to everyone', () => {
  for (const t of ['design_partners', 'design_partner_flag_grants', 'design_partner_audit']) {
    assert.match(code, new RegExp(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`), `${t}: RLS not enabled`);
    assert.match(code, new RegExp(`CREATE POLICY "[a-z_]+" ON ${t} FOR (ALL|SELECT) TO authenticated`), `${t}: no authenticated policy`);
  }
  assert.doesNotMatch(code, /USING\s*\(\s*true\s*\)/i, 'a policy is USING (true)');
  assert.doesNotMatch(code, /CREATE POLICY[^;]*TO (anon|public)\b/i, 'a policy is granted to anon/public');
  for (const m of code.matchAll(/CREATE POLICY[\s\S]*?;/g)) assert.match(m[0], /is_vireek_staff\(/, `policy without staff check: ${m[0].slice(0, 60)}`);
  assert.match(code, /REVOKE ALL ON design_partners, design_partner_flag_grants, design_partner_audit FROM anon/);
  assert.match(code, /REVOKE INSERT, UPDATE, DELETE ON design_partner_flag_grants, design_partner_audit FROM authenticated/);
});

test('every staff_* RPC is SECURITY DEFINER, pins search_path and re-checks staff', () => {
  const fns = [...code.matchAll(/CREATE OR REPLACE FUNCTION public\.(staff_[a-z_]+)\([\s\S]*?\n\$\$;/g)];
  assert.equal(fns.length, 5, 'expected 5 staff RPCs');
  for (const [body, name] of fns) {
    assert.match(body, /SECURITY DEFINER/, `${name}: not SECURITY DEFINER`);
    assert.match(body, /SET search_path = public/, `${name}: search_path not pinned`);
    assert.match(body, /is_vireek_staff\(auth\.uid\(\)\)/, `${name}: missing staff check`);
    assert.match(code, new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\([^)]*\\) FROM PUBLIC, anon`), `${name}: not revoked from PUBLIC/anon`);
    assert.match(code, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}\\([^)]*\\) TO authenticated`), `${name}: no grant`);
  }
});

test('internal helpers are not callable by clients and every definer function pins search_path', () => {
  for (const f of ['design_partner_revoke_all(uuid, text)', 'design_partners_audit()', 'design_partners_after_status()', 'design_partners_before_delete()', 'design_partners_before_write()']) {
    assert.ok(code.includes(`REVOKE ALL ON FUNCTION public.${f} FROM PUBLIC, anon, authenticated`), `${f} still executable`);
  }
  for (const m of code.matchAll(/CREATE OR REPLACE FUNCTION public\.([a-z_]+)\([^)]*\)[\s\S]*?\n\$\$;/g)) {
    if (/SECURITY DEFINER/.test(m[0])) assert.match(m[0], /SET search_path = public/, `${m[1]}: definer without search_path`);
  }
});

test('safety rules are in the SQL, not only in the docs', () => {
  assert.match(code, /v_flag\.risk IN \('high', 'critical'\)/, 'high/critical risk guard missing');
  assert.match(code, /v\.?_?partner\.status <> 'active' OR v_partner\.tenant_id IS NULL/, 'active+tenant guard missing');
  assert.match(code, /FOR UPDATE/, 'partner row is not locked');
  assert.match(code, /ON CONFLICT \(flag_id, tenant_id\) DO NOTHING/, 'override insert must not overwrite');
  assert.match(code, /o\.note = v_marker/, 'revoke-all must match the programme marker');
  assert.match(code, /AFTER UPDATE OF status ON design_partners[\s\S]*?OLD\.status = 'active' AND NEW\.status <> 'active'/, 'auto-revoke on leaving active missing');
  assert.match(code, /BEFORE DELETE ON design_partners/, 'revoke on delete missing');
  assert.match(code, /CHECK \(status <> 'active' OR tenant_id IS NOT NULL\)/);
  assert.match(code, /CHECK \(status <> 'active' OR agreement_status = 'signed'\)/);
});

test('migration is idempotent: no bare CREATE TABLE/INDEX/POLICY/TRIGGER', () => {
  assert.equal([...code.matchAll(/CREATE TABLE (?!IF NOT EXISTS)/g)].length, 0);
  assert.equal([...code.matchAll(/CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/g)].length, 0);
  for (const m of code.matchAll(/CREATE POLICY "([a-z_]+)" ON (\w+)/g)) assert.ok(code.includes(`DROP POLICY IF EXISTS "${m[1]}" ON ${m[2]}`), `no DROP POLICY IF EXISTS for ${m[1]}`);
  for (const m of code.matchAll(/CREATE TRIGGER (\w+)\s+\w+ [\s\S]*? ON (\w+)/g)) assert.ok(code.includes(`DROP TRIGGER IF EXISTS ${m[1]} ON ${m[2]}`), `no DROP TRIGGER IF EXISTS for ${m[1]}`);
});

test('the status list in SQL, doc and lifecycle table agree', () => {
  const m = mig.match(/status text NOT NULL DEFAULT 'prospect'\s*CHECK \(status IN \(([^)]*)\)\)/);
  assert.ok(m, 'status CHECK not found');
  const statuses = [...m[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]);
  assert.deepEqual(statuses, ['prospect', 'invited', 'active', 'paused', 'graduated', 'ended']);
  const lifecycle = doc.split('## 6. Lifecycle')[1].split('## 7.')[0];
  for (const s of statuses) assert.ok(lifecycle.includes(`\`${s}\``), `doc lifecycle missing ${s}`);
});

test('every RPC and file named in the doc exists in the migration / repo', () => {
  for (const rpc of new Set([...doc.matchAll(/\b(staff_[a-z_]+)\(/g)].map((x) => x[1]))) assert.ok(code.includes(`FUNCTION public.${rpc}(`), `doc names ${rpc} but migration does not define it`);
  assert.ok(doc.includes('20290312000101_design_partners.sql'));
  for (const rel of ['../FEATURE_FLAGS.md', '../research/user-research-program.md']) {
    const target = resolve(ROOT, 'docs/product', rel);
    if (rel.includes('user-research-program') && !existsSync(target)) continue; // created by the research-programme task
    assert.ok(existsSync(target), `broken link ${rel}`);
  }
  for (const col of ['feedback_cadence', 'last_feedback_on', 'next_feedback_due_on', 'agreement_status', 'agreement_ref']) assert.ok(mig.includes(col) && doc.includes(col), `${col} not in both`);
});

test('FEATURE_FLAGS.md documents the hook and matches the implementation', () => {
  const sec = flags.split('## Design-partner access')[1]?.split('\n## ')[0] ?? '';
  assert.ok(sec, 'missing "Design-partner access" section');
  for (const t of ['staff_grant_design_partner_flag', 'design-partner:<partner id>', 'high', 'manual override', 'master switch']) assert.ok(sec.includes(t), `section lacks "${t}"`);
  assert.ok(mig.includes("'design-partner:' || "), 'marker format differs from the docs');
});

test('the doc invents nothing: no money, dates-as-commitments, vendors or legal promises', () => {
  assert.doesNotMatch(doc, /(\$|USD|EUR|€|£)\s?\d/, 'currency figure');
  assert.doesNotMatch(doc, /\b\d+\s?(%|percent|days?|weeks?|months?|hours?)\b(?![^|\n]*TODO)/i, 'unqualified number with a unit');
  assert.doesNotMatch(doc, /\b(NDA|GDPR|CCPA|HubSpot|Salesforce|Notion|Airtable|Typeform|Calendly)\b/i, 'vendor or legal regime named');
  assert.match(doc, /TODO\(owner\)/);
  assert.match(doc, /TODO\(counsel\)/);
  assert.match(doc, /no partners recruited, no commitments made/);
});

test('SQL test covers every safety rule and its plan matches its assertion count', () => {
  const asserts = [...sqltest.matchAll(/^select (ok|is|lives_ok|throws_ok)\(/gm)].length;
  const plan = Number(sqltest.match(/select plan\((\d+)\)/)?.[1]);
  assert.equal(plan, asserts, `plan(${plan}) but ${asserts} assertions`);
  for (const t of [
    'high-risk flags are refused', 'grant refuses to overwrite a manual override', 'pausing removes every programme override',
    'deleting a partner removes its overrides', 'a customer cannot grant themselves a flag', 'tenant B does not',
    'anon has no table access', 'master switch keeps it off', 'one open partnership per tenant', 'idempotent',
  ]) assert.ok(sqltest.includes(t), `SQL test lacks a check for: ${t}`);
});
