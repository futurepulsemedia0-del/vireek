// node --test scripts/db/check-direct-db-connections.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALLOWED, analyze, loadFiles } from './check-direct-db-connections.mjs';

const drOk = 'const sql = postgres(dbUrl, { max: 1 }); // npm:postgres@3.4.4';
const adOk = 'import postgres from "npm:postgres@3.4.4"; const sql = postgres(u, { prepare: false });';

test('the repo as it is today has no unreviewed direct Postgres users', () => {
  const r = analyze(loadFiles());
  assert.deepEqual(r.violations, []);
  assert.deepEqual(r.notes, []);
});

test('a new direct connection is flagged', () => {
  const r = analyze({ 'supabase/functions/new-fn/index.ts': 'import postgres from "npm:postgres@3.4.4"; postgres(Deno.env.get("SUPABASE_DB_URL")!)' });
  assert.equal(r.violations.length, 1);
  assert.match(r.violations[0].problem, /not on the allow-list/);
});

test('plain supabase-js functions and test files are ignored', () => {
  const r = analyze({
    'supabase/functions/a/index.ts': 'import { createClient } from "npm:@supabase/supabase-js@2.57.4"; createClient(url, key)',
    'supabase/functions/b/x.test.ts': 'const u = "postgres://localhost/test"',
  });
  assert.deepEqual(r.violations, []);
});

test('allow-listed files must keep their pooling contract', () => {
  const [dr, ad] = Object.keys(ALLOWED);
  assert.deepEqual(analyze({ [dr]: drOk, [ad]: adOk }).violations, []);
  assert.equal(analyze({ [dr]: 'postgres(dbUrl, { max: 10 }); // SUPABASE_DB_URL', [ad]: adOk }).violations.length, 1);
  assert.equal(analyze({ [dr]: drOk, [ad]: 'import postgres from "npm:postgres@3.4.4"; postgres(u)' }).violations.length, 1);
});

test('a removed allow-listed file is reported as a stale entry, not silently kept', () => {
  assert.equal(analyze({}).notes.length, Object.keys(ALLOWED).length);
});
