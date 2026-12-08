// node --test scripts/docs/segmentation-doc.test.mjs
// Keeps docs/strategy/segmentation.md honest: every table.column it names must exist in the migrations, and the value
// lists must match the onboarding options and the signup_qualification constraints. Dependency-free on purpose.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const DOC = read('docs/strategy/segmentation.md');
const MIG_DIR = path.join(ROOT, 'supabase/migrations');
const MIGRATIONS = readdirSync(MIG_DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(path.join(MIG_DIR, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, ''));
const SQL = MIGRATIONS.join('\n;\n');

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tableRef = (t) => `(?:public\\.)?"?${escape(t)}"?`;

/** True when `table.column` is created in a CREATE TABLE body or added by ALTER TABLE ... ADD COLUMN. */
function columnExists(table, column) {
  const create = new RegExp(`CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?${tableRef(table)}\\s*\\(([\\s\\S]*?)\\n\\)\\s*;`, 'gi');
  for (const m of SQL.matchAll(create)) {
    if (new RegExp(`(?:^|\\n|,)\\s*"?${escape(column)}"?\\s+[a-z]`, 'i').test(m[1])) return true;
  }
  const alter = new RegExp(`ALTER\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+)?(?:ONLY\\s+)?${tableRef(table)}\\b([^;]*);`, 'gi');
  for (const m of SQL.matchAll(alter)) {
    if (new RegExp(`ADD\\s+COLUMN\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?"?${escape(column)}"?\\b`, 'i').test(m[1])) return true;
  }
  return false;
}

function block(name) {
  const m = new RegExp(`<!-- ${name}:start -->([\\s\\S]*?)<!-- ${name}:end -->`).exec(DOC);
  assert.ok(m, `marker "${name}" missing in segmentation.md`);
  return m[1];
}
const rows = (b) =>
  b.split('\n').filter((l) => l.startsWith('|')).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()))
    .filter((cells) => !cells.every((c) => /^-+$/.test(c))).slice(1);
const unq = (s) => s.replace(/`/g, '');

test('every table.column in section 2 exists in the migrations', () => {
  const pairs = rows(block('columns')).map(([t, c]) => [unq(t), unq(c)]);
  assert.ok(pairs.length >= 10, 'columns table not parsed');
  const missing = pairs.filter(([t, c]) => !columnExists(t, c)).map(([t, c]) => `${t}.${c}`);
  assert.deepEqual(missing, [], `columns named in the doc but not found in migrations: ${missing.join(', ')}`);
});

test('the checker really detects a missing column (guards against a regex that matches everything)', () => {
  assert.equal(columnExists('business_profile', 'definitely_not_a_column'), false);
  assert.equal(columnExists('definitely_not_a_table', 'user_id'), false);
});

test('value lists match the onboarding options', () => {
  const onboarding = read('src/pages/OnboardingPage.tsx');
  const values = (name) => {
    const m = new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`).exec(onboarding);
    assert.ok(m, `${name} not found in OnboardingPage.tsx`);
    return [...m[1].matchAll(/value: '([^']+)'/g)].map((x) => x[1]);
  };
  const docValues = (label) => {
    const row = rows(DOC.split('## 1. Scheme')[1].split('**Call-volume')[0]).find((r) => r[0] === label);
    assert.ok(row, `row "${label}" not found in section 1`);
    return [...row[1].matchAll(/`([^`]+)`/g)].map((x) => x[1]);
  };
  assert.deepEqual(docValues('Trade'), values('INDUSTRY_OPTIONS'));
  assert.deepEqual(docValues('Size'), values('TEAM_SIZE_OPTIONS'));
  assert.deepEqual(docValues('Tech stack'), values('SCHEDULING_TOOL_OPTIONS'));
});

test('the migration segments on the same values and uses the same source precedence as the doc', () => {
  const mig = readFileSync(path.join(MIG_DIR, '20290315000000_account_segmentation.sql'), 'utf8');
  for (const v of ['hvac', 'plumbing', 'electrical', 'roofing', 'general_home_services', 'solo', '2-5', '6-15', '16+',
    'service_titan', 'housecall_pro', 'jobber']) {
    assert.ok(mig.includes(`'${v}'`), `migration does not list '${v}'`);
  }
  assert.match(mig, /COALESCE\(r\.bp_trade, r\.sq_trade\)/);
  assert.match(mig, /COALESCE\(r\.bp_size,\s+r\.sq_size\)/);
  assert.match(mig, /north_star_calls_v/);
});

test('signup_qualification constraints still allow the fallback values the doc relies on', () => {
  const sq = read('supabase/migrations/20290306000000_signup_qualification.sql');
  assert.match(sq, /trade\s+text CHECK \(trade IN \('hvac','plumbing','electrical','roofing','general_home_services','other'\)\)/);
  assert.match(sq, /team_size\s+text CHECK \(team_size IN \('solo','2-5','6-15','16\+'\)\)/);
});

test('the doc states no figures and marks what the owner must supply', () => {
  assert.match(DOC, /TODO\(owner\)/);
  assert.match(DOC, /contains no figures/);
  assert.doesNotMatch(DOC, /\b\d+(\.\d+)?\s?%/, 'a percentage appeared in the doc; every number must come from the database');
});

test('the RPC is staff-only and the view is not granted to clients', () => {
  const mig = readFileSync(path.join(MIG_DIR, '20290315000000_account_segmentation.sql'), 'utf8');
  assert.match(mig, /is_vireek_staff\(auth\.uid\(\)\)/);
  assert.match(mig, /REVOKE ALL ON public\.segment_accounts_v FROM PUBLIC, anon, authenticated/);
  assert.doesNotMatch(mig, /GRANT\s+SELECT\s+ON\s+public\.segment_accounts_v/i);
});
